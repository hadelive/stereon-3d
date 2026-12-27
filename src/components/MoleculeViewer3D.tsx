import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ReactionMechanism, Vec3 } from '../chemistry/types';
import { getReactionElementStyle } from '../chemistry/elements';
import { angleDeg, distance3 } from '../chemistry/math';

export type CameraPreset = 'default' | 'newman' | 'orbital';

interface MoleculeViewer3DProps {
  reaction: ReactionMechanism;
  t: number;
  showOrbitals: boolean;
  showLabels: boolean;
  showGuides: boolean;
  showRulers: boolean;
  showVdw: boolean;
  autoRotate: boolean;
  cameraPreset: CameraPreset;
  selectedAtomId: string | null;
  onSelectAtom: (atomId: string | null) => void;
  resetSignal: number;
}

function computeTrajectoryBounds(reaction: ReactionMechanism): {
  center: THREE.Vector3;
  radius: number;
  minY: number;
} {
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const sampleTs = [0, 0.25, reaction.energy.tsT, 0.75, 1];

  for (const st of sampleTs) {
    for (const atom of reaction.atoms) {
      const p = atom.pos(st);
      const r = getReactionElementStyle(atom.element).radius;
      min.x = Math.min(min.x, p[0] - r);
      min.y = Math.min(min.y, p[1] - r);
      min.z = Math.min(min.z, p[2] - r);
      max.x = Math.max(max.x, p[0] + r);
      max.y = Math.max(max.y, p[1] + r);
      max.z = Math.max(max.z, p[2] + r);
    }
  }

  if (!Number.isFinite(min.x)) {
    return { center: new THREE.Vector3(), radius: 3.0, minY: -2.0 };
  }

  const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
  const size = new THREE.Vector3().subVectors(max, min);
  const radius = Math.max(2.2, size.length() * 0.5);
  return { center, radius, minY: min.y };
}

function getCameraPose(
  reaction: ReactionMechanism,
  preset: CameraPreset,
  aspect: number
): { pos: Vec3; target: Vec3; maxDist: number } {
  const baseId = reaction.id.startsWith('sn2-walden') ? 'sn2-walden' : reaction.id;
  const bounds = computeTrajectoryBounds(reaction);

  let rawPos: Vec3 = reaction.cameraPosition;
  let rawTarget: Vec3 = reaction.cameraTarget;

  if (preset === 'newman') {
    if (baseId === 'e2-antiperiplanar') {
      rawPos = [-6.8, 0.08, 0.08];
      rawTarget = [0, 0, 0];
    } else if (baseId === 'aldol-zimmerman-traxler') {
      rawPos = [-4.8, -2.1, 4.9];
      rawTarget = [0.45, -0.05, 0.9];
    } else if (baseId === 'carbonyl-burgi-dunitz') {
      rawPos = [-2.9, 0.15, -6.6];
      rawTarget = [-0.35, -0.1, -0.6];
    } else if (baseId === 'diels-alder-endo') {
      rawPos = [0.1, 8.6, 0.8];
      rawTarget = [0, 0, -0.2];
    } else if (baseId === 'pt-square-planar') {
      rawPos = [0.2, 0.15, 9.2];
      rawTarget = [0.1, 0, 0];
    } else {
      rawPos = [-8.2, 0.25, 0.35];
      rawTarget = [0, 0, 0];
    }
  } else if (preset === 'orbital') {
    if (baseId === 'sn2-walden') {
      rawPos = [0, 0.2, 9.0];
      rawTarget = [0, -0.2, 0];
    } else if (baseId === 'e2-antiperiplanar') {
      rawPos = [0, 0.2, 9.2];
      rawTarget = [0, 0.1, 0];
    } else if (baseId === 'diels-alder-endo') {
      rawPos = [8.4, 0.3, 0.4];
      rawTarget = [0, 0, -0.2];
    } else if (baseId === 'carbonyl-burgi-dunitz') {
      rawPos = [0.1, 0.7, 8.0];
      rawTarget = [-0.15, 0.3, -0.2];
    } else if (baseId === 'aldol-zimmerman-traxler') {
      rawPos = [0.2, 1.4, 9.6];
      rawTarget = [0.2, -0.2, 0.1];
    }
  }

  // Fit distance cleanly for narrow viewports so outer atoms never clip
  const fovRad = (38 * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(fovRad / 2) * Math.max(0.55, aspect));
  const limitingHalfFov = Math.min(fovRad / 2, hFov / 2);
  const minFitDist = (bounds.radius * 1.18) / Math.sin(limitingHalfFov);

  const tVec = new THREE.Vector3(...rawTarget);
  const pVec = new THREE.Vector3(...rawPos);
  const offset = new THREE.Vector3().subVectors(pVec, tVec);
  const curDist = offset.length();
  const desiredDist = Math.max(curDist, minFitDist);
  if (curDist > 1e-4 && desiredDist > curDist) {
    offset.normalize().multiplyScalar(desiredDist);
    pVec.copy(tVec).add(offset);
  }

  return {
    pos: [pVec.x, pVec.y, pVec.z],
    target: [tVec.x, tVec.y, tVec.z],
    maxDist: Math.max(22, bounds.radius * 5.2)
  };
}

const UP = new THREE.Vector3(0, 1, 0);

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

/** Builds a whisper-quiet 1.0 Å architectural reference grid on the studio shadow floor */
function createAngstromFloorGrid(halfExtent = 7): THREE.LineSegments {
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
    opacity: 0.34,
    depthWrite: false
  });
  return new THREE.LineSegments(geo, mat);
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
}

interface SpatialMeasureSpec {
  id: string;
  kind: 'distance' | 'angle';
  atomIds: string[];
  accent: 'forming' | 'breaking' | 'angle' | 'neutral';
}

export const MoleculeViewer3D: React.FC<MoleculeViewer3DProps> = ({
  reaction,
  t,
  showOrbitals,
  showLabels,
  showGuides,
  showRulers,
  showVdw,
  autoRotate,
  cameraPreset,
  selectedAtomId,
  onSelectAtom,
  resetSignal
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const measureLayerRef = useRef<HTMLDivElement | null>(null);
  const scaleBarFillRef = useRef<HTMLDivElement | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const camGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const floorGroupRef = useRef<THREE.Group | null>(null);
  const floorGridRef = useRef<THREE.LineSegments | null>(null);
  const moleculeGroupRef = useRef<THREE.Group | null>(null);
  const vdwGroupRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRef = useRef<THREE.Group | null>(null);
  const guideGroupRef = useRef<THREE.Group | null>(null);
  const spatialGroupRef = useRef<THREE.Group | null>(null);
  const selectionHaloRef = useRef<THREE.Mesh | null>(null);
  const floorYRef = useRef<number>(-3.1);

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

  const stateRef = useRef({
    reaction,
    t,
    showOrbitals,
    showLabels,
    showGuides,
    showRulers,
    showVdw,
    autoRotate,
    selectedAtomId,
    onSelectAtom,
    spatialSpecs
  });
  stateRef.current = {
    reaction,
    t,
    showOrbitals,
    showLabels,
    showGuides,
    showRulers,
    showVdw,
    autoRotate,
    selectedAtomId,
    onSelectAtom,
    spatialSpecs
  };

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
    angleArcs: Map<string, { line: THREE.Line; mid3D: THREE.Vector3 }>;
    caliperLines: Map<string, THREE.Line>;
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

  // Initialize Three.js daylight studio renderer, atmospheric depth cueing, calibrated floor, and raycasting
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    // Subtle daylight depth cueing (PyMOL/ChimeraX style) matched to warm archival paper
    scene.fog = new THREE.Fog(0xf1eee7, 10, 26);
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);
    const initialPose = getCameraPose(stateRef.current.reaction, 'default', width / height);
    camera.position.set(...initialPose.pos);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.minDistance = 3.0;
    controls.maxDistance = initialPose.maxDist;
    controls.target.set(...initialPose.target);
    controls.update();
    controlsRef.current = controls;

    // Studio daylight lighting tuned for crisp specular separation and spatial clarity
    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.12);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff9ee, 1.78);
    keyLight.position.set(5.5, 12.0, 6.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 30;
    const d = 7.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.radius = 3.2;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fillLight.position.set(-7.5, 2.8, 5.2);
    scene.add(fillLight);

    // Crisp rim light separates foreground & background spheres cleanly
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.68);
    rimLight.position.set(-2.5, 5.5, -10);
    scene.add(rimLight);

    // Calibrated architectural reference stage: shadow floor + 1.0 Å hairline grid
    const floorGroup = new THREE.Group();
    floorGroup.position.y = -3.1;
    const shadowFloorGeo = new THREE.PlaneGeometry(28, 28);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.16, color: 0x24201b });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    floorGroup.add(shadowFloor);

    const floorGrid = createAngstromFloorGrid(7);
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
    scene.add(moleculeGroup);
    scene.add(guideGroup);
    scene.add(spatialGroup);
    scene.add(vdwGroup);
    scene.add(orbitalGroup);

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
      plumbDot: new THREE.CircleGeometry(0.08, 16)
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      camGoalRef.current = null;
    };

    const onPointerUp = (e: PointerEvent) => {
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

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const tempV = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    const pOrigin = new THREE.Vector3();
    const pOneAng = new THREE.Vector3();
    const midV = new THREE.Vector3();

    const disposeGroup = (grp: THREE.Group | null) => {
      if (!grp) return;
      const seenMats = new Set<THREE.Material>();
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        const geo = (obj as THREE.Mesh).geometry;
        const sg = sharedGeoRef.current;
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

    const animate = () => {
      rafId = requestAnimationFrame(animate);

      const goal = camGoalRef.current;
      if (goal) {
        camera.position.lerp(goal.pos, 0.11);
        controls.target.lerp(goal.target, 0.11);
        if (
          camera.position.distanceTo(goal.pos) < 0.03 &&
          controls.target.distanceTo(goal.target) < 0.03
        ) {
          camera.position.copy(goal.pos);
          controls.target.copy(goal.target);
          camGoalRef.current = null;
        }
      }

      controls.autoRotate = stateRef.current.autoRotate;
      controls.autoRotateSpeed = 0.85;
      controls.update();

      // Dynamic depth-cue fog tuned to live camera distance so front stays razor sharp
      const camDist = camera.position.distanceTo(controls.target);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(3.5, camDist * 0.82);
        scene.fog.far = Math.max(18, camDist * 2.55);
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
          halo.scale.setScalar(getReactionElementStyle(atomSpec.element).radius + 0.16);
        } else {
          halo.visible = false;
        }
      }

      renderer.render(scene, camera);

      const w = container.clientWidth;
      const h = container.clientHeight;

      // Update live calibrated 1.0 Å spatial scale bar from current camera projection!
      const barEl = scaleBarFillRef.current;
      if (barEl && w > 0) {
        rightVec.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
        pOrigin.copy(controls.target).project(camera);
        pOneAng.copy(controls.target).add(rightVec).project(camera);
        const pxPerAngstrom = Math.abs(pOneAng.x - pOrigin.x) * 0.5 * w;
        const clampedPx = Math.max(24, Math.min(180, pxPerAngstrom));
        barEl.style.width = `${clampedPx.toFixed(1)}px`;
      }

      // Update projected typographic atom tags
      const layer = labelLayerRef.current;
      if (layer && cache) {
        const showL = stateRef.current.showLabels;
        const children = layer.children;

        for (let i = 0; i < cache.labelSpecs.length; i++) {
          const el = children[i] as HTMLElement | undefined;
          if (!el) continue;
          const spec = cache.labelSpecs[i];
          const pos3 = cache.atomPositions.get(spec.id);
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
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 24).toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }

      // Update projected in-3D distance & angle measurement badges
      const mLayer = measureLayerRef.current;
      if (mLayer && cache) {
        const showR = stateRef.current.showRulers;
        const specs = stateRef.current.spatialSpecs;
        const children = mLayer.children;
        for (let i = 0; i < specs.length; i++) {
          const el = children[i] as HTMLElement | undefined;
          if (!el) continue;
          const sp = specs[i];
          if (!showR) {
            el.style.opacity = '0';
            continue;
          }
          if (sp.kind === 'distance') {
            const pA = cache.atomPositions.get(sp.atomIds[0]);
            const pB = cache.atomPositions.get(sp.atomIds[1]);
            if (!pA || !pB) {
              el.style.opacity = '0';
              continue;
            }
            midV.lerpVectors(pA, pB, 0.5);
            tempV.copy(midV).project(camera);
            if (tempV.z > 1) {
              el.style.opacity = '0';
              continue;
            }
            const x = (tempV.x * 0.5 + 0.5) * w;
            const y = (-tempV.y * 0.5 + 0.5) * h;
            el.style.opacity = '1';
            el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + 18).toFixed(1)}px, 0) translate(-50%, -50%)`;
          } else {
            const arcEntry = cache.angleArcs.get(sp.id);
            if (!arcEntry) {
              el.style.opacity = '0';
              continue;
            }
            tempV.copy(arcEntry.mid3D).project(camera);
            if (tempV.z > 1) {
              el.style.opacity = '0';
              continue;
            }
            const x = (tempV.x * 0.5 + 0.5) * w;
            const y = (-tempV.y * 0.5 + 0.5) * h;
            el.style.opacity = '1';
            el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 12).toFixed(1)}px, 0) translate(-50%, -50%)`;
          }
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      resizeObserver.disconnect();
      disposeGroup(moleculeGroupRef.current);
      disposeGroup(vdwGroupRef.current);
      disposeGroup(orbitalGroupRef.current);
      disposeGroup(guideGroupRef.current);
      disposeGroup(spatialGroupRef.current);
      controls.dispose();
      renderer.dispose();
      shadowFloorGeo.dispose();
      shadowFloorMat.dispose();
      floorGrid.geometry.dispose();
      (floorGrid.material as THREE.Material).dispose();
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

    const bounds = computeTrajectoryBounds(reaction);
    const floorY = Math.min(-2.15, bounds.minY - 0.95);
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
      const style = getReactionElementStyle(atom.element);
      let mat = atomMatCache.get(style.symbol);
      if (!mat) {
        mat = new THREE.MeshPhysicalMaterial({
          color: style.color,
          roughness: style.symbol === 'H' ? 0.3 : 0.24,
          metalness: 0.05,
          clearcoat: 0.52,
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
          opacity: 0.16,
          depthWrite: false
        });
        vdwMatCache.set(style.symbol, vdwMat);
      }
      const vdwMesh = new THREE.Mesh(geo.vdwSphere, vdwMat);
      vdwMesh.scale.setScalar(style.vdwRadius * 0.72);
      vdwMesh.visible = false;
      vdwGroup.add(vdwMesh);
      vdwMeshes.set(atom.id, vdwMesh);

      if (atom.label || atom.charge) {
        labelSpecs.push({
          id: atom.id,
          text: atom.label ?? atom.element,
          role: atom.role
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

      const colorA = getReactionElementStyle(atomA.element).color;
      const colorB = getReactionElementStyle(atomB.element).color;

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
        opacity: 0.55
      });
      const dashes: THREE.Mesh[] = [];
      for (let dIdx = 0; dIdx < 9; dIdx++) {
        const dm = new THREE.Mesh(geo.cylinder, mat);
        gGroup.add(dm);
        dashes.push(dm);
      }
      trajectoryMeshes.push({ dashes, mat });
    }

    // Spatial depth plumb-lines dropping from key reacting atoms to the calibrated floor plane
    const keyAtomRoles = new Set(['center', 'nucleophile', 'leaving', 'electrophile', 'catalyst']);
    const plumbCandidates = reaction.atoms.filter((a) => a.role && keyAtomRoles.has(a.role)).slice(0, 6);
    const plumbLineMat = new THREE.LineBasicMaterial({
      color: 0x8f8779,
      transparent: true,
      opacity: 0.32,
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

    // In-3D angle arcs and dashed distance calipers for spatialSpecs
    const angleArcs = new Map<string, { line: THREE.Line; mid3D: THREE.Vector3 }>();
    const caliperLines = new Map<string, THREE.Line>();
    for (const sp of spatialSpecs) {
      if (sp.kind === 'angle') {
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
        angleArcs.set(sp.id, { line, mid3D: new THREE.Vector3() });
      } else {
        const cGeo = new THREE.BufferGeometry();
        cGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
        const col =
          sp.accent === 'forming' ? 0x0f766e : sp.accent === 'breaking' ? 0xb91c1c : 0x5f5a52;
        const cMat = new THREE.LineDashedMaterial({
          color: col,
          dashSize: 0.14,
          gapSize: 0.1,
          transparent: true,
          opacity: 0.65
        });
        const line = new THREE.Line(cGeo, cMat);
        sGroup.add(line);
        caliperLines.set(sp.id, line);
      }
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
      caliperLines,
      labelSpecs
    };

    if (camera && controls) {
      const aspect = container ? container.clientWidth / Math.max(1, container.clientHeight) : 1.4;
      const pose = getCameraPose(reaction, 'default', aspect);
      camera.position.set(...pose.pos);
      controls.target.set(...pose.target);
      controls.maxDistance = pose.maxDist;
      controls.update();
    }
  }, [reaction, spatialSpecs]);

  useEffect(() => {
    const container = containerRef.current;
    const aspect = container ? container.clientWidth / Math.max(1, container.clientHeight) : 1.4;
    const pose = getCameraPose(reaction, cameraPreset, aspect);
    camGoalRef.current = {
      pos: new THREE.Vector3(...pose.pos),
      target: new THREE.Vector3(...pose.target)
    };
    if (controlsRef.current) {
      controlsRef.current.maxDistance = pose.maxDist;
    }
  }, [resetSignal, cameraPreset, reaction]);

  // Update positions, bonds (single/double/triple/partial), vdW shells, orbitals, guides, and 3D rulers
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
        vdw.visible = showVdw;
      }
    }

    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const perp = new THREE.Vector3();
    const offset = new THREE.Vector3();
    const sA = new THREE.Vector3();
    const sB = new THREE.Vector3();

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
        } else if (order >= 2.5) {
          // True triple bond: center sigma cylinder + two flanking pi cylinders
          dir.subVectors(posB, posA).normalize();
          const ref = Math.abs(dir.y) < 0.85 ? UP : new THREE.Vector3(1, 0, 0);
          perp.crossVectors(dir, ref).normalize();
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
          dir.subVectors(posB, posA).normalize();
          const ref = Math.abs(dir.y) < 0.85 ? UP : new THREE.Vector3(1, 0, 0);
          perp.crossVectors(dir, ref).normalize();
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

    // Update spatial depth plumb lines to calibrated floor plane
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

    // Update live 3D angle arcs & distance calipers
    const uVec = new THREE.Vector3();
    const vVec = new THREE.Vector3();
    const arcPt = new THREE.Vector3();
    for (const sp of spatialSpecs) {
      if (sp.kind === 'angle') {
        const entry = cache.angleArcs.get(sp.id);
        const p0 = cache.atomPositions.get(sp.atomIds[0]);
        const pV = cache.atomPositions.get(sp.atomIds[1]);
        const p2 = cache.atomPositions.get(sp.atomIds[2]);
        if (!entry) continue;
        entry.line.visible = Boolean(showRulers && p0 && pV && p2);
        if (!showRulers || !p0 || !pV || !p2) continue;

        uVec.subVectors(p0, pV).normalize();
        vVec.subVectors(p2, pV).normalize();
        const dot = Math.max(-1, Math.min(1, uVec.dot(vVec)));
        const arcR = 1.05;
        const attr = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const segs = attr.count - 1;
        const refUp = Math.abs(uVec.y) < 0.85 ? UP : new THREE.Vector3(0, 0, 1);

        for (let s = 0; s <= segs; s++) {
          const frac = s / segs;
          if (dot < -0.995) {
            const ang = frac * Math.PI;
            perp.crossVectors(uVec, refUp).normalize();
            // Place 180° arc slightly upward (+y) for crisp legibility
            if (perp.y < 0) perp.negate();
            arcPt
              .copy(uVec)
              .multiplyScalar(Math.cos(ang))
              .addScaledVector(perp, Math.sin(ang))
              .multiplyScalar(arcR)
              .add(pV);
          } else {
            arcPt.copy(uVec).lerp(vVec, frac).normalize().multiplyScalar(arcR).add(pV);
          }
          attr.setXYZ(s, arcPt.x, arcPt.y, arcPt.z);
          if (s === Math.floor(segs / 2)) {
            entry.mid3D.copy(arcPt);
          }
        }
        attr.needsUpdate = true;
      } else {
        const line = cache.caliperLines.get(sp.id);
        const pA = cache.atomPositions.get(sp.atomIds[0]);
        const pB = cache.atomPositions.get(sp.atomIds[1]);
        if (!line) continue;
        // Show subtle caliper line when atoms are separated beyond covalent bond (e.g. approaching/leaving)
        const dist = pA && pB ? pA.distanceTo(pB) : 0;
        const showLine = Boolean(showRulers && pA && pB && dist > 1.7);
        line.visible = showLine;
        if (!showLine || !pA || !pB) continue;
        const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        attr.setXYZ(0, pA.x, pA.y, pA.z);
        attr.setXYZ(1, pB.x, pB.y, pB.z);
        attr.needsUpdate = true;
        line.computeLineDistances();
      }
    }
  }, [reaction, t, showOrbitals, showGuides, showRulers, showVdw, spatialSpecs]);

  const visibleLabels = reaction.atoms.filter((a) => a.label || a.charge);

  // Live numeric strings for 3D floating distance/angle badges
  const spatialBadgeText = useMemo(() => {
    const posMap = new Map<string, Vec3>();
    for (const a of reaction.atoms) posMap.set(a.id, a.pos(t));
    return spatialSpecs.map((sp) => {
      if (sp.kind === 'distance') {
        const a = posMap.get(sp.atomIds[0]);
        const b = posMap.get(sp.atomIds[1]);
        const val = a && b ? `${distance3(a, b).toFixed(2)} Å` : '';
        return { ...sp, text: val };
      }
      const a = posMap.get(sp.atomIds[0]);
      const b = posMap.get(sp.atomIds[1]);
      const c = posMap.get(sp.atomIds[2]);
      const val = a && b && c ? `${angleDeg(a, b, c).toFixed(1)}°` : '';
      return { ...sp, text: val };
    });
  }, [reaction, t, spatialSpecs]);

  return (
    <div className="viewport-canvas-wrap" ref={containerRef}>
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

      {/* Direct in-3D distance (Å) and angle (°) callouts */}
      <div className="viewport-labels" ref={measureLayerRef} aria-hidden="true">
        {spatialBadgeText.map((item) => (
          <div
            key={`${reaction.id}-m-${item.id}`}
            className={`spatial-tag spatial-tag--${item.accent}`}
          >
            {item.text}
          </div>
        ))}
      </div>

      {/* Live calibrated 1.0 Å spatial scale bar */}
      {showRulers && (
        <div className="scale-bar" aria-hidden="true">
          <div className="scale-bar-track" ref={scaleBarFillRef}>
            <span className="scale-bar-tick scale-bar-tick--l" />
            <span className="scale-bar-tick scale-bar-tick--r" />
          </div>
          <span className="scale-bar-label">1.0 Å</span>
        </div>
      )}
    </div>
  );
};
