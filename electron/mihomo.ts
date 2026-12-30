import { ChildProcess, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import WebSocket from 'ws';
import { isRunningAsAdmin } from './admin';
import type { AppStore } from './store';
import type {
  ConnectionsSnapshot,
  CoreStatus,
  LogEntry,
  ProxiesResponse,
  ProxyMode,
  TrafficPoint,
} from './types';
import { disableSystemProxy, enableSystemProxy, querySystemProxyEnabled } from './sysproxy';

export class MihomoManager extends EventEmitter {
  private readonly store: AppStore;
  private proc: ChildProcess | null = null;
  private starting = false;
  private version: string | null = null;
  private error: string | null = null;
  private startedAt: number | null = null;
  private enabledProxyByApp = false;
  private isAdminCache: boolean | null = null;

  private trafficWs: WebSocket | null = null;
  private logsWs: WebSocket | null = null;
  private connectionsWs: WebSocket | null = null;
  private wsReconnectTimer: NodeJS.Timeout | null = null;
  private shouldKeepSockets = false;

  constructor(store: AppStore) {
    super();
    this.store = store;
  }

  private get baseUrl(): string {
    return `http://127.0.0.1:${this.store.getSettings().controllerPort}`;
  }

  private get wsBaseUrl(): string {
    return `ws://127.0.0.1:${this.store.getSettings().controllerPort}`;
  }

  private get authHeaders(): Record<string, string> {
    const secret = this.store.getSettings().secret;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (secret) {
      headers.Authorization = `Bearer ${secret}`;
    }
    return headers;
  }

  public async getIsAdmin(): Promise<boolean> {
    if (this.isAdminCache === null) {
      this.isAdminCache = await isRunningAsAdmin();
    }
    return this.isAdminCache;
  }

  public async getStatus(): Promise<CoreStatus> {
    const settings = this.store.getSettings();
    const [systemProxy, isAdmin] = await Promise.all([
      querySystemProxyEnabled(),
      this.getIsAdmin(),
    ]);
    return {
      running: Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null),
      starting: this.starting,
      pid: this.proc?.pid ?? null,
      corePath: settings.corePath,
      coreExists: fs.existsSync(settings.corePath),
      version: this.version,
      systemProxy,
      tunEnabled: Boolean(settings.tunEnabled && isAdmin),
      isAdmin,
      mode: settings.mode,
      error: this.error,
      startedAt: this.startedAt,
    };
  }

  private async emitStatus(): Promise<void> {
    this.emit('status', await this.getStatus());
  }

  public async start(): Promise<CoreStatus> {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.getStatus();
    }
    const settings = this.store.getSettings();
    if (!fs.existsSync(settings.corePath)) {
      this.error = `找不到内核文件：${settings.corePath}`;
      await this.emitStatus();
      throw new Error(this.error);
    }

    this.starting = true;
    this.error = null;
    await this.emitStatus();

    try {
      const isAdmin = await this.getIsAdmin();
      this.store.syncGeoAssets(settings.corePath);
      const runtimeYaml = this.store.buildRuntimeConfig(isAdmin);

      if (settings.tunEnabled && !isAdmin) {
        this.error = '当前非管理员权限，已暂时跳过 TUN 模式；可在「设置」中以管理员身份重启。';
      }

      const child = spawn(settings.corePath, ['-d', this.store.runtimeDir, '-f', runtimeYaml], {
        cwd: this.store.runtimeDir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      this.proc = child;

      child.stdout?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim();
        if (!text) return;
        for (const line of text.split(/\r?\n/)) {
          this.emit('log', { type: 'info', payload: line, time: Date.now() } satisfies LogEntry);
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim();
        if (!text) return;
        for (const line of text.split(/\r?\n/)) {
          this.emit('log', { type: 'error', payload: line, time: Date.now() } satisfies LogEntry);
        }
      });

      child.on('error', (err) => {
        this.error = `内核启动失败：${err.message}`;
        this.proc = null;
        this.starting = false;
        this.startedAt = null;
        this.closeSockets();
        void this.emitStatus();
      });

      child.on('exit', (code, signal) => {
        this.proc = null;
        this.starting = false;
        this.startedAt = null;
        this.version = null;
        this.closeSockets();
        if (code !== 0 && code !== null && signal !== 'SIGTERM') {
          this.error = `内核已退出（code: ${code}）`;
        }
        void this.emitStatus();
      });

      await this.waitForController(10000);
      this.startedAt = Date.now();
      this.starting = false;
      this.shouldKeepSockets = true;
      this.connectSockets();

      if (settings.systemProxyEnabled) {
        try {
          await enableSystemProxy(settings.mixedPort);
          this.enabledProxyByApp = true;
        } catch (err) {
          this.error = err instanceof Error ? err.message : '启用系统代理失败';
        }
      }

      await this.emitStatus();
      return this.getStatus();
    } catch (err) {
      this.starting = false;
      this.error = err instanceof Error ? err.message : '内核启动失败';
      await this.stopProcessOnly();
      await this.emitStatus();
      throw err;
    }
  }

  private async waitForController(timeoutMs: number): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (!this.proc || this.proc.exitCode !== null) {
        throw new Error('内核进程在控制器就绪前已退出，请检查配置文件或端口占用');
      }
      try {
        const res = await fetch(`${this.baseUrl}/version`, {
          headers: this.authHeaders,
          signal: AbortSignal.timeout(800),
        });
        if (res.ok) {
          const data = (await res.json()) as { version?: string };
          this.version = data.version ?? 'mihomo';
          return;
        }
      } catch {
        // Retry until ready
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`等待内核控制器超时（127.0.0.1:${this.store.getSettings().controllerPort}）`);
  }

  private async stopProcessOnly(): Promise<void> {
    this.shouldKeepSockets = false;
    this.closeSockets();
    const child = this.proc;
    this.proc = null;
    this.startedAt = null;
    this.version = null;
    if (!child || child.exitCode !== null) return;

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      child.once('exit', finish);
      child.kill('SIGTERM');
      setTimeout(() => {
        if (!done && child.exitCode === null) {
          child.kill('SIGKILL');
        }
        finish();
      }, 2500);
    });
  }

  public async stop(): Promise<CoreStatus> {
    await this.stopProcessOnly();
    if (this.enabledProxyByApp) {
      try {
        await disableSystemProxy();
      } catch {
        // Ignore on shutdown
      }
      this.enabledProxyByApp = false;
    }
    await this.emitStatus();
    return this.getStatus();
  }

  public async restart(): Promise<CoreStatus> {
    const hadProxy = this.enabledProxyByApp || this.store.getSettings().systemProxyEnabled;
    await this.stopProcessOnly();
    if (hadProxy) {
      this.store.updateSettings({ systemProxyEnabled: true });
    }
    return this.start();
  }

  public async shutdown(): Promise<void> {
    await this.stopProcessOnly();
    if (this.enabledProxyByApp) {
      try {
        await disableSystemProxy();
      } catch {
        // Best effort
      }
      this.enabledProxyByApp = false;
    }
  }

  public async setSystemProxy(enabled: boolean): Promise<CoreStatus> {
    const settings = this.store.getSettings();
    if (enabled) {
      await enableSystemProxy(settings.mixedPort);
      this.enabledProxyByApp = true;
    } else {
      await disableSystemProxy();
      this.enabledProxyByApp = false;
    }
    this.store.updateSettings({ systemProxyEnabled: enabled });
    await this.emitStatus();
    return this.getStatus();
  }

  public async setTunEnabled(enabled: boolean): Promise<CoreStatus> {
    const isAdmin = await this.getIsAdmin();
    if (enabled && !isAdmin) {
      throw new Error('ADMIN_REQUIRED');
    }
    this.store.updateSettings({ tunEnabled: enabled });
    this.error = null;
    if (this.proc && this.proc.exitCode === null) {
      await this.restart();
      return this.getStatus();
    }
    await this.emitStatus();
    return this.getStatus();
  }

  public async setMode(mode: ProxyMode): Promise<CoreStatus> {
    this.store.updateSettings({ mode });
    if (this.proc && this.proc.exitCode === null) {
      await this.apiRequest('/configs', {
        method: 'PATCH',
        body: JSON.stringify({ mode }),
      });
    }
    await this.emitStatus();
    return this.getStatus();
  }

  private async apiRequest<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
    if (!this.proc || this.proc.exitCode !== null) {
      throw new Error('内核未运行');
    }
    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      ...init,
      headers: {
        ...this.authHeaders,
        ...(init.headers ?? {}),
      },
      signal: init.signal ?? AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `内核 API 错误：HTTP ${res.status}`);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }

  public async getProxies(): Promise<ProxiesResponse> {
    return this.apiRequest<ProxiesResponse>('/proxies');
  }

  public async selectProxy(groupName: string, proxyName: string): Promise<void> {
    await this.apiRequest(`/proxies/${encodeURIComponent(groupName)}`, {
      method: 'PUT',
      body: JSON.stringify({ name: proxyName }),
    });
  }

  public async testProxyDelay(proxyName: string, url?: string, timeout = 5000): Promise<number> {
    const targetUrl = url || this.store.getSettings().testUrl;
    const qs = new URLSearchParams({ url: targetUrl, timeout: String(timeout) });
    const data = await this.apiRequest<{ delay?: number }>(
      `/proxies/${encodeURIComponent(proxyName)}/delay?${qs.toString()}`,
      { signal: AbortSignal.timeout(timeout + 2000) }
    );
    return typeof data.delay === 'number' ? data.delay : -1;
  }

  public async reloadConfig(): Promise<void> {
    if (!this.proc || this.proc.exitCode !== null) return;
    const isAdmin = await this.getIsAdmin();
    const runtimeYaml = this.store.buildRuntimeConfig(isAdmin);
    await this.apiRequest('/configs?force=true', {
      method: 'PUT',
      body: JSON.stringify({ path: runtimeYaml }),
    });
  }

  public async closeAllConnections(): Promise<void> {
    await this.apiRequest('/connections', { method: 'DELETE' });
  }

  public async closeConnection(id: string): Promise<void> {
    await this.apiRequest(`/connections/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  private buildWsUrl(pathname: string, params: Record<string, string> = {}): string {
    const settings = this.store.getSettings();
    const qs = new URLSearchParams(params);
    if (settings.secret) qs.set('token', settings.secret);
    const query = qs.toString();
    return `${this.wsBaseUrl}${pathname}${query ? `?${query}` : ''}`;
  }

  private connectSockets(): void {
    this.closeSockets();
    if (!this.shouldKeepSockets) return;

    const settings = this.store.getSettings();

    // Traffic stream
    try {
      const ws = new WebSocket(this.buildWsUrl('/traffic'));
      this.trafficWs = ws;
      ws.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString('utf8')) as { up?: number; down?: number };
          this.emit('traffic', {
            up: parsed.up ?? 0,
            down: parsed.down ?? 0,
            time: Date.now(),
          } satisfies TrafficPoint);
        } catch {
          // ignore malformed packet
        }
      });
      ws.on('close', () => this.scheduleReconnect());
      ws.on('error', () => {
        // handled on close
      });
    } catch {
      this.scheduleReconnect();
    }

    // Logs stream
    try {
      const ws = new WebSocket(
        this.buildWsUrl('/logs', {
          level: settings.logLevel === 'silent' ? 'info' : settings.logLevel,
        })
      );
      this.logsWs = ws;
      ws.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString('utf8')) as { type?: string; payload?: string };
          if (!parsed.payload) return;
          this.emit('log', {
            type: parsed.type ?? 'info',
            payload: parsed.payload,
            time: Date.now(),
          } satisfies LogEntry);
        } catch {
          // ignore
        }
      });
      ws.on('error', () => {
        // ignore
      });
    } catch {
      // ignore
    }

    // Connections stream
    try {
      const ws = new WebSocket(this.buildWsUrl('/connections'));
      this.connectionsWs = ws;
      ws.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString('utf8')) as Partial<ConnectionsSnapshot>;
          this.emit('connections', {
            downloadTotal: parsed.downloadTotal ?? 0,
            uploadTotal: parsed.uploadTotal ?? 0,
            connections: Array.isArray(parsed.connections) ? parsed.connections : [],
          } satisfies ConnectionsSnapshot);
        } catch {
          // ignore
        }
      });
      ws.on('error', () => {
        // ignore
      });
    } catch {
      // ignore
    }
  }

  private scheduleReconnect(): void {
    if (!this.shouldKeepSockets || this.wsReconnectTimer) return;
    this.wsReconnectTimer = setTimeout(() => {
      this.wsReconnectTimer = null;
      if (this.shouldKeepSockets && this.proc && this.proc.exitCode === null) {
        this.connectSockets();
      }
    }, 2500);
  }

  private closeSockets(): void {
    if (this.wsReconnectTimer) {
      clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    for (const ws of [this.trafficWs, this.logsWs, this.connectionsWs]) {
      if (ws) {
        try {
          ws.removeAllListeners();
          ws.close();
        } catch {
          // ignore
        }
      }
    }
    this.trafficWs = null;
    this.logsWs = null;
    this.connectionsWs = null;
  }
}
