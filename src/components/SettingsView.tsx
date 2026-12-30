import React, { useState } from 'react';
import { FolderOpen, Save, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { AppSettings, CoreStatus, LogLevel, ThemePreference, TunStack } from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  status: CoreStatus;
  onUpdate: (partial: Partial<AppSettings>) => Promise<void>;
  onToggleTun: (enabled: boolean) => Promise<void>;
  onRelaunchAdmin: () => Promise<void>;
  onPickCore: () => Promise<void>;
  onOpenDataFolder: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  status,
  onUpdate,
  onToggleTun,
  onRelaunchAdmin,
  onPickCore,
  onOpenDataFolder,
}) => {
  const [mixedPort, setMixedPort] = useState(String(settings.mixedPort));
  const [controllerPort, setControllerPort] = useState(String(settings.controllerPort));
  const [secret, setSecret] = useState(settings.secret);
  const [testUrl, setTestUrl] = useState(settings.testUrl);
  const [saving, setSaving] = useState(false);

  const handleSaveNetwork = async () => {
    const mp = Number.parseInt(mixedPort, 10);
    const cp = Number.parseInt(controllerPort, 10);
    if (!Number.isInteger(mp) || mp < 1 || mp > 65535) return;
    if (!Number.isInteger(cp) || cp < 1 || cp > 65535) return;
    setSaving(true);
    try {
      await onUpdate({
        mixedPort: mp,
        controllerPort: cp,
        secret: secret.trim(),
        testUrl: testUrl.trim() || 'https://www.gstatic.com/generate_204',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="view-container">
      {/* Appearance */}
      <section className="card settings-group">
        <span className="section-label">外观与行为</span>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">主题模式</span>
            <span className="setting-desc">默认跟随系统配色，可随时手动固定浅色或深色</span>
          </div>
          <div className="segmented" role="group" aria-label="主题模式">
            {(
              [
                ['system', '跟随系统'],
                ['light', '浅色'],
                ['dark', '深色'],
              ] as Array<[ThemePreference, string]>
            ).map(([theme, label]) => (
              <button
                key={theme}
                type="button"
                className={settings.theme === theme ? 'active' : ''}
                onClick={() => void onUpdate({ theme })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">启动应用时自动启动内核</span>
            <span className="setting-desc">打开桌面端后自动拉起 mihomo 进程</span>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="switch-input"
            checked={settings.autoStartCore}
            onChange={(e) => void onUpdate({ autoStartCore: e.target.checked })}
          />
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">关闭窗口时最小化到托盘</span>
            <span className="setting-desc">可在系统托盘菜单中快速切换代理或彻底退出</span>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="switch-input"
            checked={settings.minimizeToTray}
            onChange={(e) => void onUpdate({ minimizeToTray: e.target.checked })}
          />
        </div>
      </section>

      {/* TUN Mode */}
      <section className="card settings-group">
        <span className="section-label">TUN 虚拟网卡模式</span>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {status.isAdmin ? (
                <ShieldCheck size={15} style={{ color: 'var(--accent)' }} />
              ) : (
                <ShieldAlert size={15} style={{ color: 'var(--warn)' }} />
              )}
              {status.isAdmin ? '当前已具备管理员权限' : '当前为普通用户权限'}
            </span>
            <span className="setting-desc">
              {status.isAdmin
                ? '可直接创建 Wintun 虚拟网卡并接管全局 TCP/UDP 流量'
                : 'Windows 下创建虚拟网卡需要管理员权限，开启 TUN 时可一键提权重启'}
            </span>
          </div>
          {!status.isAdmin && (
            <button type="button" className="btn btn-sm" onClick={() => void onRelaunchAdmin()}>
              以管理员重启
            </button>
          )}
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">启用 TUN 模式</span>
            <span className="setting-desc">自动开启 DNS 劫持（fake-ip）与默认路由接管</span>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="switch-input"
            checked={status.tunEnabled}
            onChange={(e) => void onToggleTun(e.target.checked)}
          />
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">协议栈（stack）</span>
            <span className="setting-desc">mixed 兼顾性能与兼容性，gvisor 隔离性更强</span>
          </div>
          <select
            className="select-control"
            style={{ flex: '0 0 140px' }}
            value={settings.tunStack}
            onChange={(e) => void onUpdate({ tunStack: e.target.value as TunStack })}
          >
            <option value="mixed">mixed</option>
            <option value="system">system</option>
            <option value="gvisor">gvisor</option>
          </select>
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">严格路由（strict-route）</span>
            <span className="setting-desc">防止 DNS 泄漏，开启后若部分局域网访问异常可关闭</span>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="switch-input"
            checked={settings.tunStrictRoute}
            onChange={(e) => void onUpdate({ tunStrictRoute: e.target.checked })}
          />
        </div>
      </section>

      {/* Core & Network */}
      <section className="card settings-group">
        <span className="section-label">内核与端口</span>

        <div className="setting-row">
          <div className="setting-meta" style={{ flex: 1 }}>
            <span className="setting-title">mihomo 内核路径</span>
            <span className="setting-desc selectable" style={{ fontFamily: 'var(--font-mono)' }}>
              {settings.corePath}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void onPickCore()}>
            <FolderOpen size={13} /> 浏览
          </button>
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">允许局域网连接</span>
            <span className="setting-desc">修改后若内核运行中会自动重启生效</span>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="switch-input"
            checked={settings.allowLan}
            onChange={(e) => void onUpdate({ allowLan: e.target.checked })}
          />
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">日志级别</span>
          </div>
          <select
            className="select-control"
            style={{ flex: '0 0 140px' }}
            value={settings.logLevel}
            onChange={(e) => void onUpdate({ logLevel: e.target.value as LogLevel })}
          >
            <option value="debug">debug</option>
            <option value="info">info</option>
            <option value="warning">warning</option>
            <option value="error">error</option>
            <option value="silent">silent</option>
          </select>
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">混合代理端口（mixed-port）</span>
          </div>
          <input
            className="input-control"
            style={{ width: 120, fontFamily: 'var(--font-mono)' }}
            type="number"
            min={1}
            max={65535}
            value={mixedPort}
            onChange={(e) => setMixedPort(e.target.value)}
          />
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">控制 API 端口</span>
          </div>
          <input
            className="input-control"
            style={{ width: 120, fontFamily: 'var(--font-mono)' }}
            type="number"
            min={1}
            max={65535}
            value={controllerPort}
            onChange={(e) => setControllerPort(e.target.value)}
          />
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">控制器密钥（Secret）</span>
          </div>
          <input
            className="input-control"
            style={{ width: 220, fontFamily: 'var(--font-mono)' }}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
        </div>

        <div className="setting-row">
          <div className="setting-meta">
            <span className="setting-title">测速地址</span>
          </div>
          <input
            className="input-control"
            style={{ width: 260, fontFamily: 'var(--font-mono)', fontSize: 12 }}
            value={testUrl}
            onChange={(e) => setTestUrl(e.target.value)}
          />
        </div>

        <div className="toolbar">
          <button type="button" className="btn btn-sm" onClick={() => void onOpenDataFolder()}>
            <FolderOpen size={13} /> 打开数据目录
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={saving}
            onClick={() => void handleSaveNetwork()}
          >
            <Save size={13} /> 保存网络设置
          </button>
        </div>
      </section>
    </div>
  );
};
