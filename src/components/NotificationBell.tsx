/**
 * 站内通知铃铛（V4 优化点4）：
 * - 收纳 admin 发布的「站内信息」（category=info）
 * - 红点显示未读数量，点击展开面板，点条目标记已读
 * - 已读状态 localStorage 持久化（见 useAnnouncements）
 */
import { useState } from 'react';
import { useAnnouncements } from '../hooks/useAnnouncements';

export default function NotificationBell() {
  const { info, unreadInfo, readIds, markRead, markAllRead } = useAnnouncements();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  return (
    <div className="toolbar-group notif-group">
      <button
        className={`notif-bell ${open ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="站内通知"
      >
        🔔
        {unreadInfo.length > 0 && <span className="notif-badge">{unreadInfo.length > 99 ? '99+' : unreadInfo.length}</span>}
      </button>
      {open && (
        <div className="dropdown notif-dropdown">
          <div className="notif-head">
            <b>站内通知 {unreadInfo.length > 0 && <span className="notif-head-unread">{unreadInfo.length} 条未读</span>}</b>
            {unreadInfo.length > 0 && (
              <button className="mini" onClick={() => markAllRead(info.map((a) => a.id))}>全部已读</button>
            )}
          </div>
          <div className="notif-list">
            {info.length === 0 && <div className="muted pad">暂无站内通知</div>}
            {info.map((a) => {
              const read = readIds.has(a.id);
              const isOpen = expanded === a.id;
              return (
                <div key={a.id} className={`notif-item ${read ? '' : 'unread'}`}>
                  <div className="notif-item-head" onClick={() => { setExpanded(isOpen ? null : a.id); if (!read) markRead(a.id); }}>
                    <span className="notif-dot" />
                    <span className="notif-item-title">{a.title}</span>
                    <span className="notif-item-time">{new Date(a.publishedAt).toLocaleDateString('zh-CN')}</span>
                  </div>
                  {isOpen && <div className="notif-item-body">{a.content}</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
