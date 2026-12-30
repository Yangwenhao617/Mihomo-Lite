import React, { useMemo, useState } from 'react';
import { Gauge, Loader2, RefreshCw, Search } from 'lucide-react';
import type { ProxyNode } from '../types';
import { getDelayClass, getDelayLabel, getLastDelay } from '../utils/format';

interface ProxiesViewProps {
  running: boolean;
  proxies: Record<string, ProxyNode>;
  onRefresh: () => Promise<void>;
  onSelectProxy: (groupName: string, proxyName: string) => Promise<void>;
  onTestDelay: (proxyName: string) => Promise<number>;
}

const GROUP_TYPES = new Set(['Selector', 'URLTest', 'Fallback', 'LoadBalance']);

export const ProxiesView: React.FC<ProxiesViewProps> = ({
  running,
  proxies,
  onRefresh,
  onSelectProxy,
  onTestDelay,
}) => {
  const groups = useMemo(() => {
    return Object.values(proxies).filter(
      (p) => GROUP_TYPES.has(p.type) && Array.isArray(p.all) && p.all.length > 0
    );
  }, [proxies]);

  const [selectedGroupName, setSelectedGroupName] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [testingMap, setTestingMap] = useState<Record<string, boolean>>({});
  const [testingAll, setTestingAll] = useState(false);

  const activeGroup = useMemo(() => {
    return groups.find((g) => g.name === selectedGroupName) ?? groups[0] ?? null;
  }, [groups, selectedGroupName]);

  const nodes = useMemo(() => {
    if (!activeGroup?.all) return [];
    const q = keyword.trim().toLowerCase();
    return activeGroup.all
      .filter((name) => !q || name.toLowerCase().includes(q))
      .map((name) => ({
        name,
        node: proxies[name],
      }));
  }, [activeGroup, keyword, proxies]);

  if (!running) {
    return (
      <div className="view-container">
        <div className="card empty-state">请先在「首页」启动内核后再查看和切换节点。</div>
      </div>
    );
  }

  const handleTestOne = async (name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (testingMap[name]) return;
    setTestingMap((prev) => ({ ...prev, [name]: true }));
    try {
      await onTestDelay(name);
    } finally {
      setTestingMap((prev) => ({ ...prev, [name]: false }));
    }
  };

  const handleTestAll = async () => {
    if (!activeGroup?.all?.length || testingAll) return;
    setTestingAll(true);
    try {
      const list = activeGroup.all;
      const chunkSize = 6;
      for (let i = 0; i < list.length; i += chunkSize) {
        const chunk = list.slice(i, i + chunkSize);
        await Promise.allSettled(chunk.map((name) => onTestDelay(name)));
      }
    } finally {
      setTestingAll(false);
    }
  };

  return (
    <div className="view-container">
      <div className="card toolbar">
        <div className="toolbar-group" style={{ flexWrap: 'wrap' }}>
          {groups.map((g) => (
            <button
              key={g.name}
              type="button"
              className={`btn btn-sm ${activeGroup?.name === g.name ? 'btn-primary' : ''}`}
              onClick={() => setSelectedGroupName(g.name)}
            >
              {g.name}
            </button>
          ))}
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRefresh()}
            title="刷新节点列表"
          >
            <RefreshCw size={13} /> 刷新
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!activeGroup?.all?.length || testingAll}
            onClick={() => void handleTestAll()}
          >
            {testingAll ? <Loader2 size={13} className="spin" /> : <Gauge size={13} />}
            全部测速
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="input-control"
            style={{ width: '100%', paddingLeft: 32 }}
            placeholder="搜索节点名称…"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>
        {activeGroup && (
          <span className="section-label">
            类型：{activeGroup.type} · 当前：{activeGroup.now ?? '--'}
          </span>
        )}
      </div>

      {nodes.length === 0 ? (
        <div className="card empty-state">未找到匹配的节点</div>
      ) : (
        <div className="proxy-grid">
          {nodes.map(({ name, node }) => {
            const isSelected = activeGroup?.now === name;
            const delay = getLastDelay(node?.history);
            const canSelect = activeGroup?.type === 'Selector';
            return (
              <div
                key={name}
                className={`proxy-card ${isSelected ? 'selected' : ''}`}
                role={canSelect ? 'button' : undefined}
                tabIndex={canSelect ? 0 : undefined}
                onClick={() => {
                  if (canSelect && activeGroup) {
                    void onSelectProxy(activeGroup.name, name);
                  }
                }}
                onKeyDown={(e) => {
                  if (canSelect && activeGroup && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    void onSelectProxy(activeGroup.name, name);
                  }
                }}
              >
                <div className="proxy-name" title={name}>
                  {name}
                </div>
                <div className="proxy-meta">
                  <span>{node?.type ?? 'Proxy'}</span>
                  <button
                    type="button"
                    className={`delay-badge ${getDelayClass(delay)}`}
                    style={{ border: 'none', cursor: 'pointer' }}
                    onClick={(e) => void handleTestOne(name, e)}
                    title="点击单独测速"
                  >
                    {testingMap[name] ? '测速中…' : getDelayLabel(delay)}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
