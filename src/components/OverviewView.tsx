import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, FolderOpen, Gauge, Loader2, Power } from 'lucide-react';
import type { CoreStatus, ProxyMode, ProxyNode, TrafficPoint } from '../types';
import { formatSpeed, getDelayClass, getDelayLabel, getLastDelay } from '../utils/format';

interface OverviewViewProps {
  status: CoreStatus;
  proxies: Record<string, ProxyNode>;
  traffic: TrafficPoint[];
  onToggleCore: () => Promise<void>;
  onToggleSystemProxy: (enabled: boolean) => Promise<void>;
  onToggleTun: (enabled: boolean) => Promise<void>;
  onChangeMode: (mode: ProxyMode) => Promise<void>;
  onSelectProxy: (groupName: string, proxyName: string) => Promise<void>;
  onTestDelay: (proxyName: string) => Promise<number>;
  onPickCore: () => Promise<void>;
}

const SELECTABLE_TYPES = new Set(['Selector', 'URLTest', 'Fallback', 'LoadBalance']);

function buildPolyline(points: number[], width: number, height: number, maxVal: number): string {
  if (points.length === 0) return '';
  const safeMax = Math.max(maxVal, 1024);
  const step = points.length > 1 ? width / (points.length - 1) : width;
  return points
    .map((val, idx) => {
      const x = idx * step;
      const y = height - Math.min(1, val / safeMax) * (height - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  status,
  proxies,
  traffic,
  onToggleCore,
  onToggleSystemProxy,
  onToggleTun,
  onChangeMode,
  onSelectProxy,
  onTestDelay,
  onPickCore,
}) => {
  const [testing, setTesting] = useState(false);
  const [measuredDelay, setMeasuredDelay] = useState<number | undefined>(undefined);

  const primaryGroup = useMemo(() => {
    const groups = Object.values(proxies).filter(
      (p) => SELECTABLE_TYPES.has(p.type) && Array.isArray(p.all) && p.all.length > 0 && p.name !== 'GLOBAL'
    );
    return groups.find((g) => g.type === 'Selector') ?? groups[0] ?? proxies['GLOBAL'] ?? null;
  }, [proxies]);

  const activeNodeName = primaryGroup?.now ?? primaryGroup?.all?.[0] ?? '';
  const activeNode = activeNodeName ? proxies[activeNodeName] : undefined;
  const shownDelay = measuredDelay ?? getLastDelay(activeNode?.history);

  const latest = traffic[traffic.length - 1] ?? { up: 0, down: 0, time: 0 };
  const maxTraffic = useMemo(() => {
    let m = 1024;
    for (const pt of traffic) {
      if (pt.up > m) m = pt.up;
      if (pt.down > m) m = pt.down;
    }
    return m;
  }, [traffic]);

  const handleTestActive = async () => {
    if (!activeNodeName || testing || !status.running) return;
    setTesting(true);
    try {
      const d = await onTestDelay(activeNodeName);
      setMeasuredDelay(d);
    } catch {
      setMeasuredDelay(-1);
    } finally {
      setTesting(false);
    }
  };

  const handleQuickSelect = async (nextNode: string) => {
    if (!primaryGroup) return;
    setMeasuredDelay(undefined);
    await onSelectProxy(primaryGroup.name, nextNode);
  };

  return (
    <div className="overview-wrap">
      {!status.coreExists && (
        <div className="banner error">
          <span>未找到 mihomo 内核：{status.corePath}</span>
          <button className="btn btn-sm" onClick={() => void onPickCore()}>
            <FolderOpen size={14} /> 选择内核
          </button>
        </div>
      )}

      {status.error && status.coreExists && (
        <div className="banner error">
          <span className="selectable">{status.error}</span>
        </div>
      )}

      {/* Minimalist Core Hero Card */}
      <section className="card hero-card">
        <button
          className={`power-btn ${status.running ? 'running' : ''}`}
          disabled={status.starting || (!status.running && !status.coreExists)}
          onClick={() => void onToggleCore()}
          aria-label={status.running ? '停止代理内核' : '启动代理内核'}
          title={status.running ? '点击停止内核' : '点击启动内核'}
        >
          {status.starting ? (
            <Loader2 size={36} className="spin" />
          ) : (
            <Power size={36} strokeWidth={1.8} />
          )}
        </button>

        <div>
          <h1 className="hero-status-title">
            {status.starting ? '正在启动内核…' : status.running ? '已启动' : '未启动'}
          </h1>
          <p className="hero-status-sub">
            {status.running
              ? `${status.version ?? 'mihomo'} · ${
                  status.tunEnabled && status.systemProxy
                    ? 'TUN + 系统代理'
                    : status.tunEnabled
                      ? 'TUN 虚拟网卡已启用'
                      : status.systemProxy
                        ? '系统代理已开启'
                        : '仅监听本地端口'
                }`
              : '点击上方按钮启动本地代理内核'}
          </p>
        </div>

        <div className="hero-controls">
          <label className="switch-label">
            <input
              type="checkbox"
              role="switch"
              className="switch-input"
              checked={status.systemProxy}
              onChange={(e) => void onToggleSystemProxy(e.target.checked)}
            />
            <span>系统代理</span>
          </label>

          <label
            className="switch-label"
            title={status.isAdmin ? '全局接管 TCP/UDP 流量' : '开启后将提示以管理员身份重启'}
          >
            <input
              type="checkbox"
              role="switch"
              className="switch-input"
              checked={status.tunEnabled}
              onChange={(e) => void onToggleTun(e.target.checked)}
            />
            <span>TUN 模式</span>
          </label>

          <div className="segmented" role="group" aria-label="代理模式">
            {(
              [
                ['rule', '规则'],
                ['global', '全局'],
                ['direct', '直连'],
              ] as Array<[ProxyMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={status.mode === mode ? 'active' : ''}
                onClick={() => void onChangeMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Minimalist Node Selector & Latency Test */}
      <section className="card node-quick-card">
        <div className="node-quick-header">
          <span className="section-label">
            {primaryGroup ? `当前节点 · ${primaryGroup.name}` : '当前节点'}
          </span>
          <span className={`delay-badge ${getDelayClass(shownDelay)}`}>
            {getDelayLabel(shownDelay)}
          </span>
        </div>

        <div className="node-quick-row">
          <select
            className="select-control"
            value={activeNodeName}
            disabled={!status.running || !primaryGroup?.all?.length || primaryGroup.type !== 'Selector'}
            onChange={(e) => void handleQuickSelect(e.target.value)}
            aria-label="选择当前代理节点"
          >
            {!status.running && <option value="">请先启动内核</option>}
            {status.running && !primaryGroup?.all?.length && <option value="">暂无可选节点</option>}
            {status.running &&
              primaryGroup?.all?.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
          </select>

          <button
            className="btn"
            disabled={!status.running || !activeNodeName || testing}
            onClick={() => void handleTestActive()}
          >
            {testing ? <Loader2 size={14} className="spin" /> : <Gauge size={14} />}
            测速
          </button>
        </div>
      </section>

      {/* Compact Live Traffic Sparkline */}
      <section className="card traffic-card">
        <div className="traffic-stats">
          <div className="traffic-metric">
            <ArrowDown size={14} style={{ color: 'var(--accent)' }} />
            <span className="section-label">下载</span>
            <span className="value">{formatSpeed(latest.down)}</span>
          </div>
          <div className="traffic-metric">
            <ArrowUp size={14} style={{ color: 'var(--info)' }} />
            <span className="section-label">上传</span>
            <span className="value">{formatSpeed(latest.up)}</span>
          </div>
        </div>

        <svg className="sparkline-svg" viewBox="0 0 500 54" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1="53" x2="500" y2="53" stroke="var(--border)" strokeWidth="1" />
          <polyline
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={buildPolyline(
              traffic.map((t) => t.down),
              500,
              54,
              maxTraffic
            )}
          />
          <polyline
            fill="none"
            stroke="var(--info)"
            strokeWidth="1.5"
            strokeOpacity="0.8"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={buildPolyline(
              traffic.map((t) => t.up),
              500,
              54,
              maxTraffic
            )}
          />
        </svg>
      </section>
    </div>
  );
};
