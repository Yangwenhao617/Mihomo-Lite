import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, FileCode2, Globe, Home, Moon, Settings, Sun } from 'lucide-react';
import { LogsView } from './components/LogsView';
import { OverviewView } from './components/OverviewView';
import { ProfilesView } from './components/ProfilesView';
import { ProxiesView } from './components/ProxiesView';
import { SettingsView } from './components/SettingsView';
import type {
  AppSettings,
  ConnectionsSnapshot,
  CoreStatus,
  LogEntry,
  NavTab,
  ProfileItem,
  ProxyMode,
  ProxyNode,
  ThemePreference,
  TrafficPoint,
} from './types';

const MAX_TRAFFIC_POINTS = 40;
const MAX_LOGS = 300;

function applyThemeMeta(theme: ThemePreference): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) return;
  if (theme === 'system') {
    meta.content = 'light dark';
    try {
      localStorage.removeItem('color-scheme');
    } catch {
      // ignore
    }
  } else {
    meta.content = theme;
    try {
      localStorage.setItem('color-scheme', theme);
    } catch {
      // ignore
    }
  }
}

export default function App() {
  const [tab, setTab] = useState<NavTab>('overview');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [status, setStatus] = useState<CoreStatus | null>(null);
  const [proxies, setProxies] = useState<Record<string, ProxyNode>>({});
  const [traffic, setTraffic] = useState<TrafficPoint[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logsPaused, setLogsPaused] = useState(false);
  const [connections, setConnections] = useState<ConnectionsSnapshot>({
    downloadTotal: 0,
    uploadTotal: 0,
    connections: [],
  });
  const [toast, setToast] = useState<string | null>(null);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  const logsPausedRef = useRef(false);
  logsPausedRef.current = logsPaused;

  const toastTimer = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const refreshProxies = useCallback(async () => {
    try {
      const data = await window.api.getProxies();
      setProxies(data.proxies ?? {});
    } catch {
      // Core may not be ready yet
    }
  }, []);

  // Track OS scheme changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Initial load & subscriptions
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [cfg, coreStatus] = await Promise.all([
        window.api.getConfig(),
        window.api.getStatus(),
      ]);
      if (!mounted) return;
      setSettings(cfg.settings);
      setProfiles(cfg.profiles);
      setStatus(coreStatus);
      applyThemeMeta(cfg.settings.theme);
      if (coreStatus.running) {
        void refreshProxies();
      }
    })();

    const offStatus = window.api.onStatus((nextStatus) => {
      setStatus(nextStatus);
      if (nextStatus.running) {
        void refreshProxies();
      } else {
        setProxies({});
        setTraffic([]);
        setConnections({ downloadTotal: 0, uploadTotal: 0, connections: [] });
      }
    });

    const offTraffic = window.api.onTraffic((pt) => {
      setTraffic((prev) => [...prev.slice(-(MAX_TRAFFIC_POINTS - 1)), pt]);
    });

    const offLog = window.api.onLog((entry) => {
      if (logsPausedRef.current) return;
      setLogs((prev) => [...prev.slice(-(MAX_LOGS - 1)), entry]);
    });

    const offConn = window.api.onConnections((snap) => {
      setConnections(snap);
    });

    return () => {
      mounted = false;
      offStatus();
      offTraffic();
      offLog();
      offConn();
    };
  }, [refreshProxies]);

  const handleUpdateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      try {
        const next = await window.api.updateSettings(partial);
        setSettings(next);
        if (partial.theme !== undefined) {
          applyThemeMeta(next.theme);
        }
        const nextStatus = await window.api.getStatus();
        setStatus(nextStatus);
        showToast('设置已保存');
      } catch (err) {
        showToast(err instanceof Error ? err.message : '保存设置失败');
      }
    },
    [showToast]
  );

  // Two-state quick theme toggle (per Modern Web Guidance):
  // toggles between system default and explicit opposite of currently rendered scheme
  const renderedDark =
    settings?.theme === 'dark' ? true : settings?.theme === 'light' ? false : systemDark;

  const handleQuickThemeToggle = () => {
    const target: 'light' | 'dark' = renderedDark ? 'light' : 'dark';
    const nextPref: ThemePreference =
      (target === 'dark') === systemDark ? 'system' : target;
    void handleUpdateSettings({ theme: nextPref });
  };

  const handleToggleCore = async () => {
    if (!status) return;
    try {
      if (status.running) {
        await window.api.stopCore();
        showToast('内核已停止');
      } else {
        await window.api.startCore();
        await refreshProxies();
        showToast('内核已启动');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleToggleSystemProxy = async (enabled: boolean) => {
    try {
      await window.api.setSystemProxy(enabled);
      showToast(enabled ? '系统代理已开启' : '系统代理已关闭');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换系统代理失败');
    }
  };

  const handleToggleTun = async (enabled: boolean) => {
    try {
      const next = await window.api.setTunEnabled(enabled);
      setStatus(next);
      if (enabled && next.tunEnabled) {
        showToast('TUN 模式已开启');
      } else if (!enabled && !next.tunEnabled) {
        showToast('TUN 模式已关闭');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换 TUN 模式失败');
    }
  };

  const handleRelaunchAdmin = async () => {
    const ok = await window.api.relaunchAsAdmin();
    if (!ok) {
      showToast('未能以管理员身份重启');
    }
  };

  const handleChangeMode = async (mode: ProxyMode) => {
    try {
      await window.api.setMode(mode);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换模式失败');
    }
  };

  const handleSelectProxy = async (groupName: string, proxyName: string) => {
    try {
      await window.api.selectProxy(groupName, proxyName);
      await refreshProxies();
      showToast(`已切换至 ${proxyName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换节点失败');
    }
  };

  const handleTestDelay = async (proxyName: string): Promise<number> => {
    try {
      const delay = await window.api.testProxyDelay(proxyName);
      await refreshProxies();
      return delay;
    } catch {
      return -1;
    }
  };

  const handlePickCore = async () => {
    const selected = await window.api.selectCoreFile();
    if (!selected) return;
    await handleUpdateSettings({ corePath: selected });
  };

  const handleAddRemote = async (name: string, url: string) => {
    try {
      const item = await window.api.addRemoteProfile(name, url);
      setProfiles((prev) => [item, ...prev]);
      showToast('订阅已添加');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '添加订阅失败');
    }
  };

  const handleUpdateRemote = async (id: string) => {
    try {
      const updated = await window.api.updateRemoteProfile(id);
      setProfiles((prev) => prev.map((p) => (p.id === id ? updated : p)));
      if (status?.running && settings?.activeProfileId === id) {
        await refreshProxies();
      }
      showToast('订阅已更新');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '更新订阅失败');
    }
  };

  const handleImportLocal = async () => {
    try {
      const file = await window.api.importYamlFile();
      if (!file) return;
      const item = await window.api.createLocalProfile(file.name, file.content);
      setProfiles((prev) => [item, ...prev]);
      showToast('配置已导入');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败');
    }
  };

  const handleActivateProfile = async (id: string) => {
    try {
      await window.api.activateProfile(id);
      setSettings((prev) => (prev ? { ...prev, activeProfileId: id } : prev));
      if (status?.running) await refreshProxies();
      showToast('已切换配置');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换配置失败');
    }
  };

  const handleDeleteProfile = async (id: string) => {
    try {
      const list = await window.api.deleteProfile(id);
      setProfiles(list);
      const cfg = await window.api.getConfig();
      setSettings(cfg.settings);
      showToast('配置已删除');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleSaveProfileContent = async (id: string, content: string, name?: string) => {
    try {
      const saved = await window.api.saveProfileContent(id, content, name);
      setProfiles((prev) => prev.map((p) => (p.id === id ? saved : p)));
      if (status?.running && settings?.activeProfileId === id) {
        await refreshProxies();
      }
      showToast('配置已保存并应用');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败');
    }
  };

  if (!settings || !status) {
    return (
      <div className="app-shell">
        <div className="empty-state" style={{ margin: 'auto' }}>
          正在加载 Mihomo Lite…
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className={`status-dot ${status.running ? 'running' : ''}`} />
          <span>Mihomo Lite</span>
        </div>

        <nav className="nav-pills" aria-label="主导航">
          {(
            [
              ['overview', '首页', Home],
              ['proxies', '节点', Globe],
              ['profiles', '配置', FileCode2],
              ['logs', '日志', Activity],
              ['settings', '设置', Settings],
            ] as Array<[NavTab, string, React.FC<{ size?: number }>]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className={`nav-pill ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={handleQuickThemeToggle}
            title={renderedDark ? '切换为浅色主题' : '切换为深色主题'}
            aria-label={renderedDark ? '切换为浅色主题' : '切换为深色主题'}
          >
            {renderedDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      <main className="main-content">
        {tab === 'overview' && (
          <OverviewView
            status={status}
            proxies={proxies}
            traffic={traffic}
            onToggleCore={handleToggleCore}
            onToggleSystemProxy={handleToggleSystemProxy}
            onToggleTun={handleToggleTun}
            onChangeMode={handleChangeMode}
            onSelectProxy={handleSelectProxy}
            onTestDelay={handleTestDelay}
            onPickCore={handlePickCore}
          />
        )}

        {tab === 'proxies' && (
          <ProxiesView
            running={status.running}
            proxies={proxies}
            onRefresh={refreshProxies}
            onSelectProxy={handleSelectProxy}
            onTestDelay={handleTestDelay}
          />
        )}

        {tab === 'profiles' && (
          <ProfilesView
            profiles={profiles}
            activeProfileId={settings.activeProfileId}
            onActivate={handleActivateProfile}
            onAddRemote={handleAddRemote}
            onUpdateRemote={handleUpdateRemote}
            onImportLocal={handleImportLocal}
            onDelete={handleDeleteProfile}
            onGetContent={(id) => window.api.getProfileContent(id)}
            onSaveContent={handleSaveProfileContent}
          />
        )}

        {tab === 'logs' && (
          <LogsView
            running={status.running}
            logs={logs}
            paused={logsPaused}
            onTogglePause={() => setLogsPaused((p) => !p)}
            onClearLogs={() => setLogs([])}
            connections={connections}
            onCloseAllConnections={async () => {
              await window.api.closeAllConnections();
              showToast('已断开全部连接');
            }}
            onCloseConnection={(id) => window.api.closeConnection(id)}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            status={status}
            onUpdate={handleUpdateSettings}
            onToggleTun={handleToggleTun}
            onRelaunchAdmin={handleRelaunchAdmin}
            onPickCore={handlePickCore}
            onOpenDataFolder={() => window.api.openDataFolder()}
          />
        )}
      </main>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
