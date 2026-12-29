import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Compass, FlipHorizontal2, Layers, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import type { Locale } from '../i18n';
import type {
  ChiralityConfig,
  ChiralitySampleId,
  ChiralityUrlState,
  MesoPose
} from '../lessonState';
import {
  buildChiralFixture,
  CHIRALITY_SAMPLE_LIST,
  ChiralMoleculeFixture,
  computeGuidedCipCamera,
  evaluateMirrorSuperposition,
  reflectPositions
} from '../chemistry/chirality';
import {
  analyzeParsedMoleculeChirality,
  ArbitraryChiralityReport
} from '../chemistry/arbitraryChirality';
import { getElementStyle, ParsedMolecule } from '../chemistry/parsers';
import { SelfCheckPanel } from './SelfCheckPanel';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  bumpRenderTelemetry,
  createDemandRenderLoop,
  DemandRenderLoop,
  getCompactRenderProfile
} from './webglRenderLoop';

interface ChiralityLabProps {
  locale: Locale;
  presentMode: boolean;
  drawingActive?: boolean;
  initialState: ChiralityUrlState;
  customMolecule?: ParsedMolecule | null;
  onClearCustomMolecule?: () => void;
  onStateChange?: (state: ChiralityUrlState) => void;
  onSwitchToExplorer: () => void;
  onOpenSn2Lesson: () => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

function placeCylinder(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, radius: number) {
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

function createLabFloorGrid(halfExtent = 7): THREE.LineSegments {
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

function buildMoleculeGroup(
  atoms: Array<{ element: string; pos: [number, number, number] }>,
  bonds: Array<{ a: number; b: number; order: 1 | 1.5 | 2 | 3 }>,
  sphereGeo: THREE.SphereGeometry,
  cylGeo: THREE.CylinderGeometry,
  isMirror: boolean
): { group: THREE.Group; disposables: THREE.Material[] } {
  const group = new THREE.Group();
  const disposables: THREE.Material[] = [];
  const matCache = new Map<string, THREE.MeshPhysicalMaterial>();

  const getAtomMat = (el: string) => {
    const key = `${el}-${isMirror ? 'm' : 'o'}`;
    const existing = matCache.get(key);
    if (existing) return existing;
    const style = getElementStyle(el);
    const baseColor = new THREE.Color(style.color);
    if (isMirror) {
      // Subtle cool slate tint distinguishes mirror copy during overlap while preserving CPK readability
      baseColor.lerp(new THREE.Color(0x0f766e), el === 'C' ? 0.24 : 0.14);
    }
    const mat = new THREE.MeshPhysicalMaterial({
      color: baseColor,
      roughness: isMirror ? 0.32 : 0.24,
      metalness: 0.04,
      clearcoat: isMirror ? 0.28 : 0.45,
      transparent: isMirror,
      opacity: isMirror ? 0.88 : 1.0
    });
    matCache.set(key, mat);
    disposables.push(mat);
    return mat;
  };

  const bondMat = new THREE.MeshPhysicalMaterial({
    color: isMirror ? 0x3b6e68 : 0x52525b,
    roughness: 0.38,
    transparent: isMirror,
    opacity: isMirror ? 0.84 : 1.0
  });
  disposables.push(bondMat);

  const vecs = atoms.map((a) => new THREE.Vector3(a.pos[0], a.pos[1], a.pos[2]));

  atoms.forEach((atom, i) => {
    const style = getElementStyle(atom.element);
    const mesh = new THREE.Mesh(sphereGeo, getAtomMat(atom.element));
    mesh.position.copy(vecs[i]);
    const r = atom.element === 'H' ? style.radius * 0.74 : style.radius * 0.84;
    mesh.scale.setScalar(r);
    mesh.castShadow = !isMirror;
    group.add(mesh);
  });

  bonds.forEach((b) => {
    const pa = vecs[b.a];
    const pb = vecs[b.b];
    if (b.order >= 1.4) {
      const dir = new THREE.Vector3().subVectors(pb, pa).normalize();
      const perp = new THREE.Vector3(0, 0, 1);
      if (Math.abs(dir.dot(perp)) > 0.9) perp.set(0, 1, 0);
      perp.crossVectors(dir, perp).normalize().multiplyScalar(0.06);
      const m1 = new THREE.Mesh(cylGeo, bondMat);
      placeCylinder(m1, pa.clone().add(perp), pb.clone().add(perp), 0.055);
      const m2 = new THREE.Mesh(cylGeo, bondMat);
      placeCylinder(m2, pa.clone().sub(perp), pb.clone().sub(perp), 0.042);
      group.add(m1, m2);
      if (b.order === 3) {
        const m3 = new THREE.Mesh(cylGeo, bondMat);
        placeCylinder(m3, pa, pb, 0.046);
        group.add(m3);
      }
    } else {
      const m = new THREE.Mesh(cylGeo, bondMat);
      placeCylinder(m, pa, pb, 0.075);
      group.add(m);
    }
  });

  return { group, disposables };
}

export const ChiralityLab: React.FC<ChiralityLabProps> = ({
  locale,
  presentMode,
  drawingActive = false,
  initialState,
  customMolecule = null,
  onClearCustomMolecule,
  onStateChange,
  onSwitchToExplorer,
  onOpenSn2Lesson,
  onViewportChange,
  overlay
}) => {
  const [sample, setSample] = useState<ChiralitySampleId>(initialState.sample);
  const [config, setConfig] = useState<ChiralityConfig>(initialState.config);
  const [pose, setPose] = useState<MesoPose>(initialState.pose);
  const [cipMode, setCipMode] = useState<boolean>(
    initialState.sample !== 'tert-butylbenzene' && initialState.cip
  );
  const [cipCenterIdx, setCipCenterIdx] = useState<number>(initialState.center);
  const [superpose, setSuperpose] = useState<number>(0);
  const [isAnimatingTest, setIsAnimatingTest] = useState<boolean>(false);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const arbitraryReport: ArbitraryChiralityReport | null = useMemo(
    () => (customMolecule ? analyzeParsedMoleculeChirality(customMolecule) : null),
    [customMolecule]
  );

  const curatedFixture = useMemo(
    () => buildChiralFixture(sample, { config, pose }),
    [sample, config, pose]
  );

  const fixture: ChiralMoleculeFixture = useMemo(() => {
    if (!arbitraryReport) return curatedFixture;
    const resolved = arbitraryReport.resolvedCenters;
    const unresolvedCount = arbitraryReport.centers.filter((c) => c.status === 'unresolved').length;
    const mirror = arbitraryReport.mirrorCheck;
    return {
      id: sample,
      formula: arbitraryReport.formula,
      title: {
        vi: `${arbitraryReport.name} (Phân tích quang học tự động)`,
        en: `${arbitraryReport.name} (Arbitrary 3D Chirality Check)`
      },
      badge: { vi: 'Phân tử bất kỳ', en: 'Arbitrary Molecule' },
      classification: resolved.length > 0 ? 'chiral' : 'achiral',
      isSuperimposableExpected: mirror ? mirror.superimposable : false,
      atoms: arbitraryReport.atoms,
      bonds: arbitraryReport.bonds,
      cipCenters: resolved,
      summary: {
        vi:
          resolved.length > 0
            ? `Phát hiện ${resolved.length} tâm tứ diện giải được theo CIP (${resolved.map((c) => `C${c.centerIndex + 1}:${c.handedness}`).join(', ')})${unresolvedCount > 0 ? ` và ${unresolvedCount} tâm chưa phân giải ở độ sâu 6.` : '.'}`
            : unresolvedCount > 0
              ? `Có ${unresolvedCount} tâm tứ diện chưa phân giải ở độ sâu CIP 6 (hoặc đối xứng phụ thuộc cấu hình); không đoán mò R/S.`
              : 'Không phát hiện tâm bất đối tứ diện (C/Si 4 nhóm thế khác nhau trong 6 lớp CIP).',
        en:
          resolved.length > 0
            ? `Detected ${resolved.length} CIP-resolved tetrahedral center(s) (${resolved.map((c) => `C${c.centerIndex + 1}:${c.handedness}`).join(', ')})${unresolvedCount > 0 ? ` plus ${unresolvedCount} unresolved tie(s) at depth 6.` : '.'}`
            : unresolvedCount > 0
              ? `Found ${unresolvedCount} tetrahedral center(s) tied through CIP depth 6; reported honestly as unresolved rather than guessed.`
              : 'No tetrahedral stereocenters resolved within bounded CIP depth 6.'
      },
      olympiadNote: {
        vi: mirror
          ? mirror.exact
            ? 'Lưu ý khoa học: phép đo RMSD kiểm tra cấu dạng cứng đang hiển thị; một cấu dạng bị đóng băng của phân tử linh hoạt có thể không chồng khít dù đồng phân cấu hình vẫn không quang hoạt.'
            : `Phép quét đẳng cấu đã đạt giới hạn an toàn ${mirror.cappedAt.toLocaleString()} ánh xạ nên kết quả RMSD là cận trên cho cấu dạng cứng.`
          : 'Phân tử vượt quá 72 nguyên tử nên bỏ qua phép quét khớp gương toàn cục; vẫn giữ kết quả nhận diện tâm CIP.',
        en: mirror
          ? mirror.exact
            ? 'Scientific note: mirror RMSD tests this rigid conformer only; a frozen conformer of a flexible achiral molecule can score > 0.05 Å without being configurationally chiral.'
            : `Graph correspondence search hit the ${mirror.cappedAt.toLocaleString()}-mapping cap, so this rigid-conformer RMSD is an upper bound.`
          : 'Molecule exceeds 72 atoms; global mirror superposition was skipped while preserving local CIP center detection.'
      },
      symmetryNote: {
        vi: 'Phân tích trực tiếp trên tọa độ 3D nạp từ Tra cứu phân tử (PubChem / Built-in / tệp .sdf/.mol).',
        en: 'Analyzed directly on the live 3D coordinates loaded in Molecule Search (PubChem / Built-in / local .sdf/.mol).'
      }
    };
  }, [arbitraryReport, curatedFixture, sample]);

  // Dynamic half-separation guarantees zero atoms cross the x = 0 mirror plane
  const mirrorHalfSep = useMemo(() => {
    let maxAbsX = 0;
    for (const a of fixture.atoms) {
      maxAbsX = Math.max(maxAbsX, Math.abs(a.pos[0]));
    }
    return Math.max(2.6, maxAbsX + 0.95);
  }, [fixture]);

  const sceneHalfExtents = useMemo(() => {
    let maxX = 0;
    let maxY = 0;
    let maxZ = 0;
    for (const a of fixture.atoms) {
      maxX = Math.max(maxX, Math.abs(a.pos[0]));
      maxY = Math.max(maxY, Math.abs(a.pos[1]));
      maxZ = Math.max(maxZ, Math.abs(a.pos[2]));
    }
    return { maxX, maxY, maxZ };
  }, [fixture]);

  const superposition = useMemo(() => {
    if (arbitraryReport) {
      const m = arbitraryReport.mirrorCheck;
      if (m) {
        return {
          rmsd: m.rmsd,
          superimposable: m.superimposable,
          quaternion: m.quaternion,
          det: m.det,
          correspondenceCount: m.correspondenceCount,
          exact: m.exact
        };
      }
      return {
        rmsd: Number.NaN,
        superimposable: false,
        quaternion: [1, 0, 0, 0] as [number, number, number, number],
        det: 1,
        correspondenceCount: 0,
        exact: false
      };
    }
    const res = evaluateMirrorSuperposition(curatedFixture.atoms, curatedFixture.bonds, [1, 0, 0]);
    return {
      rmsd: res.rmsd,
      superimposable: res.superimposable,
      quaternion: res.quaternion,
      det: res.det,
      correspondenceCount: res.correspondenceCount,
      exact: true
    };
  }, [arbitraryReport, curatedFixture]);

  const activeCipCenter = fixture.cipCenters[cipCenterIdx] ?? fixture.cipCenters[0] ?? null;
  const effectiveCipMode = cipMode && activeCipCenter !== null;

  useEffect(() => {
    if (cipCenterIdx >= fixture.cipCenters.length) {
      setCipCenterIdx(0);
    }
    if (fixture.cipCenters.length === 0) {
      setCipMode(false);
    }
  }, [fixture, cipCenterIdx]);

  useEffect(() => {
    onStateChange?.({
      sample,
      config,
      pose,
      cip: effectiveCipMode,
      center:
        !arbitraryReport &&
        (sample === 'meso-dichlorobutane' || sample === 'chiral-dichlorobutane') &&
        effectiveCipMode &&
        cipCenterIdx === 1
          ? 1
          : 0
    });
  }, [arbitraryReport, sample, config, pose, effectiveCipMode, cipCenterIdx, onStateChange]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const cipOverlayRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const origGroupRef = useRef<THREE.Group | null>(null);
  const mirrorGroupRef = useRef<THREE.Group | null>(null);
  const mirrorPlaneRef = useRef<THREE.Group | null>(null);
  const symmetryMarkerRef = useRef<THREE.Group | null>(null);
  const disposablesRef = useRef<THREE.Material[]>([]);
  const sharedGeoRef = useRef<{
    sphere: THREE.SphereGeometry;
    cyl: THREE.CylinderGeometry;
  } | null>(null);
  const tweenRafRef = useRef<number>(0);
  const renderLoopRef = useRef<DemandRenderLoop | null>(null);
  const contextLostRef = useRef<boolean>(false);
  const drawingActiveRef = useRef<boolean>(drawingActive);
  drawingActiveRef.current = drawingActive;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const animStateRef = useRef({
    superpose,
    cipMode: effectiveCipMode,
    mirrorHalfSep,
    quat: new THREE.Quaternion(
      superposition.quaternion[1],
      superposition.quaternion[2],
      superposition.quaternion[3],
      superposition.quaternion[0]
    ),
    fixture,
    activeCipCenter
  });
  animStateRef.current = {
    superpose,
    cipMode: effectiveCipMode,
    mirrorHalfSep,
    quat: new THREE.Quaternion(
      superposition.quaternion[1],
      superposition.quaternion[2],
      superposition.quaternion[3],
      superposition.quaternion[0]
    ),
    fixture,
    activeCipCenter
  };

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

    if (effectiveCipMode && activeCipCenter) {
      const boundR = Math.hypot(sceneHalfExtents.maxX, sceneHalfExtents.maxY, sceneHalfExtents.maxZ) + 0.9;
      const dist = Math.max(boundR / tanV, boundR / tanH) * 1.18;
      const cipCam = computeGuidedCipCamera(fixture.atoms, activeCipCenter, Math.max(6.8, dist));
      cam.position.set(...cipCam.position);
      cam.up.set(...cipCam.up);
      ctrl.target.set(...cipCam.target);
      ctrl.update();
    } else {
      const halfSpanX = mirrorHalfSep + sceneHalfExtents.maxX + 0.85;
      const halfSpanY = Math.max(sceneHalfExtents.maxY, sceneHalfExtents.maxZ) + 1.1;
      const distX = halfSpanX / tanH;
      const distY = halfSpanY / tanV;
      const dist = Math.max(9.8, distX * 1.12, distY * 1.24);
      cam.up.set(0, 1, 0);
      cam.position.set(0.25, dist * 0.28, dist * 0.96);
      ctrl.target.set(0, 0, 0);
      ctrl.update();
    }
  };

  // Initialize Three.js WebGL scene once (useLayoutEffect ensures clean OrbitControls disposal before DOM detach)
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 12, 34);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const profile = getCompactRenderProfile(width, 1024);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0.4, 3.1, 10.6);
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
    controls.minDistance = 4.2;
    controls.maxDistance = 36;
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
    const key = new THREE.DirectionalLight(0xfff9ee, 1.7);
    key.position.set(5, 11, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fill.position.set(-7, 3, 5);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(0, 6, -8);
    scene.add(rim);

    const floorGeo = new THREE.PlaneGeometry(24, 24);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14, color: 0x24201b });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.85;
    floor.receiveShadow = true;
    scene.add(floor);

    const floorGrid = createLabFloorGrid(7);
    floorGrid.position.y = -2.845;
    scene.add(floorGrid);

    // Translucent mirror plane at x = 0
    const mirrorPlaneGroup = new THREE.Group();
    const paneGeo = new THREE.PlaneGeometry(4.6, 4.6);
    const paneMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.11,
      roughness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const paneMesh = new THREE.Mesh(paneGeo, paneMat);
    paneMesh.rotation.y = Math.PI / 2;
    mirrorPlaneGroup.add(paneMesh);

    const frameEdges = new THREE.EdgesGeometry(paneGeo);
    const frameMat = new THREE.LineBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.55
    });
    const frameLines = new THREE.LineSegments(frameEdges, frameMat);
    frameLines.rotation.y = Math.PI / 2;
    mirrorPlaneGroup.add(frameLines);
    scene.add(mirrorPlaneGroup);
    mirrorPlaneRef.current = mirrorPlaneGroup;

    // Meso internal symmetry marker group (inversion sphere i or internal mirror plane sigma)
    const symGroup = new THREE.Group();
    scene.add(symGroup);
    symmetryMarkerRef.current = symGroup;

    const sphereGeo = new THREE.SphereGeometry(1, 28, 20);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 16);
    sharedGeoRef.current = { sphere: sphereGeo, cyl: cylGeo };

    const identityQ = new THREE.Quaternion();
    const curQ = new THREE.Quaternion();
    const projVec = new THREE.Vector3();

    const demandLoop = createDemandRenderLoop(() => {
      if (document.hidden || contextLostRef.current) return false;

      controls.enabled = !drawingActiveRef.current;
      controls.update();

      const st = animStateRef.current;
      const origG = origGroupRef.current;
      const mirG = mirrorGroupRef.current;
      const mp = mirrorPlaneRef.current;

      const s = st.cipMode ? 0 : st.superpose;
      const sepX = st.cipMode ? 0 : st.mirrorHalfSep * (1 - s);

      if (origG) {
        origG.position.set(-sepX, 0, 0);
      }
      if (mirG) {
        mirG.visible = !st.cipMode;
        if (!st.cipMode) {
          mirG.position.set(sepX, 0, 0);
          curQ.copy(identityQ).slerp(st.quat, s);
          mirG.quaternion.copy(curQ);
        }
      }
      if (mp) {
        const planeAlpha = st.cipMode ? 0 : Math.max(0, 1 - s * 1.6);
        mp.visible = planeAlpha > 0.01;
        paneMat.opacity = 0.11 * planeAlpha;
        frameMat.opacity = 0.55 * planeAlpha;
      }

      if (symmetryMarkerRef.current && origG) {
        symmetryMarkerRef.current.position.copy(origG.position);
      }

      renderer.render(scene, camera);
      bumpRenderTelemetry();

      // Update projected CIP priority badges when in Guided CIP mode
      const overlayEl = cipOverlayRef.current;
      if (overlayEl) {
        if (st.cipMode && st.activeCipCenter) {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const children = overlayEl.children;
          st.activeCipCenter.priorityIndices.forEach((atomIdx, rank) => {
            const el = children[rank] as HTMLElement | undefined;
            if (!el) return;
            const atom = st.fixture.atoms[atomIdx];
            if (!atom) return;
            projVec.set(atom.pos[0], atom.pos[1], atom.pos[2]).project(camera);
            if (projVec.z < -1 || projVec.z > 1) {
              el.style.opacity = '0';
              return;
            }
            const sx = ((projVec.x + 1) * 0.5) * w;
            const sy = ((1 - projVec.y) * 0.5) * h;
            el.style.opacity = '1';
            el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
          });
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
      cancelAnimationFrame(tweenRafRef.current);
      ro.disconnect();
      detachLifecycle();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.removeEventListener('end', onControlEnd);
      controls.dispose();
      key.shadow.map?.dispose();
      if (symmetryMarkerRef.current) {
        while (symmetryMarkerRef.current.children.length > 0) {
          const child = symmetryMarkerRef.current.children[0] as THREE.Mesh;
          symmetryMarkerRef.current.remove(child);
          if (child.geometry && child.geometry !== sphereGeo) child.geometry.dispose();
          if (child.material && !Array.isArray(child.material)) child.material.dispose();
        }
      }
      paneGeo.dispose();
      paneMat.dispose();
      frameEdges.dispose();
      frameMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorGrid.geometry.dispose();
      (floorGrid.material as THREE.Material).dispose();
      sphereGeo.dispose();
      cylGeo.dispose();
      disposablesRef.current.forEach((m) => m.dispose());
      disposablesRef.current = [];
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild Original & Mirror 3D molecule meshes in one exact shared coordinate frame
  useEffect(() => {
    const scene = sceneRef.current;
    const geos = sharedGeoRef.current;
    if (!scene || !geos) return;

    if (origGroupRef.current) scene.remove(origGroupRef.current);
    if (mirrorGroupRef.current) scene.remove(mirrorGroupRef.current);
    disposablesRef.current.forEach((m) => m.dispose());
    disposablesRef.current = [];

    const origCoords = fixture.atoms.map((a) => ({
      element: a.element,
      pos: a.pos
    }));

    const mirrorRaw = reflectPositions(
      fixture.atoms.map((a) => a.pos),
      [1, 0, 0],
      [0, 0, 0]
    );
    const mirrorCoords = fixture.atoms.map((a, i) => ({
      element: a.element,
      pos: mirrorRaw[i]
    }));

    const builtOrig = buildMoleculeGroup(
      origCoords,
      fixture.bonds,
      geos.sphere,
      geos.cyl,
      false
    );
    const builtMir = buildMoleculeGroup(
      mirrorCoords,
      fixture.bonds,
      geos.sphere,
      geos.cyl,
      true
    );

    scene.add(builtOrig.group, builtMir.group);
    origGroupRef.current = builtOrig.group;
    mirrorGroupRef.current = builtMir.group;
    disposablesRef.current = [...builtOrig.disposables, ...builtMir.disposables];

    // Meso internal symmetry marker anchored at the exact C2-C3 midpoint in the shared frame
    const symGroup = symmetryMarkerRef.current;
    if (symGroup) {
      while (symGroup.children.length > 0) {
        const child = symGroup.children[0] as THREE.Mesh | THREE.LineSegments;
        symGroup.remove(child);
        if (child.geometry && child.geometry !== geos.sphere) child.geometry.dispose();
        if (child.material && !Array.isArray(child.material)) child.material.dispose();
      }
      if (!arbitraryReport && fixture.id === 'meso-dichlorobutane' && fixture.atoms.length >= 2) {
        const c2 = fixture.atoms[0].pos;
        const c3 = fixture.atoms[1].pos;
        const midX = (c2[0] + c3[0]) * 0.5;
        const midY = (c2[1] + c3[1]) * 0.5;
        const midZ = (c2[2] + c3[2]) * 0.5;
        if (pose === 'anti') {
          const iMat = new THREE.MeshBasicMaterial({
            color: 0xc84324,
            transparent: true,
            opacity: 0.9
          });
          const dot = new THREE.Mesh(geos.sphere, iMat);
          dot.position.set(midX, midY, midZ);
          dot.scale.setScalar(0.18);
          symGroup.add(dot);
        } else {
          const sigGeo = new THREE.PlaneGeometry(3.2, 3.2);
          const sigMat = new THREE.MeshBasicMaterial({
            color: 0xc84324,
            transparent: true,
            opacity: 0.14,
            side: THREE.DoubleSide,
            depthWrite: false
          });
          const sigPlane = new THREE.Mesh(sigGeo, sigMat);
          sigPlane.position.set(midX, midY, midZ);
          symGroup.add(sigPlane);
        }
      }
    }
    renderLoopRef.current?.requestRender();
  }, [fixture, pose]);

  // Camera presets: responsive aspect-aware framing for Mirror view, Guided CIP view, or Reset
  useEffect(() => {
    fitCameraRef.current();
    renderLoopRef.current?.requestRender();
  }, [effectiveCipMode, activeCipCenter, fixture, mirrorHalfSep, resetSignal]);

  useEffect(() => {
    renderLoopRef.current?.requestRender();
  }, [superpose, drawingActive]);

  const animateSuperposeTo = (target: number) => {
    cancelAnimationFrame(tweenRafRef.current);
    setCipMode(false);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setSuperpose(target);
      setIsAnimatingTest(false);
      return;
    }
    const startVal = superpose;
    const startTime = performance.now();
    const duration = 900;
    setIsAnimatingTest(true);
    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      setSuperpose(startVal + (target - startVal) * eased);
      if (p < 1) {
        tweenRafRef.current = requestAnimationFrame(tick);
      } else {
        setIsAnimatingTest(false);
      }
    };
    tweenRafRef.current = requestAnimationFrame(tick);
  };

  const rmsdDisplay = !Number.isFinite(superposition.rmsd)
    ? 'N/A'
    : superposition.rmsd < 1e-4
      ? '0.000'
      : superposition.rmsd.toFixed(3);

  const showConfigRow =
    !arbitraryReport &&
    (sample === 'sec-butylbenzene' ||
      sample === 'butan-2-ol' ||
      sample === 'chiral-dichlorobutane' ||
      sample === 'allene-axial' ||
      sample === 'alkene-ez');

  const configLabels: [string, string] =
    sample === 'chiral-dichlorobutane'
      ? ['(2R,3R)', '(2S,3S)']
      : sample === 'allene-axial'
        ? ['(aR)', '(aS)']
        : sample === 'alkene-ez'
          ? ['(E)', '(Z)']
          : ['(R)', '(S)'];

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section
        className="studio-stage"
        aria-label={locale === 'vi' ? 'Phòng thí nghiệm đồng phân quang học 3D' : 'Chirality & Mirror 3D Lab'}
      >
        <div className="viewport-canvas-region">
          <div ref={containerRef} className="three-canvas-host" />

          {effectiveCipMode && activeCipCenter && (
            <div ref={cipOverlayRef} className="cip-badge-layer" aria-hidden="true">
              {activeCipCenter.priorityLabels.map((lbl, idx) => (
                <span
                  key={lbl}
                  className={`cip-priority-badge cip-priority-badge--p${idx + 1}`}
                >
                  {lbl}
                </span>
              ))}
            </div>
          )}

          <div className="stage-float-tl">
            <nav className="float-index" aria-label={locale === 'vi' ? 'Chế độ phân tử' : 'Molecule lessons'}>
              <button
                type="button"
                className="float-tab"
                onClick={onSwitchToExplorer}
              >
                <span>{locale === 'vi' ? 'Tra cứu 3D' : 'Molecule Search'}</span>
              </button>
              <button
                type="button"
                className="float-tab is-active"
                aria-current="page"
              >
                <span>{locale === 'vi' ? 'Đồng phân quang học' : 'Chirality Lab'}</span>
              </button>
            </nav>

            <div className="float-equation">
              {fixture.title[locale]} ({fixture.formula})
            </div>

            {effectiveCipMode && activeCipCenter && (
              <div className="stage-cue-row" role="status" aria-live="polite">
                <span className="stage-cue-pill">
                  {activeCipCenter.handedness === 'R'
                    ? locale === 'vi'
                      ? 'Cấu hình R: 1 → 2 → 3 cùng chiều kim đồng hồ (nhóm 4 ra xa)'
                      : 'R configuration: 1 → 2 → 3 clockwise (priority 4 away)'
                    : locale === 'vi'
                      ? 'Cấu hình S: 1 → 2 → 3 ngược chiều kim đồng hồ (nhóm 4 ra xa)'
                      : 'S configuration: 1 → 2 → 3 counterclockwise (priority 4 away)'}
                </span>
              </div>
            )}
          </div>

          <div className="stage-float-tr" role="toolbar">
            <button
              type="button"
              className={`hud-btn ${!effectiveCipMode && superpose > 0.5 ? 'is-active' : ''}`}
              aria-pressed={!effectiveCipMode && superpose > 0.5}
              onClick={() => animateSuperposeTo(superpose > 0.5 ? 0 : 1)}
            >
              <FlipHorizontal2 size={14} aria-hidden="true" />
              <span>
                {superpose > 0.5
                  ? locale === 'vi'
                    ? 'Tách gương'
                    : 'Split Mirror'
                  : locale === 'vi'
                    ? 'Thử chồng khít'
                    : 'Test Superposition'}
              </span>
            </button>

            <button
              type="button"
              className={`hud-btn ${effectiveCipMode ? 'is-active' : ''}`}
              aria-pressed={effectiveCipMode}
              disabled={fixture.cipCenters.length === 0}
              title={
                fixture.cipCenters.length === 0
                  ? locale === 'vi'
                    ? 'Chất E không có tâm bất đối để gán R/S'
                    : 'Achiral E has no stereocenter for R/S'
                  : undefined
              }
              onClick={() => {
                setSuperpose(0);
                setCipMode((v) => !v);
              }}
            >
              <Compass size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Soi CIP (1→2→3)' : 'Guided CIP'}</span>
            </button>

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
            {effectiveCipMode
              ? locale === 'vi'
                ? 'Đang nhìn dọc trục C* → nhóm ưu tiên 4 ra xa'
                : 'Sighting down C* → priority 4 away from viewer'
              : locale === 'vi'
                ? 'Trái: Phân tử gốc | Gương phẳng σ (x = 0) | Phải: Ảnh gương'
                : 'Left: Original | Mirror plane σ (x = 0) | Right: Mirror image'}
          </div>
        </div>

        <div className="reaction-ruler-dock">
          <div className="ruler-bar">
            <button
              type="button"
              className="btn-vermilion"
              disabled={isAnimatingTest}
              onClick={() => animateSuperposeTo(superpose > 0.5 ? 0 : 1)}
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>
                {superpose > 0.5
                  ? locale === 'vi'
                    ? 'Về gương phẳng'
                    : 'Return to Mirror'
                  : locale === 'vi'
                    ? 'Xoay thử chồng khít'
                    : 'Run Superposition'}
              </span>
            </button>

            <div className="ruler-track-wrap">
              <label className="sr-only" htmlFor="chirality-superpose-slider">
                {locale === 'vi' ? 'Tiến trình xoay chồng khít' : 'Superposition rotation progress'}
              </label>
              <input
                id="chirality-superpose-slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={effectiveCipMode ? 0 : superpose}
                onChange={(e) => {
                  setCipMode(false);
                  setSuperpose(parseFloat(e.target.value));
                }}
                className="ruler-range"
              />
              <div className="ruler-stage-labels">
                <span>{locale === 'vi' ? 'Ảnh qua gương (det = −1)' : 'Mirror reflection (det = −1)'}</span>
                <span>
                  {locale === 'vi'
                    ? `Quay thực tối ưu (det R = +1, RMSD ${rmsdDisplay} Å)`
                    : `Optimal proper rotation (det R = +1, RMSD ${rmsdDisplay} Å)`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">
              {locale === 'vi' ? 'Đồng phân quang học & Gương 3D' : 'Chirality & Mirror Lab'}
            </h1>
            <p className="body-copy-sm">
              {locale === 'vi'
                ? 'Kiểm chứng khả năng chồng khít ảnh gương bằng phép quay thực duy nhất (det R = +1) qua mọi phép đẳng cấu đồ thị.'
                : 'Tests mirror superimposability under proper rigid rotations only (det R = +1) across every valid graph correspondence.'}
            </p>
          </div>

          <section className="monograph-section">
            <div className="section-head-row">
              <h2 className="section-heading">
                {arbitraryReport
                  ? locale === 'vi'
                    ? 'Phân tử nạp từ Tra cứu 3D'
                    : 'Loaded from Molecule Search'
                  : locale === 'vi'
                    ? 'Mẫu phân tử đối chứng'
                    : 'Curated Comparison Fixtures'}
              </h2>
              {arbitraryReport && onClearCustomMolecule && (
                <button
                  type="button"
                  className="text-trigger"
                  onClick={() => {
                    setSuperpose(0);
                    onClearCustomMolecule();
                  }}
                >
                  {locale === 'vi' ? 'Về mẫu đối chứng' : 'Back to curated'}
                </button>
              )}
            </div>
            <div className="preset-grid">
              {CHIRALITY_SAMPLE_LIST.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mini-chip ${!arbitraryReport && sample === item.id ? 'is-active' : ''}`}
                  aria-pressed={!arbitraryReport && sample === item.id}
                  onClick={() => {
                    onClearCustomMolecule?.();
                    setSuperpose(0);
                    setSample(item.id);
                    if (item.id === 'butan-2-ol') setConfig('S');
                    else setConfig('R');
                  }}
                >
                  {locale === 'vi' ? item.shortVi : item.shortEn}
                </button>
              ))}
            </div>

            {showConfigRow && (
              <div className="composer-row" style={{ marginTop: '10px' }}>
                <span className="composer-label">
                  {locale === 'vi' ? 'Cấu hình' : 'Config'}
                </span>
                <div className="composer-chips" role="group">
                  {(['R', 'S'] as ChiralityConfig[]).map((cfg, idx) => (
                    <button
                      key={cfg}
                      type="button"
                      className={`mini-chip ${config === cfg ? 'is-active' : ''}`}
                      aria-pressed={config === cfg}
                      onClick={() => {
                        setSuperpose(0);
                        setConfig(cfg);
                      }}
                    >
                      {configLabels[idx]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!arbitraryReport && sample === 'meso-dichlorobutane' && (
              <div className="composer-row" style={{ marginTop: '10px' }}>
                <span className="composer-label">
                  {locale === 'vi' ? 'Cấu dạng' : 'Pose'}
                </span>
                <div className="composer-chips" role="group">
                  <button
                    type="button"
                    className={`mini-chip ${pose === 'anti' ? 'is-active' : ''}`}
                    aria-pressed={pose === 'anti'}
                    onClick={() => {
                      setSuperpose(0);
                      setPose('anti');
                    }}
                  >
                    {locale === 'vi' ? 'Anti (tâm i)' : 'Anti (center i)'}
                  </button>
                  <button
                    type="button"
                    className={`mini-chip ${pose === 'eclipsed' ? 'is-active' : ''}`}
                    aria-pressed={pose === 'eclipsed'}
                    onClick={() => {
                      setSuperpose(0);
                      setPose('eclipsed');
                    }}
                  >
                    {locale === 'vi' ? 'Che khuất (gương σ)' : 'Eclipsed (plane σ)'}
                  </button>
                </div>
              </div>
            )}

            {fixture.cipCenters.length > 1 && (
              <div className="composer-row" style={{ marginTop: '10px' }}>
                <span className="composer-label">
                  {locale === 'vi' ? 'Tâm CIP' : 'Center'}
                </span>
                <div className="composer-chips" role="group">
                  {fixture.cipCenters.map((c, idx) => (
                    <button
                      key={c.centerIndex}
                      type="button"
                      className={`mini-chip ${cipCenterIdx === idx ? 'is-active' : ''}`}
                      aria-pressed={cipCenterIdx === idx}
                      onClick={() => setCipCenterIdx(idx)}
                    >
                      {arbitraryReport ? `C${c.centerIndex + 1}` : `C${idx + 2}`} ({c.handedness})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Kết quả kiểm chứng chồng khít' : 'Superposition Verdict'}
            </h2>
            <div className="stat-pair-grid">
              <div className="stat-box">
                <span className="stat-label">
                  {locale === 'vi' ? 'Kết luận' : 'Result'}
                </span>
                <span
                  className={`stat-value ${!superposition.superimposable && superposition.exact && Number.isFinite(superposition.rmsd) ? 'stat-value--accent' : ''}`}
                >
                  {!Number.isFinite(superposition.rmsd) ||
                  (!superposition.exact && !superposition.superimposable)
                    ? locale === 'vi'
                      ? 'Chưa kết luận (giới hạn quét)'
                      : 'Inconclusive (capped/skipped)'
                    : superposition.superimposable
                      ? locale === 'vi'
                        ? 'Chồng khít (Không quang hoạt)'
                        : 'Superimposable (Achiral)'
                      : locale === 'vi'
                        ? 'Không chồng khít (Quang hoạt)'
                        : 'Non-superimposable (Chiral)'}
                </span>
              </div>
              <div className="stat-box">
                <span className="stat-label">
                  {locale === 'vi' ? 'Sai số RMSD (ngưỡng 0.05 Å)' : 'Min RMSD (≤ 0.05 Å)'}
                </span>
                <span className="stat-value mono-figure">{rmsdDisplay} Å</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">det(R)</span>
                <span className="stat-value mono-figure">+{superposition.det.toFixed(6)}</span>
              </div>
              <div className="stat-box">
                <span className="stat-label">
                  {locale === 'vi' ? 'Phép đẳng cấu đã quét' : 'Graph mappings tested'}
                </span>
                <span className="stat-value mono-figure">
                  {superposition.correspondenceCount.toLocaleString()}
                </span>
              </div>
            </div>
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Phân tích lập thể & đề HSGQG 2016' : 'Stereochemical & Olympiad Context'}
            </h2>
            <p className="body-copy-sm">{fixture.summary[locale]}</p>
            <p className="body-copy-sm" style={{ marginTop: '8px' }}>
              {fixture.olympiadNote[locale]}
            </p>
            <p className="body-copy-sm" style={{ marginTop: '8px', color: 'var(--text-muted)' }}>
              {fixture.symmetryNote[locale]}
            </p>

            {sample === 'butan-2-ol' && !arbitraryReport && (
              <div style={{ marginTop: '10px' }}>
                <button
                  type="button"
                  className="segment-btn"
                  onClick={onOpenSn2Lesson}
                >
                  <Layers size={13} aria-hidden="true" />
                  <span>
                    {locale === 'vi'
                      ? 'Mở bài SN2 Walden (2-BuBr + HO⁻)'
                      : 'Open SN2 Walden Lesson'}
                  </span>
                </button>
              </div>
            )}
          </section>

          <SelfCheckPanel topic="chirality" locale={locale} />
        </aside>
      )}
    </main>
  );
};

export default ChiralityLab;
