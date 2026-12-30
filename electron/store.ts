import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import yaml from 'js-yaml';
import type { AppConfig, AppSettings, ProfileItem } from './types';

const DEFAULT_PROFILE_YAML = `# Mihomo Lite 默认示例配置
# 导入本地 YAML 或添加订阅链接后，可在此切换到你的真实节点。
mixed-port: 7897
allow-lan: false
mode: rule
log-level: info
ipv6: false
find-process-mode: strict

proxies:
  - name: "DIRECT"
    type: direct

proxy-groups:
  - name: "PROXY"
    type: select
    proxies:
      - DIRECT

rules:
  - DOMAIN-SUFFIX,localhost,DIRECT
  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve
  - MATCH,PROXY
`;

export function detectDefaultCorePath(): string {
  const resourcesDir = process.resourcesPath || '';
  const candidates =
    process.platform === 'win32'
      ? [
          path.join('d:\\software\\Clash Verge', 'verge-mihomo.exe'),
          path.join('d:\\software\\Clash Verge', 'verge-mihomo-alpha.exe'),
          path.join(resourcesDir, 'verge-mihomo.exe'),
          path.join(resourcesDir, 'mihomo.exe'),
          path.join(process.cwd(), 'core', 'verge-mihomo.exe'),
          path.join(process.cwd(), 'core', 'mihomo.exe'),
        ]
      : [
          '/Applications/Clash Verge.app/Contents/MacOS/verge-mihomo',
          '/opt/homebrew/bin/mihomo',
          '/usr/local/bin/mihomo',
          path.join(resourcesDir, 'verge-mihomo'),
          path.join(resourcesDir, 'mihomo'),
          path.join(process.cwd(), 'core', 'mihomo'),
        ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

export class AppStore {
  public readonly baseDir: string;
  public readonly profilesDir: string;
  public readonly runtimeDir: string;
  public readonly configPath: string;
  private config: AppConfig;

  constructor() {
    this.baseDir = app.getPath('userData');
    this.profilesDir = path.join(this.baseDir, 'profiles');
    this.runtimeDir = path.join(this.baseDir, 'runtime');
    this.configPath = path.join(this.baseDir, 'config.json');
    fs.mkdirSync(this.profilesDir, { recursive: true });
    fs.mkdirSync(this.runtimeDir, { recursive: true });
    this.config = this.load();
    this.ensureDefaultProfile();
  }

  private defaultSettings(): AppSettings {
    return {
      corePath: detectDefaultCorePath(),
      mixedPort: 7897,
      controllerPort: 9097,
      secret: crypto.randomBytes(12).toString('hex'),
      allowLan: false,
      logLevel: 'info',
      mode: 'rule',
      theme: 'system',
      testUrl: 'https://www.gstatic.com/generate_204',
      activeProfileId: null,
      autoStartCore: false,
      systemProxyEnabled: false,
      tunEnabled: false,
      tunStack: 'mixed',
      tunStrictRoute: false,
      minimizeToTray: true,
    };
  }

  private load(): AppConfig {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<AppConfig>;
        return {
          settings: { ...this.defaultSettings(), ...(parsed.settings ?? {}) },
          profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
        };
      }
    } catch {
      // Fallback to default config if corrupted
    }
    return {
      settings: this.defaultSettings(),
      profiles: [],
    };
  }

  private save(): void {
    fs.writeFileSync(this.configPath, JSON.stringify(this.config, null, 2), 'utf8');
  }

  private ensureDefaultProfile(): void {
    if (this.config.profiles.length > 0) {
      const hasActive = this.config.profiles.some(
        (p) => p.id === this.config.settings.activeProfileId
      );
      if (!hasActive) {
        this.config.settings.activeProfileId = this.config.profiles[0].id;
        this.save();
      }
      return;
    }
    const id = 'default';
    const fileName = `${id}.yaml`;
    const fullPath = path.join(this.profilesDir, fileName);
    fs.writeFileSync(fullPath, DEFAULT_PROFILE_YAML, 'utf8');
    const stat = fs.statSync(fullPath);
    const profile: ProfileItem = {
      id,
      name: '默认示例配置',
      type: 'local',
      updatedAt: Date.now(),
      fileName,
      bytes: stat.size,
    };
    this.config.profiles = [profile];
    this.config.settings.activeProfileId = id;
    this.save();
  }

  public getConfig(): AppConfig {
    return this.config;
  }

  public getSettings(): AppSettings {
    return this.config.settings;
  }

  public updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.config.settings = { ...this.config.settings, ...partial };
    this.save();
    return this.config.settings;
  }

  public getProfiles(): ProfileItem[] {
    return this.config.profiles;
  }

  public getProfilePath(id: string): string | null {
    const profile = this.config.profiles.find((p) => p.id === id);
    if (!profile) return null;
    return path.join(this.profilesDir, profile.fileName);
  }

  public getProfileContent(id: string): string {
    const filePath = this.getProfilePath(id);
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error('找不到对应的配置文件');
    }
    return fs.readFileSync(filePath, 'utf8');
  }

  public validateYaml(content: string): Record<string, unknown> {
    const parsed = yaml.load(content);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('YAML 根节点必须是对象映射');
    }
    return parsed as Record<string, unknown>;
  }

  public createLocalProfile(name: string, content: string): ProfileItem {
    this.validateYaml(content);
    const id = `p_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const fileName = `${id}.yaml`;
    const filePath = path.join(this.profilesDir, fileName);
    fs.writeFileSync(filePath, content, 'utf8');
    const stat = fs.statSync(filePath);
    const profile: ProfileItem = {
      id,
      name: name.trim() || '未命名配置',
      type: 'local',
      updatedAt: Date.now(),
      fileName,
      bytes: stat.size,
    };
    this.config.profiles.unshift(profile);
    if (!this.config.settings.activeProfileId) {
      this.config.settings.activeProfileId = id;
    }
    this.save();
    return profile;
  }

  public saveProfileContent(id: string, content: string, name?: string): ProfileItem {
    this.validateYaml(content);
    const profile = this.config.profiles.find((p) => p.id === id);
    if (!profile) throw new Error('配置文件不存在');
    const filePath = path.join(this.profilesDir, profile.fileName);
    fs.writeFileSync(filePath, content, 'utf8');
    const stat = fs.statSync(filePath);
    profile.updatedAt = Date.now();
    profile.bytes = stat.size;
    if (typeof name === 'string' && name.trim()) {
      profile.name = name.trim();
    }
    this.save();
    return profile;
  }

  public async addRemoteProfile(name: string, url: string): Promise<ProfileItem> {
    const parsedUrl = new URL(url.trim());
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('订阅链接仅支持 http:// 或 https://');
    }
    const content = await this.fetchRemoteYaml(parsedUrl.toString());
    this.validateYaml(content);
    const id = `sub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const fileName = `${id}.yaml`;
    const filePath = path.join(this.profilesDir, fileName);
    fs.writeFileSync(filePath, content, 'utf8');
    const stat = fs.statSync(filePath);
    const profile: ProfileItem = {
      id,
      name: name.trim() || parsedUrl.hostname,
      type: 'remote',
      url: parsedUrl.toString(),
      updatedAt: Date.now(),
      fileName,
      bytes: stat.size,
    };
    this.config.profiles.unshift(profile);
    this.save();
    return profile;
  }

  public async updateRemoteProfile(id: string): Promise<ProfileItem> {
    const profile = this.config.profiles.find((p) => p.id === id);
    if (!profile) throw new Error('配置不存在');
    if (profile.type !== 'remote' || !profile.url) {
      throw new Error('该配置不是远程订阅');
    }
    const content = await this.fetchRemoteYaml(profile.url);
    this.validateYaml(content);
    const filePath = path.join(this.profilesDir, profile.fileName);
    fs.writeFileSync(filePath, content, 'utf8');
    const stat = fs.statSync(filePath);
    profile.updatedAt = Date.now();
    profile.bytes = stat.size;
    this.save();
    return profile;
  }

  private async fetchRemoteYaml(url: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'MihomoLite/0.1.0 clash-verge',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`订阅拉取失败：HTTP ${res.status}`);
      }
      const text = await res.text();
      if (!text.trim()) {
        throw new Error('订阅返回内容为空');
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  public deleteProfile(id: string): void {
    const index = this.config.profiles.findIndex((p) => p.id === id);
    if (index === -1) return;
    const [removed] = this.config.profiles.splice(index, 1);
    const filePath = path.join(this.profilesDir, removed.fileName);
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
    }
    if (this.config.settings.activeProfileId === id) {
      this.config.settings.activeProfileId = this.config.profiles[0]?.id ?? null;
    }
    this.save();
    this.ensureDefaultProfile();
  }

  public setActiveProfile(id: string): ProfileItem {
    const profile = this.config.profiles.find((p) => p.id === id);
    if (!profile) throw new Error('配置不存在');
    this.config.settings.activeProfileId = id;
    this.save();
    return profile;
  }

  public buildRuntimeConfig(allowTun = true): string {
    const settings = this.config.settings;
    let baseYaml: Record<string, unknown> = {};
    if (settings.activeProfileId) {
      const profilePath = this.getProfilePath(settings.activeProfileId);
      if (profilePath && fs.existsSync(profilePath)) {
        const raw = fs.readFileSync(profilePath, 'utf8');
        baseYaml = this.validateYaml(raw);
      }
    }

    const runtimeObj: Record<string, unknown> = {
      ...baseYaml,
      'mixed-port': settings.mixedPort,
      'allow-lan': settings.allowLan,
      mode: settings.mode,
      'log-level': settings.logLevel,
      'external-controller': `127.0.0.1:${settings.controllerPort}`,
      secret: settings.secret,
    };

    const existingTun =
      baseYaml.tun && typeof baseYaml.tun === 'object' && !Array.isArray(baseYaml.tun)
        ? (baseYaml.tun as Record<string, unknown>)
        : {};

    if (settings.tunEnabled && allowTun) {
      const existingDns =
        baseYaml.dns && typeof baseYaml.dns === 'object' && !Array.isArray(baseYaml.dns)
          ? (baseYaml.dns as Record<string, unknown>)
          : {};
      if (!existingDns.enable) {
        runtimeObj.dns = {
          'enhanced-mode': 'fake-ip',
          'fake-ip-range': '198.18.0.1/16',
          nameserver: ['223.5.5.5', '119.29.29.29'],
          fallback: ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query'],
          ...existingDns,
          enable: true,
        };
      }
      runtimeObj.tun = {
        ...existingTun,
        enable: true,
        stack: settings.tunStack || 'mixed',
        'dns-hijack': ['any:53', 'tcp://any:53'],
        'auto-route': true,
        'auto-detect-interface': true,
        'strict-route': Boolean(settings.tunStrictRoute),
        device: 'MihomoLite',
      };
    } else {
      runtimeObj.tun = {
        ...existingTun,
        enable: false,
      };
    }

    const outputPath = path.join(this.runtimeDir, 'runtime.yaml');
    const serialized = yaml.dump(runtimeObj, {
      lineWidth: 120,
      noRefs: true,
    });
    fs.writeFileSync(outputPath, serialized, 'utf8');
    return outputPath;
  }

  public syncGeoAssets(corePath: string): void {
    const coreDir = path.dirname(corePath);
    const resourceDir = path.join(coreDir, 'resources');
    const geoFiles = ['Country.mmdb', 'ASN.mmdb', 'geoip.dat', 'geosite.dat'];
    for (const file of geoFiles) {
      const target = path.join(this.runtimeDir, file);
      if (fs.existsSync(target)) continue;
      const srcCandidates = [path.join(resourceDir, file), path.join(coreDir, file)];
      for (const src of srcCandidates) {
        if (fs.existsSync(src)) {
          try {
            fs.copyFileSync(src, target);
            break;
          } catch {
            // Skip silently if unreadable
          }
        }
      }
    }
  }
}
