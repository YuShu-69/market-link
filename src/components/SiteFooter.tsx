/**
 * 站点页脚（V4）：版权信息 + ICP 备案号，管理员后台可自定义（app_config, category=legal）。
 * - 独立页面（用户中心/会员页/协议页/登录页/后台）：放页面底部
 * - 全屏脑图页：workspace 下方细条，不遮挡画布
 * 配置公开读取，游客可见；留空则不显示对应项。
 */
import { useEffect, useState } from 'react';

export interface SiteInfo {
  copyright: string;
  icp: string;
  icpLink: string;
}

let cache: SiteInfo | null = null;

export function useSiteInfo(): SiteInfo {
  const [info, setInfo] = useState<SiteInfo>(cache ?? { copyright: '', icp: '', icpLink: '' });
  useEffect(() => {
    fetch('/api/site/info', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d) => {
        const v = { copyright: String(d.copyright ?? ''), icp: String(d.icp ?? ''), icpLink: String(d.icpLink ?? '') };
        cache = v;
        setInfo(v);
      })
      .catch(() => { /* 配置不可用时隐藏页脚 */ });
  }, []);
  return info;
}

export default function SiteFooter({ compact = false }: { compact?: boolean }) {
  const info = useSiteInfo();
  if (!info.copyright && !info.icp) return null;
  return (
    <footer className={`site-footer ${compact ? 'site-footer-compact' : ''}`}>
      {info.copyright && <span className="site-footer-copy">{info.copyright}</span>}
      {info.icp && (
        <span className="site-footer-icp">
          {info.icpLink ? (
            <a href={info.icpLink} target="_blank" rel="noopener noreferrer">{info.icp}</a>
          ) : info.icp}
        </span>
      )}
    </footer>
  );
}
