import { useState } from 'react';
import { CATEGORY_META } from '../config/categories';
import { getLegendSwatch } from '../engine/color';

export default function Legend() {
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    return (
      <button className="legend collapsed" onClick={() => setCollapsed(false)} title="展开图例说明">
        ☰ 图例
      </button>
    );
  }

  return (
    <div className="legend">
      <button className="legend-collapse" onClick={() => setCollapsed(true)} title="收起图例">▾ 收起</button>
      <div className="legend-block">
        <div className="legend-title">涨跌配色</div>
        <div className="legend-row">
          <span className="legend-region">国内</span>
          <span className="swatch" style={{ background: getLegendSwatch('cn', 'up') }} /> 涨↑
          <span className="swatch" style={{ background: getLegendSwatch('cn', 'down') }} /> 跌↓
        </div>
        <div className="legend-row">
          <span className="legend-region">国际</span>
          <span className="swatch" style={{ background: getLegendSwatch('intl', 'up') }} /> 涨↑
          <span className="swatch" style={{ background: getLegendSwatch('intl', 'down') }} /> 跌↓
        </div>
        <div className="legend-note">颜色越深、节点越大 = 幅度越大</div>
      </div>
      <div className="legend-block">
        <div className="legend-title">板块类别</div>
        <div className="legend-cats">
          {CATEGORY_META.map((c) => (
            <span key={c.key} className="legend-cat">
              <span className="cat-dot" style={{ background: c.color }} />{c.label}
            </span>
          ))}
        </div>
      </div>
      <div className="legend-block">
        <div className="legend-title">连线权重来源</div>
        <div className="legend-row">
          <span className="edge-sample rule" /> 专家规则（实线）
          <span className="edge-sample data" /> 历史数据（虚线/青色）
        </div>
        <div className="legend-note">数据权重=历史相关性，<b>相关性 ≠ 因果</b>，仅供认知推演</div>
      </div>
      <div className="disclaimer">
        ⚠ 本工具为金融认知与情景推演沙盘，联动结果基于专家经验规则，<b>不构成任何投资建议</b>，非行情预测或荐股工具。
      </div>
    </div>
  );
}
