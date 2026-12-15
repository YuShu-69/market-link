/**
 * 公告数据 hook（V4 优化点4）：
 * - 拉取公开公告 GET /api/announcements（已发布 + 未过期）
 * - important → 首页横幅轮播；info → 站内通知中心
 * - 已读/已关闭状态存 localStorage（按公告 id），跨会话保留
 */
import { useCallback, useEffect, useState } from 'react';

export interface Announcement {
  id: number;
  title: string;
  content: string;
  category: 'important' | 'info';
  publishedAt: number;
  expiresAt: number | null;
}

const READ_KEY = 'market-link:notice-read';
const CLOSED_KEY = 'market-link:banner-closed';

function loadSet(key: string): Set<number> {
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(arr) ? arr.map(Number).filter(Number.isFinite) : []);
  } catch { return new Set(); }
}
function saveSet(key: string, set: Set<number>): void {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* ignore */ }
}

export function useAnnouncements() {
  const [all, setAll] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [readIds, setReadIds] = useState<Set<number>>(() => loadSet(READ_KEY));
  const [closedIds, setClosedIds] = useState<Set<number>>(() => loadSet(CLOSED_KEY));

  const refresh = useCallback(() => {
    // 全局公告
    fetch('/api/announcements', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => {
        const global = (d?.ok && Array.isArray(d.announcements)) ? d.announcements as Announcement[] : [];
        // V4-T14：合并登录用户的私有通知（会员到期提醒等），映射为站内信息
        return fetch('/api/member/notices', { credentials: 'same-origin' })
          .then((r2) => r2.json())
          .then((d2) => {
            const personal: Announcement[] = (d2?.ok && Array.isArray(d2.notices))
              ? d2.notices.map((n: { id: number; title: string; content: string; read: boolean; createdAt: number }) => ({
                  id: -n.id, // 负 id 区分私有通知，避免与全局公告 id 冲突
                  title: n.title, content: n.content, category: 'info' as const,
                  publishedAt: n.createdAt, expiresAt: null,
                }))
              : [];
            // 后端已读的私有通知合并进本地已读集合（跨设备一致）
            const readPersonal = d2?.notices?.filter((n: { read: boolean }) => n.read).map((n: { id: number }) => -n.id) ?? [];
            if (readPersonal.length) {
              setReadIds((prev) => {
                const next = new Set([...prev, ...readPersonal]);
                saveSet(READ_KEY, next);
                return next;
              });
            }
            setAll([...personal, ...global]);
          }).catch(() => setAll(global));
      })
      .catch(() => { /* 公告不可用时静默 */ })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const markRead = useCallback((id: number) => {
    setReadIds((prev) => {
      const next = new Set(prev).add(id);
      saveSet(READ_KEY, next);
      return next;
    });
    // 私有通知（负 id）同步后端已读
    if (id < 0) {
      fetch('/api/member/notices/read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ id: -id }),
      }).catch(() => {});
    }
  }, []);

  const markAllRead = useCallback((ids: number[]) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      saveSet(READ_KEY, next);
      return next;
    });
    // 有私有通知时同步后端全部已读
    if (ids.some((id) => id < 0)) {
      fetch('/api/member/notices/read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ all: true }),
      }).catch(() => {});
    }
  }, []);

  const closeBanner = useCallback((id: number) => {
    setClosedIds((prev) => {
      const next = new Set(prev).add(id);
      saveSet(CLOSED_KEY, next);
      return next;
    });
  }, []);

  const important = all.filter((a) => a.category === 'important' && !closedIds.has(a.id));
  const info = all.filter((a) => a.category === 'info');
  const unreadInfo = info.filter((a) => !readIds.has(a.id));

  return {
    loading, refresh,
    important, info, unreadInfo,
    readIds, closedIds,
    markRead, markAllRead, closeBanner,
  };
}
