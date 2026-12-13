/**
 * 后台参数配置面板（V3-T10）。
 * 展示所有可调参数 + 帮助元数据（label/description/min/max/default），防误调。
 * - 系统级参数：修改后走 PUT /api/admin/config，相关性参数自动触发矩阵重算
 * - 用户级参数（α/刷新频率）：本地覆盖，前端立即生效
 * V3 基础版无鉴权，V4 接入用户分级后按角色控制可见性。
 */
import { useEffect, useState } from 'react';
import { getAdminConfig, type ConfigItem } from '../ai/client';
import { getConfigState, getUserOverride, setUserOverride, subscribeConfig } from '../config/runtimeConfig';
import { useGraphStore } from '../store/graphStore';

export default function AdminConfigPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<ConfigItem[]>(getConfigState().items);
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const setAlpha = useGraphStore((s) => s.setAlpha);

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeConfig(() => setItems(getConfigState().items));
    getAdminConfig().then((r) => setItems(r.items)).catch(() => setItems(getConfigState().items));
    return unsub;
  }, [open]);

  if (!open) return null;

  const effective = (item: ConfigItem): string =>
    getUserOverride(item.key) ?? editing[item.key] ?? item.value;

  const saveUserLevel = (item: ConfigItem) => {
    const val = editing[item.key] ?? item.value;
    setUserOverride(item.key, val);
    if (item.key === 'alpha') setAlpha(Number(val));
    setMsg(`已保存「${item.label}」的用户级覆盖（不影响系统默认）`);
  };

  const resetUserLevel = (item: ConfigItem) => {
    try {
      const raw = localStorage.getItem('market-link:user-config');
      if (raw) {
        const map = JSON.parse(raw) as Record<string, string>;
        delete map[item.key];
        localStorage.setItem('market-link:user-config', JSON.stringify(map));
      }
    } catch { /* ignore */ }
    if (item.key === 'alpha') setAlpha(Number(item.value));
    setEditing((e) => ({ ...e, [item.key]: item.value }));
    setMsg(`已恢复「${item.label}」为系统默认`);
  };

  const saveSystem = async () => {
    setSaving(true);
    setMsg('');
    const payload: Record<string, string> = {};
    for (const item of items) {
      if (item.category === 'system' && editing[item.key] !== undefined && editing[item.key] !== item.value) {
        payload[item.key] = editing[item.key];
      }
    }
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json() as { ok: boolean; results?: Record<string, { recalcTriggered?: boolean }> };
      const recalced = data.results && Object.values(data.results).some((r) => r.recalcTriggered);
      setMsg(res.ok ? `系统参数已保存${recalced ? '，相关性矩阵已自动重算' : ''}` : '部分参数保存失败，请检查范围');
      const fresh = await getAdminConfig();
      setItems(fresh.items);
      setEditing({});
    } catch {
      setMsg('保存失败：无法连接后端');
    } finally {
      setSaving(false);
    }
  };

  const manualRecalc = async () => {
    setMsg('正在重算相关性矩阵…');
    try {
      const res = await fetch('/api/admin/recalc', { method: 'POST' });
      const data = await res.json() as { ok: boolean; pairs: number };
      setMsg(data.ok ? `重算完成：${data.pairs} 对关联` : '重算失败');
    } catch {
      setMsg('重算失败：无法连接后端');
    }
  };

  const systemItems = items.filter((i) => i.category === 'system');
  const userItems = items.filter((i) => i.category !== 'system');

  const renderItem = (item: ConfigItem) => (
    <div key={item.key} className="admin-config-item">
      <div className="admin-config-head">
        <b>{item.label}</b>
        <code>{item.key}</code>
        {getUserOverride(item.key) && <span className="override-badge">已覆盖</span>}
      </div>
      <div className="admin-config-desc">{item.description}</div>
      <div className="admin-config-ctrl">
        <input
          type="number"
          min={item.minValue ?? undefined}
          max={item.maxValue ?? undefined}
          step={item.key === 'alpha' || item.key === 'corr_threshold' ? 0.05 : 1}
          value={effective(item)}
          onChange={(e) => setEditing((ed) => ({ ...ed, [item.key]: e.target.value }))}
        />
        <span className="unit">{item.unit}</span>
        <span className="range">建议 {item.minValue}~{item.maxValue}{item.unit} · 默认 {item.defaultValue}</span>
        {item.category === 'system' ? (
          <button className="mini" onClick={() => setEditing((ed) => ({ ...ed, [item.key]: item.defaultValue }))}>默认</button>
        ) : (
          <>
            <button className="mini" onClick={() => saveUserLevel(item)}>应用</button>
            <button className="mini" onClick={() => resetUserLevel(item)}>还原</button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal admin-config-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>⚙ 参数配置（后台）</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <p className="admin-config-note">
          每个参数都附说明与建议范围，防止误调。系统级参数管理员修改后即时生效；用户级参数（α/刷新频率）在前端覆盖、不改系统默认。
          <b> 鉴权将在 V4 接入用户分级。</b>
        </p>
        <div className="admin-config-section">
          <div className="admin-config-title">系统级参数（管理员）</div>
          {systemItems.map(renderItem)}
          <div className="admin-config-actions">
            <button className="primary" disabled={saving} onClick={saveSystem}>{saving ? '保存中…' : '保存系统参数'}</button>
            <button onClick={manualRecalc}>↻ 手动重算矩阵</button>
          </div>
        </div>
        <div className="admin-config-section">
          <div className="admin-config-title">用户级参数（前端覆盖）</div>
          {userItems.map(renderItem)}
        </div>
        {msg && <div className="admin-config-msg">{msg}</div>}
        <div className="admin-config-foot">V3 基础版 · 数据结构含帮助元数据，后台界面可直接展示，无需记忆参数含义。</div>
      </div>
    </div>
  );
}
