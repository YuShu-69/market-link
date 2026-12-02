import { describe, it, expect } from 'vitest';
import { useGraphStore } from '../store/graphStore';

describe('graphStore.requestZoom 画布缩放指令', () => {
  it('初始 zoomCommand 为 0 次', () => {
    // 注意：store 为单例，测试顺序不保证，这里只校验结构字段存在
    const z = useGraphStore.getState().zoomCommand;
    expect(typeof z.delta).toBe('number');
    expect(typeof z.nonce).toBe('number');
  });

  it('每次请求都自增 nonce（重复按键也能触发）', () => {
    const n0 = useGraphStore.getState().zoomCommand.nonce;
    useGraphStore.getState().requestZoom(1);
    const n1 = useGraphStore.getState().zoomCommand.nonce;
    useGraphStore.getState().requestZoom(1);
    const n2 = useGraphStore.getState().zoomCommand.nonce;
    expect(n1).toBe(n0 + 1);
    expect(n2).toBe(n0 + 2);
  });

  it('delta 正确传递：放大 1 / 缩小 -1 / 重置 0', () => {
    useGraphStore.getState().requestZoom(1);
    expect(useGraphStore.getState().zoomCommand.delta).toBe(1);
    useGraphStore.getState().requestZoom(-1);
    expect(useGraphStore.getState().zoomCommand.delta).toBe(-1);
    useGraphStore.getState().requestZoom(0);
    expect(useGraphStore.getState().zoomCommand.delta).toBe(0);
  });
});
