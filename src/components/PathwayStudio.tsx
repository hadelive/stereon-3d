import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ArrowLeft, ArrowRight, Hexagon, Loader2, RefreshCw, RotateCcw, Search, Tag } from 'lucide-react';
import type { Locale } from '../i18n';
import type { PathwayRouteId, PathwayStepId } from '../lessonState';
import {
  ADAMANTANE_STAGES,
  ADAMANTANE_TRANSITIONS,
  computeElementFormulaDelta,
  parseCustomSchemeInput,
  PathwayBondHighlight,
  PathwayStageSpec,
  PRELOG_STAGES,
  PRELOG_TRANSITIONS
} from '../chemistry/adamantanePathway';
import { findBundledMolecule } from '../chemistry/bundledMolecules';
import { getElementStyle } from '../chemistry/elements';
import { fetchMoleculeFromPubChem, formatLookupError, ParsedMolecule } from '../chemistry/parsers';
import { buildCacheKey, getCachedMolecule, putCachedMolecule } from '../chemistry/moleculeCache';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  bumpRenderTelemetry,
  createDemandRenderLoop,
  DemandRenderLoop,
  getCompactRenderProfile
} from './webglRenderLoop';

interface PathwayStudioProps {
  locale: Locale;
  presentMode: boolean;
  drawingActive?: boolean;
  initialRoute: PathwayRouteId;
  initialStep: PathwayStepId;
  onRouteChange?: (route: PathwayRouteId) => void;
  onStepChange?: (step: PathwayStepId) => void;
  onSwitchToMechanisms: () => void;
  onSwitchToConformations?: () => void;
  onOpenDiamondCage: () => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

interface CustomResolvedStage {
  label: string;
  reagentToNext?: string;
  mol: ParsedMolecule;
}

const CUSTOM_TEMPLATES: Array<{ label: string; raw: string }> = [
  { label: 'Cyclohexane → Benzene → Adamantane (Offline)', raw: 'cyclohexane -> benzene -> adamantane' },
  { label: 'Benzene → Nitrobenzene → Aniline', raw: 'benzene -[HNO3/H2SO4]-> nitrobenzene -[Fe/HCl]-> aniline' },
  { label: 'Ethanol → Acetaldehyde → Acetic acid', raw: 'ethanol -[CuO, t°]-> acetaldehyde -[O2/Mn2+]-> acetic acid' }
];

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
  initialRoute,
  initialStep,
  onRouteChange,
  onStepChange,
  onSwitchToMechanisms,
  onSwitchToConformations,
  onOpenDiamondCage,
  onViewportChange,
  overlay
}) => {
  const [route, setRoute] = useState<PathwayRouteId>(initialRoute);
  const [step, setStep] = useState<PathwayStepId>(initialStep);
  const [customInput, setCustomInput] = useState<string>('cyclohexane -> benzene -> adamantane');
  const [customStages, setCustomStages] = useState<CustomResolvedStage[]>([]);
  const [customIdx, setCustomIdx] = useState<number>(0);
  const [customLoading, setCustomLoading] = useState<boolean>(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const customReqIdRef = useRef<number>(0);
  const [showCarbonNumbers, setShowCarbonNumbers] = useState<boolean>(true);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const curatedList: readonly PathwayStageSpec[] =
    route === 'prelog' ? PRELOG_STAGES : ADAMANTANE_STAGES;
  const curatedTransitions = route === 'prelog' ? PRELOG_TRANSITIONS : ADAMANTANE_TRANSITIONS;

  const activeCustomStage = route === 'custom' ? customStages[customIdx] ?? null : null;

  const stage: PathwayStageSpec = useMemo(() => {
    if (route === 'custom') {
      if (!activeCustomStage) {
        return {
          id: 'A',
          title: {
            vi: customLoading ? 'Đang tải chuỗi 3D...' : 'Chưa có cấu trúc trong chuỗi tự nhập',
            en: customLoading ? 'Resolving 3D pathway...' : 'No resolved custom structure yet'
          },
          iupacName: '—',
          formula: '—',
          carbonCount: 0,
          hydrogenCount: 0,
          ccEdgeCount: 0,
          doubleBondCount: 0,
          cycleRank: 0,
          atoms: [],
          bonds: [],
          summary: {
            vi: 'Nhập chuỗi phân tử cách nhau bằng dấu -> rồi bấm Dựng 3D.',
            en: 'Enter molecule names separated by -> and click Build 3D.'
          },
          changeSummary: {
            vi: 'Các bước được hiển thị rời rạc theo tọa độ thực từng chất.',
            en: 'Stages render discretely from each molecule’s own coordinates.'
          }
        };
      }
      const m = activeCustomStage.mol;
      const n = m.atoms.length;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const a of m.atoms) {
        sx += a.x;
        sy += a.y;
        sz += a.z;
      }
      const cx = n ? sx / n : 0;
      const cy = n ? sy / n : 0;
      const cz = n ? sz / n : 0;
      const atoms = m.atoms.map((a, idx) => ({
        id: `cust_${idx}`,
        element: a.element as 'C' | 'H' | 'O' | 'Br',
        pos: [a.x - cx, a.y - cy, a.z - cz] as [number, number, number],
        highlighted: a.element !== 'C' && a.element !== 'H'
      }));
      const bonds = m.bonds
        .filter((b) => b.from >= 0 && b.to >= 0 && b.from < n && b.to < n)
        .map((b) => ({
          a: b.from,
          b: b.to,
          order: (b.order >= 2 ? 2 : 1) as 1 | 2,
          highlight: (atoms[b.from].highlighted || atoms[b.to].highlighted
            ? 'formed'
            : 'normal') as PathwayBondHighlight
        }));
      const cCount = m.atoms.filter((a) => a.element === 'C').length;
      const hCount = m.atoms.filter((a) => a.element === 'H').length;
      const ccCount = bonds.filter(
        (b) => atoms[b.a].element === 'C' && atoms[b.b].element === 'C'
      ).length;
      const dblCount = m.bonds.filter((b) => b.order >= 2).length;
      const is2dFallback = m.dimension === 2;
      return {
        id: STEP_ORDER[Math.min(customIdx, 3)],
        title: {
          vi: `Chất ${customIdx + 1}: ${m.name}${is2dFallback ? ' (2D phẳng)' : ''}`,
          en: `Stage ${customIdx + 1}: ${m.name}${is2dFallback ? ' (2D flat fallback)' : ''}`
        },
        iupacName: m.name,
        formula: m.formula,
        carbonCount: cCount,
        hydrogenCount: hCount,
        ccEdgeCount: ccCount,
        doubleBondCount: dblCount,
        cycleRank: Math.max(0, m.bonds.length - n + 1),
        atoms,
        bonds,
        summary: {
          vi: is2dFallback
            ? 'Cảnh báo: PubChem chỉ trả về cấu trúc 2D phẳng cho chất này (chưa có conformer 3D).'
            : `Cấu trúc 3D thực nạp từ ${m.source === 'builtin' ? 'thư viện ngoại tuyến' : 'PubChem 3D'} (nhóm dị nguyên tố được tô sáng màu xanh ngọc).`,
          en: is2dFallback
            ? 'Notice: PubChem returned a flat 2D fallback layout for this compound (no 3D conformer available).'
            : `Real 3D geometry resolved from ${m.source === 'builtin' ? 'bundled offline library' : 'PubChem 3D'} (heteroatoms highlighted in teal).`
        },
        changeSummary: {
          vi: 'Sơ đồ rời rạc: chuyển bước để so sánh công thức, nhóm chức và hình học mà không nội suy giả giữa các phân tử khác nhau.',
          en: 'Discrete transformation scheme: step through stages to compare formulas, functional groups, and geometry without artificial coordinate morphing.'
        }
      };
    }
    return curatedList.find((s) => s.id === step) ?? curatedList[0];
  }, [route, activeCustomStage, customLoading, customIdx, curatedList, step]);

  const stepIndex =
    route === 'custom'
      ? customIdx
      : Math.max(
          0,
          curatedList.findIndex((s) => s.id === stage.id)
        );
  const totalStageCount = route === 'custom' ? customStages.length : curatedList.length;

  useEffect(() => {
    onRouteChange?.(route);
  }, [route, onRouteChange]);

  useEffect(() => {
    onStepChange?.(stage.id);
  }, [stage.id, onStepChange]);

  const resolveCustomScheme = async (rawStr: string) => {
    const parsed = parseCustomSchemeInput(rawStr);
    if (parsed.length < 2) {
      setCustomError(
        locale === 'vi'
          ? 'Nhập ít nhất 2 chất cách nhau bằng dấu -> (ví dụ: benzene -> nitrobenzene -> aniline).'
          : 'Enter at least 2 molecules separated by -> (e.g., benzene -> nitrobenzene -> aniline).'
      );
      return;
    }
    const reqId = ++customReqIdRef.current;
    setCustomLoading(true);
    setCustomError(null);
    const resolved: CustomResolvedStage[] = [];
    let currentQuery = rawStr;
    try {
      for (const item of parsed) {
        if (reqId !== customReqIdRef.current) return;
        currentQuery = item.query;
        const bundled = findBundledMolecule(item.query, 'auto');
        if (bundled) {
          resolved.push({ label: item.query, reagentToNext: item.reagentToNext, mol: bundled });
          continue;
        }
        const cacheKey = buildCacheKey(item.query, 'auto');
        const cached = await getCachedMolecule(cacheKey);
        if (reqId !== customReqIdRef.current) return;
        if (cached) {
          resolved.push({ label: item.query, reagentToNext: item.reagentToNext, mol: cached });
          continue;
        }
        const fetched = await fetchMoleculeFromPubChem(item.query, 'auto');
        if (reqId !== customReqIdRef.current) return;
        await putCachedMolecule(cacheKey, fetched);
        resolved.push({ label: item.query, reagentToNext: item.reagentToNext, mol: fetched });
      }
      if (reqId !== customReqIdRef.current) return;
      setCustomStages(resolved);
      setCustomIdx(0);
    } catch (err) {
      if (reqId !== customReqIdRef.current) return;
      setCustomStages([]);
      setCustomError(formatLookupError(err, currentQuery, locale));
    } finally {
      if (reqId === customReqIdRef.current) {
        setCustomLoading(false);
      }
    }
  };

  // Seed default offline custom scheme immediately when switching to custom route if empty
  useEffect(() => {
    if (route === 'custom' && customStages.length === 0 && !customLoading) {
      void resolveCustomScheme(customInput);
    }
  }, [route]);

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
  const renderLoopRef = useRef<DemandRenderLoop | null>(null);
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

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 10, 30);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const profile = getCompactRenderProfile(width, 1024);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0.5, 4.6, 8.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.maxDpr));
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
        renderLoopRef.current?.requestRender();
      }
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4;
    controls.maxDistance = 34;
    controls.update();
    controlsRef.current = controls;
    const onControlStart = () => {
      onViewportChangeRef.current?.();
      renderLoopRef.current?.requestRender(450);
    };
    const onControlChange = () => renderLoopRef.current?.requestRender();
    const onControlEnd = () => renderLoopRef.current?.requestRender(450);
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);
    controls.addEventListener('end', onControlEnd);

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.15));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.72);
    key.position.set(5, 11, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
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
    const demandLoop = createDemandRenderLoop(() => {
      if (document.hidden || contextLostRef.current) return false;

      controls.enabled = !drawingActiveRef.current;
      controls.update();
      renderer.render(scene, camera);
      bumpRenderTelemetry();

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
      return false;
    });
    renderLoopRef.current = demandLoop;
    demandLoop.requestRender();

    const onVisibilityChange = () => {
      if (!document.hidden) demandLoop.requestRender();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onResize = () => {
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      const nextProfile = getCompactRenderProfile(w, 1024);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, nextProfile.maxDpr));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      fitCameraRef.current();
      demandLoop.requestRender();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    return () => {
      demandLoop.dispose();
      renderLoopRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      ro.disconnect();
      detachLifecycle();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.removeEventListener('end', onControlEnd);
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

    const atomMats = new Map<string, THREE.MeshPhysicalMaterial>();
    const getAtomMat = (el: string, highlighted?: boolean) => {
      const key = `${el}_${highlighted ? 'hi' : 'norm'}_${stage.id}`;
      let m = atomMats.get(key);
      if (!m) {
        const style = getElementStyle(el);
        const col =
          el === 'C' && highlighted
            ? stage.id === 'D' || (route === 'prelog' && stage.id === 'C')
              ? 0xc84324
              : 0x0f766e
            : el === 'H' && highlighted
              ? 0x0f766e
              : style.color;
        m = new THREE.MeshPhysicalMaterial({
          color: col,
          roughness: 0.26,
          clearcoat: 0.42
        });
        atomMats.set(key, m);
      }
      return m;
    };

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
      const style = getElementStyle(atom.element);
      const mesh = new THREE.Mesh(shared.sphere, getAtomMat(atom.element, atom.highlighted));
      mesh.position.copy(vecs[i]);
      mesh.scale.setScalar(atom.element === 'H' ? 0.2 : Math.min(0.42, style.radius * 0.85));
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

    disposablesRef.current = [...atomMats.values(), ...bondMats.values()];
    renderLoopRef.current?.requestRender();
  }, [stage, route]);

  useEffect(() => {
    fitCameraRef.current();
    renderLoopRef.current?.requestRender();
  }, [step, stage, resetSignal]);

  useEffect(() => {
    renderLoopRef.current?.requestRender();
  }, [showCarbonNumbers, drawingActive]);

  const numberedCarbons = useMemo(
    () => stage.atoms.filter((a) => a.carbonNum !== undefined),
    [stage]
  );

  const incomingTransition =
    route !== 'custom' ? curatedTransitions.find((tr) => tr.to === stage.id) ?? null : null;
  const outgoingTransition =
    route !== 'custom' ? curatedTransitions.find((tr) => tr.from === stage.id) ?? null : null;

  const customIncomingDelta =
    route === 'custom' && customIdx > 0 && customStages[customIdx - 1] && activeCustomStage
      ? computeElementFormulaDelta(
          customStages[customIdx - 1].mol.atoms.map((a) => a.element),
          activeCustomStage.mol.atoms.map((a) => a.element)
        )
      : null;

  const isFinalAdamantane =
    (route === 'schleyer' && stage.id === 'D') || (route === 'prelog' && stage.id === 'C');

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
                <span>{locale === 'vi' ? 'Cơ chế 3D' : '3D Mechanisms'}</span>
              </button>
              {onSwitchToConformations && (
                <button type="button" className="float-tab" onClick={onSwitchToConformations}>
                  <span>{locale === 'vi' ? 'Cấu dạng 3D' : 'Conformations'}</span>
                </button>
              )}
              <button type="button" className="float-tab is-active" aria-current="page">
                <span>{locale === 'vi' ? 'Sơ đồ tổng hợp' : 'Pathway'}</span>
              </button>
            </nav>

            <div className="float-equation">
              {stage.title[locale]} ({stage.formula})
            </div>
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

        <div className="stage-tools" role="toolbar" aria-label={locale === 'vi' ? 'Công cụ 3D' : '3D tools'}>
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

        <div className="reaction-ruler-dock">
          <div className="pathway-stepper-bar">
            <button
              type="button"
              className="hud-btn"
              disabled={stepIndex <= 0}
              aria-label={locale === 'vi' ? 'Bước trước' : 'Previous stage'}
              onClick={() => {
                if (route === 'custom') {
                  setCustomIdx((i) => Math.max(0, i - 1));
                } else {
                  setStep(curatedList[Math.max(0, stepIndex - 1)].id);
                }
              }}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Trước' : 'Prev'}</span>
            </button>

            <div className="pathway-nodes" role="group" aria-label={locale === 'vi' ? 'Chuỗi phản ứng 3D' : '3D reaction stages'}>
              {route === 'custom'
                ? customStages.map((st, idx) => (
                    <React.Fragment key={`${st.mol.name}-${idx}`}>
                      <button
                        type="button"
                        className={`mini-chip pathway-node-btn ${customIdx === idx ? 'is-active' : ''}`}
                        aria-pressed={customIdx === idx}
                        onClick={() => setCustomIdx(idx)}
                      >
                        <span className="mono-figure">{idx + 1}</span>
                        <span className="pathway-node-formula">{st.mol.name}</span>
                      </button>
                      {idx < customStages.length - 1 && (
                        <span className="pathway-arrow-sep" aria-hidden="true">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))
                : curatedList.map((st, idx) => (
                    <React.Fragment key={st.id}>
                      <button
                        type="button"
                        className={`mini-chip pathway-node-btn ${stage.id === st.id ? 'is-active' : ''}`}
                        aria-pressed={stage.id === st.id}
                        onClick={() => setStep(st.id)}
                      >
                        <span className="mono-figure">{st.id}</span>
                        <span className="pathway-node-formula">{st.formula}</span>
                      </button>
                      {idx < curatedList.length - 1 && (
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
              disabled={stepIndex >= Math.max(0, totalStageCount - 1)}
              aria-label={locale === 'vi' ? 'Bước tiếp' : 'Next stage'}
              onClick={() => {
                if (route === 'custom') {
                  setCustomIdx((i) => Math.min(customStages.length - 1, i + 1));
                } else {
                  setStep(curatedList[Math.min(curatedList.length - 1, stepIndex + 1)].id);
                }
              }}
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
              {route === 'prelog'
                ? locale === 'vi'
                  ? 'Prelog–Seiwerth 1941 (Đề HSGQG 2016)'
                  : 'Prelog–Seiwerth 1941 (2016 Exam Lineage)'
                : route === 'custom'
                  ? locale === 'vi'
                    ? 'Tự dựng sơ đồ chuyển hoá 3D'
                    : 'Custom 3D Pathway Builder'
                  : locale === 'vi'
                    ? 'Tổng hợp Adamantane (Lộ trình Schleyer)'
                    : 'Adamantane Synthesis (Schleyer Route)'}
            </h1>

            <div className="composer-chips" role="group" aria-label="Pathway route" style={{ marginTop: '8px' }}>
              {(
                [
                  ['schleyer', locale === 'vi' ? 'Schleyer (4 bước)' : 'Schleyer (4-step)'],
                  ['prelog', locale === 'vi' ? 'Prelog–Seiwerth (2016)' : 'Prelog–Seiwerth (2016)'],
                  ['custom', locale === 'vi' ? 'Tự nhập sơ đồ' : 'Custom Scheme']
                ] as Array<[PathwayRouteId, string]>
              ).map(([rId, lbl]) => (
                <button
                  key={rId}
                  type="button"
                  className={`mini-chip ${route === rId ? 'is-active' : ''}`}
                  aria-pressed={route === rId}
                  onClick={() => {
                    setRoute(rId);
                    setStep('A');
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {route === 'custom' && (
            <section className="monograph-section">
              <h2 className="section-heading">
                {locale === 'vi' ? 'Nhập chuỗi chất A → B → C' : 'Enter Sequence A → B → C'}
              </h2>
              <form
                className="custom-scheme-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void resolveCustomScheme(customInput);
                }}
              >
                <label className="sr-only" htmlFor="custom-pathway-input">
                  {locale === 'vi' ? 'Chuỗi phản ứng 3D' : 'Custom 3D pathway sequence'}
                </label>
                <input
                  id="custom-pathway-input"
                  type="text"
                  className="explorer-input"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder={'benzene -> nitrobenzene -> aniline'}
                />
                <button type="submit" className="btn-vermilion" disabled={customLoading}>
                  {customLoading ? (
                    <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                  ) : (
                    <Search size={14} aria-hidden="true" />
                  )}
                  <span>{locale === 'vi' ? 'Dựng 3D' : 'Build 3D'}</span>
                </button>
              </form>
              <div className="composer-chips" style={{ marginTop: '8px' }}>
                {CUSTOM_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    className="mini-chip"
                    onClick={() => {
                      setCustomInput(tpl.raw);
                      void resolveCustomScheme(tpl.raw);
                    }}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
              {customError && <p className="error-inline" style={{ marginTop: '8px' }}>{customError}</p>}
              {customIncomingDelta && (
                <div className="cage-callout" role="note" style={{ marginTop: '8px' }}>
                  <div className="cage-callout-head">
                    <strong className="mono-figure">
                      {customStages[customIdx - 1]?.mol.formula} → {activeCustomStage?.mol.formula}
                    </strong>
                    <span className="provenance-tag mono-figure">{customIncomingDelta}</span>
                  </div>
                  {customStages[customIdx - 1]?.reagentToNext && (
                    <p className="body-copy-sm">
                      {locale === 'vi' ? 'Tác nhân: ' : 'Reagent: '}
                      <strong>{customStages[customIdx - 1]?.reagentToNext}</strong>
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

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
                <span className="stat-label">
                  {route === 'prelog'
                    ? locale === 'vi'
                      ? 'Nối đôi (C=O)'
                      : 'Double bonds (C=O)'
                    : locale === 'vi'
                      ? 'Liên kết đôi'
                      : 'Double bonds'}
                </span>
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

            {isFinalAdamantane && (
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
