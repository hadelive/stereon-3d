import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Grid2x2, RefreshCw, RotateCcw } from 'lucide-react';
import { Locale, UiStrings } from '../i18n';

type CrystalId = 'nacl' | 'cscl' | 'diamond' | 'fcc';

interface CrystalAtom {
  pos: [number, number, number]; // Fractional coordinates in [0, 1]
  color: number;
  radius: number;
  species: string;
}

interface CrystalDef {
  id: CrystalId;
  formula: Record<Locale, string>;
  cn: Record<Locale, string>;
  zCount: string;
  nearestNeighborExpr: string;
  sharingBreakdown: Record<Locale, Array<{ label: string; calc: string; total: string }>>;
  note: Record<Locale, string>;
  buildUnitCell: () => { atoms: CrystalAtom[]; bonds: Array<[number, number]> };
}

function buildNaCl(): { atoms: CrystalAtom[]; bonds: Array<[number, number]> } {
  const atoms: CrystalAtom[] = [];
  const bonds: Array<[number, number]> = [];
  for (let x = 0; x <= 2; x++) {
    for (let y = 0; y <= 2; y++) {
      for (let z = 0; z <= 2; z++) {
        const isCl = (x + y + z) % 2 === 0;
        atoms.push({
          pos: [x / 2, y / 2, z / 2],
          color: isCl ? 0x1a7f46 : 0x7b3fb8,
          radius: isCl ? 0.36 : 0.24,
          species: isCl ? 'Cl⁻' : 'Na⁺'
        });
      }
    }
  }
  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      const d = Math.hypot(
        atoms[i].pos[0] - atoms[j].pos[0],
        atoms[i].pos[1] - atoms[j].pos[1],
        atoms[i].pos[2] - atoms[j].pos[2]
      );
      if (Math.abs(d - 0.5) < 0.02) bonds.push([i, j]);
    }
  }
  return { atoms, bonds };
}

function buildCsCl(): { atoms: CrystalAtom[]; bonds: Array<[number, number]> } {
  const atoms: CrystalAtom[] = [];
  const bonds: Array<[number, number]> = [];
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      for (const z of [0, 1]) {
        atoms.push({ pos: [x, y, z], color: 0x1a7f46, radius: 0.38, species: 'Cl⁻' });
      }
    }
  }
  const centerIdx = atoms.length;
  atoms.push({ pos: [0.5, 0.5, 0.5], color: 0xc84324, radius: 0.35, species: 'Cs⁺' });
  for (let i = 0; i < centerIdx; i++) bonds.push([i, centerIdx]);
  return { atoms, bonds };
}

function buildDiamond(): { atoms: CrystalAtom[]; bonds: Array<[number, number]> } {
  const atoms: CrystalAtom[] = [];
  const bonds: Array<[number, number]> = [];
  const fccSites: Array<[number, number, number]> = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1],
    [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1],
    [0.5, 0.5, 0], [0.5, 0.5, 1], [0.5, 0, 0.5], [0.5, 1, 0.5], [0, 0.5, 0.5], [1, 0.5, 0.5]
  ];
  for (const p of fccSites) {
    atoms.push({ pos: p, color: 0x2c2d31, radius: 0.28, species: 'C (FCC)' });
  }
  const tetraSites: Array<[number, number, number]> = [
    [0.25, 0.25, 0.25],
    [0.75, 0.75, 0.25],
    [0.75, 0.25, 0.75],
    [0.25, 0.75, 0.75]
  ];
  for (const p of tetraSites) {
    atoms.push({ pos: p, color: 0xc84324, radius: 0.28, species: 'C (tứ diện)' });
  }
  const bondDist = Math.sqrt(3) / 4;
  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      const d = Math.hypot(
        atoms[i].pos[0] - atoms[j].pos[0],
        atoms[i].pos[1] - atoms[j].pos[1],
        atoms[i].pos[2] - atoms[j].pos[2]
      );
      if (Math.abs(d - bondDist) < 0.03) bonds.push([i, j]);
    }
  }
  return { atoms, bonds };
}

function buildFccMetal(): { atoms: CrystalAtom[]; bonds: Array<[number, number]> } {
  const atoms: CrystalAtom[] = [];
  const bonds: Array<[number, number]> = [];
  const sites: Array<[number, number, number]> = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1],
    [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1],
    [0.5, 0.5, 0], [0.5, 0.5, 1], [0.5, 0, 0.5], [0.5, 1, 0.5], [0, 0.5, 0.5], [1, 0.5, 0.5]
  ];
  for (const p of sites) {
    atoms.push({ pos: p, color: 0xb85c2b, radius: 0.42, species: 'Cu' });
  }
  return { atoms, bonds };
}

/** Global (111) close-packed layer color invariant across periodic supercell translations */
export function fccLayerColor(fx: number, fy: number, fz: number): number {
  const sum = Math.round((fx + fy + fz) * 2);
  const layer = ((sum % 3) + 3) % 3;
  return layer === 0 ? 0xb45309 : layer === 1 ? 0xd97706 : 0x7c2d12;
}

const CRYSTALS: CrystalDef[] = [
  {
    id: 'nacl',
    formula: { vi: 'NaCl', en: 'NaCl' },
    cn: { vi: '6 : 6', en: '6 : 6' },
    zCount: '4 NaCl',
    nearestNeighborExpr: 'a / 2',
    sharingBreakdown: {
      vi: [
        { label: 'Cl⁻ ở 8 đỉnh + 6 tâm mặt', calc: '8×1/8 + 6×1/2', total: '4 Cl⁻' },
        { label: 'Na⁺ ở 12 tâm cạnh + 1 tâm khối', calc: '12×1/4 + 1×1', total: '4 Na⁺' }
      ],
      en: [
        { label: 'Cl⁻ (8 corners + 6 faces)', calc: '8×1/8 + 6×1/2', total: '4 Cl⁻' },
        { label: 'Na⁺ (12 edges + 1 body center)', calc: '12×1/4 + 1×1', total: '4 Na⁺' }
      ]
    },
    note: {
      vi: 'Hai mạng lập phương tâm diện của Na⁺ và Cl⁻ lồng xen kẽ nhau. Mỗi ion nằm ở tâm bát diện của 6 ion trái dấu xung quanh.',
      en: 'Interpenetrating FCC lattices of Na⁺ and Cl⁻; every ion sits in an octahedral coordination site (CN = 6).'
    },
    buildUnitCell: buildNaCl
  },
  {
    id: 'cscl',
    formula: { vi: 'CsCl', en: 'CsCl' },
    cn: { vi: '8 : 8', en: '8 : 8' },
    zCount: '1 CsCl',
    nearestNeighborExpr: '√3a / 2',
    sharingBreakdown: {
      vi: [
        { label: 'Cl⁻ ở 8 đỉnh hình lập phương', calc: '8 × 1/8', total: '1 Cl⁻' },
        { label: 'Cs⁺ ở đúng 1 tâm khối', calc: '1 × 1', total: '1 Cs⁺' }
      ],
      en: [
        { label: 'Cl⁻ (8 cube corners)', calc: '8 × 1/8', total: '1 Cl⁻' },
        { label: 'Cs⁺ (1 body center)', calc: '1 × 1', total: '1 Cs⁺' }
      ]
    },
    note: {
      vi: 'Vì bán kính Cs⁺ lớn, 8 ion Cl⁻ bao quanh tạo phối trí lập phương 8:8 (mạng Bravais lập phương đơn giản với cơ sở 2 ion, không phải BCC kim loại).',
      en: 'Large Cs⁺ radius permits 8-fold cubic coordination (a primitive cubic Bravais lattice with a 2-ion basis, not a BCC metal).'
    },
    buildUnitCell: buildCsCl
  },
  {
    id: 'diamond',
    formula: { vi: 'C (Kim cương)', en: 'C (Diamond)' },
    cn: { vi: '4 (tứ diện sp³)', en: '4 (sp³ tetrahedral)' },
    zCount: '8 C',
    nearestNeighborExpr: '√3a / 4',
    sharingBreakdown: {
      vi: [
        { label: 'C khung FCC (8 đỉnh + 6 mặt)', calc: '8×1/8 + 6×1/2', total: '4 C' },
        { label: 'C trong 4 hốc tứ diện (màu đỏ cam)', calc: '4 × 1', total: '4 C' }
      ],
      en: [
        { label: 'FCC carbon frame (8 corners + 6 faces)', calc: '8×1/8 + 6×1/2', total: '4 C' },
        { label: '4 interior tetrahedral carbons (vermilion)', calc: '4 × 1', total: '4 C' }
      ]
    },
    note: {
      vi: '4 nguyên tử C bên trong chiếm đúng một nửa số hốc tứ diện, mỗi C liên kết cộng hoá trị sp³ (109.5°) với 4 C lân cận tạo mạng không gian siêu cứng.',
      en: 'Four interior carbons occupy half of the tetrahedral voids, forming an infinite sp³ covalent tetrahedral network.'
    },
    buildUnitCell: buildDiamond
  },
  {
    id: 'fcc',
    formula: { vi: 'Cu (FCC)', en: 'Cu (FCC)' },
    cn: { vi: '12 (ABCABC)', en: '12 (ABCABC)' },
    zCount: '4 Cu',
    nearestNeighborExpr: 'a / √2',
    sharingBreakdown: {
      vi: [
        { label: '8 nguyên tử ở đỉnh', calc: '8 × 1/8', total: '1 Cu' },
        { label: '6 nguyên tử ở tâm mặt', calc: '6 × 1/2', total: '3 Cu' }
      ],
      en: [
        { label: '8 corner atoms', calc: '8 × 1/8', total: '1 Cu' },
        { label: '6 face-centered atoms', calc: '6 × 1/2', total: '3 Cu' }
      ]
    },
    note: {
      vi: 'Xếp chặt lập phương tâm diện đạt độ đặc khít cực đại 74% theo thứ tự lớp ABCABC dọc đường chéo chính (111) đồng nhất xuyên suốt mạng tinh thể.',
      en: 'Face-centered cubic closest packing achieves the maximum 74% packing efficiency (consistent global ABCABC (111) stacking, CN = 12).'
    },
    buildUnitCell: buildFccMetal
  }
];

function createCrystalFloorGrid(halfExtent = 6): THREE.LineSegments {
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

interface CrystalStudioProps {
  locale: Locale;
  strings: UiStrings;
  presentMode: boolean;
  drawingActive?: boolean;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

export const CrystalStudio: React.FC<CrystalStudioProps> = ({
  locale,
  strings,
  presentMode,
  drawingActive = false,
  onViewportChange,
  overlay
}) => {
  const [crystalId, setCrystalId] = useState<CrystalId>('nacl');
  const [explode, setExplode] = useState<number>(0);
  const [slice, setSlice] = useState<number>(1);
  const [supercell, setSupercell] = useState<boolean>(false);
  const [showBox, setShowBox] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [resetSignal, setResetSignal] = useState<number>(0);

  const crystal = CRYSTALS.find((c) => c.id === crystalId) ?? CRYSTALS[0];
  const unitData = useMemo(() => crystal.buildUnitCell(), [crystal]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const floorGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sharedGeoRef = useRef<{
    sphere: THREE.SphereGeometry;
    cylinder: THREE.CylinderGeometry;
  } | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const drawingActiveRef = useRef(drawingActive);
  drawingActiveRef.current = drawingActive;
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 10, 28);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(6.4, 5.0, 7.6);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4;
    controls.maxDistance = 20;
    controls.update();
    controlsRef.current = controls;
    const onControlsStart = () => onViewportChangeRef.current?.();
    controls.addEventListener('start', onControlsStart);

    scene.add(new THREE.HemisphereLight(0xfffdf8, 0xd4cdc0, 1.12));
    const key = new THREE.DirectionalLight(0xfff9ee, 1.75);
    key.position.set(6, 11, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 3.2;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.7);
    fill.position.set(-7, 2, 4);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.62);
    rim.position.set(-3, 5, -9);
    scene.add(rim);

    const floorGroup = new THREE.Group();
    floorGroup.position.y = -3.2;
    const floorGeo = new THREE.PlaneGeometry(26, 26);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14, color: 0x24201b });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floorGroup.add(floor);

    const floorGrid = createCrystalFloorGrid(6);
    floorGrid.position.y = 0.005;
    floorGroup.add(floorGrid);
    scene.add(floorGroup);
    floorGroupRef.current = floorGroup;

    const grp = new THREE.Group();
    scene.add(grp);
    groupRef.current = grp;

    sharedGeoRef.current = {
      sphere: new THREE.SphereGeometry(1, 30, 22),
      cylinder: new THREE.CylinderGeometry(0.055, 0.055, 1, 14)
    };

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
    const animate = () => {
      raf = requestAnimationFrame(animate);
      controls.enabled = !drawingActiveRef.current;
      if (!drawingActiveRef.current) {
        controls.autoRotate = autoRotateRef.current;
        controls.autoRotateSpeed = 0.85;
        controls.update();
      }
      const camDist = camera.position.distanceTo(controls.target);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(5, camDist * 0.86);
        scene.fog.far = Math.max(18, camDist * 2.6);
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      controls.removeEventListener('start', onControlsStart);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorGrid.geometry.dispose();
      (floorGrid.material as THREE.Material).dispose();
      sharedGeoRef.current?.sphere.dispose();
      sharedGeoRef.current?.cylinder.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    if (resetSignal === 0) return;
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(6.4, 5.0, 7.6);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [resetSignal]);

  useEffect(() => {
    const grp = groupRef.current;
    const shared = sharedGeoRef.current;
    if (!grp || !shared) return;

    const disposedMats = new Set<THREE.Material>();
    while (grp.children.length > 0) {
      const obj = grp.children[0];
      grp.remove(obj);
      const geo = (obj as THREE.Mesh).geometry;
      if (geo && geo !== shared.sphere && geo !== shared.cylinder) {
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

    const cellSize = supercell ? 2.1 : 3.0;
    const repeats = supercell ? [0, 1] : [0];
    const centerOffset = supercell ? cellSize : cellSize * 0.5;
    const up = new THREE.Vector3(0, 1, 0);

    const seen = new Map<string, { pos: THREE.Vector3; yFrac: number; color: number; radius: number }>();

    for (const rx of repeats) {
      for (const ry of repeats) {
        for (const rz of repeats) {
          for (const a of unitData.atoms) {
            const fx = a.pos[0] + rx;
            const fy = a.pos[1] + ry;
            const fz = a.pos[2] + rz;
            const keyStr = `${Math.round(fx * 4)}_${Math.round(fy * 4)}_${Math.round(fz * 4)}`;
            if (seen.has(keyStr)) continue;

            const yMax = supercell ? 2 : 1;
            const yFrac = fy / yMax;

            const wx = fx * cellSize - centerOffset;
            const wy = fy * cellSize - centerOffset;
            const wz = fz * cellSize - centerOffset;

            const explodeScale = 1 + explode * 0.65;
            const layerLift = explode * (yFrac - 0.5) * 1.4;
            // Global (111) layer coloring for FCC metal stays consistent across 2x2x2 supercells!
            const atomColor = crystal.id === 'fcc' ? fccLayerColor(fx, fy, fz) : a.color;
            seen.set(keyStr, {
              pos: new THREE.Vector3(wx * explodeScale, wy * explodeScale + layerLift, wz * explodeScale),
              yFrac,
              color: atomColor,
              radius: a.radius * (supercell ? 0.72 : 1)
            });
          }

          if (showBox) {
            const boxGeo = new THREE.BoxGeometry(cellSize, cellSize, cellSize);
            const edges = new THREE.EdgesGeometry(boxGeo);
            const lineMat = new THREE.LineBasicMaterial({
              color: 0x78736a,
              transparent: true,
              opacity: 0.55
            });
            const wire = new THREE.LineSegments(edges, lineMat);
            const bx = (rx + 0.5) * cellSize - centerOffset;
            const by = (ry + 0.5) * cellSize - centerOffset;
            const bz = (rz + 0.5) * cellSize - centerOffset;
            const sc = 1 + explode * 0.65;
            wire.position.set(bx * sc, by * sc, bz * sc);
            grp.add(wire);
            boxGeo.dispose();
          }
        }
      }
    }

    const matCache = new Map<number, THREE.MeshPhysicalMaterial>();
    let minAtomY = -2.2;
    for (const item of seen.values()) {
      if (item.yFrac > slice + 0.01) continue;
      minAtomY = Math.min(minAtomY, item.pos.y - item.radius);
      let mat = matCache.get(item.color);
      if (!mat) {
        mat = new THREE.MeshPhysicalMaterial({
          color: item.color,
          roughness: 0.25,
          clearcoat: 0.48
        });
        matCache.set(item.color, mat);
      }
      const m = new THREE.Mesh(shared.sphere, mat);
      m.position.copy(item.pos);
      m.scale.setScalar(item.radius);
      m.castShadow = true;
      grp.add(m);
    }

    // Keep shadow floor safely beneath the lowest exploded supercell atom!
    if (floorGroupRef.current) {
      floorGroupRef.current.position.y = Math.min(-2.8, minAtomY - 0.85);
    }

    // Render internal bonds in BOTH single unit cell AND 2x2x2 supercell (crucial for Diamond covalent network!)
    if (unitData.bonds.length > 0) {
      const bondMat = new THREE.MeshStandardMaterial({
        color: 0x6b665e,
        roughness: 0.45,
        transparent: true,
        opacity: Math.max(0.18, 1 - explode * 0.7)
      });
      const seenBonds = new Set<string>();
      const bondScaleR = supercell ? 0.72 : 1;

      for (const rx of repeats) {
        for (const ry of repeats) {
          for (const rz of repeats) {
            for (const [i, j] of unitData.bonds) {
              const a = unitData.atoms[i];
              const b = unitData.atoms[j];
              const kA = `${Math.round((a.pos[0] + rx) * 4)}_${Math.round((a.pos[1] + ry) * 4)}_${Math.round((a.pos[2] + rz) * 4)}`;
              const kB = `${Math.round((b.pos[0] + rx) * 4)}_${Math.round((b.pos[1] + ry) * 4)}_${Math.round((b.pos[2] + rz) * 4)}`;
              const bKey = kA < kB ? `${kA}|${kB}` : `${kB}|${kA}`;
              if (seenBonds.has(bKey)) continue;
              seenBonds.add(bKey);

              const itemA = seen.get(kA);
              const itemB = seen.get(kB);
              if (!itemA || !itemB) continue;
              if (itemA.yFrac > slice + 0.01 || itemB.yFrac > slice + 0.01) continue;

              const dir = new THREE.Vector3().subVectors(itemB.pos, itemA.pos);
              const len = dir.length();
              if (len < 0.01) continue;
              const cyl = new THREE.Mesh(shared.cylinder, bondMat);
              cyl.position.copy(itemA.pos).addScaledVector(dir, 0.5);
              cyl.quaternion.setFromUnitVectors(up, dir.normalize());
              cyl.scale.set(bondScaleR, len, bondScaleR);
              grp.add(cyl);
            }
          }
        }
      }
    }
  }, [crystal.id, unitData, explode, slice, supercell, showBox]);

  const crystalLabels: Record<CrystalId, string> = {
    nacl: strings.crystalNacl,
    cscl: strings.crystalCscl,
    diamond: strings.crystalDiamond,
    fcc: strings.crystalFcc
  };

  return (
    <main className={`studio-layout ${presentMode ? 'is-presenting' : ''}`}>
      <section className="studio-stage" aria-label={strings.crystalsTitle}>
        <div className="viewport-canvas-region">
          <div className="viewport-canvas-wrap" ref={containerRef} />

          <div className="stage-float-tl">
            <div className="float-formula-head">
              <span className="stage-category">{crystal.formula[locale]}</span>
              <span className="float-equation">
                CN {crystal.cn[locale]} · Z = {crystal.zCount}
              </span>
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
            <button
              type="button"
              className={`hud-btn ${showBox ? 'is-active' : ''}`}
              aria-pressed={showBox}
              onClick={() => setShowBox((v) => !v)}
            >
              <Box size={14} aria-hidden="true" />
              <span>{strings.unitCellBox}</span>
            </button>
            <button
              type="button"
              className={`hud-btn ${supercell ? 'is-active' : ''}`}
              aria-pressed={supercell}
              onClick={() => setSupercell((v) => !v)}
            >
              <Grid2x2 size={14} aria-hidden="true" />
              <span>{strings.supercellLabel}</span>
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

          {overlay}
          <div className="canvas-whisper">{crystalLabels[crystal.id]}</div>
        </div>

        <div className="studio-bottom-strip crystal-controls-dock">
          <div className="preset-row" role="group">
            {CRYSTALS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`segment-btn ${c.id === crystal.id ? 'is-active' : ''}`}
                onClick={() => {
                  setCrystalId(c.id);
                  setExplode(0);
                  setSlice(1);
                }}
              >
                {crystalLabels[c.id]}
              </button>
            ))}
          </div>

          <div className="crystal-sliders">
            <label className="inline-slider">
              <span>{strings.explodeLabel}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(explode * 100)}
                onChange={(e) => setExplode(Number(e.target.value) / 100)}
              />
              <span className="mono-figure">{Math.round(explode * 100)}%</span>
            </label>
            <label className="inline-slider">
              <span>{strings.sliceLabel}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(slice * 100)}
                onChange={(e) => setSlice(Number(e.target.value) / 100)}
              />
              <span className="mono-figure">{Math.round(slice * 100)}%</span>
            </label>
          </div>
        </div>
      </section>

      {!presentMode && (
        <aside className="monograph-rail">
          <div className="monograph-header">
            <h1 className="monograph-title">{strings.crystalsTitle}</h1>
            <p className="monograph-summary">{strings.crystalsSubtitle}</p>
          </div>

          <section className="monograph-section">
            <h2 className="section-heading">{crystalLabels[crystal.id]}</h2>
            <p className="body-copy">{crystal.note[locale]}</p>
          </section>

          <section className="monograph-section">
            <h2 className="section-heading">{strings.countingHeading}</h2>
            <div className="telemetry-list" role="table">
              {crystal.sharingBreakdown[locale].map((row) => (
                <div key={row.label} className="telemetry-row" role="row">
                  <div className="telemetry-desc">
                    <span className="telemetry-label">{row.label}</span>
                    <span className="telemetry-note mono-figure">{row.calc}</span>
                  </div>
                  <span className="telemetry-val">{row.total}</span>
                </div>
              ))}
              <div className="telemetry-row" role="row">
                <span className="telemetry-label">{strings.coordinationNumber}</span>
                <span className="telemetry-val">{crystal.cn[locale]}</span>
              </div>
              <div className="telemetry-row" role="row">
                <span className="telemetry-label">
                  {locale === 'vi' ? 'Khoảng cách lân cận gần nhất' : 'Nearest-neighbor distance'}
                </span>
                <span className="mono-figure">{crystal.nearestNeighborExpr}</span>
              </div>
              <div className="telemetry-row" role="row">
                <span className="telemetry-label">{strings.formulaUnits}</span>
                <span className="stage-indicator">{crystal.zCount}</span>
              </div>
            </div>
          </section>
        </aside>
      )}
    </main>
  );
};
