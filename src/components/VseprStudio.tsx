import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ArrowUpRight, Compass, Layers, Minus, Orbit, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { Locale, UiStrings } from '../i18n';
import type { VseprMultiCenterId } from '../lessonState';
import { isValidVseprConfig, solveVsepr } from '../chemistry/vsepr';
import {
  buildHybridLatheProfiles,
  describeHybridOverlay,
  MULTI_CENTER_MODELS
} from '../chemistry/hybridOrbitals';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  bumpRenderTelemetry,
  createDemandRenderLoop,
  DemandRenderLoop,
  getCompactRenderProfile,
  syncShadowMapSize
} from './webglRenderLoop';

interface RealPreset {
  name: string;
  single: number;
  double: number;
  lone: number;
}

const REAL_PRESETS: RealPreset[] = [
  { name: 'CO₂', single: 0, double: 2, lone: 0 },
  { name: 'BF₃', single: 3, double: 0, lone: 0 },
  { name: 'SO₂', single: 0, double: 2, lone: 1 },
  { name: 'CH₄', single: 4, double: 0, lone: 0 },
  { name: 'NH₃', single: 3, double: 0, lone: 1 },
  { name: 'H₂O', single: 2, double: 0, lone: 2 },
  { name: 'SF₄', single: 4, double: 0, lone: 1 },
  { name: 'ClF₃', single: 3, double: 0, lone: 2 },
  { name: 'SF₆', single: 6, double: 0, lone: 0 },
  { name: 'XeF₄', single: 4, double: 0, lone: 2 }
];

function createLonePairGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI;
    const y = i / steps;
    const r = Math.sin(theta) * Math.pow(Math.sin(theta * 0.5), 0.65);
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  return new THREE.LatheGeometry(pts, 32);
}

function createVseprFloorGrid(halfExtent = 5): THREE.LineSegments {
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
    opacity: 0.32,
    depthWrite: false
  });
  return new THREE.LineSegments(geo, mat);
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const _slerpAxis = new THREE.Vector3();
const _slerpQuat = new THREE.Quaternion();

/**
 * Spherical rotation step from `cur` toward `target` unit vector with deterministic antiparallel
 * fallback (prevents SF6 -> CO2 stall/collapse).
 */
function slerpDirection(cur: THREE.Vector3, target: THREE.Vector3, alpha: number) {
  const dot = Math.max(-1, Math.min(1, cur.dot(target)));
  if (dot > 0.9999) {
    cur.copy(target);
    return;
  }
  const angle = Math.acos(dot);
  if (dot < -0.999) {
    _slerpAxis.crossVectors(cur, Math.abs(cur.y) < 0.85 ? UP_AXIS : X_AXIS).normalize();
  } else {
    _slerpAxis.crossVectors(cur, target).normalize();
  }
  _slerpQuat.setFromAxisAngle(_slerpAxis, angle * alpha);
  cur.applyQuaternion(_slerpQuat).normalize();
}

interface VseprStudioProps {
  locale: Locale;
  strings: UiStrings;
  presentMode: boolean;
  drawingActive?: boolean;
  initialConfig?: {
    single: number;
    double: number;
    lone: number;
    hybrid?: boolean;
    multiCenter?: VseprMultiCenterId;
  };
  onStateChange?: (cfg: {
    single: number;
    double: number;
    lone: number;
    hybrid: boolean;
    multiCenter: VseprMultiCenterId;
  }) => void;
  onSwitchToField?: () => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

export const VseprStudio: React.FC<VseprStudioProps> = ({
  locale,
  strings,
  presentMode,
  drawingActive = false,
  initialConfig,
  onStateChange,
  onSwitchToField,
  onViewportChange,
  overlay
}) => {
  const [singleCount, setSingleCount] = useState<number>(initialConfig?.single ?? 3);
  const [doubleCount, setDoubleCount] = useState<number>(initialConfig?.double ?? 0);
  const [loneCount, setLoneCount] = useState<number>(initialConfig?.lone ?? 1);
  const [showHybrids, setShowHybrids] = useState<boolean>(initialConfig?.hybrid ?? false);
  const [multiCenter, setMultiCenter] = useState<VseprMultiCenterId>(
    initialConfig?.multiCenter ?? 'single'
  );

  const totalBonds = singleCount + doubleCount;
  const solved = useMemo(() => solveVsepr(totalBonds, loneCount), [totalBonds, loneCount]);
  const hybridSpec = useMemo(
    () => describeHybridOverlay(singleCount, doubleCount, loneCount),
    [singleCount, doubleCount, loneCount]
  );
  const effectiveShowHybrids = multiCenter === 'single' && showHybrids && hybridSpec.supported;
  const activeMultiModel = multiCenter !== 'single' ? MULTI_CENTER_MODELS[multiCenter] : null;

  useEffect(() => {
    onStateChange?.({
      single: singleCount,
      double: doubleCount,
      lone: loneCount,
      hybrid: effectiveShowHybrids,
      multiCenter
    });
  }, [singleCount, doubleCount, loneCount, effectiveShowHybrids, multiCenter, onStateChange]);
  const [showLonePairs, setShowLonePairs] = useState<boolean>(true);
  const [showAngles, setShowAngles] = useState<boolean>(true);
  const [showDipole, setShowDipole] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [resetSignal, setResetSignal] = useState<number>(0);

  const bondOrders = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < doubleCount; i++) arr.push(2);
    for (let i = 0; i < singleCount; i++) arr.push(1);
    return arr;
  }, [singleCount, doubleCount]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const hybridGroupRef = useRef<THREE.Group | null>(null);
  const angleTagRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const drawingActiveRef = useRef(drawingActive);
  drawingActiveRef.current = drawingActive;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const renderLoopRef = useRef<DemandRenderLoop | null>(null);
  const contextLostRef = useRef<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const targetRef = useRef({
    bondDirs: solved.bondDirs.map((d) => new THREE.Vector3(...d).normalize()),
    bondOrders,
    loneDirs: solved.loneDirs.map((d) => new THREE.Vector3(...d).normalize()),
    dipoleDir: solved.dipoleDir ? new THREE.Vector3(...solved.dipoleDir).normalize() : null,
    polar: solved.polar,
    showLonePairs,
    showAngles,
    showDipole,
    isMultiCenter: multiCenter !== 'single'
  });
  targetRef.current = {
    bondDirs: solved.bondDirs.map((d) => new THREE.Vector3(...d).normalize()),
    bondOrders,
    loneDirs: solved.loneDirs.map((d) => new THREE.Vector3(...d).normalize()),
    dipoleDir: solved.dipoleDir ? new THREE.Vector3(...solved.dipoleDir).normalize() : null,
    polar: solved.polar,
    showLonePairs,
    showAngles,
    showDipole,
    isMultiCenter: multiCenter !== 'single'
  };

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 8, 22);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const profile = getCompactRenderProfile(width);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(2.8, 2.2, 6.2);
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
    controls.minDistance = 3.5;
    controls.maxDistance = 13;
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
    key.position.set(5, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    key.shadow.radius = 3.2;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.7);
    fill.position.set(-6, 2, 4);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.65);
    rim.position.set(-2, 5, -8);
    scene.add(rim);

    const floorGeo = new THREE.PlaneGeometry(20, 20);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.15, color: 0x24201b });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.45;
    floor.receiveShadow = true;
    scene.add(floor);

    const floorGrid = createVseprFloorGrid(5);
    floorGrid.position.y = -2.445;
    scene.add(floorGrid);

    const centerGeo = new THREE.SphereGeometry(0.46, 40, 26);
    const centerMat = new THREE.MeshPhysicalMaterial({
      color: 0x2c2d31,
      roughness: 0.24,
      clearcoat: 0.52
    });
    const centerMesh = new THREE.Mesh(centerGeo, centerMat);
    centerMesh.castShadow = true;
    scene.add(centerMesh);

    const ligGeo = new THREE.SphereGeometry(0.35, 34, 24);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 20);
    const ligMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a7f46,
      roughness: 0.25,
      clearcoat: 0.48
    });
    const dblLigMat = new THREE.MeshPhysicalMaterial({
      color: 0xcf3726,
      roughness: 0.25,
      clearcoat: 0.48
    });
    const stickMat = new THREE.MeshPhysicalMaterial({ color: 0x52525b, roughness: 0.34 });

    const bondSlots = Array.from({ length: 6 }, () => {
      const atom = new THREE.Mesh(ligGeo, ligMat);
      atom.castShadow = true;
      const stick1 = new THREE.Mesh(cylGeo, stickMat);
      stick1.castShadow = true;
      const stick2 = new THREE.Mesh(cylGeo, stickMat);
      stick2.castShadow = true;
      scene.add(atom, stick1, stick2);
      return {
        atom,
        stick1,
        stick2,
        curDir: new THREE.Vector3(0, 1, 0),
        active: false
      };
    });

    const lobeGeo = createLonePairGeometry();
    const dotGeo = new THREE.SphereGeometry(0.105, 16, 12);
    const lobeMat = new THREE.MeshPhysicalMaterial({
      color: 0xd97706,
      roughness: 0.25,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xb45309,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
      depthWrite: false
    });
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xb45309 });

    const loneSlots = Array.from({ length: 3 }, () => {
      const mesh = new THREE.Mesh(lobeGeo, lobeMat);
      mesh.scale.set(0.68, 1.72, 0.68);
      const wire = new THREE.Mesh(lobeGeo, wireMat);
      wire.scale.set(0.69, 1.73, 0.69);
      const dot1 = new THREE.Mesh(dotGeo, dotMat);
      const dot2 = new THREE.Mesh(dotGeo, dotMat);
      scene.add(mesh, wire, dot1, dot2);
      return {
        mesh,
        wire,
        dot1,
        dot2,
        curDir: new THREE.Vector3(0, 1, 0),
        active: false
      };
    });

    const arcSegments = 28;
    const arcPositions = new Float32Array((arcSegments + 1) * 3);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
    const arcMat = new THREE.LineBasicMaterial({ color: 0xc84324 });
    const arcLine = new THREE.Line(arcGeo, arcMat);
    scene.add(arcLine);

    const dipoleArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -0.7, 0),
      2.9,
      0xc84324,
      0.38,
      0.24
    );
    scene.add(dipoleArrow);

    const hybridGroup = new THREE.Group();
    scene.add(hybridGroup);
    hybridGroupRef.current = hybridGroup;

    const up = new THREE.Vector3(0, 1, 0);
    const perp = new THREE.Vector3();
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const midProj = new THREE.Vector3();
    const bondLen = 1.65;
    let lastArcKey = '';

    const demandLoop = createDemandRenderLoop(() => {
      if (contextLostRef.current || document.hidden) return false;
      const tgt = targetRef.current;
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const relaxAlpha = prefersReduced ? 1 : 0.16;
      centerMesh.visible = !tgt.isMultiCenter;

      let stillRelaxing = false;

      for (let i = 0; i < bondSlots.length; i++) {
        const slot = bondSlots[i];
        const want = tgt.isMultiCenter ? undefined : tgt.bondDirs[i];
        if (!want) {
          slot.active = false;
          slot.atom.visible = false;
          slot.stick1.visible = false;
          slot.stick2.visible = false;
          continue;
        }
        if (!slot.active) {
          slot.curDir.copy(want);
          slot.active = true;
        } else if (slot.curDir.distanceTo(want) > 1e-3 && relaxAlpha < 1) {
          slerpDirection(slot.curDir, want, relaxAlpha);
          if (slot.curDir.distanceTo(want) > 1e-3) {
            stillRelaxing = true;
          } else {
            slot.curDir.copy(want);
          }
        } else {
          slot.curDir.copy(want);
        }

        const isDouble = (tgt.bondOrders[i] ?? 1) === 2;
        const len = isDouble ? 1.52 : bondLen;
        slot.atom.material = isDouble ? dblLigMat : ligMat;
        slot.atom.visible = true;
        slot.atom.position.copy(slot.curDir).multiplyScalar(len);

        if (isDouble) {
          perp
            .crossVectors(
              slot.curDir,
              Math.abs(slot.curDir.y) < 0.85 ? up : new THREE.Vector3(1, 0, 0)
            )
            .normalize()
            .multiplyScalar(0.085);

          slot.stick1.visible = true;
          slot.stick1.position.copy(slot.curDir).multiplyScalar(len * 0.5).add(perp);
          slot.stick1.quaternion.setFromUnitVectors(up, slot.curDir);
          slot.stick1.scale.set(0.068, len, 0.068);

          slot.stick2.visible = true;
          slot.stick2.position.copy(slot.curDir).multiplyScalar(len * 0.5).sub(perp);
          slot.stick2.quaternion.setFromUnitVectors(up, slot.curDir);
          slot.stick2.scale.set(0.068, len, 0.068);
        } else {
          slot.stick1.visible = true;
          slot.stick1.position.copy(slot.curDir).multiplyScalar(len * 0.5);
          slot.stick1.quaternion.setFromUnitVectors(up, slot.curDir);
          slot.stick1.scale.set(0.085, len, 0.085);
          slot.stick2.visible = false;
        }
      }

      for (let i = 0; i < loneSlots.length; i++) {
        const slot = loneSlots[i];
        const want = tgt.isMultiCenter ? undefined : tgt.loneDirs[i];
        const vis = Boolean(want && tgt.showLonePairs);
        slot.mesh.visible = vis;
        slot.wire.visible = vis;
        slot.dot1.visible = vis;
        slot.dot2.visible = vis;
        if (!want) {
          slot.active = false;
          continue;
        }
        if (!slot.active) {
          slot.curDir.copy(want);
          slot.active = true;
        } else if (slot.curDir.distanceTo(want) > 1e-3 && relaxAlpha < 1) {
          slerpDirection(slot.curDir, want, relaxAlpha);
          if (slot.curDir.distanceTo(want) > 1e-3) {
            stillRelaxing = true;
          } else {
            slot.curDir.copy(want);
          }
        } else {
          slot.curDir.copy(want);
        }
        if (!vis) continue;

        slot.mesh.quaternion.setFromUnitVectors(up, slot.curDir);
        slot.wire.quaternion.copy(slot.mesh.quaternion);
        perp
          .crossVectors(
            slot.curDir,
            Math.abs(slot.curDir.y) < 0.85 ? up : new THREE.Vector3(1, 0, 0)
          )
          .normalize();
        slot.dot1.position.copy(slot.curDir).multiplyScalar(1.18).addScaledVector(perp, 0.21);
        slot.dot2.position.copy(slot.curDir).multiplyScalar(1.18).addScaledVector(perp, -0.21);
      }

      const showDip = Boolean(!tgt.isMultiCenter && tgt.showDipole && tgt.polar && tgt.dipoleDir);
      dipoleArrow.visible = showDip;
      if (showDip && tgt.dipoleDir) {
        dipoleArrow.setDirection(tgt.dipoleDir);
        dipoleArrow.position.copy(tgt.dipoleDir).multiplyScalar(-0.75);
      }

      controls.enabled = !drawingActiveRef.current;
      if (!drawingActiveRef.current) {
        controls.autoRotate = autoRotateRef.current;
        controls.autoRotateSpeed = 0.85;
        controls.update();
      }
      camera.updateMatrixWorld();

      const camDist = camera.position.distanceTo(controls.target);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(3, camDist * 0.85);
        scene.fog.far = Math.max(15, camDist * 2.5);
      }

      // Live 3D Bond Angle Arc between adjacent bond 0 and bond 1 (skip buffer rewrite once converged!)
      const showArc = !tgt.isMultiCenter && tgt.showAngles && tgt.bondDirs.length >= 2;
      arcLine.visible = showArc;
      let liveDeg = 0;
      const posAttr = arcGeo.getAttribute('position') as THREE.BufferAttribute;
      if (showArc) {
        tmpA.copy(bondSlots[0].curDir);
        tmpB.copy(bondSlots[1].curDir);
        const arcR = 0.94;
        const dot = Math.max(-1, Math.min(1, tmpA.dot(tmpB)));
        liveDeg = (Math.acos(dot) * 180) / Math.PI;
        const arcKey = `${tmpA.x.toFixed(4)},${tmpA.y.toFixed(4)},${tmpA.z.toFixed(4)}|${tmpB.x.toFixed(4)},${tmpB.y.toFixed(4)},${tmpB.z.toFixed(4)}`;

        if (arcKey !== lastArcKey) {
          lastArcKey = arcKey;
          const refUp = Math.abs(tmpA.y) < 0.85 ? up : new THREE.Vector3(0, 0, 1);
          for (let s = 0; s <= arcSegments; s++) {
            const frac = s / arcSegments;
            if (dot < -0.995) {
              const ang = frac * Math.PI;
              perp.crossVectors(tmpA, refUp).normalize();
              midProj
                .copy(tmpA)
                .multiplyScalar(Math.cos(ang))
                .addScaledVector(perp, Math.sin(ang))
                .multiplyScalar(arcR);
            } else {
              midProj.copy(tmpA).lerp(tmpB, frac).normalize().multiplyScalar(arcR);
            }
            posAttr.setXYZ(s, midProj.x, midProj.y, midProj.z);
          }
          posAttr.needsUpdate = true;
        }
      }

      renderer.render(scene, camera);
      bumpRenderTelemetry();

      // Project DOM angle tag AFTER controls.update() and camera.updateMatrixWorld() so reset never projects stale matrices!
      const angleEl = angleTagRef.current;
      if (showArc && angleEl) {
        angleEl.textContent = `${liveDeg.toFixed(1)}°`;
        const midIdx = Math.floor(arcSegments / 2);
        midProj
          .set(posAttr.getX(midIdx), posAttr.getY(midIdx), posAttr.getZ(midIdx))
          .multiplyScalar(1.24)
          .project(camera);
        const x = (midProj.x * 0.5 + 0.5) * container.clientWidth;
        const y = (-midProj.y * 0.5 + 0.5) * container.clientHeight;
        angleEl.style.opacity = midProj.z <= 1 ? '1' : '0';
        angleEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      } else if (angleEl) {
        angleEl.style.opacity = '0';
      }

      return stillRelaxing;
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

    return () => {
      demandLoop.dispose();
      renderLoopRef.current = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      detachWebglLifecycle();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', onControlsChange);
      controls.removeEventListener('end', onControlsEnd);
      ro.disconnect();
      controls.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorGrid.geometry.dispose();
      (floorGrid.material as THREE.Material).dispose();
      centerGeo.dispose();
      centerMat.dispose();
      ligGeo.dispose();
      cylGeo.dispose();
      ligMat.dispose();
      dblLigMat.dispose();
      stickMat.dispose();
      lobeGeo.dispose();
      dotGeo.dispose();
      lobeMat.dispose();
      wireMat.dispose();
      dotMat.dispose();
      arcGeo.dispose();
      arcMat.dispose();
      dipoleArrow.line.geometry.dispose();
      (dipoleArrow.line.material as THREE.Material).dispose();
      dipoleArrow.cone.geometry.dispose();
      (dipoleArrow.cone.material as THREE.Material).dispose();
      while (hybridGroup.children.length > 0) {
        const obj = hybridGroup.children[0] as THREE.Mesh;
        hybridGroup.remove(obj);
        obj.geometry?.dispose();
        if (obj.material && !Array.isArray(obj.material)) obj.material.dispose();
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Build sp / sp2 / sp3 hybrid lobes and pi-bond orbital overlays when enabled (SN <= 4 only)
  useEffect(() => {
    const grp = hybridGroupRef.current;
    if (!grp) return;

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    while (grp.children.length > 0) {
      const obj = grp.children[0] as THREE.Mesh;
      grp.remove(obj);
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        obj.geometry.dispose();
        disposedGeos.add(obj.geometry);
      }
      if (obj.material && !Array.isArray(obj.material) && !disposedMats.has(obj.material)) {
        obj.material.dispose();
        disposedMats.add(obj.material);
      }
    }

    if (activeMultiModel) {
      const upVec = new THREE.Vector3(0, 1, 0);
      const cGeo = new THREE.SphereGeometry(0.32, 26, 18);
      const hGeo = new THREE.SphereGeometry(0.2, 20, 14);
      const bGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
      const cMat = new THREE.MeshPhysicalMaterial({ color: 0x2c2d31, roughness: 0.25, clearcoat: 0.45 });
      const hMat = new THREE.MeshPhysicalMaterial({ color: 0xe7e5df, roughness: 0.3, clearcoat: 0.3 });
      const bMat = new THREE.MeshPhysicalMaterial({ color: 0x52525b, roughness: 0.38 });

      const vecs = activeMultiModel.atoms.map((a) => new THREE.Vector3(...a.pos));
      activeMultiModel.atoms.forEach((a, i) => {
        const m = new THREE.Mesh(a.element === 'C' ? cGeo : hGeo, a.element === 'C' ? cMat : hMat);
        m.position.copy(vecs[i]);
        m.castShadow = true;
        grp.add(m);
      });

      const addStick = (pa: THREE.Vector3, pb: THREE.Vector3, r: number) => {
        const dir = new THREE.Vector3().subVectors(pb, pa);
        const m = new THREE.Mesh(bGeo, bMat);
        m.position.copy(pa).addScaledVector(dir, 0.5);
        m.quaternion.setFromUnitVectors(upVec, dir.clone().normalize());
        m.scale.set(r, dir.length(), r);
        grp.add(m);
      };

      activeMultiModel.bonds.forEach((b) => {
        const pa = vecs[b.a];
        const pb = vecs[b.b];
        if (b.order >= 2) {
          const dir = new THREE.Vector3().subVectors(pb, pa).normalize();
          const perp = new THREE.Vector3(0, 0, 1);
          if (Math.abs(dir.dot(perp)) > 0.9) perp.set(0, 1, 0);
          perp.crossVectors(dir, perp).normalize().multiplyScalar(0.06);
          addStick(pa.clone().add(perp), pb.clone().add(perp), 0.055);
          addStick(pa.clone().sub(perp), pb.clone().sub(perp), 0.055);
          if (b.order === 3) addStick(pa, pb, 0.055);
        } else {
          // Single σ stick for C-H, C-C, and benzene aromatic σ ring (delocalized π rings shown above/below)
          addStick(pa, pb, 0.072);
        }
      });

      // Unhybridized p orbitals on every sp / sp2 carbon
      const pPts: THREE.Vector2[] = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * (Math.PI / 2);
        const rad = 1.05 * Math.cos(a);
        pPts.push(new THREE.Vector2(Math.max(0.001, rad * Math.sin(a)), rad * Math.cos(a)));
      }
      const pLobeGeo = new THREE.LatheGeometry(pPts, 20);
      const pColors: Array<[number, number]> = [
        [0x0f766e, 0xd97706],
        [0x7b3fb8, 0xc84324]
      ];
      activeMultiModel.atoms.forEach((a, i) => {
        if (!a.piAxes) return;
        a.piAxes.forEach((axisArr, axIdx) => {
          const [colPos, colNeg] = pColors[axIdx % pColors.length];
          const pMatPos = new THREE.MeshPhysicalMaterial({
            color: colPos,
            transparent: true,
            opacity: 0.34,
            side: THREE.DoubleSide,
            depthWrite: false
          });
          const pMatNeg = new THREE.MeshPhysicalMaterial({
            color: colNeg,
            transparent: true,
            opacity: 0.34,
            side: THREE.DoubleSide,
            depthWrite: false
          });
          const ax = new THREE.Vector3(...axisArr).normalize();
          const top = new THREE.Mesh(pLobeGeo, pMatPos);
          top.position.copy(vecs[i]);
          top.quaternion.setFromUnitVectors(upVec, ax);
          const bot = new THREE.Mesh(pLobeGeo, pMatNeg);
          bot.position.copy(vecs[i]);
          bot.quaternion.setFromUnitVectors(upVec, ax.clone().negate());
          grp.add(top, bot);
        });
      });

      // Benzene delocalized aromatic pi rings above (+z) and below (-z)
      if (activeMultiModel.delocalizedRingRadius) {
        const ringGeo = new THREE.TorusGeometry(activeMultiModel.delocalizedRingRadius, 0.14, 14, 48);
        const ringPosMat = new THREE.MeshPhysicalMaterial({
          color: 0x0f766e,
          transparent: true,
          opacity: 0.32,
          depthWrite: false
        });
        const ringNegMat = new THREE.MeshPhysicalMaterial({
          color: 0xd97706,
          transparent: true,
          opacity: 0.32,
          depthWrite: false
        });
        const topRing = new THREE.Mesh(ringGeo, ringPosMat);
        topRing.position.z = 0.62;
        const botRing = new THREE.Mesh(ringGeo, ringNegMat);
        botRing.position.z = -0.62;
        grp.add(topRing, botRing);
      }
      renderLoopRef.current?.requestRender();
      return;
    }

    if (!effectiveShowHybrids || !hybridSpec.m) {
      renderLoopRef.current?.requestRender();
      return;
    }

    const profiles = buildHybridLatheProfiles(hybridSpec.m, 1.85, 32);
    const posGeo = new THREE.LatheGeometry(
      profiles.positive.map(([r, y]) => new THREE.Vector2(r, y)),
      28
    );
    const negGeo = new THREE.LatheGeometry(
      profiles.negative.map(([r, y]) => new THREE.Vector2(r, y)),
      24
    );

    const hybPosMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      roughness: 0.28,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const hybNegMat = new THREE.MeshPhysicalMaterial({
      color: 0xd97706,
      roughness: 0.28,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const allDirs = [...solved.bondDirs, ...solved.loneDirs];
    const upVec = new THREE.Vector3(0, 1, 0);
    for (const d of allDirs) {
      const dir = new THREE.Vector3(...d).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(upVec, dir);
      const mPos = new THREE.Mesh(posGeo, hybPosMat);
      mPos.quaternion.copy(q);
      const mNeg = new THREE.Mesh(negGeo, hybNegMat);
      mNeg.quaternion.copy(q);
      grp.add(mPos, mNeg);
    }

    // Build p-orbital lobe lathe for pi systems (CO2, BF3 empty p, SO2 delocalized pi)
    if (hybridSpec.piKind !== 'none') {
      const pPts: THREE.Vector2[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * (Math.PI / 2);
        const rad = 1.08 * Math.cos(a);
        pPts.push(new THREE.Vector2(Math.max(0.001, rad * Math.sin(a)), rad * Math.cos(a)));
      }
      const pLobeGeo = new THREE.LatheGeometry(pPts, 24);

      const addPOrbital = (
        origin: THREE.Vector3,
        axis: THREE.Vector3,
        posColor: number,
        negColor: number,
        opacity: number,
        wireframe = false
      ) => {
        const pMatPos = new THREE.MeshPhysicalMaterial({
          color: posColor,
          roughness: 0.3,
          transparent: true,
          opacity,
          wireframe,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const pMatNeg = new THREE.MeshPhysicalMaterial({
          color: negColor,
          roughness: 0.3,
          transparent: true,
          opacity,
          wireframe,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const qPos = new THREE.Quaternion().setFromUnitVectors(upVec, axis.clone().normalize());
        const qNeg = new THREE.Quaternion().setFromUnitVectors(
          upVec,
          axis.clone().normalize().negate()
        );
        const top = new THREE.Mesh(pLobeGeo, pMatPos);
        top.position.copy(origin);
        top.quaternion.copy(qPos);
        const bot = new THREE.Mesh(pLobeGeo, pMatNeg);
        bot.position.copy(origin);
        bot.quaternion.copy(qNeg);
        grp.add(top, bot);
      };

      const doubleLen = 1.52;
      if (hybridSpec.piKind === 'co2-orthogonal') {
        // Two mutually perpendicular pi systems: p_y on left O=C and p_z on right C=O (both on C)
        addPOrbital(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0x0f766e, 0xd97706, 0.32);
        addPOrbital(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 1), 0x7b3fb8, 0xc84324, 0.32);
        addPOrbital(
          new THREE.Vector3(-doubleLen, 0, 0),
          new THREE.Vector3(0, 1, 0),
          0x0f766e,
          0xd97706,
          0.26
        );
        addPOrbital(
          new THREE.Vector3(doubleLen, 0, 0),
          new THREE.Vector3(0, 0, 1),
          0x7b3fb8,
          0xc84324,
          0.26
        );
      } else if (hybridSpec.piKind === 'bf3-empty-p') {
        // Empty unhybridized central p_z orbital (translucent dashed/wireframe)
        addPOrbital(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 1), 0x5e5951, 0x5e5951, 0.35, true);
      } else if (hybridSpec.piKind === 'so2-delocalized-pi') {
        // One delocalized 3-center pi framework perpendicular to the molecular xy plane (along ±z)
        const pz = new THREE.Vector3(0, 0, 1);
        addPOrbital(new THREE.Vector3(0, 0, 0), pz, 0x0f766e, 0xd97706, 0.3);
        solved.bondDirs.forEach((d) => {
          const tip = new THREE.Vector3(...d).normalize().multiplyScalar(doubleLen);
          addPOrbital(tip, pz, 0x0f766e, 0xd97706, 0.24);
        });
        // Smooth delocalized pi cloud bridges above (+z) and below (-z) O-S-O
        const p0 = new THREE.Vector3(...solved.bondDirs[0]).normalize().multiplyScalar(doubleLen);
        const p2 = new THREE.Vector3(...solved.bondDirs[1]).normalize().multiplyScalar(doubleLen);
        const cloudPosMat = new THREE.MeshPhysicalMaterial({
          color: 0x0f766e,
          transparent: true,
          opacity: 0.24,
          depthWrite: false
        });
        const cloudNegMat = new THREE.MeshPhysicalMaterial({
          color: 0xd97706,
          transparent: true,
          opacity: 0.24,
          depthWrite: false
        });
        const bridgeGeo = new THREE.CylinderGeometry(0.14, 0.14, 1, 14);
        const addBridge = (a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material) => {
          const dir = new THREE.Vector3().subVectors(b, a);
          const m = new THREE.Mesh(bridgeGeo, mat);
          m.position.copy(a).addScaledVector(dir, 0.5);
          m.quaternion.setFromUnitVectors(upVec, dir.clone().normalize());
          m.scale.set(1, dir.length(), 1);
          grp.add(m);
        };
        const zOff = new THREE.Vector3(0, 0, 0.66);
        const midPos = new THREE.Vector3(0, 0, 0.72);
        const midNeg = new THREE.Vector3(0, 0, -0.72);
        addBridge(p0.clone().add(zOff), midPos, cloudPosMat);
        addBridge(midPos, p2.clone().add(zOff), cloudPosMat);
        addBridge(p0.clone().sub(zOff), midNeg, cloudNegMat);
        addBridge(midNeg, p2.clone().sub(zOff), cloudNegMat);
      } else if (hybridSpec.piKind === 'planar-pi') {
        const pz = new THREE.Vector3(0, 0, 1);
        addPOrbital(new THREE.Vector3(0, 0, 0), pz, 0x0f766e, 0xd97706, 0.28);
        for (let i = 0; i < doubleCount && i < solved.bondDirs.length; i++) {
          const tip = new THREE.Vector3(...solved.bondDirs[i]).normalize().multiplyScalar(doubleLen);
          addPOrbital(tip, pz, 0x0f766e, 0xd97706, 0.22);
        }
      }
    }
    renderLoopRef.current?.requestRender();
  }, [activeMultiModel, effectiveShowHybrids, hybridSpec, solved.bondDirs, solved.loneDirs, doubleCount]);

  useEffect(() => {
    renderLoopRef.current?.setContinuous(autoRotate && !drawingActive);
    renderLoopRef.current?.requestRender();
  }, [autoRotate, drawingActive]);

  useEffect(() => {
    renderLoopRef.current?.requestRender();
  }, [singleCount, doubleCount, loneCount, showLonePairs, showAngles, showDipole, multiCenter]);

  useEffect(() => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const narrowScale = cam.aspect < 1 ? Math.min(1.38, 1 / Math.max(0.65, cam.aspect)) : 1;
    if (multiCenter === 'benzene') {
      cam.position.set(3.0 * narrowScale, 2.5 * narrowScale, 8.0 * narrowScale);
    } else if (multiCenter !== 'single') {
      cam.position.set(2.8 * narrowScale, 2.2 * narrowScale, 6.8 * narrowScale);
    } else {
      cam.position.set(2.8 * narrowScale, 2.2 * narrowScale, 6.2 * narrowScale);
    }
    ctrl.target.set(0, 0, 0);
    ctrl.update();
    renderLoopRef.current?.requestRender();
  }, [multiCenter, resetSignal]);

  // Strict domain-count guards using isValidVseprConfig — prevents AX3E3 or degenerate 1-ligand states!
  const canAddBond = isValidVseprConfig(totalBonds + 1, loneCount);
  const canRemoveSingle = singleCount > 0 && isValidVseprConfig(totalBonds - 1, loneCount);
  const canRemoveDouble = doubleCount > 0 && isValidVseprConfig(totalBonds - 1, loneCount);
  const canAddLone = isValidVseprConfig(totalBonds, loneCount + 1);
  const canRemoveLone = loneCount > 0 && isValidVseprConfig(totalBonds, loneCount - 1);

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section className="studio-stage" aria-label={strings.vseprTitle}>
        <div className="viewport-canvas-region">
          <div className="viewport-canvas-wrap" ref={containerRef} />

          <div className="stage-float-tl">
            {onSwitchToField && (
              <nav className="float-index" aria-label={locale === 'vi' ? 'Bài học hình học vô cơ' : 'Geometry lessons'}>
                <button type="button" className="float-tab is-active" aria-current="page">
                  <span>{locale === 'vi' ? 'VSEPR & Lai hoá' : 'VSEPR & Hybrids'}</span>
                </button>
                <button type="button" className="float-tab" onClick={onSwitchToField}>
                  <span>{locale === 'vi' ? 'Trường tinh thể & Spin' : 'Crystal Field & Spin'}</span>
                </button>
              </nav>
            )}
            <div className="float-formula-head">
              <span className="stage-category">
                {activeMultiModel ? activeMultiModel.formula : solved.formula}
              </span>
              <span className="float-equation">
                {activeMultiModel
                  ? `${activeMultiModel.title[locale]} (${activeMultiModel.angleText})`
                  : `${solved.molecularGeo[locale]} (${solved.hybrid}, ${solved.angleText})`}
              </span>
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
            <button
              type="button"
              className={`hud-btn ${effectiveShowHybrids ? 'is-active' : ''}`}
              aria-pressed={effectiveShowHybrids}
              disabled={!hybridSpec.supported}
              title={
                !hybridSpec.supported
                  ? locale === 'vi'
                    ? 'Không phủ orbital lai hoá d cho SN 5–6'
                    : 'No d-hybrid overlay for SN 5–6'
                  : undefined
              }
              onClick={() => setShowHybrids((v) => !v)}
            >
              <Layers size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Lai hoá + π' : 'Hybrids + π'}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${showAngles ? 'is-active' : ''}`}
              aria-pressed={showAngles}
              onClick={() => setShowAngles((v) => !v)}
            >
              <Compass size={14} aria-hidden="true" />
              <span>{locale === 'vi' ? 'Góc 3D' : 'Angles'}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${showLonePairs ? 'is-active' : ''}`}
              aria-pressed={showLonePairs}
              onClick={() => setShowLonePairs((v) => !v)}
            >
              <Orbit size={14} aria-hidden="true" />
              <span>{strings.showLonePairs}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${showDipole ? 'is-active' : ''}`}
              aria-pressed={showDipole}
              onClick={() => setShowDipole((v) => !v)}
            >
              <ArrowUpRight size={14} aria-hidden="true" />
              <span>{strings.showDipole}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${autoRotate ? 'is-active' : ''}`}
              aria-pressed={autoRotate}
              onClick={() => setAutoRotate((v) => !v)}
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>{strings.autoRotate}</span>
            </button>
            <button
              type="button"
              className="hud-btn"
              aria-label={strings.resetView}
              title={strings.resetView}
              onClick={() => setResetSignal((n) => n + 1)}
            >
              <RotateCcw size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="viewport-labels" aria-hidden="true">
            <div ref={angleTagRef} className="angle-tag">
              {solved.angleDeg.toFixed(1)}°
            </div>
          </div>

          {overlay}
          {contextLost && (
            <div className="webgl-recovery-banner" role="alert">
              <p className="body-copy-sm">
                {locale === 'vi'
                  ? 'Ngữ cảnh đồ họa 3D tạm gián đoạn. Cấu trúc VSEPR hiện tại vẫn được giữ nguyên.'
                  : '3D graphics context was interrupted. Your VSEPR geometry is preserved.'}
              </p>
              <button type="button" className="btn-vermilion" onClick={() => window.location.reload()}>
                {locale === 'vi' ? 'Khởi động lại 3D' : 'Restore 3D'}
              </button>
            </div>
          )}
          <div className="canvas-whisper">
            {locale === 'vi'
              ? 'Thêm hoặc bớt liên kết và cặp e tự do bên phải để xem góc liên kết tự đẩy trong 3D'
              : 'Add or remove bonds and lone pairs on the right to watch the 3D geometry relax live'}
          </div>
        </div>

        <div className="studio-bottom-strip">
          <div className="preset-row" role="group" aria-label={strings.presets}>
            {REAL_PRESETS.map((p) => {
              const active =
                multiCenter === 'single' &&
                p.single === singleCount &&
                p.double === doubleCount &&
                p.lone === loneCount;
              return (
                <button
                  key={p.name}
                  type="button"
                  className={`segment-btn ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    setMultiCenter('single');
                    setSingleCount(p.single);
                    setDoubleCount(p.double);
                    setLoneCount(p.lone);
                  }}
                >
                  {p.name}
                </button>
              );
            })}
            {(
              [
                ['ethene', 'C₂H₄ (sp²+π)'],
                ['ethyne', 'C₂H₂ (sp+2π)'],
                ['benzene', locale === 'vi' ? 'C₆H₆ (π vòng)' : 'C₆H₆ (aromatic π)']
              ] as Array<['ethene' | 'ethyne' | 'benzene', string]>
            ).map(([mcId, lbl]) => (
              <button
                key={mcId}
                type="button"
                className={`segment-btn ${multiCenter === mcId ? 'is-active' : ''}`}
                onClick={() => setMultiCenter(mcId)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">{strings.vseprTitle}</h1>
          </div>

          {!activeMultiModel && (
            <section className="monograph-section">
              <h2 className="section-heading">
                {locale === 'vi' ? 'Lắp ráp phân tử trực tiếp' : 'Build Molecule Live'}
              </h2>

            <div className="builder-list">
              <div className="builder-row">
                <div className="builder-info">
                  <span className="builder-name">
                    {locale === 'vi' ? 'Liên kết đơn' : 'Single bond'}
                  </span>
                  <span className="builder-glyph">
                    A<span className="glyph-bond-line" aria-hidden="true" />X
                  </span>
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canRemoveSingle}
                    aria-label="Remove single bond"
                    onClick={() => setSingleCount((n) => Math.max(0, n - 1))}
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <span className="step-val">{singleCount}</span>
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canAddBond}
                    aria-label="Add single bond"
                    onClick={() => setSingleCount((n) => n + 1)}
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="builder-row">
                <div className="builder-info">
                  <span className="builder-name">
                    {locale === 'vi' ? 'Liên kết đôi' : 'Double bond'}
                  </span>
                  <span className="builder-glyph">A = X</span>
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canRemoveDouble}
                    aria-label="Remove double bond"
                    onClick={() => setDoubleCount((n) => Math.max(0, n - 1))}
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <span className="step-val">{doubleCount}</span>
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canAddBond}
                    aria-label="Add double bond"
                    onClick={() => setDoubleCount((n) => n + 1)}
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="builder-row">
                <div className="builder-info">
                  <span className="builder-name">
                    {locale === 'vi' ? 'Cặp electron tự do' : 'Lone pair'}
                  </span>
                  <span className="builder-glyph builder-glyph--lone">••</span>
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canRemoveLone}
                    aria-label="Remove lone pair"
                    onClick={() => setLoneCount((n) => Math.max(0, n - 1))}
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <span className="step-val">{loneCount}</span>
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canAddLone}
                    aria-label="Add lone pair"
                    onClick={() => setLoneCount((n) => n + 1)}
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </section>
          )}

          <section className="monograph-section">
            {activeMultiModel ? (
              <>
                <div className="compact-stats">
                  <div className="compact-stat">
                    <span className="compact-stat-key">{strings.hybridization}</span>
                    <span className="compact-stat-val">{activeMultiModel.hybridLabel[locale]}</span>
                  </div>
                  <div className="compact-stat">
                    <span className="compact-stat-key">{strings.bondAngle}</span>
                    <span className="compact-stat-val">{activeMultiModel.angleText}</span>
                  </div>
                  <div className="compact-stat">
                    <span className="compact-stat-key">
                      {locale === 'vi' ? 'Công thức' : 'Formula'}
                    </span>
                    <span className="compact-stat-val">{activeMultiModel.formula}</span>
                  </div>
                </div>
                <div className="cage-callout" role="note" style={{ marginTop: '10px' }}>
                  <div className="cage-callout-head">
                    <strong className="mono-figure">{activeMultiModel.formula}</strong>
                    <span className="provenance-tag">
                      {locale === 'vi' ? 'Lai hoá đa tâm + hệ π' : 'Multi-center hybrids + π'}
                    </span>
                  </div>
                  <p className="body-copy-sm">{activeMultiModel.summary[locale]}</p>
                </div>
                <div style={{ marginTop: '10px' }}>
                  <button
                    type="button"
                    className="segment-btn"
                    onClick={() => setMultiCenter('single')}
                  >
                    {locale === 'vi' ? 'Quay lại lắp ráp VSEPR đơn tâm' : 'Back to single-center VSEPR'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="compact-stats">
                  <div className="compact-stat">
                    <span className="compact-stat-key">{strings.hybridization}</span>
                    <span className="compact-stat-val">{solved.hybrid}</span>
                  </div>
                  <div className="compact-stat">
                    <span className="compact-stat-key">{strings.bondAngle}</span>
                    <span className="compact-stat-val">{solved.angleDeg.toFixed(1)}°</span>
                  </div>
                  <div className="compact-stat">
                    <span className="compact-stat-key">SN</span>
                    <span className="compact-stat-val">{solved.sn}</span>
                  </div>
                </div>

                <div className="telemetry-list" role="table">
                  <div className="telemetry-row" role="row">
                    <span className="telemetry-label">{strings.molecularGeometry}</span>
                    <span className="stage-indicator">{solved.molecularGeo[locale]}</span>
                  </div>
                  <div className="telemetry-row" role="row">
                    <span className="telemetry-label">{strings.electronGeometry}</span>
                    <span className="telemetry-note">{solved.electronGeo[locale]}</span>
                  </div>
                  <div className="telemetry-row" role="row">
                    <span className="telemetry-label">{strings.polarity}</span>
                    <span className="telemetry-note">
                      {solved.polar ? strings.polar : strings.nonpolar}
                    </span>
                  </div>
                </div>

                {effectiveShowHybrids && (
                  <div className="cage-callout" role="note" style={{ marginTop: '10px' }}>
                    <div className="cage-callout-head">
                      <strong className="mono-figure">{hybridSpec.label}</strong>
                      <span className="provenance-tag">
                        {hybridSpec.isDistortedSchematic
                          ? locale === 'vi'
                            ? 'Minh hoạ trục biến dạng'
                            : 'Schematic distorted axes'
                          : locale === 'vi'
                            ? 'Pha hàm sóng (+) / (−)'
                            : 'Wavefunction phase (+) / (−)'}
                      </span>
                    </div>
                    <p className="body-copy-sm">{hybridSpec.note[locale]}</p>
                  </div>
                )}

                {solved.sn >= 5 && (
                  <p className="body-copy-sm" style={{ marginTop: '10px' }}>
                    {hybridSpec.note[locale]}
                  </p>
                )}
              </>
            )}
          </section>
        </aside>
      )}
    </main>
  );
};
