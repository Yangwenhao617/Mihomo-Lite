import React, { useState } from 'react';
import { Check, Edit3, FileUp, Link2, RefreshCw, Save, Trash2, X } from 'lucide-react';
import type { ProfileItem } from '../types';
import { formatBytes, formatDateTime } from '../utils/format';

interface ProfilesViewProps {
  profiles: ProfileItem[];
  activeProfileId: string | null;
  onActivate: (id: string) => Promise<void>;
  onAddRemote: (name: string, url: string) => Promise<void>;
  onUpdateRemote: (id: string) => Promise<void>;
  onImportLocal: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onGetContent: (id: string) => Promise<string>;
  onSaveContent: (id: string, content: string, name?: string) => Promise<void>;
}

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  profiles,
  activeProfileId,
  onActivate,
  onAddRemote,
  onUpdateRemote,
  onImportLocal,
  onDelete,
  onGetContent,
  onSaveContent,
}) => {
  const [subName, setSubName] = useState('');
  const [subUrl, setSubUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [editingProfile, setEditingProfile] = useState<ProfileItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editContent, setEditContent] = useState('');

  const handleAddSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subUrl.trim() || busy) return;
    setBusy(true);
    try {
      await onAddRemote(subName.trim(), subUrl.trim());
      setSubName('');
      setSubUrl('');
    } finally {
      setBusy(false);
    }
  };

  const handleEdit = async (profile: ProfileItem) => {
    const content = await onGetContent(profile.id);
    setEditingProfile(profile);
    setEditName(profile.name);
    setEditContent(content);
  };

  const handleSaveEdit = async () => {
    if (!editingProfile || busy) return;
    setBusy(true);
    try {
      await onSaveContent(editingProfile.id, editContent, editName);
      setEditingProfile(null);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateRemote = async (id: string) => {
    if (updatingId) return;
    setUpdatingId(id);
    try {
      await onUpdateRemote(id);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="view-container">
      {/* Add subscription / import local */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="toolbar">
          <span className="section-label">添加订阅或导入配置</span>
          <button type="button" className="btn btn-sm" onClick={() => void onImportLocal()}>
            <FileUp size={13} /> 导入本地 YAML
          </button>
        </div>

        <form className="inline-form" onSubmit={(e) => void handleAddSub(e)}>
          <input
            className="input-control"
            style={{ flex: '0 1 160px' }}
            placeholder="名称（可选）"
            value={subName}
            onChange={(e) => setSubName(e.target.value)}
          />
          <input
            className="input-control"
            style={{ flex: '1 1 260px' }}
            placeholder="订阅 URL（https://...）"
            value={subUrl}
            onChange={(e) => setSubUrl(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={!subUrl.trim() || busy}>
            <Link2 size={14} /> 添加订阅
          </button>
        </form>
      </section>

      {/* Editor drawer/card when editing */}
      {editingProfile && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="toolbar">
            <input
              className="input-control"
              style={{ flex: '0 1 240px', fontWeight: 500 }}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              aria-label="配置名称"
            />
            <div className="toolbar-group">
              <button type="button" className="btn btn-sm" onClick={() => setEditingProfile(null)}>
                <X size={13} /> 取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void handleSaveEdit()}
              >
                <Save size={13} /> 保存并应用
              </button>
            </div>
          </div>
          <textarea
            className="textarea-control"
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            spellCheck={false}
          />
        </section>
      )}

      {/* Profile list */}
      <div className="profile-list">
        {profiles.map((p) => {
          const isActive = p.id === activeProfileId;
          return (
            <div key={p.id} className={`profile-item ${isActive ? 'active' : ''}`}>
              <div className="profile-info">
                <div className="profile-title">
                  <span>{p.name}</span>
                  <span className={`tag ${isActive ? 'accent' : ''}`}>
                    {isActive ? '使用中' : p.type === 'remote' ? '订阅' : '本地'}
                  </span>
                </div>
                <div className="profile-sub">
                  {formatDateTime(p.updatedAt)} · {formatBytes(p.bytes)}
                  {p.url ? ` · ${p.url}` : ''}
                </div>
              </div>

              <div className="toolbar-group">
                {!isActive && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void onActivate(p.id)}
                  >
                    <Check size={13} /> 使用
                  </button>
                )}
                {p.type === 'remote' && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={updatingId === p.id}
                    onClick={() => void handleUpdateRemote(p.id)}
                    title="更新订阅"
                  >
                    <RefreshCw size={13} className={updatingId === p.id ? 'spin' : ''} />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleEdit(p)}
                  title="编辑 YAML"
                >
                  <Edit3 size={13} />
                </button>
                {profiles.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => void onDelete(p.id)}
                    title="删除配置"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
