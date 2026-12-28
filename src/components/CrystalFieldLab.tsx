import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Eye, Orbit, RefreshCw, RotateCcw } from 'lucide-react';
import type { Locale } from '../i18n';
import type { ComplexId, CrystalFieldUrlState, DOrbitalId } from '../lessonState';
import {
  buildDOrbitalMeshData,
  D_ORBITAL_BY_ID,
  D_ORBITALS,
  deriveCftMetrics,
  getComplexById,
  OCTAHEDRAL_COMPLEXES,
  octahedralDonorPositions
} from '../chemistry/crystalField';
import { attachWebglContextLifecycle } from './webglLifecycle';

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
  const metrics = useMemo(() => deriveCftMetrics(complex.occupancy), [complex]);
  const selectedOrbital = D_ORBITAL_BY_ID[orbitalId];
  const activeElongation = complex.supportsJahnTeller ? elongation : 0;

  useEffect(() => {
    onStateChange?.({
      complex: complexId,
      orbital: orbitalId,
      elongation: activeElongation
    });
  }, [complexId, orbitalId, activeElongation, onStateChange]);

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

    // Account for CN distal N or H2O H + axial Jahn-Teller elongation up to +30%
    const maxRadius = 2.55 * (1 + activeElongation) + (complex.ligandKind === 'CN' ? 1.25 : 0.95);
    const dist = Math.max(8.4, (maxRadius / tanV) * 1.18, (maxRadius / tanH) * 1.12);
    const dir = new THREE.Vector3(5.4, 3.8, 6.2).normalize();
    cam.position.copy(dir.multiplyScalar(dist));
    ctrl.target.set(0, 0, 0);
    ctrl.update();
  };

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 10, 26);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(5.4, 3.8, 6.2);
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
    controls.minDistance = 4.2;
    controls.maxDistance = 24;
    controls.update();
    controlsRef.current = controls;
    const onControlStart = () => onViewportChangeRef.current?.();
    controls.addEventListener('start', onControlStart);

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.15));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.72);
    key.position.set(6, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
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

    // Canonical chemistry (x, y, z) mapped right-handedly onto Three.js so +z stands vertically up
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

    // Build crisp Cartesian x, y, z guide axes inside chemistry frame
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

    // Precompute all 5 real l = 2 angular wavefunction geometries once
    const cache = orbitalGeoCacheRef.current;
    D_ORBITALS.forEach((orb) => {
      const data = buildDOrbitalMeshData(orb.id, 1.95, 56, 112);
      cache.set(orb.id, {
        pos: buildPhaseBufferGeo(data.positivePositions, data.positiveIndices),
        neg: buildPhaseBufferGeo(data.negativePositions, data.negativeIndices)
      });
    });

    let rafId = 0;
    const renderLoop = () => {
      rafId = requestAnimationFrame(renderLoop);
      if (document.hidden || contextLostRef.current) return;
      controls.enabled = !drawingActiveRef.current;
      controls.update();
      renderer.render(scene, camera);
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

  // Update active 3D d-orbital mesh
  useEffect(() => {
    const group = orbitalGroupRef.current;
    const geos = orbitalGeoCacheRef.current.get(orbitalId);
    if (!group || !geos) return;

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
  }, [orbitalId]);

  // Update metal color + 6 octahedral ligands (H2O via O, CN- via C, F- via F) + axial elongation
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

    group.visible = showLigands;
    if (!showLigands) return;

    const eqDist = 2.55;
    const donors = octahedralDonorPositions(eqDist, activeElongation);

    const donorColor =
      complex.donorElement === 'O'
        ? 0xd63230
        : complex.donorElement === 'C'
          ? 0x2c2d31
          : 0x16a34a;

    const donorMat = new THREE.MeshPhysicalMaterial({
      color: donorColor,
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
      color: activeElongation > 0.02 ? 0xc84324 : 0x64748b,
      roughness: 0.36
    });
    const ligBondMat = new THREE.MeshPhysicalMaterial({
      color: 0x4b5563,
      roughness: 0.38
    });
    ligandDisposablesRef.current.push(donorMat, auxMat, eqBondMat, axBondMat, ligBondMat);

    const origin = new THREE.Vector3(0, 0, 0);

    donors.forEach((d) => {
      const p = new THREE.Vector3(...d.pos);
      const dir = p.clone().normalize();

      // Metal-ligand coordination bond
      const coordCyl = new THREE.Mesh(shared.cyl, d.isAxial ? axBondMat : eqBondMat);
      setCylinderBetween(coordCyl, origin, p, d.isAxial && activeElongation > 0.02 ? 0.045 : 0.06);
      group.add(coordCyl);

      // Donor atom sphere
      const donorMesh = new THREE.Mesh(shared.sphere, donorMat);
      donorMesh.position.copy(p);
      donorMesh.scale.setScalar(0.28);
      donorMesh.castShadow = true;
      group.add(donorMesh);

      if (complex.ligandKind === 'CN') {
        // Linear C≡N pointing radially outward (C bound to M, N distal)
        const nPos = p.clone().addScaledVector(dir, 1.02);
        const nMesh = new THREE.Mesh(shared.sphere, auxMat);
        nMesh.position.copy(nPos);
        nMesh.scale.setScalar(0.26);
        const cnBond = new THREE.Mesh(shared.cyl, ligBondMat);
        setCylinderBetween(cnBond, p, nPos, 0.065);
        group.add(nMesh, cnBond);
      } else if (complex.ligandKind === 'H2O') {
        // Two outward H atoms bonded to O at 104.5°
        const perp = new THREE.Vector3(0, 0, 1);
        if (Math.abs(dir.dot(perp)) > 0.9) perp.set(1, 0, 0);
        perp.crossVectors(dir, perp).normalize();
        const h1 = p.clone().addScaledVector(dir, 0.56).addScaledVector(perp, 0.68);
        const h2 = p.clone().addScaledVector(dir, 0.56).addScaledVector(perp, -0.68);
        const m1 = new THREE.Mesh(shared.sphere, auxMat);
        m1.position.copy(h1);
        m1.scale.setScalar(0.16);
        const m2 = new THREE.Mesh(shared.sphere, auxMat);
        m2.position.copy(h2);
        m2.scale.setScalar(0.16);
        const b1 = new THREE.Mesh(shared.cyl, ligBondMat);
        setCylinderBetween(b1, p, h1, 0.04);
        const b2 = new THREE.Mesh(shared.cyl, ligBondMat);
        setCylinderBetween(b2, p, h2, 0.04);
        group.add(m1, m2, b1, b2);
      }
    });
  }, [complex, activeElongation, showLigands]);

  useEffect(() => {
    if (axesGroupRef.current) axesGroupRef.current.visible = showAxes;
  }, [showAxes]);

  useEffect(() => {
    fitCameraRef.current();
  }, [complex.id, activeElongation, resetSignal]);

  const showJtSplit = complex.supportsJahnTeller && activeElongation > 0;
  const d4hSetLabel: Record<DOrbitalId, { vi: string; en: string }> = {
    x2y2: { vi: 'b₁g (D₄h, cao nhất, 1 e⁻ độc thân)', en: 'b₁g (D₄h, highest, 1 unpaired e⁻)' },
    z2: { vi: 'a₁g (D₄h, hạ năng lượng trục ±z, 2 e⁻)', en: 'a₁g (D₄h, ±z stabilized, 2 e⁻)' },
    xy: { vi: 'b₂g (D₄h, 2 e⁻)', en: 'b₂g (D₄h, 2 e⁻)' },
    xz: { vi: 'e_g (D₄h, 2 e⁻)', en: 'e_g (D₄h, 2 e⁻)' },
    yz: { vi: 'e_g (D₄h, 2 e⁻)', en: 'e_g (D₄h, 2 e⁻)' }
  };

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section
        className="studio-stage"
        aria-label={locale === 'vi' ? 'Phòng thí nghiệm trường tinh thể & Spin 3D' : 'Octahedral CFT & Spin 3D Lab'}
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
              <span className="stage-cue-pill">
                {showJtSplit
                  ? locale === 'vi'
                    ? `Bề mặt biên độ góc ${selectedOrbital.symbol} (${d4hSetLabel[orbitalId].vi})`
                    : `${selectedOrbital.symbol} angular wavefunction surface (${d4hSetLabel[orbitalId].en})`
                  : locale === 'vi'
                    ? `Đang hiển thị bề mặt biên độ góc ${selectedOrbital.symbol} (${selectedOrbital.set === 'eg' ? 'e_g' : 't₂g'})`
                    : `Showing ${selectedOrbital.symbol} angular wavefunction surface (${selectedOrbital.set === 'eg' ? 'e_g' : 't₂g'})`}
              </span>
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
              <span>{locale === 'vi' ? '6 phối tử' : '6 Ligands'}</span>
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

          <div className="canvas-whisper">
            {locale === 'vi'
              ? 'Xanh (+) / Hổ phách (−) biểu thị pha hàm sóng, không phải điện tích. Trục thẳng đứng là ±z.'
              : 'Blue (+) / Amber (−) indicate wavefunction phase, not electrical charge. Vertical axis is ±z.'}
          </div>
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
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">
              {locale === 'vi' ? 'Trường tinh thể bát diện & Spin' : 'Octahedral CFT & Spin'}
            </h1>
            <p className="body-copy-sm">{complex.fieldStrength[locale]}</p>
          </div>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Hệ phức chất bát diện đối chứng' : 'Curated Octahedral Complexes'}
            </h2>
            <div className="preset-grid">
              {OCTAHEDRAL_COMPLEXES.map((item) => (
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
              {showJtSplit
                ? locale === 'vi'
                  ? 'Sơ đồ tách mức D₄h (Jahn–Teller minh hoạ)'
                  : 'Tetragonal D₄h Splitting (Jahn–Teller Schematic)'
                : locale === 'vi'
                  ? 'Sơ đồ tách mức t₂g / e_g (bấm để xem orbital 3D)'
                  : 't₂g / e_g Splitting Diagram (click to inspect 3D orbital)'}
            </h2>

            {!showJtSplit ? (
              <div className="cft-diagram">
                <div className="cft-level-row">
                  <span className="cft-level-label mono-figure">e_g (+0.6 Δₒ)</span>
                  <div className="cft-box-group">
                    {(['x2y2', 'z2'] as DOrbitalId[]).map((id, i) => {
                      const occ = complex.occupancy[i + 3];
                      return (
                        <button
                          key={id}
                          type="button"
                          className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                          onClick={() => setOrbitalId(id)}
                        >
                          <ElectronArrows count={occ} />
                          <span className="cft-slot-name">
                            {id === 'x2y2' ? 'd(x²−y²)' : 'd(z²)'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="cft-barycenter">
                  <span>{locale === 'vi' ? 'Trọng tâm năng lượng (0)' : 'Barycenter (0)'}</span>
                </div>

                <div className="cft-level-row">
                  <span className="cft-level-label mono-figure">t₂g (−0.4 Δₒ)</span>
                  <div className="cft-box-group">
                    {(['xy', 'xz', 'yz'] as DOrbitalId[]).map((id, i) => {
                      const occ = complex.occupancy[i];
                      return (
                        <button
                          key={id}
                          type="button"
                          className={`cft-orbital-slot ${orbitalId === id ? 'is-active' : ''}`}
                          onClick={() => setOrbitalId(id)}
                        >
                          <ElectronArrows count={occ} />
                          <span className="cft-slot-name">d({id})</span>
                        </button>
                      );
                    })}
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
                  t₂g^{metrics.t2gCount} e_g^{metrics.egCount}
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
                  {metrics.cfseDeltaO === 0
                    ? '0.0 Δₒ'
                    : `${metrics.cfseDeltaO.toFixed(1)} Δₒ`}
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
              {showJtSplit
                ? locale === 'vi'
                  ? `Trong trường tứ phương D₄h kéo dài trục ±z, ${selectedOrbital.symbol} thuộc mức ${d4hSetLabel[orbitalId].vi}. (Bát diện đều gốc: ${selectedOrbital.orientationNote.vi})`
                  : `Under tetragonal D₄h axial elongation along ±z, ${selectedOrbital.symbol} belongs to ${d4hSetLabel[orbitalId].en}. (Undistorted Oh parent: ${selectedOrbital.orientationNote.en})`
                : selectedOrbital.orientationNote[locale]}
            </p>
            <p className="body-copy-sm" style={{ marginTop: '8px' }}>
              {complex.summary[locale]}
            </p>
            <p className="body-copy-sm" style={{ marginTop: '8px', color: 'var(--text-muted)' }}>
              {complex.olympiadNote[locale]}
            </p>
          </section>
        </aside>
      )}
    </main>
  );
};

export default CrystalFieldLab;
