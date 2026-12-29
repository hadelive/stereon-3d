import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ChevronDown, Eye, Orbit, RefreshCw, RotateCcw } from 'lucide-react';
import type { Locale } from '../i18n';
import type { CftGeometryId, ComplexId, CrystalFieldUrlState, DOrbitalId } from '../lessonState';
import {
  buildDOrbitalMeshData,
  complexDonorPositions,
  D_ORBITAL_BY_ID,
  D_ORBITALS,
  deriveCftMetrics,
  getComplexById,
  getComplexesByGeometry,
  SPECTROCHEMICAL_SERIES
} from '../chemistry/crystalField';
import { SelfCheckPanel } from './SelfCheckPanel';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  bumpRenderTelemetry,
  createDemandRenderLoop,
  DemandRenderLoop,
  getCompactRenderProfile
} from './webglRenderLoop';

interface CrystalFieldLabProps {
  locale: Locale;
  presentMode: boolean;
  drawingActive?: boolean;
  initialState: CrystalFieldUrlState;
  onStateChange?: (state: CrystalFieldUrlState) => void;
  onSwitchToVsepr: () => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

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

function createFieldFloorGrid(halfExtent = 5): THREE.LineSegments {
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

function buildPhaseBufferGeo(positions: Float32Array, indices: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function ElectronArrows({ count }: { count: 0 | 1 | 2 }) {
  if (count === 0) return <span className="cft-e-empty" aria-label="0" />;
  if (count === 1) return <span className="cft-e-arrows">↑</span>;
  return <span className="cft-e-arrows">↑↓</span>;
}

const TD_ORBITAL_NOTE: Record<DOrbitalId, { vi: string; en: string }> = {
  xy: {
    vi: 'Thuộc bộ t₂ (+0.4 Δₜ): 4 thùy đường chéo nằm gần 4 phối tử tứ diện tại các đỉnh (±1,±1,±1) hơn bộ e → bị đẩy mạnh hơn.',
    en: 't₂ set (+0.4 Δₜ): diagonal lobes point closer to the four tetrahedral ligands at (±1,±1,±1) than the e set, raising its energy.'
  },
  xz: {
    vi: 'Thuộc bộ t₂ (+0.4 Δₜ): gần các phối tử tứ diện hơn so với orbital dọc trục e.',
    en: 't₂ set (+0.4 Δₜ): experiences stronger repulsion from the four tetrahedral ligands than the axial e orbitals.'
  },
  yz: {
    vi: 'Thuộc bộ t₂ (+0.4 Δₜ): cùng mức suy biến bậc 3 với d_xy và d_xz trong trường tứ diện T_d.',
    en: 't₂ set (+0.4 Δₜ): triply degenerate with d_xy and d_xz in a tetrahedral T_d field.'
  },
  x2y2: {
    vi: 'Thuộc bộ e (−0.6 Δₜ): 4 thùy nằm dọc trục ±x, ±y (tránh xa 4 đỉnh tứ diện) → mức năng lượng thấp hơn t₂.',
    en: 'e set (−0.6 Δₜ): axial lobes along ±x, ±y point away from the four tetrahedral vertices, lowering its energy below t₂.'
  },
  z2: {
    vi: 'Thuộc bộ e (−0.6 Δₜ): hướng dọc trục ±z tránh xa 4 đỉnh tứ diện → cùng mức năng lượng thấp với d_{x²-y²}.',
    en: 'e set (−0.6 Δₜ): ±z polar lobes avoid the four tetrahedral vertices, sitting degenerate with d_{x²-y²} at −0.6 Δₜ.'
  }
};

const SQ_PLANAR_ORBITAL_NOTE: Record<DOrbitalId, { vi: string; en: string }> = {
  x2y2: {
    vi: 'Mức cao nhất trong mặt phẳng xy: 4 thùy chĩa thẳng vào 4 phối tử vuông phẳng dọc ±x, ±y (bỏ trống ở phức d⁸ nghịch từ).',
    en: 'Highest level in square-planar coordination: four lobes point directly at the four ±x, ±y ligands (empty in diamagnetic d⁸).'
  },
  xy: {
    vi: 'Nằm trong mặt phẳng xy giữa 4 phối tử vuông phẳng → năng lượng cao thứ hai (dưới d_{x²-y²}).',
    en: 'Lies in the xy ligand plane between the four donors, placing it second highest below d_{x²-y²}.'
  },
  z2: {
    vi: 'Không còn phối tử trên trục ±z nên d_{z²} hạ năng lượng mạnh (chỉ còn tương tác nhẹ ở vành xích đạo xy).',
    en: 'With no axial ligands on ±z, d_{z²} drops sharply in energy (retaining only mild equatorial-belt repulsion).'
  },
  xz: {
    vi: 'Nằm ngoài mặt phẳng phối tử xy và không có phối tử trục ±z → thuộc nhóm năng lượng thấp nhất.',
    en: 'Lies out of the xy ligand plane with no ±z donors, placing it in the lowest-energy pair.'
  },
  yz: {
    vi: 'Nằm ngoài mặt phẳng phối tử xy và không có phối tử trục ±z → thuộc nhóm năng lượng thấp nhất cùng d_xz.',
    en: 'Lies out of the xy ligand plane with no ±z donors, degenerate with d_xz at the bottom of the diagram.'
  }
};

const D4H_JT_LABELS: Record<DOrbitalId, { vi: string; en: string }> = {
  x2y2: { vi: 'b₁g (D₄h, cao nhất, 1 e⁻ độc thân)', en: 'b₁g (D₄h, highest, 1 unpaired e⁻)' },
  z2: { vi: 'a₁g (D₄h, hạ năng lượng trục ±z, 2 e⁻)', en: 'a₁g (D₄h, ±z stabilized, 2 e⁻)' },
  xy: { vi: 'b₂g (D₄h, 2 e⁻)', en: 'b₂g (D₄h, 2 e⁻)' },
  xz: { vi: 'e_g (D₄h, 2 e⁻)', en: 'e_g (D₄h, 2 e⁻)' },
  yz: { vi: 'e_g (D₄h, 2 e⁻)', en: 'e_g (D₄h, 2 e⁻)' }
};

export const CrystalFieldLab: React.FC<CrystalFieldLabProps> = ({
  locale,
  presentMode,
  drawingActive = false,
  initialState,
  onStateChange,
  onSwitchToVsepr,
  onViewportChange,
  overlay
}) => {
  const [complexId, setComplexId] = useState<ComplexId>(initialState.complex);
  const [orbitalId, setOrbitalId] = useState<DOrbitalId>(initialState.orbital);
  const [elongation, setElongation] = useState<number>(
    initialState.complex === 'cu-jt' ? initialState.elongation : 0
  );
  const [showAxes, setShowAxes] = useState<boolean>(true);
  const [showLigands, setShowLigands] = useState<boolean>(true);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const complex = useMemo(() => getComplexById(complexId), [complexId]);
  const geometry: CftGeometryId = complex.geometry;
  const visibleComplexes = useMemo(() => getComplexesByGeometry(geometry), [geometry]);
  const metrics = useMemo(
    () => deriveCftMetrics(complex.occupancy, complex.geometry),
    [complex]
  );
  const selectedOrbital = D_ORBITAL_BY_ID[orbitalId];
  const activeElongation = complex.supportsJahnTeller ? elongation : 0;

  useEffect(() => {
    onStateChange?.({
      geometry,
      complex: complexId,
      orbital: orbitalId,
      elongation: activeElongation
    });
  }, [geometry, complexId, orbitalId, activeElongation, onStateChange]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const complexRootRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRef = useRef<THREE.Group | null>(null);
  const ligandGroupRef = useRef<THREE.Group | null>(null);
  const axesGroupRef = useRef<THREE.Group | null>(null);
  const metalMeshRef = useRef<THREE.Mesh | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const orbitalGeoCacheRef = useRef<
    Map<DOrbitalId, { pos: THREE.BufferGeometry; neg: THREE.BufferGeometry }>
  >(new Map());
  const sharedGeoRef = useRef<{
    sphere: THREE.SphereGeometry;
    cyl: THREE.CylinderGeometry;
  } | null>(null);
  const ligandDisposablesRef = useRef<THREE.Material[]>([]);
  const axialLigandsRef = useRef<{
    axBondMat: THREE.MeshPhysicalMaterial | null;
    items: Array<{
      slotIndex: number;
      coordCyl: THREE.Mesh;
      donorMesh: THREE.Mesh;
      auxItems: Array<{
        sphere: THREE.Mesh;
        bond: THREE.Mesh;
        offset: THREE.Vector3;
      }>;
    }>;
  }>({ axBondMat: null, items: [] });
  const renderLoopRef = useRef<DemandRenderLoop | null>(null);
  const contextLostRef = useRef<boolean>(false);
  const drawingActiveRef = useRef<boolean>(drawingActive);
  drawingActiveRef.current = drawingActive;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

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

    const maxRadius =
      2.55 * (complex.supportsJahnTeller ? 1.3 : 1) + (complex.ligandKind === 'CN' ? 1.25 : 0.95);
    const dist = Math.max(8.4, (maxRadius / tanV) * 1.18, (maxRadius / tanH) * 1.12);
    const dir = new THREE.Vector3(5.4, 3.8, 6.2).normalize();
    cam.position.copy(dir.multiplyScalar(dist));
    ctrl.target.set(0, 0, 0);
    ctrl.update();
  };

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 10, 26);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const profile = getCompactRenderProfile(width, 1024);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(5.4, 3.8, 6.2);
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
    controls.maxDistance = 24;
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
    key.position.set(6, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fill.position.set(-6, 3, 5);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(-2, 5, -8);
    scene.add(rim);

    const floorGeo = new THREE.PlaneGeometry(20, 20);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.13, color: 0x24201b });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3.45;
    floor.receiveShadow = true;
    scene.add(floor);

    const floorGrid = createFieldFloorGrid(5);
    floorGrid.position.y = -3.445;
    scene.add(floorGrid);

    const complexRoot = new THREE.Group();
    complexRoot.rotation.x = -Math.PI / 2;
    scene.add(complexRoot);
    complexRootRef.current = complexRoot;

    const sphereGeo = new THREE.SphereGeometry(1, 28, 20);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 16);
    sharedGeoRef.current = { sphere: sphereGeo, cyl: cylGeo };

    const metalMat = new THREE.MeshPhysicalMaterial({
      color: 0xb45309,
      roughness: 0.22,
      metalness: 0.35,
      clearcoat: 0.5
    });
    const metalMesh = new THREE.Mesh(sphereGeo, metalMat);
    metalMesh.scale.setScalar(0.42);
    metalMesh.castShadow = true;
    complexRoot.add(metalMesh);
    metalMeshRef.current = metalMesh;

    const orbitalGroup = new THREE.Group();
    const ligandGroup = new THREE.Group();
    const axesGroup = new THREE.Group();
    complexRoot.add(orbitalGroup, ligandGroup, axesGroup);
    orbitalGroupRef.current = orbitalGroup;
    ligandGroupRef.current = ligandGroup;
    axesGroupRef.current = axesGroup;

    const axisLen = 3.55;
    const axisDefs: Array<{ from: [number, number, number]; to: [number, number, number]; color: number }> = [
      { from: [-axisLen, 0, 0], to: [axisLen, 0, 0], color: 0x9ca3af },
      { from: [0, -axisLen, 0], to: [0, axisLen, 0], color: 0x9ca3af },
      { from: [0, 0, -axisLen], to: [0, 0, axisLen], color: 0xc84324 }
    ];
    const axisDisposables: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
    axisDefs.forEach((ax) => {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(...ax.from),
        new THREE.Vector3(...ax.to)
      ]);
      const m = new THREE.LineBasicMaterial({
        color: ax.color,
        transparent: true,
        opacity: 0.55
      });
      axesGroup.add(new THREE.Line(g, m));
      axisDisposables.push({ geo: g, mat: m });
    });

    const cache = orbitalGeoCacheRef.current;

    const demandLoop = createDemandRenderLoop(() => {
      if (document.hidden || contextLostRef.current) return false;
      controls.enabled = !drawingActiveRef.current;
      controls.update();
      renderer.render(scene, camera);
      bumpRenderTelemetry();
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
      while (orbitalGroup.children.length > 0) {
        const child = orbitalGroup.children[0] as THREE.Mesh;
        orbitalGroup.remove(child);
        if (child.material && !Array.isArray(child.material)) child.material.dispose();
      }
      cache.forEach((entry) => {
        entry.pos.dispose();
        entry.neg.dispose();
      });
      cache.clear();
      axisDisposables.forEach((d) => {
        d.geo.dispose();
        d.mat.dispose();
      });
      ligandDisposablesRef.current.forEach((m) => m.dispose());
      ligandDisposablesRef.current = [];
      axialLigandsRef.current = { axBondMat: null, items: [] };
      metalMat.dispose();
      sphereGeo.dispose();
      cylGeo.dispose();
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

  useEffect(() => {
    const group = orbitalGroupRef.current;
    if (!group) return;

    // Lazy-build each d-orbital surface only on first selection (saves ~1.5 MB of buffer work at mount)
    const cache = orbitalGeoCacheRef.current;
    let geos = cache.get(orbitalId);
    if (!geos) {
      const data = buildDOrbitalMeshData(orbitalId, 1.95, 56, 112);
      geos = {
        pos: buildPhaseBufferGeo(data.positivePositions, data.positiveIndices),
        neg: buildPhaseBufferGeo(data.negativePositions, data.negativeIndices)
      };
      cache.set(orbitalId, geos);
    }

    while (group.children.length > 0) {
      const child = group.children[0] as THREE.Mesh;
      group.remove(child);
      if (child.material && !Array.isArray(child.material)) child.material.dispose();
    }

    const posMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      roughness: 0.25,
      clearcoat: 0.35,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const negMat = new THREE.MeshPhysicalMaterial({
      color: 0xd97706,
      roughness: 0.25,
      clearcoat: 0.35,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const wirePosMat = new THREE.MeshBasicMaterial({
      color: 0x1d4ed8,
      wireframe: true,
      transparent: true,
      opacity: 0.08,
      depthWrite: false
    });
    const wireNegMat = new THREE.MeshBasicMaterial({
      color: 0xb45309,
      wireframe: true,
      transparent: true,
      opacity: 0.08,
      depthWrite: false
    });

    group.add(
      new THREE.Mesh(geos.pos, posMat),
      new THREE.Mesh(geos.neg, negMat),
      new THREE.Mesh(geos.pos, wirePosMat),
      new THREE.Mesh(geos.neg, wireNegMat)
    );
    renderLoopRef.current?.requestRender();
  }, [orbitalId]);

  const activeElongationRef = useRef<number>(activeElongation);
  activeElongationRef.current = activeElongation;

  // Build ligand meshes only when the complex or ligand visibility changes (never on JT elongation drag)
  useEffect(() => {
    const group = ligandGroupRef.current;
    const shared = sharedGeoRef.current;
    const metalMesh = metalMeshRef.current;
    if (!group || !shared || !metalMesh) return;

    (metalMesh.material as THREE.MeshPhysicalMaterial).color.setHex(complex.metalColor);

    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    ligandDisposablesRef.current.forEach((m) => m.dispose());
    ligandDisposablesRef.current = [];
    axialLigandsRef.current = { axBondMat: null, items: [] };

    group.visible = showLigands;
    if (!showLigands) {
      renderLoopRef.current?.requestRender();
      return;
    }

    const eqDist = 2.55;
    const initElong = activeElongationRef.current;
    const donors = complexDonorPositions(complex.geometry, eqDist, initElong);

    const donorColor =
      complex.donorElement === 'O'
        ? 0xd63230
        : complex.donorElement === 'C'
          ? 0x2c2d31
          : complex.donorElement === 'Cl'
            ? 0x15803d
            : complex.donorElement === 'N'
              ? 0x2563eb
              : 0x16a34a;

    const donorMat = new THREE.MeshPhysicalMaterial({
      color: donorColor,
      roughness: 0.25,
      clearcoat: 0.45
    });
    const clCisMat = new THREE.MeshPhysicalMaterial({
      color: 0x15803d,
      roughness: 0.25,
      clearcoat: 0.45
    });
    const auxMat = new THREE.MeshPhysicalMaterial({
      color: complex.ligandKind === 'CN' ? 0x2563eb : 0xe5e3dc,
      roughness: 0.28,
      clearcoat: 0.35
    });
    const eqBondMat = new THREE.MeshPhysicalMaterial({
      color: 0x64748b,
      roughness: 0.36
    });
    const axBondMat = new THREE.MeshPhysicalMaterial({
      color: initElong > 0.02 ? 0xc84324 : 0x64748b,
      roughness: 0.36
    });
    const ligBondMat = new THREE.MeshPhysicalMaterial({
      color: 0x4b5563,
      roughness: 0.38
    });
    ligandDisposablesRef.current.push(donorMat, clCisMat, auxMat, eqBondMat, axBondMat, ligBondMat);

    const origin = new THREE.Vector3(0, 0, 0);
    const axialItems: typeof axialLigandsRef.current.items = [];

    donors.forEach((d) => {
      const p = new THREE.Vector3(...d.pos);
      const dir = p.clone().normalize();
      const isCisCl = complex.ligandKind === 'NH3-Cl' && d.slotIndex >= 2;

      const coordCyl = new THREE.Mesh(shared.cyl, d.isAxial ? axBondMat : eqBondMat);
      setCylinderBetween(coordCyl, origin, p, d.isAxial && initElong > 0.02 ? 0.045 : 0.06);
      group.add(coordCyl);

      const donorMesh = new THREE.Mesh(shared.sphere, isCisCl ? clCisMat : donorMat);
      donorMesh.position.copy(p);
      donorMesh.scale.setScalar(complex.ligandKind === 'Cl' || isCisCl ? 0.34 : 0.28);
      donorMesh.castShadow = true;
      group.add(donorMesh);

      const auxItems: Array<{ sphere: THREE.Mesh; bond: THREE.Mesh; offset: THREE.Vector3 }> = [];

      if (complex.ligandKind === 'CN') {
        const offset = dir.clone().multiplyScalar(1.02);
        const nPos = p.clone().add(offset);
        const nMesh = new THREE.Mesh(shared.sphere, auxMat);
        nMesh.position.copy(nPos);
        nMesh.scale.setScalar(0.26);
        const cnBond = new THREE.Mesh(shared.cyl, ligBondMat);
        setCylinderBetween(cnBond, p, nPos, 0.065);
        group.add(nMesh, cnBond);
        auxItems.push({ sphere: nMesh, bond: cnBond, offset });
      } else if (complex.ligandKind === 'H2O' || (complex.ligandKind === 'NH3-Cl' && !isCisCl)) {
        const perp = new THREE.Vector3(0, 0, 1);
        if (Math.abs(dir.dot(perp)) > 0.9) perp.set(1, 0, 0);
        perp.crossVectors(dir, perp).normalize();
        const perp2 = new THREE.Vector3().crossVectors(dir, perp).normalize();
        const countH = complex.ligandKind === 'NH3-Cl' ? 3 : 2;
        for (let k = 0; k < countH; k++) {
          const ang = countH === 2 ? k * Math.PI : (k * 2 * Math.PI) / 3;
          const offset = new THREE.Vector3()
            .addScaledVector(dir, 0.56)
            .addScaledVector(perp, Math.cos(ang) * 0.68)
            .addScaledVector(perp2, Math.sin(ang) * 0.68);
          const hPos = p.clone().add(offset);
          const hm = new THREE.Mesh(shared.sphere, auxMat);
          hm.position.copy(hPos);
          hm.scale.setScalar(0.16);
          const hb = new THREE.Mesh(shared.cyl, ligBondMat);
          setCylinderBetween(hb, p, hPos, 0.04);
          group.add(hm, hb);
          auxItems.push({ sphere: hm, bond: hb, offset });
        }
      }

      if (d.isAxial) {
        axialItems.push({ slotIndex: d.slotIndex, coordCyl, donorMesh, auxItems });
      }
    });

    axialLigandsRef.current = { axBondMat, items: axialItems };
    renderLoopRef.current?.requestRender();
  }, [complex, showLigands]);

  // Update Jahn-Teller axial ligand positions & bond style in place (zero material churn, no camera jump!)
  useEffect(() => {
    const { axBondMat, items } = axialLigandsRef.current;
    if (!axBondMat || items.length === 0) return;

    axBondMat.color.setHex(activeElongation > 0.02 ? 0xc84324 : 0x64748b);
    const donors = complexDonorPositions(complex.geometry, 2.55, activeElongation);
    const origin = new THREE.Vector3(0, 0, 0);
    const bondRadius = activeElongation > 0.02 ? 0.045 : 0.06;

    for (const item of items) {
      const donor = donors.find((d) => d.slotIndex === item.slotIndex);
      if (!donor) continue;
      const p = new THREE.Vector3(...donor.pos);
      item.donorMesh.position.copy(p);
      setCylinderBetween(item.coordCyl, origin, p, bondRadius);
      for (const aux of item.auxItems) {
        const auxPos = p.clone().add(aux.offset);
        aux.sphere.position.copy(auxPos);
        setCylinderBetween(aux.bond, p, auxPos, complex.ligandKind === 'CN' ? 0.065 : 0.04);
      }
    }
    renderLoopRef.current?.requestRender();
  }, [complex.geometry, complex.ligandKind, activeElongation]);

  useEffect(() => {
    if (axesGroupRef.current) axesGroupRef.current.visible = showAxes;
    renderLoopRef.current?.requestRender();
  }, [showAxes]);

  useEffect(() => {
    fitCameraRef.current();
    renderLoopRef.current?.requestRender();
  }, [complex.id, resetSignal]);

  useEffect(() => {
    renderLoopRef.current?.requestRender();
  }, [drawingActive]);

  const showJtSplit = complex.supportsJahnTeller && activeElongation > 0;

  const stageOrbitalPillText =
    geometry === 'td'
      ? locale === 'vi'
        ? `Bề mặt biên độ góc ${selectedOrbital.symbol} (trường T_d: ${selectedOrbital.set === 'eg' ? 'e, −0.6 Δₜ' : 't₂, +0.4 Δₜ'})`
        : `${selectedOrbital.symbol} angular wavefunction surface (T_d: ${selectedOrbital.set === 'eg' ? 'e, −0.6 Δₜ' : 't₂, +0.4 Δₜ'})`
      : geometry === 'd4h'
        ? locale === 'vi'
          ? `Bề mặt biên độ góc ${selectedOrbital.symbol} (vuông phẳng, 4 phối tử trong mặt phẳng xy)`
          : `${selectedOrbital.symbol} angular wavefunction surface (square planar, 4 xy ligands)`
        : showJtSplit
          ? locale === 'vi'
            ? `Bề mặt biên độ góc ${selectedOrbital.symbol} (${D4H_JT_LABELS[orbitalId].vi})`
            : `${selectedOrbital.symbol} angular wavefunction surface (${D4H_JT_LABELS[orbitalId].en})`
          : locale === 'vi'
            ? `Đang hiển thị bề mặt biên độ góc ${selectedOrbital.symbol} (${selectedOrbital.set === 'eg' ? 'e_g' : 't₂g'})`
            : `Showing ${selectedOrbital.symbol} angular wavefunction surface (${selectedOrbital.set === 'eg' ? 'e_g' : 't₂g'})`;

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section
        className="studio-stage"
        aria-label={locale === 'vi' ? 'Phòng thí nghiệm trường tinh thể & Spin 3D' : 'Crystal Field & Spin 3D Lab'}
      >
        <div className="viewport-canvas-region">
          <div ref={containerRef} className="three-canvas-host" />

          <div className="stage-float-tl">
            <nav className="float-index" aria-label={locale === 'vi' ? 'Bài học hình học vô cơ' : 'Geometry lessons'}>
              <button type="button" className="float-tab" onClick={onSwitchToVsepr}>
                <span>{locale === 'vi' ? 'VSEPR & Lai hoá' : 'VSEPR & Hybrids'}</span>
              </button>
              <button type="button" className="float-tab is-active" aria-current="page">
                <span>{locale === 'vi' ? 'Trường tinh thể & Spin' : 'Crystal Field & Spin'}</span>
              </button>
            </nav>

            <div className="float-equation">
              {complex.formula} ({complex.metal}, d{complex.dCount})
            </div>

            <div className="stage-cue-row" role="status" aria-live="polite">
              <span className="stage-cue-pill">{stageOrbitalPillText}</span>
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
            <button
              type="button"
              className={`hud-btn ${showLigands ? 'is-active' : ''}`}
              aria-pressed={showLigands}
              onClick={() => setShowLigands((v) => !v)}
            >
              <Orbit size={14} aria-hidden="true" />
              <span>
                {geometry === 'oh'
                  ? locale === 'vi'
                    ? '6 phối tử'
                    : '6 Ligands'
                  : locale === 'vi'
                    ? '4 phối tử'
                    : '4 Ligands'}
              </span>
            </button>
            <button
              type="button"
              className={`hud-btn ${showAxes ? 'is-active' : ''}`}
              aria-pressed={showAxes}
              onClick={() => setShowAxes((v) => !v)}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Trục x,y,z' : 'x,y,z Axes'}</span>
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
        </div>

        <div className="reaction-ruler-dock">
          <div className="ruler-bar cft-orbital-dock">
            <span className="composer-label" style={{ minWidth: 'auto' }}>
              {locale === 'vi' ? 'Chọn 5 orbital d:' : 'Select 5 d-orbitals:'}
            </span>
            <div className="composer-chips" role="group" aria-label="d orbitals">
              {D_ORBITALS.map((orb) => (
                <button
                  key={orb.id}
                  type="button"
                  className={`mini-chip ${orbitalId === orb.id ? 'is-active' : ''}`}
                  aria-pressed={orbitalId === orb.id}
                  onClick={() => setOrbitalId(orb.id)}
                >
                  {orb.id === 'x2y2'
                    ? 'd(x²−y²)'
                    : orb.id === 'z2'
                      ? 'd(z²)'
                      : `d(${orb.id})`}
                </button>
              ))}
            </div>
          </div>

          <div className="cft-phase-strip bond-key--phase" role="note">
            <span className="phase-pair">
              <span className="phase-circle phase-circle--pos" aria-hidden="true" />
              <span>{locale === 'vi' ? 'Xanh (+)' : 'Blue (+)'}</span>
            </span>
            <span className="phase-pair">
              <span className="phase-circle phase-circle--neg" aria-hidden="true" />
              <span>{locale === 'vi' ? 'Hổ phách (−)' : 'Amber (−)'}</span>
            </span>
            <span className="muted-note">
              {locale === 'vi'
                ? 'Pha hàm sóng (không phải điện tích), trục thẳng đứng ±z'
                : 'Wavefunction phase (not electrical charge), vertical axis ±z'}
            </span>
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">
              {locale === 'vi' ? 'Trường tinh thể & Spin (O_h, T_d, Vuông phẳng)' : 'Crystal Field & Spin (O_h, T_d, Square Planar)'}
            </h1>
            <p className="body-copy-sm">{complex.fieldStrength[locale]}</p>
            {complex.sourcedColor && (
              <div className="cft-color-note">
                <span
                  className="cft-color-swatch"
                  style={{ backgroundColor: complex.sourcedColor.hex }}
                  aria-hidden="true"
                />
                <span>
                  {locale === 'vi' ? 'Màu thực nghiệm tham khảo: ' : 'Observed color: '}
                  {complex.sourcedColor[locale]}
                </span>
              </div>
            )}
          </div>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Hình học trường phối tử' : 'Coordination Geometry'}
            </h2>
            <div className="composer-chips" role="group" aria-label="Geometry">
              {(
                [
                  ['oh', locale === 'vi' ? 'Bát diện (O_h)' : 'Octahedral (O_h)', 'fe-h2o-2'],
                  ['td', locale === 'vi' ? 'Tứ diện (T_d)' : 'Tetrahedral (T_d)', 'co-cl-4'],
                  ['d4h', locale === 'vi' ? 'Vuông phẳng (D₄h)' : 'Square Planar (D₄h)', 'ni-cn-4']
                ] as Array<[CftGeometryId, string, ComplexId]>
              ).map(([geoId, lbl, defaultComplex]) => (
                <button
                  key={geoId}
                  type="button"
                  className={`mini-chip ${geometry === geoId ? 'is-active' : ''}`}
                  aria-pressed={geometry === geoId}
                  onClick={() => {
                    if (geometry !== geoId) {
                      setComplexId(defaultComplex);
                      setElongation(0);
                    }
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="preset-grid" style={{ marginTop: '8px' }}>
              {visibleComplexes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mini-chip ${complexId === item.id ? 'is-active' : ''}`}
                  aria-pressed={complexId === item.id}
                  onClick={() => {
                    setComplexId(item.id);
                    if (item.id === 'cu-jt') {
                      setElongation(0.18);
                      setOrbitalId('z2');
                    } else {
                      setElongation(0);
                    }
                  }}
                >
                  {item.shortLabel}
                </button>
              ))}
            </div>

            {geometry === 'oh' && (complex.metal === 'Fe²⁺' || complex.metal === 'Fe³⁺') && (
              <details className="details-disclosure spectro-box">
                <summary className="details-summary">
                  <span>
                    {locale === 'vi'
                      ? 'Dãy phổ hoá học (yếu → mạnh)'
                      : 'Spectrochemical series (weak → strong)'}
                  </span>
                  <ChevronDown size={14} className="details-chevron" aria-hidden="true" />
                </summary>
                <div className="details-content">
                  <p className="body-copy-sm">
                    {locale === 'vi'
                      ? 'Chọn phối tử để chuyển sang phức đại diện Fe²⁺ / Fe³⁺ có trạng thái spin cao (HS) hoặc spin thấp (LS) tương ứng.'
                      : 'Select a ligand to switch to the representative Fe²⁺ / Fe³⁺ high-spin (HS) or low-spin (LS) complex.'}
                  </p>
                  <div className="composer-chips" role="group" aria-label="Spectrochemical series">
                    {SPECTROCHEMICAL_SERIES.map((entry) => {
                      const isActive =
                        (complex.ligandKind === 'F' && entry.id === 'F') ||
                        (complex.ligandKind === 'H2O' && entry.id === 'H2O') ||
                        (complex.ligandKind === 'CN' && entry.id === 'CN');
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className={`mini-chip ${isActive ? 'is-active' : ''}`}
                          title={entry.note[locale]}
                          onClick={() => {
                            if (complex.metal === 'Fe²⁺') {
                              setComplexId(entry.fe2Spin === 'LS' ? 'fe-cn-4' : 'fe-h2o-2');
                            } else {
                              setComplexId(entry.fe3Spin === 'LS' ? 'fe-cn-3' : 'fe-f-3');
                            }
                            setElongation(0);
                          }}
                        >
                          {entry.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </details>
            )}

            {complex.supportsJahnTeller && (
              <div className="jt-slider-box">
                <div className="jt-slider-head">
                  <label htmlFor="jt-elongation-slider">
                    {locale === 'vi'
                      ? 'Biến dạng Jahn–Teller (kéo dài trục ±z)'
                      : 'Jahn–Teller axial elongation (±z)'}
                  </label>
                  <span className="mono-figure">+{Math.round(activeElongation * 100)}%</span>
                </div>
                <input
                  id="jt-elongation-slider"
                  type="range"
                  min={0}
                  max={0.3}
                  step={0.01}
                  value={activeElongation}
                  onChange={(e) => setElongation(parseFloat(e.target.value))}
                  className="ruler-range"
                />
              </div>
            )}
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">
              {geometry === 'td'
                ? locale === 'vi'
                  ? 'Sơ đồ tách mức tứ diện T_d (e < t₂, Δₜ ≈ 4/9 Δₒ)'
                  : 'Tetrahedral T_d Splitting (e < t₂, Δₜ ≈ 4/9 Δₒ)'
                : geometry === 'd4h'
                  ? complex.id === 'pt-cisplatin'
                    ? locale === 'vi'
                      ? 'Thứ tự mức năng lượng vuông phẳng (nhóm đối xứng C₂v)'
                      : 'Square-Planar Level Ordering (C₂v Symmetry)'
                    : locale === 'vi'
                      ? 'Sơ đồ tách mức vuông phẳng D₄h (bấm để xem orbital)'
                      : 'Square Planar D₄h Splitting (click to inspect)'
                  : showJtSplit
                    ? locale === 'vi'
                      ? 'Sơ đồ tách mức D₄h (Jahn–Teller minh hoạ)'
                      : 'Tetragonal D₄h Splitting (Jahn–Teller Schematic)'
                    : locale === 'vi'
                      ? 'Sơ đồ tách mức t₂g / e_g (bấm để xem orbital 3D)'
                      : 't₂g / e_g Splitting Diagram (click to inspect 3D orbital)'}
            </h2>

            {geometry === 'td' ? (
              <div className="cft-diagram">
                <div className="cft-level-row">
                  <span className="cft-level-label mono-figure">t₂ (+0.4 Δₜ)</span>
                  <div className="cft-box-group">
                    {(['xy', 'xz', 'yz'] as DOrbitalId[]).map((id, i) => (
                      <button
                        key={id}
                        type="button"
                        className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                        onClick={() => setOrbitalId(id)}
                      >
                        <ElectronArrows count={complex.occupancy[i]} />
                        <span className="cft-slot-name">d({id})</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="cft-barycenter">
                  <span>{locale === 'vi' ? 'Trọng tâm năng lượng (0)' : 'Barycenter (0)'}</span>
                </div>
                <div className="cft-level-row">
                  <span className="cft-level-label mono-figure">e (−0.6 Δₜ)</span>
                  <div className="cft-box-group">
                    {(['x2y2', 'z2'] as DOrbitalId[]).map((id, i) => (
                      <button
                        key={id}
                        type="button"
                        className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                        onClick={() => setOrbitalId(id)}
                      >
                        <ElectronArrows count={complex.occupancy[i + 3]} />
                        <span className="cft-slot-name">
                          {id === 'x2y2' ? 'd(x²−y²)' : 'd(z²)'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : geometry === 'd4h' ? (
              <div className="cft-diagram">
                <div className="cft-level-row">
                  <span className="cft-level-label">
                    {locale === 'vi' ? 'cao nhất (trống)' : 'highest (empty)'}
                  </span>
                  <div className="cft-box-group">
                    <button
                      type="button"
                      className={`cft-orbital-slot ${orbitalId === 'x2y2' ? 'is-active' : ''}`}
                      onClick={() => setOrbitalId('x2y2')}
                    >
                      <ElectronArrows count={complex.occupancy[3]} />
                      <span className="cft-slot-name">d(x²−y²)</span>
                    </button>
                  </div>
                </div>
                <div className="cft-level-row">
                  <span className="cft-level-label">d(xy)</span>
                  <div className="cft-box-group">
                    <button
                      type="button"
                      className={`cft-orbital-slot ${orbitalId === 'xy' ? 'is-active' : ''}`}
                      onClick={() => setOrbitalId('xy')}
                    >
                      <ElectronArrows count={complex.occupancy[0]} />
                      <span className="cft-slot-name">d(xy)</span>
                    </button>
                  </div>
                </div>
                <div className="cft-level-row">
                  <span className="cft-level-label">d(z²)</span>
                  <div className="cft-box-group">
                    <button
                      type="button"
                      className={`cft-orbital-slot ${orbitalId === 'z2' ? 'is-active' : ''}`}
                      onClick={() => setOrbitalId('z2')}
                    >
                      <ElectronArrows count={complex.occupancy[4]} />
                      <span className="cft-slot-name">d(z²)</span>
                    </button>
                  </div>
                </div>
                <div className="cft-level-row">
                  <span className="cft-level-label">d(xz), d(yz)</span>
                  <div className="cft-box-group">
                    {(['xz', 'yz'] as DOrbitalId[]).map((id, i) => (
                      <button
                        key={id}
                        type="button"
                        className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                        onClick={() => setOrbitalId(id)}
                      >
                        <ElectronArrows count={complex.occupancy[i + 1]} />
                        <span className="cft-slot-name">d({id})</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : !showJtSplit ? (
              <div className="cft-diagram">
                <div className="cft-level-row">
                  <span className="cft-level-label mono-figure">e_g (+0.6 Δₒ)</span>
                  <div className="cft-box-group">
                    {(['x2y2', 'z2'] as DOrbitalId[]).map((id, i) => (
                      <button
                        key={id}
                        type="button"
                        className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                        onClick={() => setOrbitalId(id)}
                      >
                        <ElectronArrows count={complex.occupancy[i + 3]} />
                        <span className="cft-slot-name">
                          {id === 'x2y2' ? 'd(x²−y²)' : 'd(z²)'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cft-barycenter">
                  <span>{locale === 'vi' ? 'Trọng tâm năng lượng (0)' : 'Barycenter (0)'}</span>
                </div>

                <div className="cft-level-row">
                  <span className="cft-level-label mono-figure">t₂g (−0.4 Δₒ)</span>
                  <div className="cft-box-group">
                    {(['xy', 'xz', 'yz'] as DOrbitalId[]).map((id, i) => (
                      <button
                        key={id}
                        type="button"
                        className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                        onClick={() => setOrbitalId(id)}
                      >
                        <ElectronArrows count={complex.occupancy[i]} />
                        <span className="cft-slot-name">d({id})</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="cft-diagram">
                <div className="cft-level-row">
                  <span className="cft-level-label">
                    {locale === 'vi' ? 'b₁g (cao nhất)' : 'b₁g (highest)'}
                  </span>
                  <div className="cft-box-group">
                    <button
                      type="button"
                      className={`cft-orbital-slot ${orbitalId === 'x2y2' ? 'is-active' : ''}`}
                      onClick={() => setOrbitalId('x2y2')}
                    >
                      <ElectronArrows count={1} />
                      <span className="cft-slot-name">d(x²−y²)</span>
                    </button>
                  </div>
                </div>
                <div className="cft-level-row">
                  <span className="cft-level-label">
                    {locale === 'vi' ? 'a₁g (hạ trục ±z)' : 'a₁g (±z stabilized)'}
                  </span>
                  <div className="cft-box-group">
                    <button
                      type="button"
                      className={`cft-orbital-slot ${orbitalId === 'z2' ? 'is-active' : ''}`}
                      onClick={() => setOrbitalId('z2')}
                    >
                      <ElectronArrows count={2} />
                      <span className="cft-slot-name">d(z²)</span>
                    </button>
                  </div>
                </div>
                <div className="cft-level-row">
                  <span className="cft-level-label">b₂g</span>
                  <div className="cft-box-group">
                    <button
                      type="button"
                      className={`cft-orbital-slot ${orbitalId === 'xy' ? 'is-active' : ''}`}
                      onClick={() => setOrbitalId('xy')}
                    >
                      <ElectronArrows count={2} />
                      <span className="cft-slot-name">d(xy)</span>
                    </button>
                  </div>
                </div>
                <div className="cft-level-row">
                  <span className="cft-level-label">e_g (D₄h)</span>
                  <div className="cft-box-group">
                    {(['xz', 'yz'] as DOrbitalId[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                        onClick={() => setOrbitalId(id)}
                      >
                        <ElectronArrows count={2} />
                        <span className="cft-slot-name">d({id})</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Thông số spin & năng lượng' : 'Spin & Stabilization Readouts'}
            </h2>
            <div className="stat-pair-grid">
              <div className="stat-box">
                <span className="stat-label">
                  {locale === 'vi' ? 'Cấu hình d' : 'Configuration'}
                </span>
                <span className="stat-value mono-figure">
                  {geometry === 'td'
                    ? `e^${metrics.egCount} t₂^${metrics.t2gCount}`
                    : geometry === 'd4h'
                      ? `d^${metrics.totalD} (${complex.id === 'pt-cisplatin' ? 'C₂v' : 'D₄h'})`
                      : `t₂g^${metrics.t2gCount} e_g^${metrics.egCount}`}
                </span>
              </div>
              <div className="stat-box">
                <span className="stat-label">
                  {complex.supportsJahnTeller
                    ? locale === 'vi'
                      ? 'CFSE (bát diện đều)'
                      : 'CFSE (octahedral parent)'
                    : locale === 'vi'
                      ? 'CFSE (không kể P)'
                      : 'CFSE (excl. P)'}
                </span>
                <span className="stat-value mono-figure">
                  {metrics.cfseUnit === null
                    ? locale === 'vi'
                      ? 'Định tính'
                      : 'Qualitative'
                    : metrics.cfseDeltaO === 0
                      ? `0.0 ${metrics.cfseUnit}`
                      : `${metrics.cfseDeltaO.toFixed(1)} ${metrics.cfseUnit}`}
                </span>
              </div>
              <div className="stat-box">
                <span className="stat-label">
                  {locale === 'vi' ? 'Electron độc thân (n)' : 'Unpaired e⁻ (n)'}
                </span>
                <span className="stat-value mono-figure">
                  {metrics.unpairedCount} (S = {metrics.totalSpinS})
                </span>
              </div>
              <div className="stat-box">
                <span className="stat-label">
                  {locale === 'vi' ? 'Momen chỉ-spin μₛ' : 'Spin-only μₛ'}
                </span>
                <span className="stat-value mono-figure">
                  {metrics.spinOnlyMuBM.toFixed(2)} BM
                </span>
              </div>
            </div>
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Giải thích orbital & từ tính' : 'Orbital & Magnetic Explanation'}
            </h2>
            <p className="body-copy-sm">
              {geometry === 'td'
                ? TD_ORBITAL_NOTE[orbitalId][locale]
                : geometry === 'd4h'
                  ? SQ_PLANAR_ORBITAL_NOTE[orbitalId][locale]
                  : showJtSplit
                    ? locale === 'vi'
                      ? `Trong trường tứ phương D₄h kéo dài trục ±z, ${selectedOrbital.symbol} thuộc mức ${D4H_JT_LABELS[orbitalId].vi}. (Bát diện đều gốc: ${selectedOrbital.orientationNote.vi})`
                      : `Under tetragonal D₄h axial elongation along ±z, ${selectedOrbital.symbol} belongs to ${D4H_JT_LABELS[orbitalId].en}. (Undistorted Oh parent: ${selectedOrbital.orientationNote.en})`
                    : selectedOrbital.orientationNote[locale]}
            </p>
            <p className="body-copy-sm" style={{ marginTop: '8px' }}>
              {complex.summary[locale]}
            </p>
            <p className="body-copy-sm" style={{ marginTop: '8px', color: 'var(--text-muted)' }}>
              {complex.olympiadNote[locale]}
            </p>
          </section>

          <SelfCheckPanel topic="field" locale={locale} />
        </aside>
      )}
    </main>
  );
};

export default CrystalFieldLab;
