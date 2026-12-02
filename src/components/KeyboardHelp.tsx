/** 键盘操控快捷键说明浮层（按 ? 切换显示） */
export default function KeyboardHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const rows: Array<[string, string]> = [
    ['← / ↑ 或 A', '选中上一个板块'],
    ['→ / ↓ 或 D', '选中下一个板块'],
    ['+ / -', '给选中板块 ±1% 并联动'],
    ['] / [', '放大 / 缩小画布'],
    ['0 或 F', '重置视图（适应全图）'],
    ['Esc', '取消选中 / 关闭本帮助'],
    ['?', '显示 / 隐藏本帮助'],
  ];
  return (
    <div className="kbd-help" role="dialog" aria-label="键盘快捷键说明">
      <div className="kbd-help-head">
        <span>⌨ 键盘操控</span>
        <button onClick={onClose} title="关闭">✕</button>
      </div>
      <div className="kbd-help-body">
        {rows.map(([k, v]) => (
          <div key={k} className="kbd-help-row">
            <kbd>{k}</kbd><span>{v}</span>
          </div>
        ))}
      </div>
      <div className="kbd-help-foot">无需鼠标也能浏览与调控脑图</div>
    </div>
  );
}
