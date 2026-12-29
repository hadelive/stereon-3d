import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ReactionMechanism, Vec3 } from '../chemistry/types';
import { getElementStyle } from '../chemistry/elements';
import { angleDeg, distance3 } from '../chemistry/math';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  bumpRenderTelemetry,
  createDemandRenderLoop,
  DemandRenderLoop,
  getCompactRenderProfile,
  syncShadowMapSize
} from './webglRenderLoop';
import type { Locale } from '../i18n';
import {
  buildDragAxis,
  DragOutcome,
  finishDrag,
  moveDrag,
  Point2,
  ReactionDragState
} from './reactionDrag';

export type CameraPreset = 'default' | 'newman' | 'orbital';
export type LabelMode = 'focus' | 'all' | 'off';

export interface Sn2DragBinding {
  enabled: boolean;
  onStart: (startT: number) => void;
  onProgress: (t: number) => void;
  onFinish: (outcome: DragOutcome) => void;
  onEndOnChange?: (endOn: boolean) => void;
}

interface MoleculeViewer3DProps {
  reaction: ReactionMechanism;
  locale?: Locale;
  t: number;
  showOrbitals: boolean;
  showLabels: boolean;
  labelMode?: LabelMode;
  showGuides: boolean;
  showRulers: boolean;
  showVdw: boolean;
  autoRotate: boolean;
  drawingActive?: boolean;
  cameraPreset: CameraPreset;
  selectedAtomId: string | null;
  onSelectAtom: (atomId: string | null) => void;
  onViewportChange?: () => void;
  sn2Drag?: Sn2DragBinding;
  resetSignal: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const REACTING_ROLES = new Set(['center', 'nucleophile', 'leaving', 'electrophile', 'catalyst']);

/**
 * Adaptive physical scale bar interval (0.2 / 0.5 / 1 / 2 / 5 / 10 Å):
 * ALWAYS renders the exact true projected pixel width for the displayed interval (zero clamping lie!).
 */
function chooseAdaptiveScaleBar(pxPerAngstrom: number): { widthPx: number; label: string } {
  const candidates = [0.2, 0.5, 1, 2, 5, 10];
  let best = candidates[2];
  let bestScore = Infinity;
  for (const c of candidates) {
    const px = c * pxPerAngstrom;
    const penalty = px < 36 || px > 136 ? 1000 : 0;
    const score = Math.abs(px - 76) + penalty;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return {
    widthPx: best * pxPerAngstrom,
    label: `${best.toFixed(1)} Å`
  };
}

function getRawCameraPose(reaction: ReactionMechanism, preset: CameraPreset): { pos: Vec3; target: Vec3 } {
  const baseId = reaction.id.startsWith('sn2-walden') ? 'sn2-walden' : reaction.id;
  if (preset === 'newman') {
    if (baseId === 'e2-antiperiplanar') return { pos: [-6.8, 0.08, 0.08], target: [0, 0, 0] };
    if (baseId === 'aldol-zimmerman-traxler') return { pos: [-4.8, -2.1, 4.9], target: [0.45, -0.05, 0.9] };
    if (baseId === 'carbonyl-burgi-dunitz') return { pos: [-2.9, 0.15, -6.6], target: [-0.35, -0.1, -0.6] };
    if (baseId === 'diels-alder-endo') return { pos: [0.1, 8.6, 0.8], target: [0, 0, -0.2] };
    if (baseId === 'pt-square-planar') return { pos: [0.2, 0.15, 9.2], target: [0.1, 0, 0] };
    return { pos: [-8.2, 0.25, 0.35], target: [0, 0, 0] };
  }
  if (preset === 'orbital') {
    if (baseId === 'sn2-walden') return { pos: [0, 0.2, 9.0], target: [0, -0.2, 0] };
    if (baseId === 'e2-antiperiplanar') return { pos: [0, 0.2, 9.2], target: [0, 0.1, 0] };
    if (baseId === 'diels-alder-endo') return { pos: [8.4, 0.3, 0.4], target: [0, 0, -0.2] };
    if (baseId === 'carbonyl-burgi-dunitz') return { pos: [0.1, 0.7, 8.0], target: [-0.15, 0.3, -0.2] };
    if (baseId === 'aldol-zimmerman-traxler') return { pos: [0.2, 1.4, 9.6], target: [0.2, -0.2, 0.1] };
  }
  return { pos: reaction.cameraPosition, target: reaction.cameraTarget };
}

/**
 * Projected Adaptive Camera Framing:
 * Projects every trajectory atom sphere into camera-local (right, up, forward) coordinates
 * across the entire reaction path so elongated reactions fill ~68-74% of viewport width
 * (much larger & sharper on mobile/tablet) without clipping any atom at any t in [0, 1].
 */
function computeProjectedCameraPose(
  reaction: ReactionMechanism,
  preset: CameraPreset,
  aspect: number
): { pos: Vec3; target: Vec3; maxDist: number; minY: number } {
  const raw = getRawCameraPose(reaction, preset);
  const tVec = new THREE.Vector3(...raw.target);
  const pVec = new THREE.Vector3(...raw.pos);
  const viewDir = new THREE.Vector3().subVectors(pVec, tVec).normalize();
  const camRight = new THREE.Vector3().crossVectors(UP, viewDir);
  if (camRight.lengthSq() < 1e-4) camRight.set(1, 0, 0);
  camRight.normalize();
  const camUp = new THREE.Vector3().crossVectors(viewDir, camRight).normalize();

  const sampleTs = [0, 0.18, 0.35, reaction.energy.tsT, 0.68, 0.85, 1];
  let minR = Infinity;
  let maxR = -Infinity;
  let minU = Infinity;
  let maxU = -Infinity;
  let maxTowardCam = 0;
  let minY = Infinity;
  const rel = new THREE.Vector3();

  for (const st of sampleTs) {
    for (const atom of reaction.atoms) {
      const ap = atom.pos(st);
      const rad = getElementStyle(atom.element).radius + 0.18;
      minY = Math.min(minY, ap[1] - rad);
      rel.set(ap[0] - tVec.x, ap[1] - tVec.y, ap[2] - tVec.z);
      const rCoord = rel.dot(camRight);
      const uCoord = rel.dot(camUp);
      const fCoord = rel.dot(viewDir);
      minR = Math.min(minR, rCoord - rad);
      maxR = Math.max(maxR, rCoord + rad);
      minU = Math.min(minU, uCoord - rad);
      maxU = Math.max(maxU, uCoord + rad);
      maxTowardCam = Math.max(maxTowardCam, fCoord + rad);
    }
  }

  if (!Number.isFinite(minR)) {
    return { pos: raw.pos, target: raw.target, maxDist: 22, minY: -2.0 };
  }

  // Re-center target slightly in camera plane to eliminate wasted side margins
  const centerShiftR = (minR + maxR) * 0.5;
  const centerShiftU = (minU + maxU) * 0.5;
  const fittedTarget = tVec
    .clone()
    .addScaledVector(camRight, centerShiftR * 0.55)
    .addScaledVector(camUp, centerShiftU * 0.45);

  const halfW = Math.max(1.8, (maxR - minR) * 0.5);
  const halfH = Math.max(1.6, (maxU - minU) * 0.5);

  const vFovRad = (38 * Math.PI) / 180;
  const tanHalfV = Math.tan(vFovRad / 2);
  const tanHalfH = tanHalfV * Math.max(0.55, aspect);

  // Fill ~74% width and ~56% height (reserving space for top nav & bottom controls + offset dimension lines)
  const distW = halfW / (tanHalfH * 0.78) + maxTowardCam * 0.55;
  const distH = halfH / (tanHalfV * 0.58) + maxTowardCam * 0.55;
  const desiredDist = Math.max(5.2, distW, distH);

  const fittedPos = fittedTarget.clone().addScaledVector(viewDir, desiredDist);
  const maxSpan = Math.max(halfW, halfH);

  return {
    pos: [fittedPos.x, fittedPos.y, fittedPos.z],
    target: [fittedTarget.x, fittedTarget.y, fittedTarget.z],
    maxDist: Math.max(22, maxSpan * 6.5, desiredDist * 1.45),
    minY
  };
}

function createOrbitalLobeGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 32;
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI;
    const y = i / steps;
    const r = Math.sin(theta) * Math.pow(Math.sin(theta * 0.5), 0.72);
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  return new THREE.LatheGeometry(pts, 36);
}

/** 1.0 Å architectural floor grid with subtly accented 5.0 Å major lines */
function createAccentedFloorGrid(halfExtent = 10): THREE.Group {
  const grp = new THREE.Group();
  const minorVerts: number[] = [];
  const majorVerts: number[] = [];

  for (let i = -halfExtent; i <= halfExtent; i++) {
    const bucket = i % 5 === 0 ? majorVerts : minorVerts;
    bucket.push(i, 0, -halfExtent, i, 0, halfExtent);
    bucket.push(-halfExtent, 0, i, halfExtent, 0, i);
  }

  const minorGeo = new THREE.BufferGeometry();
  minorGeo.setAttribute('position', new THREE.Float32BufferAttribute(minorVerts, 3));
  const minorMat = new THREE.LineBasicMaterial({
    color: 0xc2baa9,
    transparent: true,
    opacity: 0.28,
    depthWrite: false
  });
  grp.add(new THREE.LineSegments(minorGeo, minorMat));

  const majorGeo = new THREE.BufferGeometry();
  majorGeo.setAttribute('position', new THREE.Float32BufferAttribute(majorVerts, 3));
  const majorMat = new THREE.LineBasicMaterial({
    color: 0xa1998a,
    transparent: true,
    opacity: 0.44,
    depthWrite: false
  });
  grp.add(new THREE.LineSegments(majorGeo, majorMat));
  return grp;
}

function setCylinderTransform(
  mesh: THREE.Object3D,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number
) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.position.copy(start).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.scale.set(radius, len, radius);
}

interface ProjectedLabel {
  id: string;
  text: string;
  role?: string;
  priority: boolean;
}

interface SpatialMeasureSpec {
  id: string;
  kind: 'distance' | 'angle';
  atomIds: string[];
  accent: 'forming' | 'breaking' | 'angle' | 'neutral';
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function setAttr(el: Element, name: string, val: string | number) {
  el.setAttribute(name, String(val));
}

export const MoleculeViewer3D: React.FC<MoleculeViewer3DProps> = ({
  reaction,
  locale = 'vi',
  t,
  showOrbitals,
  showLabels,
  labelMode,
  showGuides,
  showRulers,
  showVdw,
  autoRotate,
  drawingActive = false,
  cameraPreset,
  selectedAtomId,
  onSelectAtom,
  onViewportChange,
  sn2Drag,
  resetSignal
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const dimSvgRef = useRef<SVGSVGElement | null>(null);
  const angleLayerRef = useRef<HTMLDivElement | null>(null);
  const dragRingRef = useRef<HTMLDivElement | null>(null);
  const scaleBarFillRef = useRef<HTMLDivElement | null>(null);
  const scaleBarLabelRef = useRef<HTMLSpanElement | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const camGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const floorGroupRef = useRef<THREE.Group | null>(null);
  const floorGridRef = useRef<THREE.Group | null>(null);
  const moleculeGroupRef = useRef<THREE.Group | null>(null);
  const vdwGroupRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRef = useRef<THREE.Group | null>(null);
  const guideGroupRef = useRef<THREE.Group | null>(null);
  const spatialGroupRef = useRef<THREE.Group | null>(null);
  const selectionHaloRef = useRef<THREE.Mesh | null>(null);
  const floorYRef = useRef<number>(-3.1);
  const lastDimSidesRef = useRef<Map<string, 1 | -1>>(new Map());

  const spatialSpecs = useMemo<SpatialMeasureSpec[]>(() => {
    const out: SpatialMeasureSpec[] = [];
    for (const r of reaction.readouts) {
      if (!r.showIn3D) continue;
      if (r.kind === 'distance' && r.atomIds.length === 2) {
        const matchedBond = reaction.bonds.find(
          (b) =>
            (b.from === r.atomIds[0] && b.to === r.atomIds[1]) ||
            (b.from === r.atomIds[1] && b.to === r.atomIds[0])
        );
        const accent =
          matchedBond?.kind === 'forming'
            ? 'forming'
            : matchedBond?.kind === 'breaking'
              ? 'breaking'
              : 'neutral';
        out.push({ id: r.id, kind: 'distance', atomIds: r.atomIds, accent });
      } else if (r.kind === 'angle' && r.atomIds.length === 3) {
        out.push({ id: r.id, kind: 'angle', atomIds: r.atomIds, accent: 'angle' });
      }
    }
    return out;
  }, [reaction]);

  const distanceSpecs = useMemo(
    () => spatialSpecs.filter((s) => s.kind === 'distance'),
    [spatialSpecs]
  );
  const angleSpecs = useMemo(
    () => spatialSpecs.filter((s) => s.kind === 'angle'),
    [spatialSpecs]
  );

  // Compute live angle strings and collinear flag (e.g. SN2 invariant 180.0°)
  const angleReadings = useMemo(() => {
    const posMap = new Map<string, Vec3>();
    for (const a of reaction.atoms) posMap.set(a.id, a.pos(t));
    return angleSpecs.map((sp) => {
      const a = posMap.get(sp.atomIds[0]);
      const b = posMap.get(sp.atomIds[1]);
      const c = posMap.get(sp.atomIds[2]);
      const deg = a && b && c ? angleDeg(a, b, c) : 0;
      return {
        ...sp,
        deg,
        isLinearAxis: deg > 174,
        text: `${deg.toFixed(1)}°`
      };
    });
  }, [reaction, t, angleSpecs]);

  const distanceReadings = useMemo(() => {
    const posMap = new Map<string, Vec3>();
    for (const a of reaction.atoms) posMap.set(a.id, a.pos(t));
    return distanceSpecs.map((sp) => {
      const a = posMap.get(sp.atomIds[0]);
      const b = posMap.get(sp.atomIds[1]);
      const val = a && b ? distance3(a, b) : 0;
      return { ...sp, dist: val, text: `${val.toFixed(2)} Å` };
    });
  }, [reaction, t, distanceSpecs]);

  const resolvedLabelMode: LabelMode = labelMode ?? (showLabels ? 'focus' : 'off');

  const stateRef = useRef({
    reaction,
    t,
    showOrbitals,
    showLabels,
    labelMode: resolvedLabelMode,
    showGuides,
    showRulers,
    showVdw,
    autoRotate,
    drawingActive,
    cameraPreset,
    selectedAtomId,
    onSelectAtom,
    onViewportChange,
    sn2Drag,
    distanceReadings,
    angleReadings
  });
  stateRef.current = {
    reaction,
    t,
    showOrbitals,
    showLabels,
    labelMode: resolvedLabelMode,
    showGuides,
    showRulers,
    showVdw,
    autoRotate,
    drawingActive,
    cameraPreset,
    selectedAtomId,
    onSelectAtom,
    onViewportChange,
    sn2Drag,
    distanceReadings,
    angleReadings
  };

  const dragStateRef = useRef<ReactionDragState>({ phase: 'idle' });
  const dragCancelRef = useRef<(() => void) | null>(null);
  const renderLoopRef = useRef<DemandRenderLoop | null>(null);
  const lastEndOnRef = useRef<boolean>(false);
  const contextLostRef = useRef<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const cacheRef = useRef<{
    reactionId: string;
    atomMeshes: Map<string, THREE.Mesh>;
    vdwMeshes: Map<string, THREE.Mesh>;
    atomPositions: Map<string, THREE.Vector3>;
    bondGroups: Map<
      string,
      {
        cylA1: THREE.Mesh;
        cylB1: THREE.Mesh;
        cylA2: THREE.Mesh;
        cylB2: THREE.Mesh;
        cylA3: THREE.Mesh;
        cylB3: THREE.Mesh;
        dashes: THREE.Mesh[];
        dashMat: THREE.MeshStandardMaterial;
        matA2: THREE.MeshPhysicalMaterial;
        matB2: THREE.MeshPhysicalMaterial;
      }
    >;
    orbitalMeshes: Array<{
      mesh: THREE.Mesh;
      wire: THREE.Mesh;
      mat: THREE.MeshPhysicalMaterial;
      wireMat: THREE.MeshBasicMaterial;
    }>;
    planeMeshes: Array<{
      mesh: THREE.Mesh;
      ring: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      ringMat: THREE.MeshBasicMaterial;
    }>;
    trajectoryMeshes: Array<{
      dashes: THREE.Mesh[];
      mat: THREE.MeshBasicMaterial;
    }>;
    plumbLines: Array<{
      atomId: string;
      line: THREE.Line;
      dot: THREE.Mesh;
    }>;
    angleArcs: Map<string, { line: THREE.Line; mid3D: THREE.Vector3; vertex3D: THREE.Vector3 }>;
    labelSpecs: ProjectedLabel[];
  } | null>(null);

  const sharedGeoRef = useRef<{
    sphere: THREE.SphereGeometry;
    vdwSphere: THREE.SphereGeometry;
    cylinder: THREE.CylinderGeometry;
    lobe: THREE.LatheGeometry;
    disc: THREE.CircleGeometry;
    ring: THREE.RingGeometry;
    halo: THREE.TorusGeometry;
    plumbDot: THREE.CircleGeometry;
  } | null>(null);

  // Initialize Three.js daylight studio renderer, SVG dimension line engine, and raycasting
  // useLayoutEffect guarantees OrbitControls.dispose() executes BEFORE React detaches domElement from document.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 11, 30);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const profile = getCompactRenderProfile(width);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);
    const initialPose = computeProjectedCameraPose(stateRef.current.reaction, 'default', width / height);
    camera.position.set(...initialPose.pos);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.maxDpr));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const detachWebglLifecycle = attachWebglContextLifecycle(renderer.domElement, {
      onLost: () => {
        contextLostRef.current = true;
        setContextLost(true);
        dragCancelRef.current?.();
      },
      onRestored: () => {
        contextLostRef.current = false;
        setContextLost(false);
        renderLoopRef.current?.requestRender();
      }
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.minDistance = 3.0;
    controls.maxDistance = initialPose.maxDist;
    controls.target.set(...initialPose.target);
    controls.update();
    controlsRef.current = controls;

    // Crisp daylight studio lighting with strong rim separation
    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.08);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff9ee, 1.82);
    keyLight.position.set(5.5, 12.0, 6.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = profile.shadowMapSize;
    keyLight.shadow.mapSize.height = profile.shadowMapSize;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 30;
    const d = 6.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.68);
    fillLight.position.set(-7.5, 2.8, 5.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.72);
    rimLight.position.set(-2.5, 5.5, -10);
    scene.add(rimLight);

    // Calibrated architectural shadow floor + 5 Å accented 1.0 Å grid
    const floorGroup = new THREE.Group();
    floorGroup.position.y = -3.1;
    const shadowFloorGeo = new THREE.PlaneGeometry(28, 28);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.16, color: 0x24201b });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    floorGroup.add(shadowFloor);

    const floorGrid = createAccentedFloorGrid(10);
    floorGrid.position.y = 0.005;
    floorGroup.add(floorGrid);
    scene.add(floorGroup);
    floorGroupRef.current = floorGroup;
    floorGridRef.current = floorGrid;

    const moleculeGroup = new THREE.Group();
    const vdwGroup = new THREE.Group();
    const orbitalGroup = new THREE.Group();
    const guideGroup = new THREE.Group();
    const spatialGroup = new THREE.Group();
    scene.add(moleculeGroup, guideGroup, spatialGroup, vdwGroup, orbitalGroup);

    moleculeGroupRef.current = moleculeGroup;
    vdwGroupRef.current = vdwGroup;
    orbitalGroupRef.current = orbitalGroup;
    guideGroupRef.current = guideGroup;
    spatialGroupRef.current = spatialGroup;

    const haloGeo = new THREE.TorusGeometry(1, 0.055, 16, 48);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xc84324 });
    const selectionHalo = new THREE.Mesh(haloGeo, haloMat);
    selectionHalo.visible = false;
    scene.add(selectionHalo);
    selectionHaloRef.current = selectionHalo;

    sharedGeoRef.current = {
      sphere: new THREE.SphereGeometry(1, 44, 30),
      vdwSphere: new THREE.SphereGeometry(1, 32, 22),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 24),
      lobe: createOrbitalLobeGeometry(),
      disc: new THREE.CircleGeometry(1, 56),
      ring: new THREE.RingGeometry(0.975, 1.0, 64),
      halo: haloGeo,
      plumbDot: new THREE.CircleGeometry(0.075, 16)
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const projTmp = new THREE.Vector3();
    let downX = 0;
    let downY = 0;
    let downOnCanvas = false;
    let suppressNextClickSelect = false;
    let dragRafId = 0;
    let pendingDragT: number | null = null;
    let pendingDragReactionId = '';
    const activePointerIds = new Set<number>();

    const projectWorldToCss = (vec: Vec3, rect: DOMRect): Point2 | null => {
      projTmp.set(vec[0], vec[1], vec[2]).project(camera);
      if (
        !Number.isFinite(projTmp.x) ||
        !Number.isFinite(projTmp.y) ||
        !Number.isFinite(projTmp.z) ||
        projTmp.z > 1 ||
        projTmp.z < -1
      ) {
        return null;
      }
      return [
        ((projTmp.x + 1) * 0.5) * rect.width,
        ((1 - projTmp.y) * 0.5) * rect.height
      ];
    };

    const getNucleophileDragAxis = (rect: DOMRect, isTouch: boolean) => {
      const cur = stateRef.current;
      const rxn = cur.reaction;
      const nuAtom = rxn.atoms.find((a) => a.id === 'nu_atom');
      const centerAtom = rxn.atoms.find((a) => a.id === 'c_star');
      if (!nuAtom || !centerAtom) return null;
      const blocked = Boolean(rxn.energy.blocked);
      const limit = blocked ? rxn.energy.tsT : 1;
      const nuP = projectWorldToCss(nuAtom.pos(cur.t), rect);
      const cP = projectWorldToCss(centerAtom.pos(cur.t), rect);
      const nuStart = projectWorldToCss(nuAtom.pos(0), rect);
      const nuEnd = projectWorldToCss(nuAtom.pos(limit), rect);
      if (!nuP || !cP || !nuStart || !nuEnd) return null;
      const axisInfo = buildDragAxis({ nu: nuP, center: cP, nuStart, nuEnd }, isTouch);
      return axisInfo ? { ...axisInfo, nuP, limit, blocked } : null;
    };

    const isEligibleSn2Drag = () => {
      const cur = stateRef.current;
      if (!cur.sn2Drag?.enabled || cur.drawingActive) return false;
      if (cur.reaction.energy.blocked && cur.t > cur.reaction.energy.tsT + 0.01) return false;
      return true;
    };

    const isPointerOverNucleophile = (clientX: number, clientY: number, rect: DOMRect): boolean => {
      const cache = cacheRef.current;
      if (!cache) return false;
      const nuMesh = cache.atomMeshes.get('nu_atom');
      if (!nuMesh) return false;

      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const atomList = Array.from(cache.atomMeshes.values());
      const hits = raycaster.intersectObjects(atomList, false);
      if (hits.length > 0) {
        return hits[0].object === nuMesh;
      }

      // 44px minimum projected touch/pointer target when no foreground atom occludes the nucleophile
      const nuPos = cache.atomPositions.get('nu_atom');
      if (!nuPos) return false;
      const nuScreen = projectWorldToCss([nuPos.x, nuPos.y, nuPos.z], rect);
      if (!nuScreen) return false;
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      return Math.hypot(localX - nuScreen[0], localY - nuScreen[1]) <= 22;
    };

    const cancelDragRaf = () => {
      if (dragRafId) {
        cancelAnimationFrame(dragRafId);
        dragRafId = 0;
      }
      pendingDragT = null;
    };

    const endActiveDrag = (cancelled: boolean, pointerId?: number) => {
      const curDrag = dragStateRef.current;
      if (curDrag.phase === 'idle') return;
      cancelDragRaf();
      const pid = pointerId ?? curDrag.session.pointerId;
      dragStateRef.current = { phase: 'idle' };
      controls.enabled = !stateRef.current.drawingActive;
      renderer.domElement.style.cursor = '';
      if (renderer.domElement.hasPointerCapture(pid)) {
        try {
          renderer.domElement.releasePointerCapture(pid);
        } catch {
          // Ignore already-released pointer captures
        }
      }
      const outcome = finishDrag(curDrag, cancelled);
      if (outcome && curDrag.session.reactionId === stateRef.current.reaction.id) {
        if (outcome.kind === 'inspect') {
          stateRef.current.onSelectAtom('nu_atom');
        } else {
          suppressNextClickSelect = true;
          stateRef.current.sn2Drag?.onFinish(outcome);
        }
      }
      renderLoopRef.current?.requestRender();
    };

    dragCancelRef.current = () => endActiveDrag(true);

    const onControlsStart = () => {
      if (dragStateRef.current.phase === 'idle') {
        stateRef.current.onViewportChange?.();
      }
      renderLoopRef.current?.requestRender(450);
    };
    const onControlsChange = () => renderLoopRef.current?.requestRender();
    const onControlsEnd = () => renderLoopRef.current?.requestRender(450);
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);
    controls.addEventListener('end', onControlsEnd);

    const onCapturePointerDown = (e: PointerEvent) => {
      if (stateRef.current.drawingActive) return;
      activePointerIds.add(e.pointerId);

      // Second finger during an active reaction drag cancels manipulation safely
      if (dragStateRef.current.phase !== 'idle' && activePointerIds.size > 1) {
        endActiveDrag(true);
        return;
      }

      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!isEligibleSn2Drag()) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (!isPointerOverNucleophile(e.clientX, e.clientY, rect)) return;

      const isTouch = e.pointerType === 'touch';
      const axisInfo = getNucleophileDragAxis(rect, isTouch);
      if (!axisInfo) {
        if (!lastEndOnRef.current) {
          lastEndOnRef.current = true;
          stateRef.current.sn2Drag?.onEndOnChange?.(true);
        }
        return;
      }

      e.stopPropagation();
      camGoalRef.current = null;
      controls.enabled = false;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events in tests may not support capture
      }

      const startPoint: Point2 = [e.clientX - rect.left, e.clientY - rect.top];
      const startT = stateRef.current.t;
      dragStateRef.current = {
        phase: 'armed',
        session: {
          pointerId: e.pointerId,
          reactionId: stateRef.current.reaction.id,
          start: startPoint,
          axis: axisInfo.axis,
          startT,
          limit: axisInfo.limit,
          tsT: stateRef.current.reaction.energy.tsT,
          travelPx: axisInfo.travelPx,
          thresholdPx: isTouch ? 8 : 5,
          blocked: axisInfo.blocked
        }
      };
      renderer.domElement.style.cursor = 'grabbing';
      stateRef.current.sn2Drag?.onStart(startT);
      renderLoopRef.current?.requestRender();
    };

    const onCapturePointerMove = (e: PointerEvent) => {
      const curDrag = dragStateRef.current;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (curDrag.phase === 'idle') {
        if (e.pointerType !== 'touch' && isEligibleSn2Drag()) {
          const over = isPointerOverNucleophile(e.clientX, e.clientY, rect);
          const axisInfo = over ? getNucleophileDragAxis(rect, false) : null;
          renderer.domElement.style.cursor = over && axisInfo ? 'grab' : '';
        }
        return;
      }

      if (e.pointerId !== curDrag.session.pointerId) return;
      e.stopPropagation();

      const pt: Point2 = [e.clientX - rect.left, e.clientY - rect.top];
      const nextDrag = moveDrag(curDrag, pt);
      dragStateRef.current = nextDrag;

      if (nextDrag.phase === 'dragging') {
        pendingDragT = nextDrag.t;
        pendingDragReactionId = nextDrag.session.reactionId;
        if (!dragRafId) {
          dragRafId = requestAnimationFrame(() => {
            dragRafId = 0;
            if (
              pendingDragT !== null &&
              pendingDragReactionId === stateRef.current.reaction.id
            ) {
              const tToSend = pendingDragT;
              pendingDragT = null;
              stateRef.current.sn2Drag?.onProgress(tToSend);
            }
          });
        }
      }
    };

    const onCapturePointerUp = (e: PointerEvent) => {
      activePointerIds.delete(e.pointerId);
      const curDrag = dragStateRef.current;
      if (curDrag.phase === 'idle' || e.pointerId !== curDrag.session.pointerId) return;
      e.stopPropagation();

      // Flush final pointer coordinate before committing
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const pt: Point2 = [e.clientX - rect.left, e.clientY - rect.top];
        dragStateRef.current = moveDrag(curDrag, pt);
      }
      endActiveDrag(false, e.pointerId);
    };

    const onCapturePointerCancel = (e: PointerEvent) => {
      activePointerIds.delete(e.pointerId);
      const curDrag = dragStateRef.current;
      if (curDrag.phase === 'idle' || e.pointerId !== curDrag.session.pointerId) return;
      e.stopPropagation();
      endActiveDrag(true, e.pointerId);
    };

    const onLostPointerCapture = (e: PointerEvent) => {
      activePointerIds.delete(e.pointerId);
      const curDrag = dragStateRef.current;
      if (curDrag.phase !== 'idle' && e.pointerId === curDrag.session.pointerId) {
        endActiveDrag(true, e.pointerId);
      }
    };

    const onWindowBlur = () => {
      activePointerIds.clear();
      if (dragStateRef.current.phase !== 'idle') {
        endActiveDrag(true);
      }
    };

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragStateRef.current.phase !== 'idle') {
        e.preventDefault();
        endActiveDrag(true);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current.drawingActive || dragStateRef.current.phase !== 'idle') return;
      downX = e.clientX;
      downY = e.clientY;
      downOnCanvas = true;
      camGoalRef.current = null;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (suppressNextClickSelect) {
        suppressNextClickSelect = false;
        downOnCanvas = false;
        return;
      }
      if (!downOnCanvas || stateRef.current.drawingActive) return;
      downOnCanvas = false;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const cache = cacheRef.current;
      if (!cache) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const atomList = Array.from(cache.atomMeshes.values());
      const hits = raycaster.intersectObjects(atomList, false);
      if (hits.length > 0) {
        const atomId = hits[0].object.userData.atomId as string | undefined;
        stateRef.current.onSelectAtom(atomId ?? null);
      } else {
        stateRef.current.onSelectAtom(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onCapturePointerDown, { capture: true });
    renderer.domElement.addEventListener('pointermove', onCapturePointerMove, { capture: true });
    renderer.domElement.addEventListener('pointerup', onCapturePointerUp, { capture: true });
    renderer.domElement.addEventListener('pointercancel', onCapturePointerCancel, { capture: true });
    renderer.domElement.addEventListener('lostpointercapture', onLostPointerCapture);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onWindowKeyDown);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let lastW = width;
    let lastH = height;
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        const nextProfile = getCompactRenderProfile(w);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, nextProfile.maxDpr));
        syncShadowMapSize(keyLight, nextProfile.shadowMapSize);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        // Re-fit camera smoothly on significant viewport aspect/size changes (e.g. mobile rotation)
        if (Math.abs(w - lastW) > 24 || Math.abs(h - lastH) > 24) {
          lastW = w;
          lastH = h;
          camGoalRef.current = null;
          endActiveDrag(true);
          stateRef.current.onViewportChange?.();
          const pose = computeProjectedCameraPose(
            stateRef.current.reaction,
            stateRef.current.cameraPreset,
            w / h
          );
          camera.position.set(...pose.pos);
          controls.target.set(...pose.target);
          controls.maxDistance = pose.maxDist;
          controls.update();
        }
        renderLoopRef.current?.requestRender();
      }
    });
    resizeObserver.observe(container);

    const disposeGroup = (grp: THREE.Group | null) => {
      if (!grp) return;
      const seenMats = new Set<THREE.Material>();
      const sg = sharedGeoRef.current;
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        const geo = (obj as THREE.Mesh).geometry;
        if (
          geo &&
          (!sg ||
            (geo !== sg.sphere &&
              geo !== sg.vdwSphere &&
              geo !== sg.cylinder &&
              geo !== sg.lobe &&
              geo !== sg.disc &&
              geo !== sg.ring &&
              geo !== sg.halo &&
              geo !== sg.plumbDot))
        ) {
          geo.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat) {
          const list = Array.isArray(mat) ? mat : [mat];
          for (const m of list) {
            if (!seenMats.has(m)) {
              m.dispose();
              seenMats.add(m);
            }
          }
        }
      }
    };

    const tempV = new THREE.Vector3();
    const tempV2 = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    const pOrigin = new THREE.Vector3();
    const pOneAng = new THREE.Vector3();

    const demandLoop = createDemandRenderLoop(() => {
      if (contextLostRef.current || document.hidden) return false;

      const isDraggingReaction = dragStateRef.current.phase !== 'idle';
      const isDrawing = stateRef.current.drawingActive;
      controls.enabled = !isDraggingReaction && !isDrawing;

      let cameraMoving = false;
      const goal = camGoalRef.current;
      const prevCamX = camera.position.x;
      const prevCamY = camera.position.y;
      const prevCamZ = camera.position.z;
      if (goal && !isDraggingReaction && !isDrawing) {
        const prefersReduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (prefersReduced) {
          camera.position.copy(goal.pos);
          controls.target.copy(goal.target);
          camGoalRef.current = null;
        } else {
          camera.position.lerp(goal.pos, 0.11);
          controls.target.lerp(goal.target, 0.11);
          cameraMoving = true;
        }
      }

      if (!isDraggingReaction && !isDrawing) {
        controls.autoRotate = stateRef.current.autoRotate;
        controls.autoRotateSpeed = 0.85;
        controls.update();
      }

      // Check tween completion AFTER controls.update() clamping so a clamped goal can NEVER loop forever!
      if (cameraMoving && camGoalRef.current) {
        const moved = Math.hypot(
          camera.position.x - prevCamX,
          camera.position.y - prevCamY,
          camera.position.z - prevCamZ
        );
        const distToGoal = camera.position.distanceTo(camGoalRef.current.pos);
        const targetDist = controls.target.distanceTo(camGoalRef.current.target);
        if ((distToGoal < 0.03 && targetDist < 0.03) || moved < 1e-4) {
          if (distToGoal < 0.03 && targetDist < 0.03) {
            camera.position.copy(camGoalRef.current.pos);
            controls.target.copy(camGoalRef.current.target);
            controls.update();
          }
          camGoalRef.current = null;
          cameraMoving = false;
        }
      }

      // Gentle depth-cue fog tuned to preserve foreground contrast on classroom projectors
      const camDist = camera.position.distanceTo(controls.target);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(5.5, camDist * 0.96);
        scene.fog.far = Math.max(22, camDist * 2.9);
      }

      const halo = selectionHaloRef.current;
      const cache = cacheRef.current;
      if (halo && cache) {
        const selId = stateRef.current.selectedAtomId;
        const pos = selId ? cache.atomPositions.get(selId) : undefined;
        const atomSpec = selId
          ? stateRef.current.reaction.atoms.find((a) => a.id === selId)
          : undefined;
        if (pos && atomSpec) {
          halo.visible = true;
          halo.position.copy(pos);
          halo.quaternion.copy(camera.quaternion);
          halo.scale.setScalar(getElementStyle(atomSpec.element).radius + 0.16);
        } else {
          halo.visible = false;
        }
      }

      renderer.render(scene, camera);
      bumpRenderTelemetry();

      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return cameraMoving;

      // 0. Quiet vermilion ring affordance around draggable SN2 nucleophile + live end-on check
      const ringEl = dragRingRef.current;
      if (ringEl && cache) {
        if (isEligibleSn2Drag()) {
          const rect = renderer.domElement.getBoundingClientRect();
          const axisInfo = rect.width > 0 && rect.height > 0 ? getNucleophileDragAxis(rect, false) : null;
          const endOn = !axisInfo;
          if (endOn !== lastEndOnRef.current) {
            lastEndOnRef.current = endOn;
            stateRef.current.sn2Drag?.onEndOnChange?.(endOn);
          }
          if (axisInfo) {
            ringEl.style.opacity = '1';
            ringEl.classList.toggle('is-dragging', dragStateRef.current.phase === 'dragging');
            ringEl.style.transform = `translate3d(${axisInfo.nuP[0].toFixed(1)}px, ${axisInfo.nuP[1].toFixed(1)}px, 0) translate(-50%, -50%)`;
          } else {
            ringEl.style.opacity = '0';
          }
        } else {
          ringEl.style.opacity = '0';
          if (lastEndOnRef.current) {
            lastEndOnRef.current = false;
            stateRef.current.sn2Drag?.onEndOnChange?.(false);
          }
        }
      }

      // 1. Adaptive calibrated scale bar (ALWAYS true pixel width for chosen physical interval!)
      const barEl = scaleBarFillRef.current;
      const lblEl = scaleBarLabelRef.current;
      if (barEl && lblEl) {
        rightVec.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
        pOrigin.copy(controls.target).project(camera);
        pOneAng.copy(controls.target).add(rightVec).project(camera);
        const pxPerAngstrom = Math.abs(pOneAng.x - pOrigin.x) * 0.5 * w;
        if (pxPerAngstrom > 2) {
          const picked = chooseAdaptiveScaleBar(pxPerAngstrom);
          barEl.style.width = `${picked.widthPx.toFixed(1)}px`;
          lblEl.textContent = picked.label;
        }
      }

      // Track occupied label rectangles to prevent collisions over reacting center C*
      const occupiedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      const isCompact = w < 520;

      // Project molecule centroid to screen for smart outward dimension-line placement
      tempV.copy(controls.target).project(camera);
      const centerSx = (tempV.x * 0.5 + 0.5) * w;
      const centerSy = (-tempV.y * 0.5 + 0.5) * h;

      // 2. Render Offset Engineering-Style SVG Dimension Lines (├────────┤) clear of C*!
      const svg = dimSvgRef.current;
      if (svg && cache) {
        const showR = stateRef.current.showRulers;
        const dists = stateRef.current.distanceReadings;
        if (!showR || dists.length === 0) {
          svg.style.opacity = '0';
        } else {
          svg.style.opacity = '1';
          if (svg.getAttribute('viewBox') !== `0 0 ${w} ${h}`) {
            svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
          }

          // Ensure exact number of <g> dimension groups exist
          while (svg.children.length > dists.length) {
            svg.removeChild(svg.lastChild!);
          }
          while (svg.children.length < dists.length) {
            const g = document.createElementNS(SVG_NS, 'g');
            const extA = document.createElementNS(SVG_NS, 'line');
            const extB = document.createElementNS(SVG_NS, 'line');
            const bar = document.createElementNS(SVG_NS, 'line');
            const tickA = document.createElementNS(SVG_NS, 'line');
            const tickB = document.createElementNS(SVG_NS, 'line');
            const pill = document.createElementNS(SVG_NS, 'rect');
            const txt = document.createElementNS(SVG_NS, 'text');
            extA.setAttribute('class', 'dim-ext');
            extB.setAttribute('class', 'dim-ext');
            bar.setAttribute('class', 'dim-bar');
            tickA.setAttribute('class', 'dim-tick');
            tickB.setAttribute('class', 'dim-tick');
            pill.setAttribute('class', 'dim-pill');
            pill.setAttribute('rx', '3');
            txt.setAttribute('class', 'dim-text');
            txt.setAttribute('text-anchor', 'middle');
            txt.setAttribute('dominant-baseline', 'central');
            g.append(extA, extB, bar, tickA, tickB, pill, txt);
            svg.appendChild(g);
          }

          const offsetDist = isCompact ? 46 : 54;
          const safeTop = isCompact ? 116 : 74;
          const safeBottom = h - (isCompact ? 68 : 64);

          for (let i = 0; i < dists.length; i++) {
            const dSpec = dists[i];
            const g = svg.children[i] as SVGGElement;
            const pA = cache.atomPositions.get(dSpec.atomIds[0]);
            const pB = cache.atomPositions.get(dSpec.atomIds[1]);
            if (!pA || !pB) {
              g.style.display = 'none';
              continue;
            }
            tempV.copy(pA).project(camera);
            tempV2.copy(pB).project(camera);
            if (tempV.z > 1 || tempV2.z > 1) {
              g.style.display = 'none';
              continue;
            }
            const ax = (tempV.x * 0.5 + 0.5) * w;
            const ay = (-tempV.y * 0.5 + 0.5) * h;
            const bx = (tempV2.x * 0.5 + 0.5) * w;
            const by = (-tempV2.y * 0.5 + 0.5) * h;
            const segLen = Math.hypot(bx - ax, by - ay);
            if (segLen < 16) {
              g.style.display = 'none';
              continue;
            }
            g.style.display = '';
            g.setAttribute('class', `dim-group dim-group--${dSpec.accent}`);

            const ux = (bx - ax) / segLen;
            const uy = (by - ay) / segLen;
            // Perpendicular unit vector (prefer pointing upward, i.e., negative screen y, when horizontal)
            let nx = -uy;
            let ny = ux;
            if (ny > 0) {
              nx = -nx;
              ny = -ny;
            }

            // Pick side (+1 upward-normal or -1 downward-normal) that keeps clean margin inside canvas
            const prevSide = lastDimSidesRef.current.get(dSpec.id) ?? 1;
            const testMid = (side: 1 | -1) => ({
              mx: (ax + bx) * 0.5 + nx * side * offsetDist,
              my: (ay + by) * 0.5 + ny * side * offsetDist
            });
            const candPos = testMid(1);
            const candNeg = testMid(-1);
            const posValid = candPos.my >= safeTop && candPos.my <= safeBottom;
            const negValid = candNeg.my >= safeTop && candNeg.my <= safeBottom;

            let chosenSide: 1 | -1 = prevSide;
            if (chosenSide === 1 && !posValid && negValid) chosenSide = -1;
            else if (chosenSide === -1 && !negValid && posValid) chosenSide = 1;
            else if (posValid && negValid) {
              // Favor consistent upper side for horizontal reaction axes so adjacent bonds align neatly!
              const dPos = Math.hypot(candPos.mx - centerSx, candPos.my - centerSy);
              const dNeg = Math.hypot(candNeg.mx - centerSx, candNeg.my - centerSy);
              chosenSide = dPos + 12 >= dNeg ? 1 : -1;
            }
            lastDimSidesRef.current.set(dSpec.id, chosenSide);

            const onx = nx * chosenSide;
            const ony = ny * chosenSide;
            const startGap = 18;
            const ax0 = ax + onx * startGap;
            const ay0 = ay + ony * startGap;
            const bx0 = bx + onx * startGap;
            const by0 = by + ony * startGap;
            const ax1 = ax + onx * offsetDist;
            const ay1 = ay + ony * offsetDist;
            const bx1 = bx + onx * offsetDist;
            const by1 = by + ony * offsetDist;

            let lx = (ax1 + bx1) * 0.5 + onx * 13;
            let ly = (ay1 + by1) * 0.5 + ony * 13;

            const pillW = 52;
            const pillH = 20;
            // Nudge horizontally if overlapping a previous dimension pill
            for (const box of occupiedBoxes) {
              const overlapX = lx + pillW * 0.5 > box.x1 - 4 && lx - pillW * 0.5 < box.x2 + 4;
              const overlapY = ly + pillH * 0.5 > box.y1 - 2 && ly - pillH * 0.5 < box.y2 + 2;
              if (overlapX && overlapY) {
                lx += lx >= (box.x1 + box.x2) * 0.5 ? 28 : -28;
              }
            }
            lx = Math.max(pillW * 0.5 + 8, Math.min(w - pillW * 0.5 - 8, lx));
            ly = Math.max(safeTop - 16, Math.min(safeBottom + 12, ly));

            occupiedBoxes.push({
              x1: lx - pillW * 0.5,
              y1: ly - pillH * 0.5,
              x2: lx + pillW * 0.5,
              y2: ly + pillH * 0.5
            });

            const [extA, extB, bar, tickA, tickB, pill, txt] = Array.from(g.children);
            setAttr(extA, 'x1', ax0.toFixed(1));
            setAttr(extA, 'y1', ay0.toFixed(1));
            setAttr(extA, 'x2', ax1.toFixed(1));
            setAttr(extA, 'y2', ay1.toFixed(1));

            setAttr(extB, 'x1', bx0.toFixed(1));
            setAttr(extB, 'y1', by0.toFixed(1));
            setAttr(extB, 'x2', bx1.toFixed(1));
            setAttr(extB, 'y2', by1.toFixed(1));

            setAttr(bar, 'x1', ax1.toFixed(1));
            setAttr(bar, 'y1', ay1.toFixed(1));
            setAttr(bar, 'x2', bx1.toFixed(1));
            setAttr(bar, 'y2', by1.toFixed(1));

            const tickHalf = 4.5;
            setAttr(tickA, 'x1', (ax1 - onx * tickHalf).toFixed(1));
            setAttr(tickA, 'y1', (ay1 - ony * tickHalf).toFixed(1));
            setAttr(tickA, 'x2', (ax1 + onx * tickHalf).toFixed(1));
            setAttr(tickA, 'y2', (ay1 + ony * tickHalf).toFixed(1));

            setAttr(tickB, 'x1', (bx1 - onx * tickHalf).toFixed(1));
            setAttr(tickB, 'y1', (by1 - ony * tickHalf).toFixed(1));
            setAttr(tickB, 'x2', (bx1 + onx * tickHalf).toFixed(1));
            setAttr(tickB, 'y2', (by1 + ony * tickHalf).toFixed(1));

            setAttr(pill, 'x', (lx - pillW * 0.5).toFixed(1));
            setAttr(pill, 'y', (ly - pillH * 0.5).toFixed(1));
            setAttr(pill, 'width', pillW);
            setAttr(pill, 'height', pillH);

            setAttr(txt, 'x', lx.toFixed(1));
            setAttr(txt, 'y', ly.toFixed(1));
            txt.textContent = dSpec.text;
          }
        }
      }

      // 3. Project non-linear angle badges (pushed radially away from vertex) or quiet 180° axis caption
      const aLayer = angleLayerRef.current;
      if (aLayer && cache) {
        const showR = stateRef.current.showRulers;
        const angles = stateRef.current.angleReadings;
        const children = aLayer.children;
        for (let i = 0; i < angles.length; i++) {
          const el = children[i] as HTMLElement | undefined;
          if (!el) continue;
          const aSpec = angles[i];
          const entry = cache.angleArcs.get(aSpec.id);
          if (!showR || !entry) {
            el.style.opacity = '0';
            continue;
          }
          if (aSpec.isLinearAxis) {
            // Place linear 180° axis caption cleanly BELOW center so C* stays 100% unobstructed!
            tempV.copy(entry.vertex3D).project(camera);
            if (tempV.z > 1) {
              el.style.opacity = '0';
              continue;
            }
            const x = (tempV.x * 0.5 + 0.5) * w;
            const y = Math.min(h - (isCompact ? 104 : 84), (-tempV.y * 0.5 + 0.5) * h + (isCompact ? 64 : 74));
            el.style.opacity = '1';
            el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
            occupiedBoxes.push({ x1: x - 48, y1: y - 12, x2: x + 48, y2: y + 12 });
            continue;
          }
          tempV.copy(entry.mid3D).project(camera);
          tempV2.copy(entry.vertex3D).project(camera);
          if (tempV.z > 1) {
            el.style.opacity = '0';
            continue;
          }
          const mx = (tempV.x * 0.5 + 0.5) * w;
          const my = (-tempV.y * 0.5 + 0.5) * h;
          const vx = (tempV2.x * 0.5 + 0.5) * w;
          const vy = (-tempV2.y * 0.5 + 0.5) * h;
          const rLen = Math.hypot(mx - vx, my - vy) || 1;
          const x = mx + ((mx - vx) / rLen) * 20;
          const y = my + ((my - vy) / rLen) * 20;
          el.style.opacity = '1';
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          occupiedBoxes.push({ x1: x - 26, y1: y - 11, x2: x + 26, y2: y + 11 });
        }
      }

      // 4. Collision-aware atom labels: Focus mode keeps reacting centers uncluttered (e.g. SN2 O/C*/Br),
      // All mode shows every labeled atom with collision avoidance, Off hides non-selected tags.
      const layer = labelLayerRef.current;
      if (layer && cache) {
        const mode = stateRef.current.labelMode;
        const selId = stateRef.current.selectedAtomId;
        const children = layer.children;

        for (let i = 0; i < cache.labelSpecs.length; i++) {
          const el = children[i] as HTMLElement | undefined;
          if (!el) continue;
          const spec = cache.labelSpecs[i];
          const pos3 = cache.atomPositions.get(spec.id);
          const isSelected = spec.id === selId;

          const hiddenByMode =
            mode === 'off'
              ? !isSelected
              : mode === 'focus'
                ? !spec.priority && !isSelected
                : isCompact && !spec.priority && !isSelected;

          if (!pos3 || hiddenByMode) {
            el.style.opacity = '0';
            continue;
          }
          tempV.copy(pos3).project(camera);
          if (tempV.z > 1) {
            el.style.opacity = '0';
            continue;
          }
          const baseX = (tempV.x * 0.5 + 0.5) * w;
          const baseY = (-tempV.y * 0.5 + 0.5) * h;

          // Candidate offsets around atom sphere (below for center/reacting if top is taken by dimension line)
          const candidates: Array<[number, number]> = [
            [0, -24],
            [0, 26],
            [-28, -18],
            [28, -18],
            [-32, 20],
            [32, 20]
          ];
          const boxW = Math.max(30, spec.text.length * 7.5 + 14);
          const boxH = 20;

          let placedX = baseX;
          let placedY = baseY - 24;
          let foundFree = false;

          for (const [ox, oy] of candidates) {
            const cx = baseX + ox;
            const cy = baseY + oy;
            if (cx < boxW * 0.5 + 6 || cx > w - boxW * 0.5 - 6 || cy < 58 || cy > h - 64) {
              continue;
            }
            const hits = occupiedBoxes.some(
              (b) =>
                cx + boxW * 0.5 > b.x1 - 3 &&
                cx - boxW * 0.5 < b.x2 + 3 &&
                cy + boxH * 0.5 > b.y1 - 2 &&
                cy - boxH * 0.5 < b.y2 + 2
            );
            if (!hits) {
              placedX = cx;
              placedY = cy;
              foundFree = true;
              break;
            }
          }

          if (!foundFree && !spec.priority && !isSelected) {
            el.style.opacity = '0';
            continue;
          }

          occupiedBoxes.push({
            x1: placedX - boxW * 0.5,
            y1: placedY - boxH * 0.5,
            x2: placedX + boxW * 0.5,
            y2: placedY + boxH * 0.5
          });
          el.style.opacity = '1';
          el.style.transform = `translate3d(${placedX.toFixed(1)}px, ${placedY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
      return cameraMoving;
    });
    renderLoopRef.current = demandLoop;
    demandLoop.requestRender();

    const onVisibilityChange = () => {
      if (!document.hidden) demandLoop.requestRender();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      demandLoop.dispose();
      renderLoopRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      detachWebglLifecycle();
      endActiveDrag(true);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.removeEventListener('end', onControlsEnd);
      renderer.domElement.removeEventListener('pointerdown', onCapturePointerDown, { capture: true });
      renderer.domElement.removeEventListener('pointermove', onCapturePointerMove, { capture: true });
      renderer.domElement.removeEventListener('pointerup', onCapturePointerUp, { capture: true });
      renderer.domElement.removeEventListener('pointercancel', onCapturePointerCancel, { capture: true });
      renderer.domElement.removeEventListener('lostpointercapture', onLostPointerCapture);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onWindowKeyDown);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      resizeObserver.disconnect();
      disposeGroup(moleculeGroupRef.current);
      disposeGroup(vdwGroupRef.current);
      disposeGroup(orbitalGroupRef.current);
      disposeGroup(guideGroupRef.current);
      disposeGroup(spatialGroupRef.current);
      disposeGroup(floorGridRef.current);
      controls.dispose();
      keyLight.shadow.map?.dispose();
      renderer.dispose();
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      haloMat.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      if (sharedGeoRef.current) {
        sharedGeoRef.current.sphere.dispose();
        sharedGeoRef.current.vdwSphere.dispose();
        sharedGeoRef.current.cylinder.dispose();
        sharedGeoRef.current.lobe.dispose();
        sharedGeoRef.current.disc.dispose();
        sharedGeoRef.current.ring.dispose();
        sharedGeoRef.current.halo.dispose();
        sharedGeoRef.current.plumbDot.dispose();
      }
    };
  }, []);

  // Rebuild reaction meshes whenever active reaction changes
  useEffect(() => {
    const molGroup = moleculeGroupRef.current;
    const vdwGroup = vdwGroupRef.current;
    const orbGroup = orbitalGroupRef.current;
    const gGroup = guideGroupRef.current;
    const sGroup = spatialGroupRef.current;
    const geo = sharedGeoRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const container = containerRef.current;
    if (!molGroup || !vdwGroup || !orbGroup || !gGroup || !sGroup || !geo) return;

    lastDimSidesRef.current.clear();

    const clearGroup = (grp: THREE.Group) => {
      const disposedMats = new Set<THREE.Material>();
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        const objGeo = (obj as THREE.Mesh).geometry;
        if (
          objGeo &&
          objGeo !== geo.sphere &&
          objGeo !== geo.vdwSphere &&
          objGeo !== geo.cylinder &&
          objGeo !== geo.lobe &&
          objGeo !== geo.disc &&
          objGeo !== geo.ring &&
          objGeo !== geo.halo &&
          objGeo !== geo.plumbDot
        ) {
          objGeo.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (mat) {
          const list = Array.isArray(mat) ? mat : [mat];
          for (const m of list) {
            if (!disposedMats.has(m)) {
              m.dispose();
              disposedMats.add(m);
            }
          }
        }
      }
    };
    clearGroup(molGroup);
    clearGroup(vdwGroup);
    clearGroup(orbGroup);
    clearGroup(gGroup);
    clearGroup(sGroup);

    const aspect = container ? container.clientWidth / Math.max(1, container.clientHeight) : 1.4;
    const pose = computeProjectedCameraPose(reaction, 'default', aspect);
    const floorY = Math.min(-2.15, pose.minY - 0.95);
    floorYRef.current = floorY;
    if (floorGroupRef.current) {
      floorGroupRef.current.position.y = floorY;
    }

    const atomMeshes = new Map<string, THREE.Mesh>();
    const vdwMeshes = new Map<string, THREE.Mesh>();
    const atomPositions = new Map<string, THREE.Vector3>();
    const labelSpecs: ProjectedLabel[] = [];
    const atomMatCache = new Map<string, THREE.MeshPhysicalMaterial>();
    const vdwMatCache = new Map<string, THREE.MeshPhysicalMaterial>();

    for (const atom of reaction.atoms) {
      const style = getElementStyle(atom.element);
      let mat = atomMatCache.get(style.symbol);
      if (!mat) {
        mat = new THREE.MeshPhysicalMaterial({
          color: style.symbol === 'H' ? 0xf2efe6 : style.color,
          roughness: style.symbol === 'H' ? 0.34 : 0.23,
          metalness: 0.05,
          clearcoat: style.symbol === 'H' ? 0.35 : 0.55,
          clearcoatRoughness: 0.2
        });
        atomMatCache.set(style.symbol, mat);
      }

      const mesh = new THREE.Mesh(geo.sphere, mat);
      mesh.scale.setScalar(style.radius);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.atomId = atom.id;
      molGroup.add(mesh);
      atomMeshes.set(atom.id, mesh);
      atomPositions.set(atom.id, new THREE.Vector3());

      let vdwMat = vdwMatCache.get(style.symbol);
      if (!vdwMat) {
        vdwMat = new THREE.MeshPhysicalMaterial({
          color: style.color,
          roughness: 0.55,
          metalness: 0.0,
          transparent: true,
          opacity: 0.14,
          depthWrite: false
        });
        vdwMatCache.set(style.symbol, vdwMat);
      }
      const vdwMesh = new THREE.Mesh(geo.vdwSphere, vdwMat);
      // True physical van der Waals radius (never renders a fabricated shell when uncalibrated)
      vdwMesh.scale.setScalar(style.vdwRadius ?? 0.001);
      vdwMesh.userData.hasVdw = style.vdwRadius !== null;
      vdwMesh.visible = false;
      vdwGroup.add(vdwMesh);
      vdwMeshes.set(atom.id, vdwMesh);

      if (atom.label || atom.charge) {
        const isEssentialH =
          atom.id === 'h_beta' || Boolean(atom.label && atom.label.startsWith('Hβ'));
        labelSpecs.push({
          id: atom.id,
          text: atom.label ?? atom.element,
          role: atom.role,
          priority: isEssentialH || Boolean(atom.role && REACTING_ROLES.has(atom.role))
        });
      }
    }

    const bondSolidMatCache = new Map<number, THREE.MeshPhysicalMaterial>();
    const getSolidBondMat = (col: number) => {
      let m = bondSolidMatCache.get(col);
      if (!m) {
        m = new THREE.MeshPhysicalMaterial({
          color: col,
          roughness: 0.34,
          metalness: 0.04,
          clearcoat: 0.28
        });
        bondSolidMatCache.set(col, m);
      }
      return m;
    };

    const bondGroups = new Map<
      string,
      {
        cylA1: THREE.Mesh;
        cylB1: THREE.Mesh;
        cylA2: THREE.Mesh;
        cylB2: THREE.Mesh;
        cylA3: THREE.Mesh;
        cylB3: THREE.Mesh;
        dashes: THREE.Mesh[];
        dashMat: THREE.MeshStandardMaterial;
        matA2: THREE.MeshPhysicalMaterial;
        matB2: THREE.MeshPhysicalMaterial;
      }
    >();

    for (const bond of reaction.bonds) {
      const atomA = reaction.atoms.find((a) => a.id === bond.from);
      const atomB = reaction.atoms.find((a) => a.id === bond.to);
      if (!atomA || !atomB) continue;

      const colorA = getElementStyle(atomA.element).color;
      const colorB = getElementStyle(atomB.element).color;

      const matA1 = getSolidBondMat(colorA);
      const matB1 = getSolidBondMat(colorB);
      const matA2 = new THREE.MeshPhysicalMaterial({
        color: colorA,
        roughness: 0.34,
        metalness: 0.04,
        clearcoat: 0.28,
        transparent: true,
        opacity: 1
      });
      const matB2 = new THREE.MeshPhysicalMaterial({
        color: colorB,
        roughness: 0.34,
        metalness: 0.04,
        clearcoat: 0.28,
        transparent: true,
        opacity: 1
      });

      const cylA1 = new THREE.Mesh(geo.cylinder, matA1);
      const cylB1 = new THREE.Mesh(geo.cylinder, matB1);
      const cylA2 = new THREE.Mesh(geo.cylinder, matA2);
      const cylB2 = new THREE.Mesh(geo.cylinder, matB2);
      const cylA3 = new THREE.Mesh(geo.cylinder, matA1);
      const cylB3 = new THREE.Mesh(geo.cylinder, matB1);
      cylA1.castShadow = true;
      cylB1.castShadow = true;
      cylA2.castShadow = true;
      cylB2.castShadow = true;
      cylA3.castShadow = true;
      cylB3.castShadow = true;
      cylA3.visible = false;
      cylB3.visible = false;
      molGroup.add(cylA1, cylB1, cylA2, cylB2, cylA3, cylB3);

      const dashColor =
        bond.kind === 'breaking'
          ? 0xb91c1c
          : bond.kind === 'coordination'
            ? 0x7b3fb8
            : 0x0f766e;
      const dashMat = new THREE.MeshStandardMaterial({
        color: dashColor,
        roughness: 0.35,
        metalness: 0.05,
        transparent: true,
        opacity: 0.9
      });

      const dashes: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const dMesh = new THREE.Mesh(geo.cylinder, dashMat);
        dMesh.castShadow = true;
        molGroup.add(dMesh);
        dashes.push(dMesh);
      }

      bondGroups.set(bond.id, {
        cylA1,
        cylB1,
        cylA2,
        cylB2,
        cylA3,
        cylB3,
        dashes,
        dashMat,
        matA2,
        matB2
      });
    }

    const totalLobes = reaction.orbitals.reduce((acc, o) => acc + o.lobes(0.5).length, 0);
    const orbitalMeshes: Array<{
      mesh: THREE.Mesh;
      wire: THREE.Mesh;
      mat: THREE.MeshPhysicalMaterial;
      wireMat: THREE.MeshBasicMaterial;
    }> = [];

    for (let i = 0; i < totalLobes; i++) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0x2563eb,
        roughness: 0.28,
        metalness: 0.0,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo.lobe, mat);

      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x1d4ed8,
        wireframe: true,
        transparent: true,
        opacity: 0.14,
        depthWrite: false
      });
      const wire = new THREE.Mesh(geo.lobe, wireMat);
      orbGroup.add(mesh, wire);
      orbitalMeshes.push({ mesh, wire, mat, wireMat });
    }

    const planeMeshes: Array<{
      mesh: THREE.Mesh;
      ring: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      ringMat: THREE.MeshBasicMaterial;
    }> = [];
    for (const pg of reaction.planeGuides ?? []) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0f766e,
        transparent: true,
        opacity: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo.disc, mat);
      mesh.scale.setScalar(pg.radius);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x0f766e,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ring = new THREE.Mesh(geo.ring, ringMat);
      ring.scale.setScalar(pg.radius);

      gGroup.add(mesh, ring);
      planeMeshes.push({ mesh, ring, mat, ringMat });
    }

    const trajectoryMeshes: Array<{
      dashes: THREE.Mesh[];
      mat: THREE.MeshBasicMaterial;
    }> = [];
    for (let i = 0; i < (reaction.trajectoryGuides?.length ?? 0); i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc84324,
        transparent: true,
        opacity: 0.48
      });
      const dashes: THREE.Mesh[] = [];
      for (let dIdx = 0; dIdx < 9; dIdx++) {
        const dm = new THREE.Mesh(geo.cylinder, mat);
        gGroup.add(dm);
        dashes.push(dm);
      }
      trajectoryMeshes.push({ dashes, mat });
    }

    // Quiet vertical plumb lines ONLY for the 3 primary reacting atoms (keeps 3D depth crisp without clutter!)
    const plumbCandidates = reaction.atoms
      .filter((a) => a.role === 'center' || a.role === 'nucleophile' || a.role === 'leaving')
      .slice(0, 3);
    const plumbLineMat = new THREE.LineBasicMaterial({
      color: 0x8f8779,
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    });
    const plumbDotMat = new THREE.MeshBasicMaterial({
      color: 0x8f8779,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const plumbLines: Array<{ atomId: string; line: THREE.Line; dot: THREE.Mesh }> = [];
    for (const a of plumbCandidates) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(lineGeo, plumbLineMat);
      const dot = new THREE.Mesh(geo.plumbDot, plumbDotMat);
      dot.rotation.x = -Math.PI / 2;
      sGroup.add(line, dot);
      plumbLines.push({ atomId: a.id, line, dot });
    }

    // 3D angle arcs (only drawn when angle is non-linear < 174° so 180° SN2 stays super clean!)
    const angleArcs = new Map<string, { line: THREE.Line; mid3D: THREE.Vector3; vertex3D: THREE.Vector3 }>();
    for (const sp of angleSpecs) {
      const arcSegs = 28;
      const arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((arcSegs + 1) * 3), 3));
      const arcMat = new THREE.LineBasicMaterial({
        color: 0xc84324,
        transparent: true,
        opacity: 0.88
      });
      const line = new THREE.Line(arcGeo, arcMat);
      sGroup.add(line);
      angleArcs.set(sp.id, { line, mid3D: new THREE.Vector3(), vertex3D: new THREE.Vector3() });
    }

    cacheRef.current = {
      reactionId: reaction.id,
      atomMeshes,
      vdwMeshes,
      atomPositions,
      bondGroups,
      orbitalMeshes,
      planeMeshes,
      trajectoryMeshes,
      plumbLines,
      angleArcs,
      labelSpecs
    };

    if (camera && controls) {
      camera.position.set(...pose.pos);
      controls.target.set(...pose.target);
      controls.maxDistance = pose.maxDist;
      controls.update();
    }
    renderLoopRef.current?.requestRender();
  }, [reaction, angleSpecs]);

  // Cancel any active reaction drag when reaction changes or drawing mode activates
  useEffect(() => {
    dragCancelRef.current?.();
    renderLoopRef.current?.setContinuous(autoRotate && !drawingActive);
    renderLoopRef.current?.requestRender();
  }, [reaction.id, drawingActive, autoRotate]);

  useEffect(() => {
    const container = containerRef.current;
    const aspect = container ? container.clientWidth / Math.max(1, container.clientHeight) : 1.4;
    const pose = computeProjectedCameraPose(reaction, cameraPreset, aspect);
    camGoalRef.current = {
      pos: new THREE.Vector3(...pose.pos),
      target: new THREE.Vector3(...pose.target)
    };
    if (controlsRef.current) {
      controlsRef.current.maxDistance = pose.maxDist;
    }
    renderLoopRef.current?.requestRender();
  }, [resetSignal, cameraPreset, reaction]);

  useEffect(() => {
    renderLoopRef.current?.requestRender();
  }, [showLabels, resolvedLabelMode, selectedAtomId]);

  // Update positions, bonds (single/double/triple/partial), vdW shells, orbitals, guides, and 3D arcs
  useEffect(() => {
    const cache = cacheRef.current;
    if (!cache || cache.reactionId !== reaction.id) return;

    if (floorGridRef.current) {
      floorGridRef.current.visible = showRulers;
    }

    for (const atom of reaction.atoms) {
      const p: Vec3 = atom.pos(t);
      const mesh = cache.atomMeshes.get(atom.id);
      const vdw = cache.vdwMeshes.get(atom.id);
      const v = cache.atomPositions.get(atom.id);
      if (mesh && v) {
        v.set(p[0], p[1], p[2]);
        mesh.position.copy(v);
      }
      if (vdw && v) {
        vdw.position.copy(v);
        vdw.visible = showVdw && Boolean(vdw.userData.hasVdw);
      }
    }

    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const perp = new THREE.Vector3();
    const offset = new THREE.Vector3();
    const sA = new THREE.Vector3();
    const sB = new THREE.Vector3();
    const camPos = cameraRef.current?.position ?? new THREE.Vector3(0, 0, 10);

    for (const bond of reaction.bonds) {
      const grp = cache.bondGroups.get(bond.id);
      const posA = cache.atomPositions.get(bond.from);
      const posB = cache.atomPositions.get(bond.to);
      if (!grp || !posA || !posB) continue;

      const order = bond.order(t);
      const isPartial =
        (order > 0.05 && order < 0.88) ||
        (bond.kind === 'coordination' && order > 0.05);

      if (order <= 0.05) {
        grp.cylA1.visible = false;
        grp.cylB1.visible = false;
        grp.cylA2.visible = false;
        grp.cylB2.visible = false;
        grp.cylA3.visible = false;
        grp.cylB3.visible = false;
        grp.dashes.forEach((d) => (d.visible = false));
        continue;
      }

      if (isPartial) {
        grp.cylA1.visible = false;
        grp.cylB1.visible = false;
        grp.cylA2.visible = false;
        grp.cylB2.visible = false;
        grp.cylA3.visible = false;
        grp.cylB3.visible = false;

        grp.dashMat.opacity = Math.min(0.95, 0.28 + order * 0.72);
        const dashRadius = 0.042 + order * 0.044;

        const n = grp.dashes.length;
        for (let i = 0; i < n; i++) {
          const f0 = (i + 0.22) / n;
          const f1 = (i + 0.66) / n;
          sA.lerpVectors(posA, posB, f0);
          sB.lerpVectors(posA, posB, f1);
          grp.dashes[i].visible = true;
          setCylinderTransform(grp.dashes[i], sA, sB, dashRadius);
        }
      } else {
        grp.dashes.forEach((d) => (d.visible = false));
        mid.lerpVectors(posA, posB, 0.5);

        if (order <= 1.12) {
          grp.cylA1.visible = true;
          grp.cylB1.visible = true;
          grp.cylA2.visible = false;
          grp.cylB2.visible = false;
          grp.cylA3.visible = false;
          grp.cylB3.visible = false;
          setCylinderTransform(grp.cylA1, posA, mid, 0.09);
          setCylinderTransform(grp.cylB1, mid, posB, 0.09);
        } else {
          // Camera-aware perpendicular separation so double/triple bonds stay crisp from any angle!
          dir.subVectors(posB, posA).normalize();
          const viewDir = new THREE.Vector3().subVectors(camPos, mid).normalize();
          perp.crossVectors(dir, viewDir);
          if (perp.lengthSq() < 1e-4) {
            perp.crossVectors(dir, Math.abs(dir.y) < 0.85 ? UP : new THREE.Vector3(1, 0, 0));
          }
          perp.normalize();

          if (order >= 2.5) {
            offset.copy(perp).multiplyScalar(0.115);
            grp.cylA1.visible = true;
            grp.cylB1.visible = true;
            setCylinderTransform(grp.cylA1, posA, mid, 0.062);
            setCylinderTransform(grp.cylB1, mid, posB, 0.062);

            const pA2 = new THREE.Vector3().copy(posA).add(offset);
            const m2 = new THREE.Vector3().copy(mid).add(offset);
            const pB2 = new THREE.Vector3().copy(posB).add(offset);
            grp.cylA2.visible = true;
            grp.cylB2.visible = true;
            grp.matA2.opacity = 1;
            grp.matB2.opacity = 1;
            setCylinderTransform(grp.cylA2, pA2, m2, 0.056);
            setCylinderTransform(grp.cylB2, m2, pB2, 0.056);

            const pA3 = new THREE.Vector3().copy(posA).sub(offset);
            const m3 = new THREE.Vector3().copy(mid).sub(offset);
            const pB3 = new THREE.Vector3().copy(posB).sub(offset);
            grp.cylA3.visible = true;
            grp.cylB3.visible = true;
            setCylinderTransform(grp.cylA3, pA3, m3, 0.056);
            setCylinderTransform(grp.cylB3, m3, pB3, 0.056);
          } else {
            const piStrength = Math.min(1, (order - 1.12) / 0.82);
            offset.copy(perp).multiplyScalar(0.092 * piStrength);

            const pA1 = sA.copy(posA).add(offset);
            const m1 = new THREE.Vector3().copy(mid).add(offset);
            const pB1 = sB.copy(posB).add(offset);

            grp.cylA1.visible = true;
            grp.cylB1.visible = true;
            grp.cylA3.visible = false;
            grp.cylB3.visible = false;
            setCylinderTransform(grp.cylA1, pA1, m1, 0.078);
            setCylinderTransform(grp.cylB1, m1, pB1, 0.078);

            const pA2 = new THREE.Vector3().copy(posA).sub(offset);
            const m2 = new THREE.Vector3().copy(mid).sub(offset);
            const pB2 = new THREE.Vector3().copy(posB).sub(offset);

            grp.cylA2.visible = true;
            grp.cylB2.visible = true;
            grp.matA2.opacity = 0.25 + 0.75 * piStrength;
            grp.matB2.opacity = 0.25 + 0.75 * piStrength;
            setCylinderTransform(grp.cylA2, pA2, m2, 0.074);
            setCylinderTransform(grp.cylB2, m2, pB2, 0.074);
          }
        }
      }
    }

    let orbIdx = 0;
    for (const orb of reaction.orbitals) {
      const lobes = orb.lobes(t);
      for (const lobe of lobes) {
        const slot = cache.orbitalMeshes[orbIdx++];
        if (!slot) continue;
        const visible = showOrbitals && lobe.opacity > 0.02;
        slot.mesh.visible = visible;
        slot.wire.visible = visible;
        if (!visible) continue;

        const dirV = new THREE.Vector3(...lobe.direction).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(UP, dirV);

        slot.mesh.position.set(...lobe.position);
        slot.mesh.quaternion.copy(quat);
        slot.mesh.scale.set(lobe.size[0], lobe.size[1], lobe.size[0]);

        slot.wire.position.copy(slot.mesh.position);
        slot.wire.quaternion.copy(quat);
        slot.wire.scale.set(lobe.size[0] * 1.008, lobe.size[1] * 1.008, lobe.size[0] * 1.008);

        const col = lobe.phase > 0 ? 0x2563eb : 0xd97706;
        const wireCol = lobe.phase > 0 ? 0x1d4ed8 : 0xb45309;
        slot.mat.color.setHex(col);
        slot.mat.opacity = lobe.opacity * 0.85;
        slot.wireMat.color.setHex(wireCol);
        slot.wireMat.opacity = lobe.opacity * 0.35;
      }
    }

    const planes = reaction.planeGuides ?? [];
    for (let i = 0; i < planes.length; i++) {
      const pg = planes[i];
      const slot = cache.planeMeshes[i];
      if (!slot) continue;
      const op = showGuides ? pg.opacity(t) : 0;
      const vis = op > 0.015;
      slot.mesh.visible = vis;
      slot.ring.visible = vis;
      if (!vis) continue;

      const c = pg.center(t);
      const n = new THREE.Vector3(...pg.normal(t)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      slot.mesh.position.set(c[0], c[1], c[2]);
      slot.mesh.quaternion.copy(q);
      slot.ring.position.set(c[0], c[1], c[2]);
      slot.ring.quaternion.copy(q);
      slot.mat.opacity = op * 0.65;
      slot.ringMat.opacity = Math.min(0.65, op * 2.2);
    }

    const trajs = reaction.trajectoryGuides ?? [];
    for (let i = 0; i < trajs.length; i++) {
      const tg = trajs[i];
      const slot = cache.trajectoryMeshes[i];
      if (!slot) continue;
      const op = showGuides ? tg.opacity(t) : 0;
      const vis = op > 0.02;
      slot.mat.opacity = op;
      if (!vis) {
        slot.dashes.forEach((d) => (d.visible = false));
        continue;
      }
      const pFrom = new THREE.Vector3(...tg.from(t));
      const pTo = new THREE.Vector3(...tg.to(t));
      const n = slot.dashes.length;
      for (let dIdx = 0; dIdx < n; dIdx++) {
        const f0 = (dIdx + 0.25) / n;
        const f1 = (dIdx + 0.56) / n;
        sA.lerpVectors(pFrom, pTo, f0);
        sB.lerpVectors(pFrom, pTo, f1);
        slot.dashes[dIdx].visible = true;
        setCylinderTransform(slot.dashes[dIdx], sA, sB, 0.02);
      }
    }

    const fy = floorYRef.current + 0.01;
    for (const pl of cache.plumbLines) {
      const p = cache.atomPositions.get(pl.atomId);
      pl.line.visible = Boolean(showRulers && p);
      pl.dot.visible = Boolean(showRulers && p);
      if (!showRulers || !p) continue;
      const attr = pl.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.setXYZ(0, p.x, p.y, p.z);
      attr.setXYZ(1, p.x, fy, p.z);
      attr.needsUpdate = true;
      pl.dot.position.set(p.x, fy, p.z);
    }

    // Update 3D angle arcs (hide semicircle for invariant linear 180° axes so C* stays unobstructed)
    const uVec = new THREE.Vector3();
    const vVec = new THREE.Vector3();
    const arcPt = new THREE.Vector3();
    for (const sp of angleReadings) {
      const entry = cache.angleArcs.get(sp.id);
      const p0 = cache.atomPositions.get(sp.atomIds[0]);
      const pV = cache.atomPositions.get(sp.atomIds[1]);
      const p2 = cache.atomPositions.get(sp.atomIds[2]);
      if (!entry) continue;
      if (pV) entry.vertex3D.copy(pV);

      const drawArc = Boolean(showRulers && p0 && pV && p2 && !sp.isLinearAxis);
      entry.line.visible = drawArc;
      if (!drawArc || !p0 || !pV || !p2) continue;

      uVec.subVectors(p0, pV).normalize();
      vVec.subVectors(p2, pV).normalize();
      const arcR = 1.05;
      const attr = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const segs = attr.count - 1;

      for (let s = 0; s <= segs; s++) {
        const frac = s / segs;
        arcPt.copy(uVec).lerp(vVec, frac).normalize().multiplyScalar(arcR).add(pV);
        attr.setXYZ(s, arcPt.x, arcPt.y, arcPt.z);
        if (s === Math.floor(segs / 2)) {
          entry.mid3D.copy(arcPt);
        }
      }
      attr.needsUpdate = true;
    }
    renderLoopRef.current?.requestRender();
  }, [reaction, t, showOrbitals, showGuides, showRulers, showVdw, angleReadings]);

  const visibleLabels = reaction.atoms.filter((a) => a.label || a.charge);

  return (
    <div className="viewport-canvas-wrap" ref={containerRef}>
      {/* Offset Engineering-Style SVG Dimension Lines (├────────┤) clear of reacting center C* */}
      <svg className="dimension-svg" ref={dimSvgRef} aria-hidden="true" />

      {/* Quiet vermilion drag ring tracking the eligible SN2 nucleophile */}
      <div className="sn2-drag-ring" ref={dragRingRef} aria-hidden="true" />

      <div className="viewport-labels" ref={labelLayerRef} aria-hidden="true">
        {visibleLabels.map((atom) => {
          const charge = atom.charge ? atom.charge(t) : null;
          const isSelected = atom.id === selectedAtomId;
          return (
            <div
              key={`${reaction.id}-${atom.id}`}
              className={`atom-tag ${isSelected ? 'is-selected' : ''}`}
            >
              <span>{atom.label ?? atom.element}</span>
              {charge && <sup className="atom-charge">{charge}</sup>}
            </div>
          );
        })}
      </div>

      {/* Angle callout (radially offset for dynamic angles, quiet axis caption for 180° SN2) */}
      <div className="viewport-labels" ref={angleLayerRef} aria-hidden="true">
        {angleReadings.map((item) => (
          <div
            key={`${reaction.id}-ang-${item.id}`}
            className={item.isLinearAxis ? 'axis-caption' : 'spatial-tag spatial-tag--angle'}
          >
            {item.isLinearAxis ? `∠ ${item.text}` : item.text}
          </div>
        ))}
      </div>

      {/* Adaptive calibrated spatial scale bar */}
      {showRulers && (
        <div className="scale-bar" aria-hidden="true">
          <div className="scale-bar-track" ref={scaleBarFillRef}>
            <span className="scale-bar-tick scale-bar-tick--l" />
            <span className="scale-bar-tick scale-bar-tick--r" />
          </div>
          <span className="scale-bar-label" ref={scaleBarLabelRef}>
            1.0 Å
          </span>
        </div>
      )}

      {contextLost && (
        <div className="webgl-recovery-banner" role="alert">
          <p className="body-copy-sm">
            {locale === 'vi'
              ? 'Ngữ cảnh đồ họa 3D tạm gián đoạn. Bài giảng và tiến trình của bạn vẫn được giữ nguyên.'
              : '3D graphics context was interrupted. Your active lesson and reaction progress are preserved.'}
          </p>
          <button
            type="button"
            className="btn-vermilion"
            onClick={() => window.location.reload()}
          >
            {locale === 'vi' ? 'Khởi động lại 3D' : 'Restore 3D'}
          </button>
        </div>
      )}
    </div>
  );
};
