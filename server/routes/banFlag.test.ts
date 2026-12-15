import { describe, it, expect } from 'vitest';
import { parseBanFlag } from './adminOps';

/**
 * 封禁/解封参数解析回归测试（bug：能封不能解）。
 * 原实现只读 query('banned')，前端却把 banned 放 body：
 * - 封禁歪打正着（读不到 query → 默认 true）
 * - 解封永远失败（读不到 query → 仍默认 true → 越解越封）
 * 修复后 body 优先，显式 false 必须判定为解封。
 */
describe('parseBanFlag 封禁/解封判定', () => {
  it('body.banned=false 判定为解封（核心 bug 回归）', () => {
    expect(parseBanFlag(false, undefined)).toBe(false);
    expect(parseBanFlag('false', undefined)).toBe(false);
    expect(parseBanFlag(0, undefined)).toBe(false);
    expect(parseBanFlag('0', undefined)).toBe(false);
  });

  it('body.banned=true 判定为封禁', () => {
    expect(parseBanFlag(true, undefined)).toBe(true);
    expect(parseBanFlag('true', undefined)).toBe(true);
    expect(parseBanFlag(1, undefined)).toBe(true);
    expect(parseBanFlag('1', undefined)).toBe(true);
  });

  it('body 无值时兼容 query', () => {
    expect(parseBanFlag(undefined, '0')).toBe(false);
    expect(parseBanFlag(undefined, 'false')).toBe(false);
    expect(parseBanFlag(undefined, '1')).toBe(true);
    expect(parseBanFlag(undefined, 'true')).toBe(true);
  });

  it('body 优先于 query（避免参数冲突）', () => {
    expect(parseBanFlag(false, '1')).toBe(false); // body 明确解封，query 说封禁也不听
    expect(parseBanFlag(true, '0')).toBe(true);   // body 明确封禁
  });

  it('都无值时默认封禁（保持向后兼容旧脚本无参调用）', () => {
    expect(parseBanFlag(undefined, undefined)).toBe(true);
    expect(parseBanFlag('', undefined)).toBe(true);
  });
});
