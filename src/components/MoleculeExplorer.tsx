import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Layers, Loader2, RefreshCw, RotateCcw, Search, Tag, Upload, X } from 'lucide-react';
import { Locale } from '../i18n';
import {
  BUILTIN_ETHANOL,
  fetchMoleculeFromPubChem,
  getElementStyle,
  ParsedMolecule,
  parseSdfV2000,
  parseXyz
} from '../chemistry/parsers';
import { angleDeg, distance3 } from '../chemistry/math';
import { Vec3 } from '../chemistry/types';

interface MoleculeExplorerProps {
  locale: Locale;
  presentMode: boolean;
  overlay?: React.ReactNode;
}

const SAMPLE_MOLECULES = [
  'Aspirin',
  'Caffeine',
  'Ibuprofen',
  'Glucose',
  'Benzene',
  'Paracetamol',
  'Vitamin C',
  'Ethanol'
];

const UP = new THREE.Vector3(0, 1, 0);

function setCyl(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.scale.set(r, len, r);
}

export const MoleculeExplorer: React.FC<MoleculeExplorerProps> = ({
  locale,
  presentMode,
  overlay
}) => {
  const [query, setQuery] = useState<string>('Caffeine');
  const [molecule, setMolecule] = useState<ParsedMolecule>(BUILTIN_ETHANOL);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showVdw, setShowVdw] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [resetSignal, setResetSignal] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const molGroupRef = useRef<THREE.Group | null>(null);
  const vdwGroupRef = useRef<THREE.Group | null>(null);
  const measureGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const floorRef = useRef<THREE.Mesh | null>(null);
  const atomMeshesRef = useRef<THREE.Mesh[]>([]);
  const atomPositionsRef = useRef<THREE.Vector3[]>([]);
  const sharedGeoRef = useRef<{
    sphere: THREE.SphereGeometry;
    vdw: THREE.SphereGeometry;
    cylinder: THREE.CylinderGeometry;
  } | null>(null);

  const stateRef = useRef({ showLabels, autoRotate, molecule });
  stateRef.current = { showLabels, autoRotate, molecule };

  const loadByQuery = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setSelectedIndices([]);
    try {
      const mol = await fetchMoleculeFromPubChem(clean);
      setMolecule(mol);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không tải được dữ liệu 3D từ PubChem.'
            : 'Could not fetch 3D structure from PubChem.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Load Caffeine automatically on first open (falls back gracefully to built-in Ethanol if offline)
  useEffect(() => {
    void loadByQuery('Caffeine');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSelectedIndices([]);
    try {
      const text = await file.text();
      const baseName = file.name.replace(/\.(sdf|mol|xyz)$/i, '');
      const parsed = file.name.toLowerCase().endsWith('.xyz')
        ? parseXyz(text, baseName)
        : parseSdfV2000(text, baseName, 'file');
      setMolecule(parsed);
      setQuery(baseName);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không đọc được file cấu trúc.'
            : 'Failed to parse structure file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  // Initialize Three.js daylight studio once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 200);
    camera.position.set(0, 2.5, 9.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.5;
    controls.maxDistance = 45;
    controls.update();
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd8d1c2, 1.15));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.65);
    key.position.set(7, 14, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 10;
    key.shadow.camera.bottom = -10;
    key.shadow.radius = 4;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xe0ecff, 0.65);
    fill.position.set(-8, 3, 6);
    scene.add(fill);

    const floorGeo = new THREE.PlaneGeometry(40, 40);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.12, color: 0x2c2822 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3.4;
    floor.receiveShadow = true;
    scene.add(floor);
    floorRef.current = floor;

    const molGroup = new THREE.Group();
    const vdwGroup = new THREE.Group();
    const measureGroup = new THREE.Group();
    scene.add(molGroup, vdwGroup, measureGroup);
    molGroupRef.current = molGroup;
    vdwGroupRef.current = vdwGroup;
    measureGroupRef.current = measureGroup;

    sharedGeoRef.current = {
      sphere: new THREE.SphereGeometry(1, 32, 22),
      vdw: new THREE.SphereGeometry(1, 24, 16),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 16)
    };

    // Click-to-measure raycasting (up to 3 atoms: 1=inspect, 2=distance, 3=angle)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(atomMeshesRef.current, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.atomIdx as number | undefined;
        if (idx !== undefined) {
          setSelectedIndices((prev) => {
            if (prev.includes(idx)) return prev.filter((x) => x !== idx);
            if (prev.length >= 3) return [idx];
            return [...prev, idx];
          });
        }
      } else {
        setSelectedIndices([]);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(container);

    let raf = 0;
    const tempV = new THREE.Vector3();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      controls.autoRotate = stateRef.current.autoRotate;
      controls.autoRotateSpeed = 0.85;
      controls.update();
      renderer.render(scene, camera);

      // Update projected non-hydrogen element labels
      const layer = labelLayerRef.current;
      const positions = atomPositionsRef.current;
      if (layer && positions.length > 0) {
        const showL = stateRef.current.showLabels;
        const w = container.clientWidth;
        const h = container.clientHeight;
        const children = layer.children;
        for (let i = 0; i < children.length; i++) {
          const el = children[i] as HTMLElement;
          const idxStr = el.dataset.atomIdx;
          const idx = idxStr ? Number(idxStr) : -1;
          const pos3 = positions[idx];
          if (!showL || !pos3) {
            el.style.opacity = '0';
            continue;
          }
          tempV.copy(pos3).project(camera);
          if (tempV.z > 1) {
            el.style.opacity = '0';
            continue;
          }
          const x = (tempV.x * 0.5 + 0.5) * w;
          const y = (-tempV.y * 0.5 + 0.5) * h;
          el.style.opacity = '1';
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 20).toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      sharedGeoRef.current?.sphere.dispose();
      sharedGeoRef.current?.vdw.dispose();
      sharedGeoRef.current?.cylinder.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D geometry whenever `molecule` changes + auto-frame camera to bounding sphere
  useEffect(() => {
    const molGroup = molGroupRef.current;
    const vdwGroup = vdwGroupRef.current;
    const shared = sharedGeoRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const floor = floorRef.current;
    if (!molGroup || !vdwGroup || !shared) return;

    const clearGroup = (grp: THREE.Group) => {
      const disposedMats = new Set<THREE.Material>();
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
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

    const atomMatCache = new Map<string, THREE.MeshPhysicalMaterial>();
    const vdwMatCache = new Map<string, THREE.MeshPhysicalMaterial>();
    const bondMatCache = new Map<number, THREE.MeshPhysicalMaterial>();

    const atomMeshes: THREE.Mesh[] = [];
    const positions: THREE.Vector3[] = [];
    let maxR = 2.0;
    let minY = -2.0;

    for (const a of molecule.atoms) {
      const style = getElementStyle(a.element);
      const pos = new THREE.Vector3(a.x, a.y, a.z);
      positions.push(pos);
      maxR = Math.max(maxR, pos.length() + style.radius);
      minY = Math.min(minY, a.y - style.radius);

      let mat = atomMatCache.get(a.element);
      if (!mat) {
        mat = new THREE.MeshPhysicalMaterial({
          color: style.color,
          roughness: a.element === 'H' ? 0.34 : 0.28,
          clearcoat: 0.4
        });
        atomMatCache.set(a.element, mat);
      }
      const mesh = new THREE.Mesh(shared.sphere, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(style.radius);
      mesh.castShadow = true;
      mesh.userData.atomIdx = a.index;
      molGroup.add(mesh);
      atomMeshes.push(mesh);

      let vdwMat = vdwMatCache.get(a.element);
      if (!vdwMat) {
        vdwMat = new THREE.MeshPhysicalMaterial({
          color: style.color,
          roughness: 0.55,
          transparent: true,
          opacity: 0.16,
          depthWrite: false
        });
        vdwMatCache.set(a.element, vdwMat);
      }
      const vdwMesh = new THREE.Mesh(shared.vdw, vdwMat);
      vdwMesh.position.copy(pos);
      vdwMesh.scale.setScalar(style.vdwRadius * 0.72);
      vdwGroup.add(vdwMesh);
    }

    atomMeshesRef.current = atomMeshes;
    atomPositionsRef.current = positions;

    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const perp = new THREE.Vector3();
    const off = new THREE.Vector3();

    const getBondMat = (col: number) => {
      let m = bondMatCache.get(col);
      if (!m) {
        m = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.36 });
        bondMatCache.set(col, m);
      }
      return m;
    };

    for (const b of molecule.bonds) {
      const posA = positions[b.from];
      const posB = positions[b.to];
      if (!posA || !posB) continue;

      const colA = getElementStyle(molecule.atoms[b.from].element).color;
      const colB = getElementStyle(molecule.atoms[b.to].element).color;
      mid.lerpVectors(posA, posB, 0.5);
      dir.subVectors(posB, posA).normalize();
      const ref = Math.abs(dir.y) < 0.85 ? UP : new THREE.Vector3(1, 0, 0);
      perp.crossVectors(dir, ref).normalize();

      const offsets: number[] =
        b.order === 3 ? [-0.11, 0, 0.11] : b.order >= 1.5 ? [-0.085, 0.085] : [0];
      const cylRadius = b.order >= 2 ? 0.068 : 0.085;

      for (const o of offsets) {
        off.copy(perp).multiplyScalar(o);
        const pA = posA.clone().add(off);
        const pM = mid.clone().add(off);
        const pB = posB.clone().add(off);

        const cA = new THREE.Mesh(shared.cylinder, getBondMat(colA));
        const cB = new THREE.Mesh(shared.cylinder, getBondMat(colB));
        cA.castShadow = true;
        cB.castShadow = true;
        setCyl(cA, pA, pM, cylRadius);
        setCyl(cB, pM, pB, cylRadius);
        molGroup.add(cA, cB);
      }
    }

    if (floor) {
      floor.position.y = Math.min(-2.4, minY - 1.2);
    }

    if (camera && controls) {
      const dist = Math.max(6.2, maxR * 2.55);
      camera.position.set(dist * 0.25, dist * 0.22, dist);
      controls.target.set(0, 0, 0);
      controls.update();
    }
  }, [molecule, resetSignal]);

  // Toggle vdW group visibility
  useEffect(() => {
    if (vdwGroupRef.current) {
      vdwGroupRef.current.visible = showVdw;
    }
  }, [showVdw]);

  // Render 3D measurement highlights (selection rings, 2-atom distance bar, 3-atom angle arc)
  useEffect(() => {
    const grp = measureGroupRef.current;
    if (!grp) return;

    while (grp.children.length > 0) {
      const obj = grp.children[0];
      grp.remove(obj);
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (mat) {
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }

    const positions = atomPositionsRef.current;
    for (const idx of selectedIndices) {
      const pos = positions[idx];
      const atom = molecule.atoms[idx];
      if (!pos || !atom) continue;
      const r = getElementStyle(atom.element).radius + 0.14;
      const geo = new THREE.SphereGeometry(r, 24, 18);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc84324,
        wireframe: true,
        transparent: true,
        opacity: 0.72
      });
      const halo = new THREE.Mesh(geo, mat);
      halo.position.copy(pos);
      grp.add(halo);
    }

    // 2+ atoms: dashed distance ruler between 0 and 1
    if (selectedIndices.length >= 2) {
      const p0 = positions[selectedIndices[0]];
      const p1 = positions[selectedIndices[1]];
      if (p0 && p1) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([p0, p1]);
        const lineMat = new THREE.LineDashedMaterial({
          color: 0xc84324,
          dashSize: 0.18,
          gapSize: 0.1
        });
        const line = new THREE.Line(lineGeo, lineMat);
        line.computeLineDistances();
        grp.add(line);
      }
    }

    // 3 atoms: dashed second leg + vermilion angle arc at vertex atom 1
    if (selectedIndices.length === 3) {
      const p0 = positions[selectedIndices[0]];
      const p1 = positions[selectedIndices[1]];
      const p2 = positions[selectedIndices[2]];
      if (p0 && p1 && p2) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
        const lineMat = new THREE.LineDashedMaterial({
          color: 0xc84324,
          dashSize: 0.18,
          gapSize: 0.1
        });
        const line = new THREE.Line(lineGeo, lineMat);
        line.computeLineDistances();
        grp.add(line);

        const u = new THREE.Vector3().subVectors(p0, p1).normalize();
        const v = new THREE.Vector3().subVectors(p2, p1).normalize();
        const pts: THREE.Vector3[] = [];
        const arcR = 0.82;
        for (let s = 0; s <= 24; s++) {
          const frac = s / 24;
          pts.push(
            new THREE.Vector3().copy(u).lerp(v, frac).normalize().multiplyScalar(arcR).add(p1)
          );
        }
        const arcGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const arcMat = new THREE.LineBasicMaterial({ color: 0xc84324 });
        grp.add(new THREE.Line(arcGeo, arcMat));
      }
    }
  }, [selectedIndices, molecule]);

  // Compute live measurement readout from clicked atoms
  const measurement = useMemo(() => {
    const pts: Vec3[] = selectedIndices
      .map((idx) => molecule.atoms[idx])
      .filter(Boolean)
      .map((a) => [a.x, a.y, a.z] as Vec3);

    if (selectedIndices.length === 2 && pts.length === 2) {
      const a0 = molecule.atoms[selectedIndices[0]];
      const a1 = molecule.atoms[selectedIndices[1]];
      return {
        kind: 'distance' as const,
        label: `${a0.element}${a0.index + 1} — ${a1.element}${a1.index + 1}`,
        value: `${distance3(pts[0], pts[1]).toFixed(2)} Å`
      };
    }
    if (selectedIndices.length === 3 && pts.length === 3) {
      const a0 = molecule.atoms[selectedIndices[0]];
      const a1 = molecule.atoms[selectedIndices[1]];
      const a2 = molecule.atoms[selectedIndices[2]];
      return {
        kind: 'angle' as const,
        label: `∠ ${a0.element}${a0.index + 1}–${a1.element}${a1.index + 1}–${a2.element}${a2.index + 1}`,
        value: `${angleDeg(pts[0], pts[1], pts[2]).toFixed(1)}°`
      };
    }
    if (selectedIndices.length === 1) {
      const a0 = molecule.atoms[selectedIndices[0]];
      const style = getElementStyle(a0.element);
      return {
        kind: 'atom' as const,
        label: `${a0.element}${a0.index + 1} (Z = ${style.atomicNumber})`,
        value: `r(vdW) ${style.vdwRadius.toFixed(2)} Å`
      };
    }
    return null;
  }, [selectedIndices, molecule]);

  const nonHydrogenAtoms = useMemo(
    () =>
      molecule.atoms.filter((a) =>
        molecule.atoms.length > 16 ? a.element !== 'H' : true
      ),
    [molecule]
  );

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section className="studio-stage" aria-label="Molecule Explorer">
        <div className="viewport-canvas-region">
          <div className="viewport-canvas-wrap" ref={containerRef} />

          <div className="stage-float-tl">
            <div className="float-formula-head">
              <span className="stage-category">{molecule.name}</span>
              <span className="float-equation">
                {molecule.formula}
                {molecule.molecularWeight ? ` · ${molecule.molecularWeight}` : ''}
              </span>
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
            <button
              type="button"
              className={`hud-btn ${showVdw ? 'is-active' : ''}`}
              aria-pressed={showVdw}
              onClick={() => setShowVdw((v) => !v)}
            >
              <Layers size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Vỏ vdW' : 'vdW Shell'}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${showLabels ? 'is-active' : ''}`}
              aria-pressed={showLabels}
              onClick={() => setShowLabels((v) => !v)}
            >
              <Tag size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Nhãn' : 'Labels'}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${autoRotate ? 'is-active' : ''}`}
              aria-pressed={autoRotate}
              onClick={() => setAutoRotate((v) => !v)}
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Xoay' : 'Spin'}</span>
            </button>
            <button
              type="button"
              className="hud-btn"
              aria-label={locale === 'vi' ? 'Đặt lại' : 'Reset'}
              title={locale === 'vi' ? 'Đặt lại' : 'Reset'}
              onClick={() => setResetSignal((n) => n + 1)}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="viewport-labels" ref={labelLayerRef} aria-hidden="true">
            {nonHydrogenAtoms.map((a) => (
              <div
                key={`${molecule.name}-${a.index}`}
                data-atom-idx={a.index}
                className={`atom-tag ${selectedIndices.includes(a.index) ? 'is-selected' : ''}`}
              >
                {a.element}
              </div>
            ))}
          </div>

          {overlay}

          {measurement ? (
            <div className="measure-chip" role="status">
              <div className="measure-chip-main">
                <span className="measure-chip-label">{measurement.label}</span>
                <span className="measure-chip-val">{measurement.value}</span>
              </div>
              <button
                type="button"
                className="inspector-close"
                aria-label="Clear measurement"
                onClick={() => setSelectedIndices([])}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="canvas-whisper">
              {locale === 'vi'
                ? 'Bấm chọn 2 nguyên tử để đo khoảng cách (Å), bấm 3 nguyên tử để đo góc liên kết (°)'
                : 'Click 2 atoms to measure distance (Å), or 3 atoms to measure bond angle (°)'}
            </div>
          )}
        </div>

        <div className="studio-bottom-strip">
          <div className="preset-row" role="group">
            {SAMPLE_MOLECULES.map((name) => (
              <button
                key={name}
                type="button"
                className={`segment-btn ${
                  molecule.name.toLowerCase() === name.toLowerCase() ? 'is-active' : ''
                }`}
                onClick={() => {
                  setQuery(name);
                  void loadByQuery(name);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">
              {locale === 'vi' ? 'Khám phá phân tử bất kỳ' : 'Explore Any Molecule'}
            </h1>
          </div>

          <section className="monograph-section">
            <form
              className="search-form"
              onSubmit={(e) => {
                e.preventDefault();
                void loadByQuery(query);
              }}
            >
              <div className="search-input-wrap">
                <Search size={15} className="search-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    locale === 'vi'
                      ? 'VD: aspirin, axit axetic, glucozo, CC(=O)O...'
                      : 'e.g. aspirin, glucose, cisplatin, CC(=O)O...'
                  }
                  aria-label="Search chemical compound"
                />
              </div>
              <button type="submit" className="btn-vermilion" disabled={loading}>
                {loading ? (
                  <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                ) : locale === 'vi' ? (
                  'Tải 3D'
                ) : (
                  'Load 3D'
                )}
              </button>
            </form>

            {error && <p className="error-inline">{error}</p>}

            <div className="upload-row">
              <input
                ref={fileInputRef}
                type="file"
                accept=".sdf,.mol,.xyz"
                className="sr-only"
                onChange={handleFileUpload}
              />
              <button
                type="button"
                className="segment-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} aria-hidden="true" />
                <span>
                  {locale === 'vi' ? 'Mở file .sdf / .mol / .xyz' : 'Open .sdf / .mol / .xyz file'}
                </span>
              </button>
            </div>
          </section>

          <section className="monograph-section">
            <div className="compact-stats">
              <div className="compact-stat">
                <span className="compact-stat-key">
                  {locale === 'vi' ? 'Công thức' : 'Formula'}
                </span>
                <span className="compact-stat-val">{molecule.formula}</span>
              </div>
              <div className="compact-stat">
                <span className="compact-stat-key">
                  {locale === 'vi' ? 'Nguyên tử' : 'Atoms'}
                </span>
                <span className="compact-stat-val">{molecule.atoms.length}</span>
              </div>
              <div className="compact-stat">
                <span className="compact-stat-key">
                  {locale === 'vi' ? 'Liên kết' : 'Bonds'}
                </span>
                <span className="compact-stat-val">{molecule.bonds.length}</span>
              </div>
            </div>

            <div className="telemetry-list" role="table">
              {molecule.molecularWeight && (
                <div className="telemetry-row" role="row">
                  <span className="telemetry-label">
                    {locale === 'vi' ? 'Khối lượng mol' : 'Molar mass'}
                  </span>
                  <span className="mono-figure">{molecule.molecularWeight}</span>
                </div>
              )}
              {molecule.iupacName && (
                <div className="telemetry-row" role="row">
                  <span className="telemetry-label">IUPAC</span>
                  <span className="telemetry-note iupac-val">{molecule.iupacName}</span>
                </div>
              )}
              <div className="telemetry-row" role="row">
                <span className="telemetry-label">
                  {locale === 'vi' ? 'Nguồn dữ liệu' : 'Source'}
                </span>
                <span className="telemetry-note">
                  {molecule.source === 'pubchem'
                    ? `PubChem 3D${molecule.cid ? ` (CID ${molecule.cid})` : ''}`
                    : molecule.source === 'file'
                      ? locale === 'vi'
                        ? 'File tải lên'
                        : 'Local file'
                      : 'Built-in 3D'}
                </span>
              </div>
            </div>
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">
              {locale === 'vi' ? 'Đo trực tiếp trên phân tử' : 'Direct 3D Measurement'}
            </h2>
            <p className="body-copy-sm">
              {locale === 'vi'
                ? 'Bấm trực tiếp 2 nguyên tử để đo khoảng cách không gian (Å), hoặc bấm 3 nguyên tử liên tiếp để vẽ cung và đo góc liên kết (°).'
                : 'Click any 2 atoms to measure interatomic distance (Å), or 3 atoms in sequence to draw and measure the exact 3D bond angle (°).'}
            </p>
          </section>
        </aside>
      )}
    </main>
  );
};
