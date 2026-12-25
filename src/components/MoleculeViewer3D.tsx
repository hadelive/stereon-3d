import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ReactionMechanism, Vec3 } from '../chemistry/types';
import { ELEMENT_STYLES } from '../chemistry/elements';

export type CameraPreset = 'default' | 'newman' | 'orbital';

interface MoleculeViewer3DProps {
  reaction: ReactionMechanism;
  t: number;
  showOrbitals: boolean;
  showLabels: boolean;
  showGuides: boolean;
  showVdw: boolean;
  autoRotate: boolean;
  cameraPreset: CameraPreset;
  selectedAtomId: string | null;
  onSelectAtom: (atomId: string | null) => void;
  resetSignal: number;
}

function getCameraPose(reaction: ReactionMechanism, preset: CameraPreset): { pos: Vec3; target: Vec3 } {
  const baseId = reaction.id.startsWith('sn2-walden') ? 'sn2-walden' : reaction.id;
  if (preset === 'newman') {
    if (baseId === 'e2-antiperiplanar') {
      return { pos: [-6.5, 0.08, 0.08], target: [0, 0, 0] };
    }
    if (baseId === 'aldol-zimmerman-traxler') {
      return { pos: [-4.6, -2.1, 4.7], target: [0.45, -0.05, 0.9] };
    }
    if (baseId === 'carbonyl-burgi-dunitz') {
      return { pos: [-2.8, 0.15, -6.2], target: [-0.35, -0.1, -0.6] };
    }
    if (baseId === 'diels-alder-endo') {
      return { pos: [0.1, 8.2, 0.8], target: [0, 0, -0.2] };
    }
    if (baseId === 'pt-square-planar') {
      return { pos: [0.2, 0.15, 8.8], target: [0.1, 0, 0] };
    }
    return { pos: [-7.8, 0.25, 0.35], target: [0, 0, 0] };
  }
  if (preset === 'orbital') {
    if (baseId === 'sn2-walden') return { pos: [0, 0.2, 8.6], target: [0, -0.2, 0] };
    if (baseId === 'e2-antiperiplanar') return { pos: [0, 0.2, 8.8], target: [0, 0.1, 0] };
    if (baseId === 'diels-alder-endo') return { pos: [8.0, 0.3, 0.4], target: [0, 0, -0.2] };
    if (baseId === 'carbonyl-burgi-dunitz') return { pos: [0.1, 0.7, 7.6], target: [-0.15, 0.3, -0.2] };
    if (baseId === 'aldol-zimmerman-traxler') return { pos: [0.2, 1.4, 9.2], target: [0.2, -0.2, 0.1] };
  }
  return { pos: reaction.cameraPosition, target: reaction.cameraTarget };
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

export const MoleculeViewer3D: React.FC<MoleculeViewer3DProps> = ({
  reaction,
  t,
  showOrbitals,
  showLabels,
  showGuides,
  showVdw,
  autoRotate,
  cameraPreset,
  selectedAtomId,
  onSelectAtom,
  resetSignal
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const camGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const moleculeGroupRef = useRef<THREE.Group | null>(null);
  const vdwGroupRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRef = useRef<THREE.Group | null>(null);
  const guideGroupRef = useRef<THREE.Group | null>(null);
  const selectionHaloRef = useRef<THREE.Mesh | null>(null);

  const stateRef = useRef({
    reaction,
    t,
    showOrbitals,
    showLabels,
    showGuides,
    showVdw,
    autoRotate,
    selectedAtomId,
    onSelectAtom
  });
  stateRef.current = {
    reaction,
    t,
    showOrbitals,
    showLabels,
    showGuides,
    showVdw,
    autoRotate,
    selectedAtomId,
    onSelectAtom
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
  } | null>(null);

  // Initialize Three.js daylight studio renderer, soft shadows, controls, and raycasting
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(...stateRef.current.reaction.cameraPosition);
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
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.minDistance = 3.2;
    controls.maxDistance = 16;
    controls.target.set(...stateRef.current.reaction.cameraTarget);
    controls.update();
    controlsRef.current = controls;

    // Warm architectural daylight studio lighting
    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xd8d1c2, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff9ee, 1.65);
    keyLight.position.set(5.5, 11.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 26;
    const d = 6.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.radius = 4.5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0ecff, 0.7);
    fillLight.position.set(-7, 2.5, 5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfef3c7, 0.5);
    rimLight.position.set(-2, 5, -9);
    scene.add(rimLight);

    // Subtle matte studio shadow floor (no dark grid lines!)
    const shadowFloorGeo = new THREE.PlaneGeometry(24, 24);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.13, color: 0x2c2822 });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = -3.1;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    const moleculeGroup = new THREE.Group();
    const vdwGroup = new THREE.Group();
    const orbitalGroup = new THREE.Group();
    const guideGroup = new THREE.Group();
    scene.add(moleculeGroup);
    scene.add(guideGroup);
    scene.add(vdwGroup);
    scene.add(orbitalGroup);

    moleculeGroupRef.current = moleculeGroup;
    vdwGroupRef.current = vdwGroup;
    orbitalGroupRef.current = orbitalGroup;
    guideGroupRef.current = guideGroup;

    const haloGeo = new THREE.TorusGeometry(1, 0.055, 16, 48);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xc84324 });
    const selectionHalo = new THREE.Mesh(haloGeo, haloMat);
    selectionHalo.visible = false;
    scene.add(selectionHalo);
    selectionHaloRef.current = selectionHalo;

    sharedGeoRef.current = {
      sphere: new THREE.SphereGeometry(1, 40, 28),
      vdwSphere: new THREE.SphereGeometry(1, 32, 22),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 22),
      lobe: createOrbitalLobeGeometry(),
      disc: new THREE.CircleGeometry(1, 56),
      ring: new THREE.RingGeometry(0.975, 1.0, 64),
      halo: haloGeo
    };

    // Click-to-inspect atom raycaster (distinguishes click from orbit drag)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      // Cancel scripted camera glide immediately when the user grabs the canvas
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

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      // Smooth Judao-style cinematic camera glide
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
      controls.autoRotateSpeed = 0.9;
      controls.update();

      // Orient selection halo cleanly toward camera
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
          halo.scale.setScalar(ELEMENT_STYLES[atomSpec.element].radius + 0.16);
        } else {
          halo.visible = false;
        }
      }

      renderer.render(scene, camera);

      // Update projected typographic atom tags
      const layer = labelLayerRef.current;
      if (layer && cache) {
        const showL = stateRef.current.showLabels;
        const w = container.clientWidth;
        const h = container.clientHeight;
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
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      resizeObserver.disconnect();
      controls.dispose();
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
      }
    };
  }, []);

  // Rebuild reaction meshes whenever active reaction changes
  useEffect(() => {
    const molGroup = moleculeGroupRef.current;
    const vdwGroup = vdwGroupRef.current;
    const orbGroup = orbitalGroupRef.current;
    const gGroup = guideGroupRef.current;
    const geo = sharedGeoRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!molGroup || !vdwGroup || !orbGroup || !gGroup || !geo) return;

    const clearGroup = (grp: THREE.Group) => {
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        if ((obj as THREE.Mesh).material) {
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      }
    };
    clearGroup(molGroup);
    clearGroup(vdwGroup);
    clearGroup(orbGroup);
    clearGroup(gGroup);

    const atomMeshes = new Map<string, THREE.Mesh>();
    const vdwMeshes = new Map<string, THREE.Mesh>();
    const atomPositions = new Map<string, THREE.Vector3>();
    const labelSpecs: ProjectedLabel[] = [];

    for (const atom of reaction.atoms) {
      const style = ELEMENT_STYLES[atom.element];
      const mat = new THREE.MeshPhysicalMaterial({
        color: style.color,
        roughness: atom.element === 'H' ? 0.34 : 0.28,
        metalness: 0.04,
        clearcoat: 0.42,
        clearcoatRoughness: 0.24
      });

      const mesh = new THREE.Mesh(geo.sphere, mat);
      mesh.scale.setScalar(style.radius);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.atomId = atom.id;
      molGroup.add(mesh);
      atomMeshes.set(atom.id, mesh);
      atomPositions.set(atom.id, new THREE.Vector3());

      // Translucent van der Waals steric shell
      const vdwMat = new THREE.MeshPhysicalMaterial({
        color: style.color,
        roughness: 0.55,
        metalness: 0.0,
        transparent: true,
        opacity: 0.16,
        depthWrite: false
      });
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

    const bondGroups = new Map<
      string,
      {
        cylA1: THREE.Mesh;
        cylB1: THREE.Mesh;
        cylA2: THREE.Mesh;
        cylB2: THREE.Mesh;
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

      const colorA = ELEMENT_STYLES[atomA.element].color;
      const colorB = ELEMENT_STYLES[atomB.element].color;

      const matA1 = new THREE.MeshPhysicalMaterial({
        color: colorA,
        roughness: 0.36,
        metalness: 0.04,
        clearcoat: 0.25
      });
      const matB1 = new THREE.MeshPhysicalMaterial({
        color: colorB,
        roughness: 0.36,
        metalness: 0.04,
        clearcoat: 0.25
      });
      const matA2 = new THREE.MeshPhysicalMaterial({
        color: colorA,
        roughness: 0.36,
        metalness: 0.04,
        clearcoat: 0.25,
        transparent: true,
        opacity: 1
      });
      const matB2 = new THREE.MeshPhysicalMaterial({
        color: colorB,
        roughness: 0.36,
        metalness: 0.04,
        clearcoat: 0.25,
        transparent: true,
        opacity: 1
      });

      const cylA1 = new THREE.Mesh(geo.cylinder, matA1);
      const cylB1 = new THREE.Mesh(geo.cylinder, matB1);
      const cylA2 = new THREE.Mesh(geo.cylinder, matA2);
      const cylB2 = new THREE.Mesh(geo.cylinder, matB2);
      cylA1.castShadow = true;
      cylB1.castShadow = true;
      cylA2.castShadow = true;
      cylB2.castShadow = true;
      molGroup.add(cylA1, cylB1, cylA2, cylB2);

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

      bondGroups.set(bond.id, { cylA1, cylB1, cylA2, cylB2, dashes, dashMat, matA2, matB2 });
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
      for (let d = 0; d < 9; d++) {
        const dm = new THREE.Mesh(geo.cylinder, mat);
        gGroup.add(dm);
        dashes.push(dm);
      }
      trajectoryMeshes.push({ dashes, mat });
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
      labelSpecs
    };

    if (camera && controls) {
      camera.position.set(...reaction.cameraPosition);
      controls.target.set(...reaction.cameraTarget);
      controls.update();
    }
  }, [reaction]);

  useEffect(() => {
    const pose = getCameraPose(reaction, cameraPreset);
    camGoalRef.current = {
      pos: new THREE.Vector3(...pose.pos),
      target: new THREE.Vector3(...pose.target)
    };
  }, [resetSignal, cameraPreset, reaction]);

  // Update positions, bonds, vdW shells, orbitals, guides on `t` or toggle changes
  useEffect(() => {
    const cache = cacheRef.current;
    if (!cache || cache.reactionId !== reaction.id) return;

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
        grp.dashes.forEach((d) => (d.visible = false));
        continue;
      }

      if (isPartial) {
        grp.cylA1.visible = false;
        grp.cylB1.visible = false;
        grp.cylA2.visible = false;
        grp.cylB2.visible = false;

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
          setCylinderTransform(grp.cylA1, posA, mid, 0.09);
          setCylinderTransform(grp.cylB1, mid, posB, 0.09);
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

        // Daylight cobalt (+) vs warm ochre (-)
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
      for (let d = 0; d < n; d++) {
        const f0 = (d + 0.25) / n;
        const f1 = (d + 0.56) / n;
        sA.lerpVectors(pFrom, pTo, f0);
        sB.lerpVectors(pFrom, pTo, f1);
        slot.dashes[d].visible = true;
        setCylinderTransform(slot.dashes[d], sA, sB, 0.02);
      }
    }
  }, [reaction, t, showOrbitals, showGuides, showVdw]);

  const visibleLabels = reaction.atoms.filter((a) => a.label || a.charge);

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
    </div>
  );
};
