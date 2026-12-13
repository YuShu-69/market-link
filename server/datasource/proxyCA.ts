/**
 * 沙箱/企业代理 CA 自适应（环境适配，非业务逻辑）。
 *
 * 背景：某些云端沙箱通过透明代理劫持 HTTPS（如本开发环境的 zeroproxy），
 * 系统 CA 里预置了代理证书，curl 能正常访问外网，但 Node 原生 fetch（undici）
 * 默认不读该系统 CA，直连会被代理拦截返回 403。
 *
 * 处理：若检测到代理 CA 文件存在，则设置 NODE_EXTRA_CA_CERTS 让 Node 信任它。
 * 该文件不存在时（本地电脑/线上服务器）零影响——正常走公网 CA。
 *
 * 必须在首次 HTTPS 请求前调用（本模块由 QuoteService 构造时引入即执行）。
 */
import fs from 'node:fs';

const KNOWN_PROXY_CA_PATHS = [
  '/etc/zeroproxy-tls/ca-bundle.pem',
];

let configured = false;

export function ensureProxyCA(): void {
  if (configured) return;
  configured = true;
  // 已显式配置则尊重用户设置
  if (process.env.NODE_EXTRA_CA_CERTS) return;
  for (const p of KNOWN_PROXY_CA_PATHS) {
    try {
      if (fs.existsSync(p)) {
        process.env.NODE_EXTRA_CA_CERTS = p;
        return;
      }
    } catch {
      /* 忽略检测失败 */
    }
  }
}
