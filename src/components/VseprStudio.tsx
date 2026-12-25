import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ArrowUpRight, Compass, Minus, Orbit, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { Locale, UiStrings } from '../i18n';
import { Vec3 } from '../chemistry/types';

interface VseprSolved {
  sn: number;
  formula: string;
  hybrid: string;
  electronGeo: Record<Locale, string>;
  molecularGeo: Record<Locale, string>;
  angleDeg: number;
  angleText: string;
  polar: boolean;
  bondDirs: Vec3[];
  loneDirs: Vec3[];
  dipoleDir?: Vec3;
}

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

/**
 * Computes physically accurate VSEPR bond/lone-pair directions and angle compression
 * for any valid combination of bonding domains X and lone pairs E (SN = X + E in [2..6]).
 */
function solveVsepr(x: number, e: number): VseprSolved {
  const sn = x + e;
  const formula = `AX${x > 1 ? x : ''}${e > 0 ? (e > 1 ? `E${e}` : 'E') : ''}`;

  if (sn <= 2) {
    return {
      sn: 2,
      formula: x === 1 ? 'AXE' : 'AX₂',
      hybrid: 'sp',
      electronGeo: { vi: 'Đường thẳng', en: 'Linear' },
      molecularGeo: { vi: 'Đường thẳng', en: 'Linear' },
      angleDeg: 180,
      angleText: '180.0°',
      polar: e > 0,
      bondDirs: x >= 2 ? [[-1, 0, 0], [1, 0, 0]] : [[-1, 0, 0]],
      loneDirs: e >= 1 ? [[1, 0, 0]] : [],
      dipoleDir: e >= 1 ? [1, 0, 0] : undefined
    };
  }

  if (sn === 3) {
    if (e === 0) {
      return {
        sn: 3,
        formula,
        hybrid: 'sp²',
        electronGeo: { vi: 'Tam giác phẳng', en: 'Trigonal planar' },
        molecularGeo: { vi: 'Tam giác phẳng', en: 'Trigonal planar' },
        angleDeg: 120,
        angleText: '120.0°',
        polar: false,
        bondDirs: [
          [0, 1, 0],
          [Math.sin(degToRad(120)), Math.cos(degToRad(120)), 0],
          [-Math.sin(degToRad(120)), Math.cos(degToRad(120)), 0]
        ],
        loneDirs: []
      };
    }
    return {
      sn: 3,
      formula,
      hybrid: 'sp²',
      electronGeo: { vi: 'Tam giác phẳng', en: 'Trigonal planar' },
      molecularGeo: { vi: 'Góc (Chữ V)', en: 'Bent' },
      angleDeg: 118,
      angleText: '118.0°',
      polar: true,
      bondDirs: [
        norm([Math.sin(degToRad(59)), -Math.cos(degToRad(59)), 0]),
        norm([-Math.sin(degToRad(59)), -Math.cos(degToRad(59)), 0])
      ].slice(0, x),
      loneDirs: e === 1 ? [[0, 1, 0]] : [[0, 1, 0], norm([Math.sin(degToRad(59)), -Math.cos(degToRad(59)), 0])],
      dipoleDir: [0, 1, 0]
    };
  }

  if (sn === 4) {
    if (e === 0) {
      return {
        sn: 4,
        formula,
        hybrid: 'sp³',
        electronGeo: { vi: 'Tứ diện đều', en: 'Tetrahedral' },
        molecularGeo: { vi: 'Tứ diện đều', en: 'Tetrahedral' },
        angleDeg: 109.5,
        angleText: '109.5°',
        polar: false,
        bondDirs: [
          [0, 1, 0],
          norm([0, -0.333, 0.943]),
          norm([0.8165, -0.333, -0.4714]),
          norm([-0.8165, -0.333, -0.4714])
        ],
        loneDirs: []
      };
    }
    if (e === 1) {
      return {
        sn: 4,
        formula,
        hybrid: 'sp³',
        electronGeo: { vi: 'Tứ diện', en: 'Tetrahedral' },
        molecularGeo: { vi: 'Tháp tam giác', en: 'Trigonal pyramidal' },
        angleDeg: 107.0,
        angleText: '107.0°',
        polar: true,
        bondDirs: [
          norm([0, -0.39, 0.92]),
          norm([0.797, -0.39, -0.46]),
          norm([-0.797, -0.39, -0.46])
        ],
        loneDirs: [[0, 1, 0]],
        dipoleDir: [0, 1, 0]
      };
    }
    return {
      sn: 4,
      formula,
      hybrid: 'sp³',
      electronGeo: { vi: 'Tứ diện', en: 'Tetrahedral' },
      molecularGeo: { vi: 'Góc (Chữ V)', en: 'Bent' },
      angleDeg: 104.5,
      angleText: '104.5°',
      polar: true,
      bondDirs: [
        norm([Math.sin(degToRad(52.25)), -Math.cos(degToRad(52.25)), 0]),
        norm([-Math.sin(degToRad(52.25)), -Math.cos(degToRad(52.25)), 0])
      ].slice(0, x),
      loneDirs:
        e === 2
          ? [norm([0, 0.56, 0.83]), norm([0, 0.56, -0.83])]
          : [norm([0, 0.56, 0.83]), norm([0, 0.56, -0.83]), norm([Math.sin(degToRad(52.25)), -Math.cos(degToRad(52.25)), 0])],
      dipoleDir: [0, 1, 0]
    };
  }

  if (sn === 5) {
    if (e === 0) {
      return {
        sn: 5,
        formula,
        hybrid: 'sp³d',
        electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        molecularGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        angleDeg: 90,
        angleText: '90° / 120°',
        polar: false,
        bondDirs: [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-0.5, 0, 0.866], [-0.5, 0, -0.866]],
        loneDirs: []
      };
    }
    if (e === 1) {
      return {
        sn: 5,
        formula,
        hybrid: 'sp³d',
        electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        molecularGeo: { vi: 'Bập bênh (Seesaw)', en: 'Seesaw' },
        angleDeg: 101.6,
        angleText: '101.6° / 173°',
        polar: true,
        bondDirs: [
          norm([-0.08, 0.996, 0]),
          norm([-0.08, -0.996, 0]),
          norm([-0.63, 0, 0.776]),
          norm([-0.63, 0, -0.776])
        ],
        loneDirs: [[1, 0, 0]],
        dipoleDir: [-1, 0, 0]
      };
    }
    if (e === 2) {
      return {
        sn: 5,
        formula,
        hybrid: 'sp³d',
        electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        molecularGeo: { vi: 'Chữ T', en: 'T-shaped' },
        angleDeg: 87.5,
        angleText: '87.5°',
        polar: true,
        bondDirs: [norm([0.04, 0.999, 0]), norm([0.04, -0.999, 0]), [1, 0, 0]],
        loneDirs: [norm([-0.5, 0, 0.866]), norm([-0.5, 0, -0.866])],
        dipoleDir: [1, 0, 0]
      };
    }
    return {
      sn: 5,
      formula,
      hybrid: 'sp³d',
      electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
      molecularGeo: { vi: 'Đường thẳng', en: 'Linear' },
      angleDeg: 180,
      angleText: '180.0°',
      polar: false,
      bondDirs: [[0, 1, 0], [0, -1, 0]],
      loneDirs: [[1, 0, 0], norm([-0.5, 0, 0.866]), norm([-0.5, 0, -0.866])]
    };
  }

  // SN = 6
  if (e === 0) {
    return {
      sn: 6,
      formula,
      hybrid: 'sp³d²',
      electronGeo: { vi: 'Bát diện đều', en: 'Octahedral' },
      molecularGeo: { vi: 'Bát diện đều', en: 'Octahedral' },
      angleDeg: 90,
      angleText: '90.0°',
      polar: false,
      bondDirs: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
      loneDirs: []
    };
  }
  if (e === 1) {
    return {
      sn: 6,
      formula,
      hybrid: 'sp³d²',
      electronGeo: { vi: 'Bát diện', en: 'Octahedral' },
      molecularGeo: { vi: 'Tháp vuông', en: 'Square pyramidal' },
      angleDeg: 84.8,
      angleText: '84.8°',
      polar: true,
      bondDirs: [
        [0, -1, 0],
        norm([0.996, -0.09, 0]),
        norm([-0.996, -0.09, 0]),
        norm([0, -0.09, 0.996]),
        norm([0, -0.09, -0.996])
      ],
      loneDirs: [[0, 1, 0]],
      dipoleDir: [0, 1, 0]
    };
  }
  return {
    sn: 6,
    formula,
    hybrid: 'sp³d²',
    electronGeo: { vi: 'Bát diện', en: 'Octahedral' },
    molecularGeo: { vi: 'Vuông phẳng', en: 'Square planar' },
    angleDeg: 90,
    angleText: '90.0°',
    polar: false,
    bondDirs: [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]],
    loneDirs: [[0, 1, 0], [0, -1, 0]]
  };
}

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

interface VseprStudioProps {
  locale: Locale;
  strings: UiStrings;
  presentMode: boolean;
  overlay?: React.ReactNode;
}

export const VseprStudio: React.FC<VseprStudioProps> = ({
  locale,
  strings,
  presentMode,
  overlay
}) => {
  // Interactive PhET-style domain counts
  const [singleCount, setSingleCount] = useState<number>(3);
  const [doubleCount, setDoubleCount] = useState<number>(0);
  const [loneCount, setLoneCount] = useState<number>(1);
  const [showLonePairs, setShowLonePairs] = useState<boolean>(true);
  const [showAngles, setShowAngles] = useState<boolean>(true);
  const [showDipole, setShowDipole] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [resetSignal, setResetSignal] = useState<number>(0);

  const totalBonds = singleCount + doubleCount;
  const totalDomains = totalBonds + loneCount;
  const solved = useMemo(() => solveVsepr(totalBonds, loneCount), [totalBonds, loneCount]);

  // Order of each bond (first `doubleCount` are double bonds = 2, rest single = 1)
  const bondOrders = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < doubleCount; i++) arr.push(2);
    for (let i = 0; i < singleCount; i++) arr.push(1);
    return arr;
  }, [singleCount, doubleCount]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const angleTagRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  // Live animated pools for smooth PhET-style spring transitions!
  const targetRef = useRef({
    bondDirs: solved.bondDirs.map((d) => new THREE.Vector3(...d).normalize()),
    bondOrders,
    loneDirs: solved.loneDirs.map((d) => new THREE.Vector3(...d).normalize()),
    dipoleDir: solved.dipoleDir ? new THREE.Vector3(...solved.dipoleDir).normalize() : null,
    polar: solved.polar,
    showLonePairs,
    showAngles,
    showDipole
  });
  targetRef.current = {
    bondDirs: solved.bondDirs.map((d) => new THREE.Vector3(...d).normalize()),
    bondOrders,
    loneDirs: solved.loneDirs.map((d) => new THREE.Vector3(...d).normalize()),
    dipoleDir: solved.dipoleDir ? new THREE.Vector3(...solved.dipoleDir).normalize() : null,
    polar: solved.polar,
    showLonePairs,
    showAngles,
    showDipole
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(2.8, 2.2, 6.2);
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
    controls.minDistance = 3.5;
    controls.maxDistance = 13;
    controls.update();
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd8d1c2, 1.15));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.65);
    key.position.set(5, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 4;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xe0ecff, 0.65);
    fill.position.set(-6, 2, 4);
    scene.add(fill);

    const floorGeo = new THREE.PlaneGeometry(20, 20);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.13, color: 0x2c2822 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.6;
    floor.receiveShadow = true;
    scene.add(floor);

    // Central atom
    const centerGeo = new THREE.SphereGeometry(0.46, 36, 24);
    const centerMat = new THREE.MeshPhysicalMaterial({
      color: 0x2c2d31,
      roughness: 0.25,
      clearcoat: 0.45
    });
    const centerMesh = new THREE.Mesh(centerGeo, centerMat);
    centerMesh.castShadow = true;
    scene.add(centerMesh);

    // Pre-allocated pool of 6 ligand bonds (single or double) for silky-smooth spring interpolation
    const ligGeo = new THREE.SphereGeometry(0.35, 32, 22);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 18);
    const ligMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a7f46,
      roughness: 0.28,
      clearcoat: 0.42
    });
    const dblLigMat = new THREE.MeshPhysicalMaterial({
      color: 0xcf3726,
      roughness: 0.28,
      clearcoat: 0.42
    });
    const stickMat = new THREE.MeshPhysicalMaterial({ color: 0x52525b, roughness: 0.35 });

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

    // Pre-allocated pool of 3 lone-pair lobes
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

    // Live 3D Bond Angle Arc (PhET signature visual!)
    const arcSegments = 28;
    const arcPositions = new Float32Array((arcSegments + 1) * 3);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
    const arcMat = new THREE.LineBasicMaterial({ color: 0xc84324 });
    const arcLine = new THREE.Line(arcGeo, arcMat);
    scene.add(arcLine);

    // Net Dipole Arrow
    const dipoleArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -0.7, 0),
      2.9,
      0xc84324,
      0.38,
      0.24
    );
    scene.add(dipoleArrow);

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

    const up = new THREE.Vector3(0, 1, 0);
    const perp = new THREE.Vector3();
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const midProj = new THREE.Vector3();
    const bondLen = 1.65;

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const tgt = targetRef.current;

      // 1. Spring-glide bond slots toward target VSEPR directions
      for (let i = 0; i < bondSlots.length; i++) {
        const slot = bondSlots[i];
        const want = tgt.bondDirs[i];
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
        } else {
          slot.curDir.lerp(want, 0.14).normalize();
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

      // 2. Spring-glide lone-pair slots
      for (let i = 0; i < loneSlots.length; i++) {
        const slot = loneSlots[i];
        const want = tgt.loneDirs[i];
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
        } else {
          slot.curDir.lerp(want, 0.14).normalize();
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

      // 3. Live 3D Bond Angle Arc between bond 0 and bond 1
      const showArc = tgt.showAngles && tgt.bondDirs.length >= 2;
      arcLine.visible = showArc;
      const angleEl = angleTagRef.current;
      if (showArc) {
        tmpA.copy(bondSlots[0].curDir);
        tmpB.copy(bondSlots[1].curDir);
        const arcR = 0.92;
        const posAttr = arcGeo.getAttribute('position') as THREE.BufferAttribute;

        // Handle 180° collinear edge case smoothly
        const dot = Math.max(-1, Math.min(1, tmpA.dot(tmpB)));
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

        // Place HTML angle label at arc midpoint
        if (angleEl) {
          const midIdx = Math.floor(arcSegments / 2);
          midProj
            .set(posAttr.getX(midIdx), posAttr.getY(midIdx), posAttr.getZ(midIdx))
            .multiplyScalar(1.24)
            .project(camera);
          const x = (midProj.x * 0.5 + 0.5) * container.clientWidth;
          const y = (-midProj.y * 0.5 + 0.5) * container.clientHeight;
          angleEl.style.opacity = midProj.z <= 1 ? '1' : '0';
          angleEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      } else if (angleEl) {
        angleEl.style.opacity = '0';
      }

      // 4. Net dipole arrow
      const showDip = Boolean(tgt.showDipole && tgt.polar && tgt.dipoleDir);
      dipoleArrow.visible = showDip;
      if (showDip && tgt.dipoleDir) {
        dipoleArrow.setDirection(tgt.dipoleDir);
        dipoleArrow.position.copy(tgt.dipoleDir).multiplyScalar(-0.75);
      }

      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 0.85;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      floorGeo.dispose();
      floorMat.dispose();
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
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    if (resetSignal === 0) return;
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(2.8, 2.2, 6.2);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [resetSignal]);

  const canAddDomain = totalDomains < 6;
  const canRemoveBond = totalBonds > 1 && totalDomains > 2;

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section className="studio-stage" aria-label={strings.vseprTitle}>
        <div className="viewport-canvas-region">
          <div className="viewport-canvas-wrap" ref={containerRef} />

          <div className="stage-float-tl">
            <div className="float-formula-head">
              <span className="stage-category">{solved.formula}</span>
              <span className="float-equation">
                {solved.molecularGeo[locale]} · {solved.hybrid} · {solved.angleText}
              </span>
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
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
              {solved.angleText}
            </div>
          </div>
          {overlay}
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
                p.single === singleCount && p.double === doubleCount && p.lone === loneCount;
              return (
                <button
                  key={p.name}
                  type="button"
                  className={`segment-btn ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    setSingleCount(p.single);
                    setDoubleCount(p.double);
                    setLoneCount(p.lone);
                  }}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail monograph-rail--lean">
          <div className="monograph-header">
            <h1 className="monograph-title">{strings.vseprTitle}</h1>
          </div>

          {/* PhET-inspired tactile live builder */}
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
                  <span className="builder-glyph">A — X</span>
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    className="step-btn"
                    disabled={singleCount === 0 || !canRemoveBond}
                    aria-label="Remove single bond"
                    onClick={() => setSingleCount((n) => Math.max(0, n - 1))}
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <span className="step-val">{singleCount}</span>
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canAddDomain}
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
                    disabled={doubleCount === 0 || !canRemoveBond}
                    aria-label="Remove double bond"
                    onClick={() => setDoubleCount((n) => Math.max(0, n - 1))}
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <span className="step-val">{doubleCount}</span>
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canAddDomain}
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
                    disabled={loneCount === 0 || totalDomains <= 2}
                    aria-label="Remove lone pair"
                    onClick={() => setLoneCount((n) => Math.max(0, n - 1))}
                  >
                    <Minus size={14} aria-hidden="true" />
                  </button>
                  <span className="step-val">{loneCount}</span>
                  <button
                    type="button"
                    className="step-btn"
                    disabled={!canAddDomain || loneCount >= 3 || (totalDomains === 5 && loneCount >= 2)}
                    aria-label="Add lone pair"
                    onClick={() => setLoneCount((n) => n + 1)}
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Compact 3-stat readout + clean geometry summary */}
          <section className="monograph-section">
            <div className="compact-stats">
              <div className="compact-stat">
                <span className="compact-stat-key">{strings.hybridization}</span>
                <span className="compact-stat-val">{solved.hybrid}</span>
              </div>
              <div className="compact-stat">
                <span className="compact-stat-key">{strings.bondAngle}</span>
                <span className="compact-stat-val">{solved.angleText}</span>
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
          </section>
        </aside>
      )}
    </main>
  );
};
