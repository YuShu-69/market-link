import { useEffect, useRef } from 'react';
import cytoscape, { type Core } from 'cytoscape';
import { useGraphStore } from '../store/graphStore';
import { CATEGORY_MAP } from '../config/categories';
import {
  getNodeColor,
  getNodeBorderColor,
  getNodeSize,
  getDirectionArrow,
  formatChange,
  getEdgeColor,
  getEdgeWidth,
} from '../engine/color';
import { nextZoom2D } from '../engine/zoom';

export default function GraphCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);

  const graph = useGraphStore((s) => s.graph);
  const selectedId = useGraphStore((s) => s.selectedId);
  const selectNode = useGraphStore((s) => s.selectNode);
  const activeEdgeIds = useGraphStore((s) => s.activeEdgeIds);
  const highlightNodeIds = useGraphStore((s) => s.highlightNodeIds);
  const categoryFilter = useGraphStore((s) => s.categoryFilter);
  const searchQuery = useGraphStore((s) => s.searchQuery);
  const zoomCommand = useGraphStore((s) => s.zoomCommand);

  // 键盘缩放：[ 缩小 / ] 放大 / 0|F 重置视图（以视口中心为锚点）
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || zoomCommand.nonce === 0) return;
    const { delta } = zoomCommand;
    if (delta === 0) {
      cy.animate({ fit: { eles: cy.elements(), padding: 40 } }, { duration: 250 });
      return;
    }
    const level = nextZoom2D(cy.zoom(), delta);
    const center = { x: cy.width() / 2, y: cy.height() / 2 };
    cy.zoom({ level, renderedPosition: center });
  }, [zoomCommand]);

  // 初始化 Cytoscape（一次）
  useEffect(() => {
    if (!containerRef.current || cyRef.current) return;
    const cy = cytoscape({
      container: containerRef.current,
      elements: [],
      layout: {
        name: 'cose', animate: false, padding: 50,
        nodeRepulsion: 12000, idealEdgeLength: 100,
        componentSpacing: 60,
      },
      style: [
        {
          selector: 'node',
          style: {
            'label': 'data(label)',
            'width': 'data(size)',
            'height': 'data(size)',
            'background-color': 'data(fill)',
            'border-width': 2.5,
            'border-color': 'data(border)',
            'color': '#fff',
            'font-size': 11,
            'font-weight': 600,
            'text-valign': 'bottom',
            'text-margin-y': 4,
            'text-outline-width': 2,
            'text-outline-color': '#0b1220',
            'transition-property': 'background-color, border-color, width, height, opacity',
            'transition-duration': 250,
          },
        },
        {
          selector: 'node.dimmed',
          style: { 'opacity': 0.18 },
        },
        {
          selector: 'node.selected',
          style: {
            'border-width': 5,
            'border-color': '#ffd54f',
            'font-size': 13,
            'z-index': 20,
          },
        },
        {
          selector: 'node.highlighted',
          style: { 'border-color': '#ffb300', 'border-width': 4 },
        },
        {
          selector: 'edge',
          style: {
            'width': 'data(width)',
            'line-color': 'data(color)',
            'target-arrow-color': 'data(color)',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 1.1,
            'curve-style': 'bezier',
            'opacity': 0.75,
            'transition-property': 'line-color, width, opacity',
            'transition-duration': 250,
          },
        },
        {
          selector: 'edge.active',
          style: {
            'line-color': '#ff9800',
            'target-arrow-color': '#ff9800',
            'width': 3.5,
            'opacity': 1,
            'z-index': 10,
            'line-dash-pattern': [8, 3],
            'line-dash-offset': 0,
          },
        },
        {
          // V3：数据驱动边用虚线 + 青色，与专家规则边区分（权重来源可视化 T8）
          selector: 'edge[origin = "data"]',
          style: {
            'line-style': 'dashed',
            'line-dash-pattern': [6, 4],
            'line-color': 'data(color)',
          },
        },
        {
          selector: 'edge.dimmed',
          style: { 'opacity': 0.08 },
        },
      ],
      minZoom: 0.2,
      maxZoom: 3,
      wheelSensitivity: 0.25,
    });

    cy.on('tap', 'node', (evt) => {
      selectNode(evt.target.id());
    });
    cy.on('tap', (evt) => {
      if (evt.target === cy) selectNode(null);
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [selectNode]);

  // 图数据变化：增量同步节点/边（不重建整图）
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    const visible = Object.values(graph.nodes).filter((n) => !n.hidden);
    const visibleIds = new Set(visible.map((n) => n.id));
    const visibleEdges = graph.edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));

    // 删除不存在的元素
    cy.elements().forEach((el) => {
      if (el.isNode() && !visibleIds.has(el.id())) cy.remove(el);
      if (el.isEdge() && !visibleEdges.some((e) => e.id === el.id())) cy.remove(el);
    });

    // 新增/更新节点
    for (const n of visible) {
      const label = `${n.name}  ${getDirectionArrow(n.changePercent)}${formatChange(n.changePercent)}`;
      const data = {
        id: n.id,
        label,
        size: getNodeSize(n),
        fill: getNodeColor(n),
        border: getNodeBorderColor(n),
        category: n.category,
      };
      const el = cy.getElementById(n.id);
      if (el.length > 0) el.data(data);
      else cy.add({ group: 'nodes', data });
    }

    // 新增/更新边
    for (const e of visibleEdges) {
      const data = {
        id: e.id,
        source: e.source,
        target: e.target,
        color: getEdgeColor(e.weight),
        width: getEdgeWidth(e.weight),
        origin: e.origin,
      };
      const el = cy.getElementById(e.id);
      if (el.length > 0) el.data(data);
      else cy.add({ group: 'edges', data });
    }

    // 首次布局
    if ((cy as unknown as { _mlLaidOut?: boolean })._mlLaidOut !== true) {
      cy.layout({
        name: 'cose', animate: false, padding: 50,
        nodeRepulsion: 12000, idealEdgeLength: 100,
        componentSpacing: 60,
      }).run();
      cy.fit(undefined, 40);
      (cy as unknown as { _mlLaidOut?: boolean })._mlLaidOut = true;
    }
  }, [graph]);

  // 选中态
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass('selected');
    if (selectedId) cy.getElementById(selectedId).addClass('selected');
  }, [selectedId, graph]);

  // 联动高亮：传导边 + 受影响节点
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.edges().removeClass('active');
    cy.nodes().removeClass('highlighted');
    for (const id of activeEdgeIds) cy.getElementById(id).addClass('active');
    for (const id of highlightNodeIds) cy.getElementById(id).addClass('highlighted');
  }, [activeEdgeIds, highlightNodeIds, graph]);

  // 类别筛选 + 搜索：聚焦高亮
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const q = searchQuery.trim().toLowerCase();
    cy.elements().removeClass('dimmed');
    if (categoryFilter) {
      cy.nodes().forEach((n) => {
        if (n.data('category') !== categoryFilter) n.addClass('dimmed');
      });
    }
    if (q) {
      cy.nodes().forEach((n) => {
        const name = (n.data('label') as string).toLowerCase();
        if (!name.includes(q)) n.addClass('dimmed');
      });
    }
    // 命中节点居中
    if (q) {
      const hit = cy.nodes().filter((n) => (n.data('label') as string).toLowerCase().includes(q));
      if (hit.length > 0) cy.animate({ center: { eles: hit.first() }, zoom: 1.2 }, { duration: 300 });
    }
  }, [categoryFilter, searchQuery, graph]);

  return <div ref={containerRef} className="graph-canvas" />;
}
