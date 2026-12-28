import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ArrowLeft, ArrowRight, Hexagon, RefreshCw, RotateCcw, Tag } from 'lucide-react';
import type { Locale } from '../i18n';
import type { PathwayStepId } from '../lessonState';
import {
  ADAMANTANE_STAGES,
  ADAMANTANE_TRANSITIONS,
  getPathwayStage,
  PathwayBondHighlight
} from '../chemistry/adamantanePathway';
import { attachWebglContextLifecycle } from './webglLifecycle';

interface PathwayStudioProps {
  locale: Locale;
  presentMode: boolean;
  drawingActive?: boolean;
  initialStep: PathwayStepId;
  onStepChange?: (step: PathwayStepId) => void;
  onSwitchToMechanisms: () => void;
  onOpenDiamondCage: () => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

const STEP_ORDER: readonly PathwayStepId[] = ['A', 'B', 'C', 'D'];
const UP_VEC = new THREE.Vector3(0, 1, 0);

function setCylinderBetween(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, radius: number) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP_VEC, dir.normalize());
  mesh.scale.set(radius, len, radius);
}

function createPathwayFloorGrid(halfExtent = 6): THREE.LineSegments {
  const verts: number[] = [];
  for (let i = -halfExtent; i <= halfExtent; i++) {
    verts.push(i, 0, -halfExtent, i, 0, halfExtent);
    verts.push(-halfExtent, 0, i, halfExtent, 0, i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xbcb4a4,
    transparent: true,
    opacity: 0.3,
    depthWrite: false
  });
  return new THREE.LineSegments(geo, mat);
}

function bondColorForHighlight(h: PathwayBondHighlight): number {
  if (h === 'formed') return 0x0f766e;
  if (h === 'order-changed') return 0xd97706;
  if (h === 'rearranged') return 0xc84324;
  return 0x52525b;
}

export const PathwayStudio: React.FC<PathwayStudioProps> = ({
  locale,
  presentMode,
  drawingActive = false,
  initialStep,
  onStepChange,
  onSwitchToMechanisms,
  onOpenDiamondCage,
  onViewportChange,
  overlay
}) => {
  const [step, setStep] = useState<PathwayStepId>(initialStep);
  const [showCarbonNumbers, setShowCarbonNumbers] = useState<boolean>(true);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const stage = useMemo(() => getPathwayStage(step), [step]);
  const stepIndex = STEP_ORDER.indexOf(step);

  useEffect(() => {
    onStepChange?.(step);
  }, [step, onStepChange]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const molGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sharedGeoRef = useRef<{
    sphere: THREE.SphereGeometry;
    cyl: THREE.CylinderGeometry;
  } | null>(null);
  const disposablesRef = useRef<THREE.Material[]>([]);
  const contextLostRef = useRef<boolean>(false);
  const drawingActiveRef = useRef<boolean>(drawingActive);
  drawingActiveRef.current = drawingActive;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const liveStageRef = useRef({ stage, showCarbonNumbers });
  liveStageRef.current = { stage, showCarbonNumbers };

  const fitCameraRef = useRef<() => void>(() => {});
  fitCameraRef.current = () => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const container = containerRef.current;
    if (!cam || !ctrl || !container) return;
    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 320);
    const aspect = w / h;
    const vFov = (cam.fov * Math.PI) / 180;
    const tanV = Math.tan(vFov / 2);
    const tanH = tanV * aspect;

    let maxX = 0;
    let maxY = 0;
    let maxZ = 0;
    for (const a of stage.atoms) {
      maxX = Math.max(maxX, Math.abs(a.pos[0]));
      maxY = Math.max(maxY, Math.abs(a.pos[1]));
      maxZ = Math.max(maxZ, Math.abs(a.pos[2]));
    }
    const spanX = maxX + 0.9;
    const spanY = Math.max(maxY, maxZ) + 1.0;
    const dist = Math.max(8.4, (spanX / tanH) * 1.18, (spanY / tanV) * 1.24);
    const dir = new THREE.Vector3(step === 'A' ? 0.04 : 0.08, step === 'A' ? 0.56 : 0.44, 0.85).normalize();
    cam.position.copy(dir.multiplyScalar(dist));
    ctrl.target.set(0, 0, 0);
    ctrl.update();
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 10, 30);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0.5, 4.6, 8.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const detachLifecycle = attachWebglContextLifecycle(renderer.domElement, {
      onLost: () => {
        contextLostRef.current = true;
        setContextLost(true);
      },
      onRestored: () => {
        contextLostRef.current = false;
        setContextLost(false);
      }
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4;
    controls.maxDistance = 34;
    controls.update();
    controlsRef.current = controls;
    const onControlStart = () => onViewportChangeRef.current?.();
    controls.addEventListener('start', onControlStart);

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.15));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.72);
    key.position.set(5, 11, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fill.position.set(-7, 3, 5);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.58);
    rim.position.set(0, 6, -8);
    scene.add(rim);

    const floorGeo = new THREE.PlaneGeometry(24, 24);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14, color: 0x24201b });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.85;
    floor.receiveShadow = true;
    scene.add(floor);

    const floorGrid = createPathwayFloorGrid(6);
    floorGrid.position.y = -2.845;
    scene.add(floorGrid);

    const molGroup = new THREE.Group();
    scene.add(molGroup);
    molGroupRef.current = molGroup;

    sharedGeoRef.current = {
      sphere: new THREE.SphereGeometry(1, 28, 20),
      cyl: new THREE.CylinderGeometry(1, 1, 1, 16)
    };

    const proj = new THREE.Vector3();
    let rafId = 0;
    const renderLoop = () => {
      rafId = requestAnimationFrame(renderLoop);
      if (document.hidden || contextLostRef.current) return;

      controls.enabled = !drawingActiveRef.current;
      controls.update();
      renderer.render(scene, camera);

      const lblEl = labelLayerRef.current;
      const cur = liveStageRef.current;
      if (lblEl && cur.showCarbonNumbers) {
        const w = container.clientWidth;
        const h = container.clientHeight;
        const carbons = cur.stage.atoms.filter((a) => a.carbonNum !== undefined);
        const children = lblEl.children;
        for (let i = 0; i < carbons.length; i++) {
          const el = children[i] as HTMLElement | undefined;
          if (!el) continue;
          const a = carbons[i];
          proj.set(a.pos[0], a.pos[1] + 0.34, a.pos[2]).project(camera);
          if (proj.z < -1 || proj.z > 1) {
            el.style.opacity = '0';
            continue;
          }
          const sx = ((proj.x + 1) * 0.5) * w;
          const sy = ((1 - proj.y) * 0.5) * h;
          el.style.opacity = '1';
          el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
        }
      }
    };
    renderLoop();

    const onResize = () => {
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      fitCameraRef.current();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      detachLifecycle();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      key.shadow.map?.dispose();
      disposablesRef.current.forEach((m) => m.dispose());
      disposablesRef.current = [];
      sharedGeoRef.current?.sphere.dispose();
      sharedGeoRef.current?.cyl.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorGrid.geometry.dispose();
      (floorGrid.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Build discrete 3D structure for the selected stage (no continuous coordinate morphing)
  useEffect(() => {
    const grp = molGroupRef.current;
    const shared = sharedGeoRef.current;
    if (!grp || !shared) return;

    while (grp.children.length > 0) {
      grp.remove(grp.children[0]);
    }
    disposablesRef.current.forEach((m) => m.dispose());
    disposablesRef.current = [];

    const cMat = new THREE.MeshPhysicalMaterial({
      color: 0x2c2d31,
      roughness: 0.24,
      clearcoat: 0.45
    });
    const cHighMat = new THREE.MeshPhysicalMaterial({
      color: step === 'D' ? 0xc84324 : 0x0f766e,
      roughness: 0.24,
      clearcoat: 0.48
    });
    const hMat = new THREE.MeshPhysicalMaterial({
      color: 0xe7e5df,
      roughness: 0.3,
      clearcoat: 0.3
    });
    const hHighMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f766e,
      roughness: 0.26,
      clearcoat: 0.4
    });

    const bondMats = new Map<PathwayBondHighlight, THREE.MeshPhysicalMaterial>();
    const getBondMat = (h: PathwayBondHighlight) => {
      let m = bondMats.get(h);
      if (!m) {
        m = new THREE.MeshPhysicalMaterial({
          color: bondColorForHighlight(h),
          roughness: 0.34
        });
        bondMats.set(h, m);
      }
      return m;
    };

    const vecs = stage.atoms.map((a) => new THREE.Vector3(a.pos[0], a.pos[1], a.pos[2]));

    stage.atoms.forEach((atom, i) => {
      const mat =
        atom.element === 'C'
          ? atom.highlighted
            ? cHighMat
            : cMat
          : atom.highlighted
            ? hHighMat
            : hMat;
      const mesh = new THREE.Mesh(shared.sphere, mat);
      mesh.position.copy(vecs[i]);
      mesh.scale.setScalar(atom.element === 'C' ? 0.34 : 0.2);
      mesh.castShadow = true;
      grp.add(mesh);
    });

    stage.bonds.forEach((b) => {
      const pa = vecs[b.a];
      const pb = vecs[b.b];
      const mat = getBondMat(b.highlight);
      const isStrong = b.highlight !== 'normal';
      if (b.order === 2) {
        const dir = new THREE.Vector3().subVectors(pb, pa).normalize();
        const perp = new THREE.Vector3(0, 1, 0);
        if (Math.abs(dir.dot(perp)) > 0.9) perp.set(0, 0, 1);
        perp.crossVectors(dir, perp).normalize().multiplyScalar(0.068);
        const m1 = new THREE.Mesh(shared.cyl, mat);
        setCylinderBetween(m1, pa.clone().add(perp), pb.clone().add(perp), isStrong ? 0.068 : 0.056);
        const m2 = new THREE.Mesh(shared.cyl, mat);
        setCylinderBetween(m2, pa.clone().sub(perp), pb.clone().sub(perp), isStrong ? 0.068 : 0.056);
        grp.add(m1, m2);
      } else {
        const m = new THREE.Mesh(shared.cyl, mat);
        setCylinderBetween(m, pa, pb, isStrong ? 0.092 : 0.072);
        grp.add(m);
      }
    });

    disposablesRef.current = [cMat, cHighMat, hMat, hHighMat, ...bondMats.values()];
  }, [stage, step]);

  useEffect(() => {
    fitCameraRef.current();
  }, [step, stage, resetSignal]);

  const numberedCarbons = useMemo(
    () => stage.atoms.filter((a) => a.carbonNum !== undefined),
    [stage]
  );

  const incomingTransition = ADAMANTANE_TRANSITIONS.find((tr) => tr.to === step) ?? null;
  const outgoingTransition = ADAMANTANE_TRANSITIONS.find((tr) => tr.from === step) ?? null;

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section
        className="studio-stage"
        aria-label={locale === 'vi' ? 'Sơ đồ chuyển hoá 3D' : '3D Transformation Scheme'}
      >
        <div className="viewport-canvas-region">
          <div ref={containerRef} className="three-canvas-host" />

          {showCarbonNumbers && numberedCarbons.length > 0 && (
            <div ref={labelLayerRef} className="cip-badge-layer" aria-hidden="true">
              {numberedCarbons.map((c) => (
                <span key={c.id} className="pathway-c-badge">
                  C{c.carbonNum}
                </span>
              ))}
            </div>
          )}

          <div className="stage-float-tl">
            <nav className="float-index" aria-label={locale === 'vi' ? 'Chế độ phản ứng' : 'Reaction modes'}>
              <button type="button" className="float-tab" onClick={onSwitchToMechanisms}>
                <span>{locale === 'vi' ? 'Cơ chế 3D' : 'Mechanisms'}</span>
              </button>
              <button type="button" className="float-tab is-active" aria-current="page">
                <span>{locale === 'vi' ? 'Sơ đồ chuyển hoá 3D' : '3D Pathway Scheme'}</span>
              </button>
            </nav>

            <div className="float-equation">
              {stage.title[locale]} ({stage.formula})
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
            {step !== 'D' && (
              <button
                type="button"
                className={`hud-btn ${showCarbonNumbers ? 'is-active' : ''}`}
                aria-pressed={showCarbonNumbers}
                onClick={() => setShowCarbonNumbers((v) => !v)}
              >
                <Tag size={14} aria-hidden="true" />
                <span>{locale === 'vi' ? 'Số thứ tự C' : 'Carbon IDs'}</span>
              </button>
            )}
            <button
              type="button"
              className="hud-btn"
              aria-label={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset view'}
              title={locale === 'vi' ? 'Đặt lại góc nhìn' : 'Reset view'}
              onClick={() => setResetSignal((n) => n + 1)}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          </div>

          {overlay}

          {contextLost && (
            <div className="webgl-lost-banner" role="alert">
              <span>
                {locale === 'vi'
                  ? 'Ngữ cảnh đồ hoạ 3D tạm gián đoạn.'
                  : '3D graphics context was interrupted.'}
              </span>
              <button
                type="button"
                className="hud-btn"
                onClick={() => window.location.reload()}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>{locale === 'vi' ? 'Khôi phục' : 'Reload'}</span>
              </button>
            </div>
          )}

          <div className="canvas-whisper">
            {locale === 'vi'
              ? 'Các mốc cấu trúc 3D rời rạc (không nội suy nguyên tử giả giữa các giai đoạn tổng hợp).'
              : 'Discrete 3D synthesis snapshots (no artificial atom morphing between distinct topologies).'}
          </div>
        </div>

        <div className="reaction-ruler-dock">
          <div className="pathway-stepper-bar">
            <button
              type="button"
              className="hud-btn"
              disabled={stepIndex <= 0}
              aria-label={locale === 'vi' ? 'Bước trước' : 'Previous stage'}
              onClick={() => setStep(STEP_ORDER[Math.max(0, stepIndex - 1)])}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Trước' : 'Prev'}</span>
            </button>

            <div className="pathway-nodes" role="group" aria-label={locale === 'vi' ? 'Chuỗi A → B → C → D' : 'Stages A to D'}>
              {ADAMANTANE_STAGES.map((st, idx) => (
                <React.Fragment key={st.id}>
                  <button
                    type="button"
                    className={`mini-chip pathway-node-btn ${step === st.id ? 'is-active' : ''}`}
                    aria-pressed={step === st.id}
                    onClick={() => setStep(st.id)}
                  >
                    <span className="mono-figure">{st.id}</span>
                    <span className="pathway-node-formula">{st.formula}</span>
                  </button>
                  {idx < ADAMANTANE_STAGES.length - 1 && (
                    <span className="pathway-arrow-sep" aria-hidden="true">
                      →
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>

            <button
              type="button"
              className="hud-btn"
              disabled={stepIndex >= STEP_ORDER.length - 1}
              aria-label={locale === 'vi' ? 'Bước tiếp' : 'Next stage'}
              onClick={() =>
                setStep(STEP_ORDER[Math.min(STEP_ORDER.length - 1, stepIndex + 1)])
              }
            >
              <span>{locale === 'vi' ? 'Tiếp' : 'Next'}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">
              {locale === 'vi'
                ? 'Tổng hợp Adamantane (Lộ trình Schleyer)'
                : 'Adamantane Synthesis (Schleyer Route)'}
            </h1>
            <p className="body-copy-sm">
              {locale === 'vi'
                ? 'Bài học lấy cảm hứng đề HSGQG 2016 (đề gốc dùng sơ đồ Prelog–Seiwerth; bản 3D này dùng lộ trình Schleyer 1957 4 bước gọn rõ để đối chiếu cấu trúc).'
                : 'Olympiad-inspired pathway (the 2016 exam used Prelog–Seiwerth; this 4-stage 3D lesson uses Schleyer’s 1957 route for crisp topological contrast).'}
            </p>
          </div>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Thông số cấu trúc giai đoạn ' + step : `Stage ${step} Topology`}
            </h2>
            <div className="stat-pair-grid">
              <div className="stat-box">
                <span className="stat-label">{locale === 'vi' ? 'Công thức' : 'Formula'}</span>
                <span className="stat-value mono-figure">{stage.formula}</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">{locale === 'vi' ? 'Số vòng độc lập' : 'Cycle rank'}</span>
                <span className="stat-value mono-figure">{stage.cycleRank}</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">{locale === 'vi' ? 'Liên kết C–C' : 'C–C bonds'}</span>
                <span className="stat-value mono-figure">{stage.ccEdgeCount}</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">{locale === 'vi' ? 'Nối đôi C=C' : 'C=C double bonds'}</span>
                <span className="stat-value mono-figure">{stage.doubleBondCount}</span>
              </div>
            </div>
            <p className="body-copy-sm" style={{ marginTop: '8px', color: 'var(--text-muted)' }}>
              IUPAC: <span className="mono-figure">{stage.iupacName}</span>
            </p>
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Biến đổi liên kết & Tác nhân' : 'Bond Changes & Reagents'}
            </h2>
            <p className="body-copy-sm">{stage.summary[locale]}</p>
            <p className="body-copy-sm" style={{ marginTop: '8px' }}>
              {stage.changeSummary[locale]}
            </p>

            {incomingTransition && (
              <div className="cage-callout" role="note" style={{ marginTop: '10px' }}>
                <div className="cage-callout-head">
                  <strong className="mono-figure">
                    {incomingTransition.from} → {incomingTransition.to}
                  </strong>
                  <span className="provenance-tag">
                    {incomingTransition.reactionType[locale]}
                  </span>
                </div>
                <p className="body-copy-sm">
                  <strong>{incomingTransition.reagents[locale]}</strong> ({incomingTransition.conditions[locale]})
                </p>
                <p className="body-copy-sm" style={{ marginTop: '4px', color: 'var(--text-muted)' }}>
                  {incomingTransition.note[locale]}
                </p>
              </div>
            )}

            {outgoingTransition && (
              <div className="cage-callout" role="note" style={{ marginTop: '10px' }}>
                <div className="cage-callout-head">
                  <strong className="mono-figure">
                    {locale === 'vi' ? 'Bước kế: ' : 'Next: '}
                    {outgoingTransition.from} → {outgoingTransition.to}
                  </strong>
                  <span className="provenance-tag">
                    {outgoingTransition.reactionType[locale]}
                  </span>
                </div>
                <p className="body-copy-sm">
                  <strong>{outgoingTransition.reagents[locale]}</strong> ({outgoingTransition.conditions[locale]})
                </p>
              </div>
            )}

            {step === 'D' && (
              <div style={{ marginTop: '12px' }}>
                <button type="button" className="btn-vermilion" onClick={onOpenDiamondCage}>
                  <Hexagon size={14} aria-hidden="true" />
                  <span>
                    {locale === 'vi'
                      ? 'Mở khung Adamantane trong mạng Kim cương'
                      : 'Inspect Adamantane Cage in Diamond Lattice'}
                  </span>
                </button>
              </div>
            )}
          </section>
        </aside>
      )}
    </main>
  );
};

export default PathwayStudio;
