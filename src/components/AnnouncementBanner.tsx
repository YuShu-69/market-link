/**
 * 首页悬浮公告横幅（V4 优化点4）：
 * - 轮播「重要公告」（category=important），每条 6 秒自动切换
 * - 用户可手动关闭（按 id 记录，不再弹出）
 * - 有内容时才渲染，不遮挡时完全不占位
 */
import { useEffect, useState } from 'react';
import { useAnnouncements } from '../hooks/useAnnouncements';

export default function AnnouncementBanner() {
  const { important, closeBanner } = useAnnouncements();
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (important.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % important.length), 6000);
    return () => clearInterval(t);
  }, [important.length]);

  // idx 越界（关闭后列表变短）时归零
  const safeIdx = important.length ? idx % important.length : 0;
  const current = important[safeIdx];

  if (!current) return null;

  return (
    <div className="announce-banner" role="status">
      <span className="announce-banner-icon">📢</span>
      <div className="announce-banner-body">
        <span className="announce-banner-title">{current.title}</span>
        <span className="announce-banner-content">{current.content}</span>
      </div>
      {important.length > 1 && (
        <div className="announce-banner-dots">
          {important.map((a, i) => (
            <button key={a.id} className={i === safeIdx ? 'active' : ''} onClick={() => setIdx(i)} title={a.title} />
          ))}
        </div>
      )}
      <button className="announce-banner-close" onClick={() => closeBanner(current.id)} title="关闭此公告">✕</button>
    </div>
  );
}
