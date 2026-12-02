/**
 * 脑图键盘操控：方向键 / WASD 切换选中节点，+/- 调整涨跌幅，
 * [ / ] 缩放画布、0 / F 重置视图，Esc 取消，? 切换帮助。
 * 自动避开输入框、文本域、下拉框等可编辑元素，避免干扰正常输入。
 */
import { useEffect } from 'react';
import { useGraphStore } from '../store/graphStore';

export interface KeyboardNavOptions {
  helpOpen: boolean;
  toggleHelp: () => void;
}

/** 判断事件目标是否为可编辑控件（此时不接管快捷键） */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function useKeyboardNav({ helpOpen, toggleHelp }: KeyboardNavOptions): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      const state = useGraphStore.getState();
      const key = e.key;
      const lower = key.toLowerCase();

      // 帮助浮层：? 切换
      if (key === '?' || (e.shiftKey && lower === '/')) {
        e.preventDefault();
        toggleHelp();
        return;
      }
      if (key === 'Escape') {
        if (helpOpen) { toggleHelp(); return; }
        if (state.selectedId) { state.selectNode(null); e.preventDefault(); }
        return;
      }

      // 画布缩放：] 放大 / [ 缩小 / 0 或 F 重置视图（适应全图）
      // 与 +/- 涨跌幅调控区分开，避免键位冲突
      if (key === ']' || key === '[' || key === '0' || lower === 'f') {
        e.preventDefault();
        const delta = key === ']' ? 1 : key === '[' ? -1 : 0;
        state.requestZoom(delta);
        return;
      }

      const nodes = Object.values(state.graph.nodes).filter((n) => !n.hidden);
      if (nodes.length === 0) return;

      // 方向键 / WASD：在可见节点间循环切换选中
      const prevKeys = ['ArrowLeft', 'ArrowUp', 'a', 'A'];
      const nextKeys = ['ArrowRight', 'ArrowDown', 'd', 'D'];
      if (prevKeys.includes(key) || nextKeys.includes(key)) {
        e.preventDefault();
        const dir = prevKeys.includes(key) ? -1 : 1;
        const order = nodes.map((n) => n.id);
        const curIdx = state.selectedId ? order.indexOf(state.selectedId) : -1;
        const nextIdx = curIdx === -1
          ? (dir > 0 ? 0 : order.length - 1)
          : (curIdx + dir + order.length) % order.length;
        state.selectNode(order[nextIdx]);
        return;
      }

      // +/- 调整选中节点涨跌幅（步长 1，可用于无鼠标精调）
      if (state.selectedId && (key === '+' || key === '=' || key === '-' || key === '_')) {
        e.preventDefault();
        const node = state.graph.nodes[state.selectedId];
        if (!node) return;
        const step = key === '-' || key === '_' ? -1 : 1;
        const next = Math.max(-20, Math.min(20, +(node.changePercent + step).toFixed(2)));
        state.setNodeChange(state.selectedId, next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen, toggleHelp]);
}
