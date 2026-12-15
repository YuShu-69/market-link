/**
 * 游客操作限制（V4-T6）：游客可体验 1 个板块的涨跌调控 + 存 1 次场景，之后引导注册。
 * - 调控：按"板块"计——同一板块可反复拖动滑块体验传导，换第 2 个板块时拦截。
 * - 存场景：按次计，每天 1 次。
 * 无账号无法服务端识别，用 localStorage 按自然日计数（体验引导性质；真正强制的是 AI 分析，后端按账号计数）。
 */
const KEY = 'market-link:guest-usage';
export const GUEST_LIMIT = { change: 1, scenario: 1 };

interface GuestUsage {
  date: string;
  changedNodeIds: string[]; // 今日已调控过的板块 id（允许反复调同一板块）
  scenario: number;         // 今日存场景次数
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function load(): GuestUsage {
  try {
    const raw = localStorage.getItem(KEY);
    const p = raw ? (JSON.parse(raw) as GuestUsage) : null;
    if (p && p.date === today() && Array.isArray(p.changedNodeIds)) return p;
  } catch { /* ignore */ }
  return { date: today(), changedNodeIds: [], scenario: 0 };
}

function save(u: GuestUsage): void {
  try { localStorage.setItem(KEY, JSON.stringify(u)); } catch { /* ignore */ }
}

/** 游客能否调控该板块（同一板块不限次，新板块限 1 个） */
export function guestCanChange(nodeId: string): boolean {
  const u = load();
  return u.changedNodeIds.length === 0 || u.changedNodeIds.includes(nodeId);
}

/** 消费一次调控（首次记录板块 id） */
export function guestConsumeChange(nodeId: string): boolean {
  const u = load();
  if (u.changedNodeIds.includes(nodeId)) return true;
  if (u.changedNodeIds.length >= GUEST_LIMIT.change) return false;
  u.changedNodeIds.push(nodeId);
  save(u);
  return true;
}

/** 游客能否存场景 */
export function guestCanScenario(): boolean {
  return load().scenario < GUEST_LIMIT.scenario;
}

/** 消费一次存场景额度 */
export function guestConsumeScenario(): boolean {
  const u = load();
  if (u.scenario >= GUEST_LIMIT.scenario) return false;
  u.scenario += 1;
  save(u);
  return true;
}

export function guestUsage(): GuestUsage { return load(); }
