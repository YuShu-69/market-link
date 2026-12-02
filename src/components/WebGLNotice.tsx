/** 3D 降级提示：当浏览器无法创建 WebGL2 上下文、自动切回 2D 时显示，说明原因并给出可行建议 */
interface WebGLNoticeProps {
  open: boolean;
  onClose: () => void;
}

export default function WebGLNotice({ open, onClose }: WebGLNoticeProps) {
  if (!open) return null;
  return (
    <div className="webgl-notice" role="alertdialog" aria-label="3D 视图不可用提示">
      <div className="webgl-notice-head">
        <span className="webgl-notice-title">⚠ 3D 视图暂不可用</span>
        <button className="webgl-notice-close" onClick={onClose} title="关闭">✕</button>
      </div>
      <div className="webgl-notice-body">
        <p className="webgl-notice-lead">
          当前浏览器无法创建 <b>WebGL2</b> 图形环境，3D 星系视图已自动切换为 2D 平面图。
          <b>脑图功能不受影响</b>，仍可正常使用。
        </p>
        <div className="webgl-notice-sub">常见原因与建议</div>
        <ul className="webgl-notice-list">
          <li>显卡驱动较旧或硬件加速未生效 —— 更新显卡驱动后重启浏览器</li>
          <li>Chrome 可尝试：地址栏输入 <code>chrome://flags</code>，把 <b>Choose ANGLE graphics backend</b> 设为 <b>OpenGL</b> 或 <b>D3D11</b>，再重启</li>
          <li>最稳妥：用<b>微信电脑版</b>或<b>手机浏览器</b>打开本链接，3D 视图可正常显示</li>
        </ul>
      </div>
      <div className="webgl-notice-foot">
        <button onClick={onClose}>知道了</button>
      </div>
    </div>
  );
}
