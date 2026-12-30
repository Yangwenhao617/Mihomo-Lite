import React, { useMemo, useState } from 'react';
import { Pause, Play, Trash2, X } from 'lucide-react';
import type { ConnectionsSnapshot, LogEntry } from '../types';
import { formatBytes, formatTime } from '../utils/format';

interface LogsViewProps {
  running: boolean;
  logs: LogEntry[];
  paused: boolean;
  onTogglePause: () => void;
  onClearLogs: () => void;
  connections: ConnectionsSnapshot;
  onCloseAllConnections: () => Promise<void>;
  onCloseConnection: (id: string) => Promise<void>;
}

export const LogsView: React.FC<LogsViewProps> = ({
  running,
  logs,
  paused,
  onTogglePause,
  onClearLogs,
  connections,
  onCloseAllConnections,
  onCloseConnection,
}) => {
  const [subTab, setSubTab] = useState<'logs' | 'connections'>('logs');
  const [keyword, setKeyword] = useState('');

  const filteredLogs = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return logs.filter(
      (entry) =>
        !q || entry.payload.toLowerCase().includes(q) || entry.type.toLowerCase().includes(q)
    );
  }, [logs, keyword]);

  const filteredConnections = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return connections.connections.filter((c) => {
      if (!q) return true;
      const host = c.metadata.host || c.metadata.destinationIP || '';
      const chain = c.chains.join(' ');
      return (
        host.toLowerCase().includes(q) ||
        chain.toLowerCase().includes(q) ||
        c.rule.toLowerCase().includes(q)
      );
    });
  }, [connections.connections, keyword]);

  return (
    <div className="view-container">
      <div className="card toolbar">
        <div className="segmented">
          <button
            type="button"
            className={subTab === 'logs' ? 'active' : ''}
            onClick={() => setSubTab('logs')}
          >
            实时日志 ({logs.length})
          </button>
          <button
            type="button"
            className={subTab === 'connections' ? 'active' : ''}
            onClick={() => setSubTab('connections')}
          >
            活跃连接 ({connections.connections.length})
          </button>
        </div>

        <div className="toolbar-group">
          <input
            className="input-control"
            style={{ width: 190, padding: '5px 10px', fontSize: 12.5 }}
            placeholder="过滤关键词…"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          {subTab === 'logs' ? (
            <>
              <button type="button" className="btn btn-sm" onClick={onTogglePause}>
                {paused ? <Play size={13} /> : <Pause size={13} />}
                {paused ? '继续' : '暂停'}
              </button>
              <button type="button" className="btn btn-sm" onClick={onClearLogs}>
                <Trash2 size={13} /> 清空
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={!running || connections.connections.length === 0}
              onClick={() => void onCloseAllConnections()}
            >
              <X size={13} /> 断开全部
            </button>
          )}
        </div>
      </div>

      {subTab === 'logs' ? (
        <section className="card">
          {filteredLogs.length === 0 ? (
            <div className="empty-state">
              {running ? '等待日志输出…' : '内核未启动，暂无实时日志。'}
            </div>
          ) : (
            <div className="log-list selectable">
              {filteredLogs.map((entry, idx) => (
                <div key={`${entry.time}-${idx}`} className="log-row">
                  <span className="log-time">{formatTime(entry.time)}</span>
                  <span className={`log-level ${entry.type.toLowerCase()}`}>{entry.type}</span>
                  <span>{entry.payload}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="card" style={{ overflowX: 'auto' }}>
          <div className="toolbar" style={{ marginBottom: 10 }}>
            <span className="section-label">
              总下载 {formatBytes(connections.downloadTotal)} · 总上传{' '}
              {formatBytes(connections.uploadTotal)}
            </span>
          </div>
          {filteredConnections.length === 0 ? (
            <div className="empty-state">{running ? '当前没有活跃连接' : '内核未启动'}</div>
          ) : (
            <table className="conn-table selectable">
              <thead>
                <tr>
                  <th>目标地址</th>
                  <th>代理链路</th>
                  <th>规则</th>
                  <th>流量</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredConnections.slice(0, 100).map((c) => (
                  <tr key={c.id}>
                    <td
                      className="conn-host"
                      title={c.metadata.host || c.metadata.destinationIP}
                    >
                      {c.metadata.host || c.metadata.destinationIP}:{c.metadata.destinationPort}
                    </td>
                    <td>{c.chains.slice().reverse().join(' → ')}</td>
                    <td>
                      <span className="tag">{c.rule || 'DIRECT'}</span>
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      ↓{formatBytes(c.download)} ↑{formatBytes(c.upload)}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '2px 6px' }}
                        onClick={() => void onCloseConnection(c.id)}
                        title="断开此连接"
                      >
                        <X size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
};
