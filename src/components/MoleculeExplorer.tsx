import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FlipHorizontal2, Layers, Loader2, RefreshCw, RotateCcw, Search, Tag, Upload, X } from 'lucide-react';
import { Locale } from '../i18n';
import {
  BUILTIN_ETHANOL,
  detectMultiFrameXyz,
  fetchMoleculeFromPubChem,
  formatLookupError,
  getElementStyle,
  MAX_STRUCTURE_FILE_BYTES,
  normalizeChemQuery,
  ParsedMolecule,
  parseSdfV2000,
  parseXyz,
  QueryMode
} from '../chemistry/parsers';
import { BUNDLED_MOLECULES, findBundledMolecule } from '../chemistry/bundledMolecules';
import { buildCacheKey, getCachedMolecule, putCachedMolecule } from '../chemistry/moleculeCache';
import { angleDeg, distance3 } from '../chemistry/math';
import { Vec3 } from '../chemistry/types';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  bumpRenderTelemetry,
  createDemandRenderLoop,
  DemandRenderLoop,
  getCompactRenderProfile,
  syncShadowMapSize
} from './webglRenderLoop';

interface MoleculeExplorerProps {
  locale: Locale;
  presentMode: boolean;
  drawingActive?: boolean;
  initialCid?: number | null;
  initialBundled?: string | null;
  onShareStateChange?: (state: { cid: number | null; bundled: string | null; isLocalFile: boolean }) => void;
  onSwitchToChirality?: () => void;
  onInspectMoleculeChirality?: (mol: ParsedMolecule) => void;
  onOpenTrajectory?: (xyzText: string, title: string) => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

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

function chooseAdaptiveScaleBar(pxPerAngstrom: number): { widthPx: number; label: string } {
  const candidates = [0.2, 0.5, 1, 2, 5, 10];
  let best = candidates[2];
  let bestScore = Infinity;
  for (const c of candidates) {
    const px = c * pxPerAngstrom;
    const target = 76;
    const penalty = px < 36 || px > 136 ? 1000 : 0;
    const score = Math.abs(px - target) + penalty;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return {
    widthPx: best * pxPerAngstrom,
    label: `${best < 1 ? best.toFixed(1) : best.toFixed(1)} Å`
  };
}

function createExplorerFloorGrid(halfExtent = 8): THREE.LineSegments {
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

export const MoleculeExplorer: React.FC<MoleculeExplorerProps> = ({
  locale,
  presentMode,
  drawingActive = false,
  initialCid = null,
  initialBundled = null,
  onShareStateChange,
  onSwitchToChirality,
  onInspectMoleculeChirality,
  onOpenTrajectory,
  onViewportChange,
  overlay
}) => {
  const initialMol =
    (initialBundled ? findBundledMolecule(initialBundled, 'name') : null) ??
    (initialCid ? findBundledMolecule(String(initialCid), 'cid') : null) ??
    BUILTIN_ETHANOL;
  const unresolvedInitialCid =
    initialCid !== null && !findBundledMolecule(String(initialCid), 'cid') ? initialCid : null;

  const [query, setQuery] = useState<string>('');
  const [queryMode, setQueryMode] = useState<QueryMode>('auto');
  const [molecule, setMolecule] = useState<ParsedMolecule>(initialMol);
  const [activeRequestedCid, setActiveRequestedCid] = useState<number | null>(unresolvedInitialCid);
  const [loading, setLoading] = useState<boolean>(unresolvedInitialCid !== null);
  const [error, setError] = useState<string | null>(null);
  const [pendingTrajectory, setPendingTrajectory] = useState<{ text: string; title: string } | null>(
    null
  );
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [showVdw, setShowVdw] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [resetSignal, setResetSignal] = useState<number>(0);

  useEffect(() => {
    if (activeRequestedCid !== null) {
      onShareStateChange?.({
        cid: activeRequestedCid,
        bundled: null,
        isLocalFile: false
      });
      return;
    }
    onShareStateChange?.({
      cid: molecule.source === 'pubchem' ? (molecule.cid ?? null) : null,
      bundled: molecule.source === 'builtin' ? molecule.name.toLowerCase() : null,
      isLocalFile: molecule.source === 'file'
    });
  }, [molecule, activeRequestedCid, onShareStateChange]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const measureTagRef = useRef<HTMLDivElement | null>(null);
  const scaleBarFillRef = useRef<HTMLDivElement | null>(null);
  const scaleBarLabelRef = useRef<HTMLSpanElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Monotonic request ID + AbortController prevent async race conditions & stale overwrites
  const requestIdRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);

  const molGroupRef = useRef<THREE.Group | null>(null);
  const vdwGroupRef = useRef<THREE.Group | null>(null);
  const measureGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const floorGroupRef = useRef<THREE.Group | null>(null);
  const atomMeshesRef = useRef<THREE.Mesh[]>([]);
  const atomPositionsRef = useRef<THREE.Vector3[]>([]);
  const measureAnchorRef = useRef<THREE.Vector3 | null>(null);
  const sharedGeoRef = useRef<{
    sphere: THREE.SphereGeometry;
    vdw: THREE.SphereGeometry;
    cylinder: THREE.CylinderGeometry;
  } | null>(null);

  const stateRef = useRef({ showLabels, autoRotate, molecule });
  stateRef.current = { showLabels, autoRotate, molecule };
  const drawingActiveRef = useRef(drawingActive);
  drawingActiveRef.current = drawingActive;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const renderLoopRef = useRef<DemandRenderLoop | null>(null);
  const maxRadiusRef = useRef<number>(2.0);
  const contextLostRef = useRef<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const loadByQuery = async (raw: string, modeOverride?: QueryMode) => {
    const clean = raw.trim();
    if (!clean) return;
    const effectiveMode = modeOverride ?? queryMode;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++requestIdRef.current;

    setError(null);
    setPendingTrajectory(null);
    setSelectedIndices([]);

    // 1. Check bundled offline library first (instant, zero network; strict case-sensitive SMILES!)
    const normalized =
      effectiveMode === 'smiles' || effectiveMode === 'cid' ? clean : normalizeChemQuery(clean);
    const bundled = findBundledMolecule(normalized, effectiveMode);
    if (bundled) {
      setActiveRequestedCid(null);
      setLoading(false);
      setMolecule(bundled);
      return;
    }

    // 2. Check bounded IndexedDB cache (preserving SMILES capitalization & query mode)
    const cacheKey = buildCacheKey(normalized, effectiveMode);
    setLoading(true);
    try {
      const cached = await getCachedMolecule(cacheKey);
      if (reqId !== requestIdRef.current) return;
      if (cached) {
        setActiveRequestedCid(null);
        setMolecule(cached);
        setLoading(false);
        return;
      }

      const mol = await fetchMoleculeFromPubChem(clean, effectiveMode, controller.signal);
      if (reqId !== requestIdRef.current) return;
      setActiveRequestedCid(null);
      setMolecule(mol);
      setSelectedIndices([]);
      void putCachedMolecule(cacheKey, mol);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (reqId !== requestIdRef.current) return;
      setError(formatLookupError(err, clean, locale));
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  // Zero automatic PubChem requests on cold mount! Only fetch if explicitly deep-linked via ?cid=
  useEffect(() => {
    if (unresolvedInitialCid !== null) {
      void loadByQuery(String(unresolvedInitialCid), 'cid');
    }
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadLocalStructureFile = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    if (!/\.(sdf|mol|xyz)$/.test(lowerName)) {
      setError(
        locale === 'vi'
          ? `Định dạng không được hỗ trợ ("${file.name}"). Chỉ hỗ trợ .sdf, .mol và .xyz.`
          : `Unsupported format ("${file.name}"). Only .sdf, .mol, and .xyz files are supported.`
      );
      return;
    }
    if (file.size > MAX_STRUCTURE_FILE_BYTES) {
      setError(
        locale === 'vi'
          ? 'Tệp vượt quá giới hạn 2 MB để bảo đảm hiệu năng trên trình duyệt.'
          : 'File exceeds the 2 MB browser safety limit.'
      );
      return;
    }

    abortRef.current?.abort();
    const reqId = ++requestIdRef.current;
    setLoading(false);
    setError(null);
    setPendingTrajectory(null);
    setSelectedIndices([]);

    try {
      const text = await file.text();
      if (reqId !== requestIdRef.current) return;
      const baseName = file.name.replace(/\.(sdf|mol|xyz)$/i, '');
      if (lowerName.endsWith('.xyz')) {
        if (detectMultiFrameXyz(text)) {
          setPendingTrajectory({ text, title: baseName });
        }
        const parsed = parseXyz(text, baseName);
        setActiveRequestedCid(null);
        setMolecule(parsed);
      } else {
        const parsed = parseSdfV2000(text, baseName, 'file');
        setActiveRequestedCid(null);
        setMolecule(parsed);
      }
      setQuery(baseName);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không đọc được file cấu trúc.'
            : 'Failed to parse structure file.'
      );
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await loadLocalStructureFile(file);
  };

  // Initialize Three.js daylight studio once (useLayoutEffect ensures clean OrbitControls disposal before DOM detach)
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 10, 32);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const profile = getCompactRenderProfile(width);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 200);
    camera.position.set(0, 2.5, 9.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.maxDpr));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);
    const detachWebglLifecycle = attachWebglContextLifecycle(renderer.domElement, {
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
    controls.minDistance = 2.5;
    controls.maxDistance = 45;
    controls.update();
    controlsRef.current = controls;
    const onControlsStart = () => {
      onViewportChangeRef.current?.();
      renderLoopRef.current?.requestRender(450);
    };
    const onControlsChange = () => renderLoopRef.current?.requestRender();
    const onControlsEnd = () => renderLoopRef.current?.requestRender(450);
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', onControlsChange);
    controls.addEventListener('end', onControlsEnd);

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.12));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.75);
    key.position.set(7, 14, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 10;
    key.shadow.camera.bottom = -10;
    key.shadow.radius = 3.2;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.7);
    fill.position.set(-8, 3, 6);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.62);
    rim.position.set(-3, 5, -10);
    scene.add(rim);

    const floorGroup = new THREE.Group();
    floorGroup.position.y = -3.4;
    const floorGeo = new THREE.PlaneGeometry(40, 40);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14, color: 0x24201b });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floorGroup.add(floor);

    const floorGrid = createExplorerFloorGrid(8);
    floorGrid.position.y = 0.005;
    floorGroup.add(floorGrid);
    scene.add(floorGroup);
    floorGroupRef.current = floorGroup;

    const molGroup = new THREE.Group();
    const vdwGroup = new THREE.Group();
    const measureGroup = new THREE.Group();
    scene.add(molGroup, vdwGroup, measureGroup);
    molGroupRef.current = molGroup;
    vdwGroupRef.current = vdwGroup;
    measureGroupRef.current = measureGroup;

    sharedGeoRef.current = {
      sphere: new THREE.SphereGeometry(1, 34, 24),
      vdw: new THREE.SphereGeometry(1, 24, 16),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 18)
    };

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
            // On 2D schematics, allow single-atom inspection only (never fake 3D distances)
            if (stateRef.current.molecule.dimension === 2) return [idx];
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

    const tempV = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    const pOrigin = new THREE.Vector3();
    const pOneAng = new THREE.Vector3();

    const demandLoop = createDemandRenderLoop(() => {
      if (contextLostRef.current || document.hidden) return false;
      controls.enabled = !drawingActiveRef.current;
      if (!drawingActiveRef.current) {
        controls.autoRotate = stateRef.current.autoRotate;
        controls.autoRotateSpeed = 0.85;
        controls.update();
      }

      const camDist = camera.position.distanceTo(controls.target);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(4, camDist * 0.85);
        scene.fog.far = Math.max(18, camDist * 2.65);
      }

      renderer.render(scene, camera);
      bumpRenderTelemetry();

      const w = container.clientWidth;
      const h = container.clientHeight;

      // Adaptive calibrated scale bar (always true pixel length — never clamped independently of label!)
      const barEl = scaleBarFillRef.current;
      const lblEl = scaleBarLabelRef.current;
      if (barEl && lblEl && w > 0) {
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

      // Floating 3D measurement tag right on caliper/arc
      const mEl = measureTagRef.current;
      const anchor = measureAnchorRef.current;
      if (mEl) {
        if (anchor && stateRef.current.molecule.dimension === 3) {
          tempV.copy(anchor).project(camera);
          if (tempV.z <= 1) {
            const x = (tempV.x * 0.5 + 0.5) * w;
            const y = (-tempV.y * 0.5 + 0.5) * h;
            mEl.style.opacity = '1';
            mEl.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 16).toFixed(1)}px, 0) translate(-50%, -50%)`;
          } else {
            mEl.style.opacity = '0';
          }
        } else {
          mEl.style.opacity = '0';
        }
      }

      const layer = labelLayerRef.current;
      const positions = atomPositionsRef.current;
      if (layer && positions.length > 0) {
        const showL = stateRef.current.showLabels;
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
      return false;
    });
    renderLoopRef.current = demandLoop;
    demandLoop.requestRender();

    const onVisibilityChange = () => {
      if (!document.hidden) demandLoop.requestRender();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        const nextProfile = getCompactRenderProfile(w);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, nextProfile.maxDpr));
        syncShadowMapSize(key, nextProfile.shadowMapSize);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        demandLoop.requestRender();
      }
    });
    ro.observe(container);

    const disposeGroupChildren = (grp: THREE.Group, skipSharedGeos: boolean) => {
      const disposedMats = new Set<THREE.Material>();
      const sg = sharedGeoRef.current;
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        const geo = (obj as THREE.Mesh).geometry;
        if (geo && (!skipSharedGeos || (geo !== sg?.sphere && geo !== sg?.vdw && geo !== sg?.cylinder))) {
          geo.dispose();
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

    return () => {
      demandLoop.dispose();
      renderLoopRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      ro.disconnect();
      detachWebglLifecycle();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.removeEventListener('end', onControlsEnd);
      controls.dispose();
      disposeGroupChildren(molGroup, true);
      disposeGroupChildren(vdwGroup, true);
      disposeGroupChildren(measureGroup, false);
      key.shadow.map?.dispose();
      renderer.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorGrid.geometry.dispose();
      (floorGrid.material as THREE.Material).dispose();
      sharedGeoRef.current?.sphere.dispose();
      sharedGeoRef.current?.vdw.dispose();
      sharedGeoRef.current?.cylinder.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    renderLoopRef.current?.setContinuous(autoRotate && !drawingActive);
    renderLoopRef.current?.requestRender();
  }, [autoRotate, drawingActive]);

  useEffect(() => {
    renderLoopRef.current?.requestRender();
  }, [showLabels]);

  // Rebuild 3D geometry whenever `molecule` changes + auto-frame camera to bounding sphere
  useEffect(() => {
    const molGroup = molGroupRef.current;
    const vdwGroup = vdwGroupRef.current;
    const shared = sharedGeoRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const floorGrp = floorGroupRef.current;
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
    const bondMatCache = new Map<string, THREE.MeshPhysicalMaterial>();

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
          roughness: a.element === 'H' ? 0.3 : 0.24,
          clearcoat: 0.48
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

      if (style.vdwRadius !== null) {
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
        // True physical van der Waals radius matching stated r(vdW) in inspector
        vdwMesh.scale.setScalar(style.vdwRadius);
        vdwGroup.add(vdwMesh);
      }
    }

    atomMeshesRef.current = atomMeshes;
    atomPositionsRef.current = positions;

    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const perp = new THREE.Vector3();
    const off = new THREE.Vector3();

    const getBondMat = (col: number, aromaticHalf = false) => {
      const key = `${col}_${aromaticHalf ? 'ar' : 's'}`;
      let m = bondMatCache.get(key);
      if (!m) {
        m = new THREE.MeshPhysicalMaterial({
          color: col,
          roughness: 0.36,
          transparent: aromaticHalf,
          opacity: aromaticHalf ? 0.42 : 1
        });
        bondMatCache.set(key, m);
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
      // Align multiple-bond separation perpendicular to camera view direction so double bonds stay visibly separated!
      const viewDir = camera ? new THREE.Vector3().subVectors(camera.position, mid).normalize() : new THREE.Vector3(0, 0, 1);
      perp.crossVectors(dir, viewDir);
      if (perp.lengthSq() < 1e-4) {
        perp.crossVectors(dir, Math.abs(dir.y) < 0.85 ? UP : new THREE.Vector3(1, 0, 0));
      }
      perp.normalize();

      if (b.order === 1.5) {
        // Aromatic bond: 1 primary sigma cylinder + 1 lighter delocalized pi-half cylinder
        off.copy(perp).multiplyScalar(0.08);
        const cA1 = new THREE.Mesh(shared.cylinder, getBondMat(colA, false));
        const cB1 = new THREE.Mesh(shared.cylinder, getBondMat(colB, false));
        cA1.castShadow = true;
        cB1.castShadow = true;
        setCyl(cA1, posA.clone().add(off), mid.clone().add(off), 0.072);
        setCyl(cB1, mid.clone().add(off), posB.clone().add(off), 0.072);

        const cA2 = new THREE.Mesh(shared.cylinder, getBondMat(colA, true));
        const cB2 = new THREE.Mesh(shared.cylinder, getBondMat(colB, true));
        setCyl(cA2, posA.clone().sub(off), mid.clone().sub(off), 0.052);
        setCyl(cB2, mid.clone().sub(off), posB.clone().sub(off), 0.052);
        molGroup.add(cA1, cB1, cA2, cB2);
        continue;
      }

      const offsets: number[] =
        b.order === 3 ? [-0.11, 0, 0.11] : b.order >= 2 ? [-0.085, 0.085] : [0];
      const cylRadius = b.order >= 2 ? 0.064 : 0.085;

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

    maxRadiusRef.current = maxR;
    if (floorGrp) {
      floorGrp.position.y = Math.min(-2.2, minY - 1.15);
      floorGrp.visible = molecule.dimension === 3;
    }

    if (camera && controls) {
      const dist = Math.max(6.2, maxR * 2.55);
      camera.position.set(dist * 0.25, dist * 0.22, dist);
      controls.target.set(0, 0, 0);
      controls.maxDistance = Math.max(25, maxR * 6);
      controls.update();
    }
    renderLoopRef.current?.requestRender();
  }, [molecule]);

  // Decouple camera reset from full molecular mesh rebuild!
  useEffect(() => {
    if (resetSignal === 0) return;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const maxR = maxRadiusRef.current;
    const dist = Math.max(6.2, maxR * 2.55);
    camera.position.set(dist * 0.25, dist * 0.22, dist);
    controls.target.set(0, 0, 0);
    controls.maxDistance = Math.max(25, maxR * 6);
    controls.update();
    renderLoopRef.current?.requestRender();
  }, [resetSignal]);

  useEffect(() => {
    if (vdwGroupRef.current) {
      vdwGroupRef.current.visible = showVdw && molecule.dimension === 3;
    }
    renderLoopRef.current?.requestRender();
  }, [showVdw, molecule.dimension]);

  // Render 3D measurement highlights + anchor point for floating 3D badge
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
    measureAnchorRef.current = null;

    const validIndices = selectedIndices.filter((idx) => idx >= 0 && idx < molecule.atoms.length);
    const positions = atomPositionsRef.current;
    for (const idx of validIndices) {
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

    if (molecule.dimension === 2) {
      renderLoopRef.current?.requestRender();
      return;
    }

    if (validIndices.length === 2) {
      const p0 = positions[validIndices[0]];
      const p1 = positions[validIndices[1]];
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
        measureAnchorRef.current = new THREE.Vector3().lerpVectors(p0, p1, 0.5);
      }
    }

    if (validIndices.length === 3) {
      const p0 = positions[validIndices[0]];
      const p1 = positions[validIndices[1]];
      const p2 = positions[validIndices[2]];
      if (p0 && p1 && p2) {
        const lineGeo1 = new THREE.BufferGeometry().setFromPoints([p0, p1]);
        const lineMat1 = new THREE.LineDashedMaterial({
          color: 0xc84324,
          dashSize: 0.18,
          gapSize: 0.1
        });
        const line1 = new THREE.Line(lineGeo1, lineMat1);
        line1.computeLineDistances();
        grp.add(line1);

        const lineGeo2 = new THREE.BufferGeometry().setFromPoints([p1, p2]);
        const lineMat2 = new THREE.LineDashedMaterial({
          color: 0xc84324,
          dashSize: 0.18,
          gapSize: 0.1
        });
        const line2 = new THREE.Line(lineGeo2, lineMat2);
        line2.computeLineDistances();
        grp.add(line2);

        const u = new THREE.Vector3().subVectors(p0, p1).normalize();
        const v = new THREE.Vector3().subVectors(p2, p1).normalize();
        const pts: THREE.Vector3[] = [];
        const arcR = 0.85;
        for (let s = 0; s <= 24; s++) {
          const frac = s / 24;
          pts.push(
            new THREE.Vector3().copy(u).lerp(v, frac).normalize().multiplyScalar(arcR).add(p1)
          );
        }
        const arcGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const arcMat = new THREE.LineBasicMaterial({ color: 0xc84324 });
        grp.add(new THREE.Line(arcGeo, arcMat));
        measureAnchorRef.current = pts[12].clone();
      }
    }
    renderLoopRef.current?.requestRender();
  }, [selectedIndices, molecule]);

  // Safe live measurement readout (guards bounds against stale indices!)
  const measurement = useMemo(() => {
    const valid = selectedIndices.filter((idx) => idx >= 0 && idx < molecule.atoms.length);
    const pts: Vec3[] = valid.map((idx) => {
      const a = molecule.atoms[idx];
      return [a.x, a.y, a.z] as Vec3;
    });

    if (molecule.dimension === 3 && valid.length === 2 && pts.length === 2) {
      const a0 = molecule.atoms[valid[0]];
      const a1 = molecule.atoms[valid[1]];
      return {
        kind: 'distance' as const,
        label: `${a0.element}${a0.index + 1} — ${a1.element}${a1.index + 1}`,
        value: `${distance3(pts[0], pts[1]).toFixed(2)} Å`
      };
    }
    if (molecule.dimension === 3 && valid.length === 3 && pts.length === 3) {
      const a0 = molecule.atoms[valid[0]];
      const a1 = molecule.atoms[valid[1]];
      const a2 = molecule.atoms[valid[2]];
      return {
        kind: 'angle' as const,
        label: `∠ ${a0.element}${a0.index + 1}–${a1.element}${a1.index + 1}–${a2.element}${a2.index + 1}`,
        value: `${angleDeg(pts[0], pts[1], pts[2]).toFixed(1)}°`
      };
    }
    if (valid.length >= 1) {
      const a0 = molecule.atoms[valid[0]];
      const style = getElementStyle(a0.element);
      return {
        kind: 'atom' as const,
        label: `${a0.element}${a0.index + 1}${style.atomicNumber ? ` (Z = ${style.atomicNumber})` : ''}`,
        value: style.vdwRadius !== null ? `r(vdW) ${style.vdwRadius.toFixed(2)} Å` : 'r(vdW) —'
      };
    }
    return null;
  }, [selectedIndices, molecule]);

  // Default to heteroatoms (N, O, Cl, Br, S, P, F, metals) + selected atoms on larger organic structures
  // so carbon silhouettes stay crisp and uncluttered (small molecules <= 9 atoms show all non-H)
  const labeledAtoms = useMemo(
    () =>
      molecule.atoms.filter((a) => {
        if (selectedIndices.includes(a.index)) return true;
        if (molecule.atoms.length <= 9) return a.element !== 'H';
        return a.element !== 'H' && a.element !== 'C';
      }),
    [molecule, selectedIndices]
  );

  const sourceLabel =
    molecule.source === 'pubchem'
      ? `PubChem ${molecule.dimension}D${molecule.cid ? ` (CID ${molecule.cid})` : ''}`
      : molecule.source === 'file'
        ? locale === 'vi'
          ? `File ${molecule.dimension}D${molecule.bondsInferred ? ' (liên kết ước lượng)' : ''}`
          : `Local ${molecule.dimension}D file${molecule.bondsInferred ? ' (inferred bonds)' : ''}`
        : 'Built-in 3D';

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section className="studio-stage" aria-label="Molecule Explorer">
        <div
          className={`viewport-canvas-region ${isDragOver ? 'is-drop-active' : ''}`}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (!isDragOver) setIsDragOver(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragOver(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void loadLocalStructureFile(file);
          }}
        >
          <div className="viewport-canvas-wrap" ref={containerRef} />

          {isDragOver && (
            <div className="drop-zone-overlay" role="status">
              <span>
                {locale === 'vi'
                  ? 'Thả tệp .sdf / .mol / .xyz vào đây (xử lý hoàn toàn cục bộ)'
                  : 'Drop .sdf / .mol / .xyz file here (stays 100% local)'}
              </span>
            </div>
          )}

          <div className="stage-float-tl">
            {onSwitchToChirality && (
              <nav className="float-index" aria-label={locale === 'vi' ? 'Chế độ phân tử' : 'Molecule lessons'}>
                <button type="button" className="float-tab is-active" aria-current="page">
                  <span>{locale === 'vi' ? 'Tra cứu 3D' : 'Molecule Search'}</span>
                </button>
                <button type="button" className="float-tab" onClick={onSwitchToChirality}>
                  <span>{locale === 'vi' ? 'Đồng phân quang học' : 'Chirality Lab'}</span>
                </button>
              </nav>
            )}
            <div className="float-formula-head">
              <span className="stage-category">{molecule.name}</span>
              <span className="float-equation">
                {molecule.formula}
                {molecule.molecularWeight ? ` · ${molecule.molecularWeight}` : ''}
                {molecule.dimension === 2 ? ' · 2D' : ''}
              </span>
            </div>
            {presentMode && error && (
              <div className="stage-cue-row" role="alert">
                <span className="stage-cue-pill stage-cue-pill--blocked">{error}</span>
              </div>
            )}
          </div>

          <div className="stage-float-tr" role="toolbar">
            {molecule.dimension === 3 && onInspectMoleculeChirality && (
              <button
                type="button"
                className="hud-btn"
                onClick={() => onInspectMoleculeChirality(molecule)}
              >
                <FlipHorizontal2 size={14} aria-hidden="true" />
                <span>{locale === 'vi' ? 'Soi gương 3D' : 'Inspect Chirality'}</span>
              </button>
            )}
            {molecule.dimension === 3 && (
              <button
                type="button"
                className={`hud-btn ${showVdw ? 'is-active' : ''}`}
                aria-pressed={showVdw}
                onClick={() => setShowVdw((v) => !v)}
              >
                <Layers size={14} aria-hidden="true" />
                <span>{locale === 'vi' ? 'Vỏ vdW' : 'vdW Shell'}</span>
              </button>
            )}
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
            {labeledAtoms.map((a) => (
              <div
                key={`${molecule.name}-${a.index}`}
                data-atom-idx={a.index}
                className={`atom-tag ${selectedIndices.includes(a.index) ? 'is-selected' : ''}`}
              >
                {a.element}
              </div>
            ))}
          </div>

          <div className="viewport-labels" aria-hidden="true">
            <div ref={measureTagRef} className="angle-tag">
              {measurement && measurement.kind !== 'atom' ? measurement.value : ''}
            </div>
          </div>

          {molecule.dimension === 3 && (
            <div
              className="scale-bar"
              title={
                locale === 'vi'
                  ? 'Thước tỉ lệ hiệu chuẩn tại mặt phẳng tâm phân tử'
                  : 'Scale bar calibrated at the molecule center plane'
              }
              aria-hidden="true"
            >
              <div className="scale-bar-track" ref={scaleBarFillRef}>
                <span className="scale-bar-tick scale-bar-tick--l" />
                <span className="scale-bar-tick scale-bar-tick--r" />
              </div>
              <span className="scale-bar-label" ref={scaleBarLabelRef}>
                1.0 Å
              </span>
            </div>
          )}

          {overlay}
          {contextLost && (
            <div className="webgl-recovery-banner" role="alert">
              <p className="body-copy-sm">
                {locale === 'vi'
                  ? 'Ngữ cảnh đồ họa 3D tạm gián đoạn. Phân tử đang xem vẫn được giữ nguyên.'
                  : '3D graphics context was interrupted. Your active molecule is preserved.'}
              </p>
              <button type="button" className="btn-vermilion" onClick={() => window.location.reload()}>
                {locale === 'vi' ? 'Khởi động lại 3D' : 'Restore 3D'}
              </button>
            </div>
          )}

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
              {molecule.dimension === 2
                ? locale === 'vi'
                  ? 'Cấu trúc 2D phẳng (không có tọa độ 3D thực trên PubChem — không đo khoảng cách Å)'
                  : 'Planar 2D schematic (no PubChem 3D conformer available — Ångström measurements disabled)'
                : locale === 'vi'
                  ? 'Bấm chọn 2 nguyên tử để đo khoảng cách (Å), bấm 3 nguyên tử để đo góc liên kết (°)'
                  : 'Click 2 atoms to measure distance (Å), or 3 atoms to measure bond angle (°)'}
            </div>
          )}
        </div>

        <div className="studio-bottom-strip">
          <div className="preset-row" role="group" aria-label={locale === 'vi' ? 'Phân tử mẫu ngoại tuyến' : 'Bundled offline molecules'}>
            {BUNDLED_MOLECULES.map((mol) => (
              <button
                key={mol.name}
                type="button"
                className={`segment-btn ${
                  molecule.name.toLowerCase() === mol.name.toLowerCase() ? 'is-active' : ''
                }`}
                onClick={() => {
                  abortRef.current?.abort();
                  requestIdRef.current += 1;
                  setActiveRequestedCid(null);
                  setLoading(false);
                  setError(null);
                  setPendingTrajectory(null);
                  setSelectedIndices([]);
                  setQuery('');
                  setMolecule(mol);
                }}
              >
                {mol.name}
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
                    queryMode === 'smiles'
                      ? 'VD: CCO, CC(=O)O, c1ccccc1...'
                      : queryMode === 'cid'
                        ? 'VD: 702, 2244, 2519...'
                        : locale === 'vi'
                          ? 'VD: aspirin, axit axetic, CCO...'
                          : 'e.g. aspirin, glucose, CCO...'
                  }
                  aria-label="Search chemical compound"
                />
              </div>
              <button type="submit" className="btn-vermilion" disabled={loading}>
                {loading ? (
                  <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                ) : locale === 'vi' ? (
                  'Tải'
                ) : (
                  'Load'
                )}
              </button>
            </form>

            <div className="composer-chips" role="group" aria-label="Query type">
              {(
                [
                  ['auto', locale === 'vi' ? 'Tự động' : 'Auto'],
                  ['name', locale === 'vi' ? 'Tên chất' : 'Name'],
                  ['smiles', 'SMILES'],
                  ['cid', 'CID']
                ] as Array<[QueryMode, string]>
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  className={`mini-chip ${queryMode === m ? 'is-active' : ''}`}
                  onClick={() => setQueryMode(m)}
                >
                  {label}
                </button>
              ))}
            </div>

            {error && <p className="error-inline">{error}</p>}
            {pendingTrajectory && onOpenTrajectory && (
              <div className="warning-inline trajectory-detect-box">
                <span>
                  {locale === 'vi'
                    ? 'Phát hiện tệp .xyz đa khung (quỹ đạo phản ứng IRC/NEB).'
                    : 'Detected a multi-frame .xyz reaction trajectory.'}
                </span>
                <button
                  type="button"
                  className="stage-cue-btn"
                  onClick={() => onOpenTrajectory(pendingTrajectory.text, pendingTrajectory.title)}
                >
                  {locale === 'vi' ? 'Mở trong Phản ứng 3D' : 'Open in 3D Reactions'}
                </button>
              </div>
            )}
            {molecule.dimension === 2 && (
              <p className="warning-inline">
                {locale === 'vi'
                  ? 'PubChem không có conformer 3D cho chất này — đang hiển thị sơ đồ phẳng 2D (tắt đo khoảng cách Å để tránh sai lệch khoa học).'
                  : 'PubChem has no 3D conformer for this compound — showing a planar 2D schematic (physical Ångström measurements disabled).'}
              </p>
            )}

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
                  {molecule.formulaFromExplicitAtoms
                    ? locale === 'vi'
                      ? 'Nguyên tử hiển thị'
                      : 'Explicit atoms'
                    : locale === 'vi'
                      ? 'Công thức'
                      : 'Formula'}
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
                <span className="telemetry-note">{sourceLabel}</span>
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
