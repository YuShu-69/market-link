import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useGraphStore } from '../store/graphStore';
import { CATEGORY_MAP, CATEGORY_META } from '../config/categories';
import { getNodeColor, getDirectionArrow, formatChange } from '../engine/color';
import { nextZoom3D } from '../engine/zoom';
import type { Category, MarketNode } from '../types';

// ---------- 类型 ----------
interface NodeObj {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshPhongMaterial>;
  glow: THREE.Sprite;
  label: THREE.Sprite;
  ring: THREE.Mesh;
  baseRadius: number;
  phase: number;
  speed: number;
  category: Category;
  baseEmissive: THREE.Color;
  baseGlowOpacity: number;
  labelFull: boolean;
  node: MarketNode;
}

interface EdgeObj {
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  flow: THREE.Mesh;
  source: string;
  target: string;
  weight: number;
  offset: number;
  origin: string;
}

/** V3 T8：按权重来源决定 3D 边基色（数据边青色，规则边蓝/紫） */
function edgeBaseColor(weight: number, origin: string): THREE.Color {
  if (origin === 'data') return new THREE.Color(0x2dd4bf); // 青色=数据驱动
  return weight >= 0 ? new THREE.Color(0x3f6fd0) : new THREE.Color(0x8e3fbf);
}

interface SceneCtx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  nodeGroup: THREE.Group;
  edgeGroup: THREE.Group;
  starField: THREE.Points;
  nodes: Map<string, NodeObj>;
  edges: Map<string, EdgeObj>;
  layout: Map<string, THREE.Vector3>;
  glowTexture: THREE.Texture;
  starTexture: THREE.Texture;
  clock: THREE.Clock;
  raf: number;
  activeIds: Set<string>;
  highlightIds: Set<string>;
  selectedId: string | null;
  disposed: boolean;
  // 单节点拖拽
  draggingId: string | null;
  dragPlane: THREE.Plane;
  dragOffset: THREE.Vector3;
  manualPos: Map<string, THREE.Vector3>;
  // 搜索聚焦动画
  focus: {
    fromPos: THREE.Vector3; toPos: THREE.Vector3;
    fromTarget: THREE.Vector3; toTarget: THREE.Vector3;
    start: number; duration: number;
    resumeAutoRotate?: boolean;
  } | null;
}

// ---------- 工具 ----------
function makeGlowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeStarTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** name=只显示板块名（默认）；full=名称+涨跌幅（选中/高亮） */
function makeLabelTexture(node: MarketNode, full = false): THREE.Texture {
  const c = document.createElement('canvas');
  const fontPx = full ? 38 : 30;
  const font = `bold ${fontPx}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  const value = `${getDirectionArrow(node.changePercent)}${formatChange(node.changePercent)}`;
  const text = full ? `${node.name}  ${value}` : node.name;
  const w = Math.ceil(ctx.measureText(text).width) + 26;
  c.width = Math.max(w, 48);
  c.height = full ? 58 : 42;
  const c2 = c.getContext('2d')!;
  c2.font = font;
  c2.textBaseline = 'middle';
  c2.textAlign = 'center';
  c2.shadowColor = 'rgba(0,0,0,0.95)';
  c2.shadowBlur = 8;
  c2.fillStyle = full ? (Math.abs(node.changePercent) < 0.05 ? '#e6e6e6' : getNodeColor(node)) : '#eaf1ff';
  c2.fillText(text, c.width / 2, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function labelScale(tex: THREE.Texture): [number, number] {
  const img = tex.image as HTMLCanvasElement;
  const h = 9;
  return [h * (img.width / img.height), h];
}

/** 确定性 3D 布局：类别星团分布在球面上，类别内节点围绕中心散布 */
function computeLayout(nodes: MarketNode[]): Map<string, THREE.Vector3> {
  const result = new Map<string, THREE.Vector3>();
  const byCat = new Map<Category, MarketNode[]>();
  for (const n of nodes) {
    if (!byCat.has(n.category)) byCat.set(n.category, []);
    byCat.get(n.category)!.push(n);
  }
  const cats = CATEGORY_META.map((m) => m.key).filter((c) => byCat.has(c));
  const R = 125;
  const golden = Math.PI * (3 - Math.sqrt(5));
  cats.forEach((cat, ci) => {
    // 类别中心：黄金螺旋均匀分布在球面上
    const y = cats.length === 1 ? 0 : 1 - (ci / (cats.length - 1)) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * ci;
    const center = new THREE.Vector3(
      Math.cos(theta) * rad * R,
      y * R * 0.72,
      Math.sin(theta) * rad * R,
    );
    const members = byCat.get(cat)!;
    const clusterR = Math.min(58, 20 + members.length * 3.4);
    members.forEach((n, i) => {
      // 类别内：球内确定性散布（避免重叠）
      const t = (i + 0.5) / members.length;
      const phi = golden * i;
      const yy = 1 - 2 * t;
      const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
      const jitter = 0.55 + 0.45 * (((i * 37) % 11) / 11);
      const p = new THREE.Vector3(
        Math.cos(phi) * rr * clusterR * jitter,
        yy * clusterR * jitter * 0.85,
        Math.sin(phi) * rr * clusterR * jitter,
      );
      result.set(n.id, center.clone().add(p));
    });
  });
  return result;
}

export default function GraphCanvas3D({ onWebGLUnavailable }: { onWebGLUnavailable?: () => void } = {}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<SceneCtx | null>(null);
  const [failed, setFailed] = useState(false);
  const setViewMode = useGraphStore((s) => s.setViewMode);
  // 用 ref 持有回调，避免加入「一次初始化」effect 的依赖导致重复建场景
  const unavailableRef = useRef(onWebGLUnavailable);
  unavailableRef.current = onWebGLUnavailable;

  const graph = useGraphStore((s) => s.graph);
  const selectedId = useGraphStore((s) => s.selectedId);
  const activeEdgeIds = useGraphStore((s) => s.activeEdgeIds);
  const highlightNodeIds = useGraphStore((s) => s.highlightNodeIds);
  const categoryFilter = useGraphStore((s) => s.categoryFilter);
  const searchQuery = useGraphStore((s) => s.searchQuery);
  const searchNonce = useGraphStore((s) => s.searchNonce);
  const zoomCommand = useGraphStore((s) => s.zoomCommand);
  const selectNode = useGraphStore((s) => s.selectNode);

  // ===== 初始化场景（一次） =====
  useEffect(() => {
    if (!mountRef.current || ctxRef.current) return;
    const mount = mountRef.current;
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050a16, 0.0016);

    const camera = new THREE.PerspectiveCamera(52, mount.clientWidth / mount.clientHeight, 1, 3000);
    camera.position.set(0, 25, 330);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      // WebGL2 不可用（老设备/禁用硬件加速）：自动降级回 2D 避免白屏，并通知上层给出提示
      setFailed(true);
      setViewMode('2d');
      unavailableRef.current?.();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x050a16, 1);
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 0.9;
    controls.minDistance = 60;
    controls.maxDistance = 800;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.35;

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(120, 180, 220);
    scene.add(key);
    const rim = new THREE.PointLight(0x4a90ff, 0.7, 1200);
    rim.position.set(-180, -120, -160);
    scene.add(rim);

    // 星空背景
    const starTexture = makeStarTexture();
    const starGeo = new THREE.BufferGeometry();
    const starCount = 900;
    const pos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 500 + Math.random() * 900;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph);
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 5,
        map: starTexture,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    scene.add(starField);

    const nodeGroup = new THREE.Group();
    const edgeGroup = new THREE.Group();
    scene.add(edgeGroup, nodeGroup);

    const ctx: SceneCtx = {
      scene, camera, renderer, controls, nodeGroup, edgeGroup, starField,
      nodes: new Map(), edges: new Map(), layout: new Map(),
      glowTexture: makeGlowTexture(), starTexture,
      clock: new THREE.Clock(), raf: 0, activeIds: new Set(), highlightIds: new Set(),
      selectedId: null, disposed: false,
      draggingId: null,
      dragPlane: new THREE.Plane(),
      dragOffset: new THREE.Vector3(),
      manualPos: new Map(),
      focus: null,
    };
    ctxRef.current = ctx;

    // 命中检测 + 单节点拖拽 + 点击选中
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0, downY = 0;
    let candidateId: string | null = null; // pointerdown 命中的节点
    let moved = false;

    const setPointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
    };
    const pickNode = (): string | null => {
      const meshes = [...ctx.nodes.values()].map((n) => n.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      return hits.length > 0 ? (hits[0].object.userData.nodeId as string) : null;
    };
    // 拖动节点时同步刷新相连的边几何
    const refreshEdges = (id: string, p: THREE.Vector3) => {
      for (const e of ctx.edges.values()) {
        if (e.source !== id && e.target !== id) continue;
        const attr = e.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        if (e.source === id) attr.setXYZ(0, p.x, p.y, p.z);
        if (e.target === id) attr.setXYZ(1, p.x, p.y, p.z);
        attr.needsUpdate = true;
      }
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return; // 仅左键触发拖拽/选中
      downX = e.clientX; downY = e.clientY;
      moved = false;
      setPointer(e);
      candidateId = pickNode();
    };
    const onMove = (e: PointerEvent) => {
      if (!candidateId) return;
      if (!moved && Math.hypot(e.clientX - downX, e.clientY - downY) <= 4) return;
      setPointer(e);
      if (!moved) {
        // 首次拖动：锁定过节点、垂直于相机的平面，记录抓取偏移
        moved = true;
        controls.enabled = false;
        controls.autoRotate = false;
        const o = ctx.nodes.get(candidateId);
        if (!o) return;
        const normal = new THREE.Vector3();
        camera.getWorldDirection(normal);
        ctx.dragPlane.setFromNormalAndCoplanarPoint(normal, o.mesh.position);
        const hit = new THREE.Vector3();
        raycaster.ray.intersectPlane(ctx.dragPlane, hit);
        ctx.dragOffset.copy(o.mesh.position).sub(hit);
        ctx.draggingId = candidateId;
      }
      const hit = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(ctx.dragPlane, hit)) {
        const id = ctx.draggingId!;
        const p = hit.add(ctx.dragOffset);
        const o = ctx.nodes.get(id);
        if (!o) return;
        o.mesh.position.copy(p);
        o.glow.position.copy(p);
        o.ring.position.copy(p);
        o.label.position.copy(p).add(new THREE.Vector3(0, -(o.baseRadius + 10), 0));
        ctx.layout.set(id, p.clone());
        ctx.manualPos.set(id, p.clone());
        refreshEdges(id, p);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (moved && ctx.draggingId) {
        // 结束拖拽：恢复轨道控制
        ctx.draggingId = null;
        candidateId = null;
        controls.enabled = true;
        controls.autoRotate = true;
        selectNode(null);
        return;
      }
      // 未拖动 → 点击选中（或点击空白取消）
      if (Math.hypot(e.clientX - downX, e.clientY - downY) <= 5) {
        setPointer(e);
        selectNode(pickNode());
      }
      candidateId = null;
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);

    // 自适应尺寸
    const ro = new ResizeObserver(() => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    });
    ro.observe(mount);

    // 动画循环：呼吸发光 + 流动光点 + 自转
    const animate = () => {
      if (ctx.disposed) return;
      ctx.raf = requestAnimationFrame(animate);
      const t = ctx.clock.getElapsedTime();
      ctx.starField.rotation.y = t * 0.008;

      for (const o of ctx.nodes.values()) {
        const pulse = 0.5 + 0.5 * Math.sin(t * o.speed + o.phase);
        const isActive = ctx.highlightIds.has(o.mesh.userData.nodeId as string);
        const isSel = ctx.selectedId === o.mesh.userData.nodeId;
        // 隐约闪烁：emissive 强度在基线附近呼吸
        o.mesh.material.emissiveIntensity = 0.3 + pulse * (isActive ? 0.7 : 0.42);
        const glowMat = o.glow.material as THREE.SpriteMaterial;
        glowMat.opacity = o.baseGlowOpacity * (0.5 + pulse * 0.7) * (isActive ? 1.6 : 1) * (isSel ? 1.4 : 1);
        const gs = o.baseRadius * (5.6 + pulse * 1.1) * (isSel ? 1.25 : 1);
        o.glow.scale.set(gs, gs, 1);
        // 选中光环缓慢旋转
        if (o.ring.visible) {
          o.ring.rotation.z = t * 0.8;
          o.ring.rotation.x = Math.sin(t * 0.5) * 0.3;
        }
      }

      // 传导流动光点
      for (const e of ctx.edges.values()) {
        if (!e.flow.visible) continue;
        const a = ctx.layout.get(e.source);
        const b = ctx.layout.get(e.target);
        if (!a || !b) continue;
        const f = (t * 0.45 + e.offset) % 1;
        e.flow.position.lerpVectors(a, b, f);
      }

      // 搜索聚焦补间：相机与目标点平滑飞向命中球体
      if (ctx.focus) {
        const elapsed = performance.now() - ctx.focus.start;
        const k = Math.min(elapsed / ctx.focus.duration, 1);
        const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
        camera.position.lerpVectors(ctx.focus.fromPos, ctx.focus.toPos, e);
        controls.target.lerpVectors(ctx.focus.fromTarget, ctx.focus.toTarget, e);
        if (k >= 1) {
          if (ctx.focus.resumeAutoRotate) controls.autoRotate = true;
          ctx.focus = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      ctx.disposed = true;
      cancelAnimationFrame(ctx.raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) mat.dispose();
      });
      ctx.glowTexture.dispose();
      ctx.starTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      ctxRef.current = null;
    };
  }, [selectNode, setViewMode]);

  // ===== 图数据变化：增量同步节点/边 =====
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.disposed) return;
    const visible = Object.values(graph.nodes).filter((n) => !n.hidden);
    const visibleIds = new Set(visible.map((n) => n.id));
    const visibleEdges = graph.edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));

    // 节点集合变化时重算布局
    const layoutKey = [...visibleIds].sort().join('|');
    if ((ctx as SceneCtx & { _layoutKey?: string })._layoutKey !== layoutKey) {
      ctx.layout = computeLayout(visible);
      // 恢复用户手动拖动过的位置
      for (const [id, p] of ctx.manualPos) {
        if (ctx.layout.has(id)) ctx.layout.set(id, p.clone());
      }
      (ctx as SceneCtx & { _layoutKey?: string })._layoutKey = layoutKey;
      // 布局变化：重建所有边几何
      for (const e of ctx.edges.values()) ctx.edgeGroup.remove(e.line, e.flow);
      ctx.edges.clear();
    }

    // 删除消失的节点
    for (const [id, o] of ctx.nodes) {
      if (!visibleIds.has(id)) {
        ctx.nodeGroup.remove(o.mesh, o.glow, o.label, o.ring);
        o.mesh.geometry.dispose(); o.mesh.material.dispose();
        (o.glow.material as THREE.SpriteMaterial).map?.dispose();
        (o.glow.material as THREE.SpriteMaterial).dispose();
        (o.label.material as THREE.SpriteMaterial).map?.dispose();
        (o.label.material as THREE.SpriteMaterial).dispose();
        o.ring.geometry.dispose(); (o.ring.material as THREE.Material).dispose();
        ctx.nodes.delete(id);
      }
    }

    // 新增/更新节点
    for (const n of visible) {
      const pos = ctx.layout.get(n.id) ?? new THREE.Vector3();
      const color = new THREE.Color(getNodeColor(n));
      const catColor = new THREE.Color(CATEGORY_MAP[n.category]?.color ?? '#5b8ff9');
      const baseRadius = 4.6 + Math.min(Math.abs(n.changePercent) / 5, 1) * 3.2;
      let o = ctx.nodes.get(n.id);
      if (!o) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(baseRadius, 26, 20),
          new THREE.MeshPhongMaterial({
            color, emissive: catColor, emissiveIntensity: 0.3,
            shininess: 70, specular: new THREE.Color(0x8899bb),
          }),
        );
        mesh.position.copy(pos);
        mesh.userData.nodeId = n.id;
        mesh.userData.label = n.name;

        const glowMat = new THREE.SpriteMaterial({
          map: ctx.glowTexture, color: catColor, transparent: true,
          opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
        });
        const glow = new THREE.Sprite(glowMat);
        glow.position.copy(pos);

        const labelTex = makeLabelTexture(n, false);
        const label = new THREE.Sprite(new THREE.SpriteMaterial({
          map: labelTex, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false,
        }));
        const [lw, lh] = labelScale(labelTex);
        label.scale.set(lw, lh, 1);
        label.position.copy(pos).add(new THREE.Vector3(0, -(baseRadius + 8), 0));
        label.renderOrder = 10;

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(baseRadius * 1.55, baseRadius * 1.8, 40),
          new THREE.MeshBasicMaterial({ color: 0xffd54f, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
        );
        ring.position.copy(pos);
        ring.visible = false;

        o = {
          mesh, glow, label, ring, baseRadius, node: n, labelFull: false,
          phase: (n.id.charCodeAt(0) * 7 + n.id.length * 13) % 100 / 100 * Math.PI * 2,
          speed: 0.8 + ((n.id.length % 5) * 0.18),
          category: n.category, baseEmissive: catColor, baseGlowOpacity: 0.62,
        };
        ctx.nodes.set(n.id, o);
        ctx.nodeGroup.add(mesh, glow, label, ring);
      } else {
        // 更新颜色/尺寸/标签
        o.mesh.material.color.copy(color);
        o.baseEmissive.copy(catColor);
        o.mesh.material.emissive.copy(catColor);
        const newR = 4.6 + Math.min(Math.abs(n.changePercent) / 5, 1) * 3.2;
        if (Math.abs(newR - o.baseRadius) > 0.05) {
          o.mesh.geometry.dispose();
          o.mesh.geometry = new THREE.SphereGeometry(newR, 26, 20);
          o.baseRadius = newR;
        }
        o.node = n;
        // 涨跌幅变化时按当前模式重建标签
        const oldMat = o.label.material as THREE.SpriteMaterial;
        oldMat.map?.dispose();
        const labelTex = makeLabelTexture(n, o.labelFull);
        oldMat.map = labelTex;
        oldMat.needsUpdate = true;
        const [lw, lh] = labelScale(labelTex);
        o.label.scale.set(lw, lh, 1);
        (o.glow.material as THREE.SpriteMaterial).color.copy(catColor);
      }
      o.mesh.position.copy(pos);
      o.glow.position.copy(pos);
      o.label.position.copy(pos).add(new THREE.Vector3(0, -(o.baseRadius + 8), 0));
      o.ring.position.copy(pos);
    }

    // 边
    const edgeIds = new Set(visibleEdges.map((e) => e.id));
    for (const [id, e] of ctx.edges) {
      if (!edgeIds.has(id)) {
        ctx.edgeGroup.remove(e.line, e.flow);
        e.line.geometry.dispose(); e.line.material.dispose();
        e.flow.geometry.dispose(); (e.flow.material as THREE.Material).dispose();
        ctx.edges.delete(id);
      }
    }
    for (const e of visibleEdges) {
      if (ctx.edges.has(e.id)) continue;
      const a = ctx.layout.get(e.source);
      const b = ctx.layout.get(e.target);
      if (!a || !b) continue;
      const geo = new THREE.BufferGeometry().setFromPoints([a.clone(), b.clone()]);
      const col = edgeBaseColor(e.weight, e.origin);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
        color: col, transparent: true, opacity: e.origin === 'data' ? 0.5 : 0.32, depthWrite: false,
      }));
      const flow = new THREE.Mesh(
        new THREE.SphereGeometry(1.8, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.95 }),
      );
      flow.visible = false;
      const edgeObj: EdgeObj = {
        line, flow, source: e.source, target: e.target, weight: e.weight,
        offset: (e.id.charCodeAt(0) * 3 + e.id.length) % 100 / 100,
        origin: e.origin,
      };
      ctx.edges.set(e.id, edgeObj);
      ctx.edgeGroup.add(line, flow);
    }
  }, [graph]);

  // ===== 选中 / 传导高亮 =====
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.selectedId = selectedId;
    ctx.activeIds = new Set(activeEdgeIds);
    ctx.highlightIds = new Set(highlightNodeIds);

    const q = searchQuery.trim().toLowerCase();
    for (const [id, o] of ctx.nodes) {
      const isSel = id === selectedId;
      const isHi = ctx.highlightIds.has(id);
      const isHit = !!q && o.mesh.userData.label?.toString().toLowerCase().includes(q);
      const isDim = (categoryFilter && o.category !== categoryFilter) || (!!q && !isHit);
      o.ring.visible = isSel;

      // 名称始终可见；选中/传导高亮/搜索命中时展开涨跌幅
      const wantFull = isSel || isHi || isHit;
      if (wantFull !== o.labelFull) {
        o.labelFull = wantFull;
        const oldMat = o.label.material as THREE.SpriteMaterial;
        oldMat.map?.dispose();
        const tex = makeLabelTexture(o.node, wantFull);
        oldMat.map = tex;
        oldMat.needsUpdate = true;
        const [lw, lh] = labelScale(tex);
        o.label.scale.set(lw, lh, 1);
      }

      const mat = o.mesh.material;
      mat.opacity = isDim ? 0.16 : 1;
      mat.transparent = !!isDim;
      (o.glow.material as THREE.SpriteMaterial).color.copy(
        isHi ? new THREE.Color(0xffb300) : o.baseEmissive,
      );
      const labelMat = o.label.material as THREE.SpriteMaterial;
      labelMat.opacity = isDim ? 0.15 : wantFull ? 1 : 0.9;
      o.label.position.copy(o.mesh.position).add(new THREE.Vector3(0, -(o.baseRadius + (wantFull ? 10 : 8)), 0));
    }
    for (const [id, e] of ctx.edges) {
      const active = ctx.activeIds.has(id);
      e.line.material.color.copy(active ? new THREE.Color(0xff9800) : edgeBaseColor(e.weight, e.origin));
      e.line.material.opacity = active ? 0.95 : 0.3;
      e.flow.visible = active;
    }

  }, [selectedId, activeEdgeIds, highlightNodeIds, categoryFilter, searchQuery, graph]);

  // ===== 搜索提交：精准聚焦命中球体（依赖 searchNonce，重复提交同词也会重新定位） =====
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.disposed) return;
    const q = searchQuery.trim().toLowerCase();

    if (!q) {
      // 清空搜索：恢复自动旋转
      ctx.controls.autoRotate = true;
      return;
    }

    // 优先精确匹配名称，其次包含匹配
    const nodes = [...ctx.nodes.values()];
    const exact = nodes.find((o) => o.mesh.userData.label?.toString().toLowerCase() === q);
    const hit = exact ?? nodes.find((o) => o.mesh.userData.label?.toString().toLowerCase().includes(q));
    if (!hit) return;

    const p = hit.mesh.position.clone();
    // 目标相机位置：沿"当前相机 → 目标"方向，停在球体前方固定距离
    const dist = 70;
    const dir = new THREE.Vector3().subVectors(ctx.camera.position, ctx.controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.3, 1);
    dir.normalize();
    // 略微抬高视角，避免标签被球挡住
    dir.y = Math.min(dir.y + 0.12, 0.6);
    dir.normalize();
    const toPos = p.clone().add(dir.multiplyScalar(dist));

    ctx.controls.autoRotate = false; // 聚焦期间暂停自转，保证对准
    ctx.focus = {
      fromPos: ctx.camera.position.clone(),
      toPos,
      fromTarget: ctx.controls.target.clone(),
      toTarget: p,
      start: performance.now(),
      duration: 650,
    };
    // 选中命中球体：展开完整标签 + 光环
    selectNode(hit.mesh.userData.nodeId as string);
  }, [searchNonce, searchQuery, selectNode]);

  // ===== 键盘缩放：] 放大 / [ 缩小 / 0|F 重置视图 =====
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.disposed || zoomCommand.nonce === 0) return;
    const { delta } = zoomCommand;
    const minD = ctx.controls.minDistance;
    const maxD = ctx.controls.maxDistance;

    if (delta === 0) {
      // 重置：回到初始相机位姿，恢复自动旋转
      ctx.focus = {
        fromPos: ctx.camera.position.clone(),
        toPos: new THREE.Vector3(0, 25, 330),
        fromTarget: ctx.controls.target.clone(),
        toTarget: new THREE.Vector3(0, 0, 0),
        start: performance.now(),
        duration: 550,
        resumeAutoRotate: true,
      };
      return;
    }

    // 沿当前视线方向拉近/拉远，钳制在合法距离区间
    const dir = new THREE.Vector3().subVectors(ctx.camera.position, ctx.controls.target);
    const dist = dir.length();
    const nextDist = nextZoom3D(dist, delta, minD, maxD);
    if (Math.abs(nextDist - dist) < 1) return; // 已到边界，忽略
    dir.setLength(nextDist);
    ctx.focus = {
      fromPos: ctx.camera.position.clone(),
      toPos: ctx.controls.target.clone().add(dir),
      fromTarget: ctx.controls.target.clone(),
      toTarget: ctx.controls.target.clone(),
      start: performance.now(),
      duration: 260,
    };
  }, [zoomCommand]);

  return (
    <div className="graph-canvas-3d" ref={mountRef}>
      <div className="canvas3d-tip">🖱 拖动球体移动 · 空白处拖拽旋转 · 滚轮缩放 · [ ] 键缩放 · 0 重置 · 点击球体调控</div>
      <div className="canvas3d-badge">✦ 3D 星系视图</div>
    </div>
  );
}
