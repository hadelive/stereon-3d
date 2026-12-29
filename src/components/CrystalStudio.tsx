import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Grid2x2, Hexagon, Layers, RefreshCw, RotateCcw } from 'lucide-react';
import { Locale, UiStrings } from '../i18n';
import type { CrystalId, FccVoidMode, MillerPlaneId } from '../lessonState';
import { buildDiamondGraph, extractAdamantaneCage } from '../chemistry/diamond';
import {
  bccPackingEfficiency,
  buildBccCell,
  buildCaF2Cell,
  buildHcpHexPrism,
  buildZnSCell,
  caf2PackingEfficiency,
  cubicMillerPlaneVertices,
  fccOctahedralVoidMarkers,
  fccTetrahedralVoidMarkers,
  hcpPackingEfficiency,
  IDEAL_HCP_C_OVER_A,
  znsPackingEfficiency
} from '../chemistry/crystalLattices';
import { SelfCheckPanel } from './SelfCheckPanel';
import { attachWebglContextLifecycle } from './webglLifecycle';
import {
  bumpRenderTelemetry,
  createDemandRenderLoop,
  DemandRenderLoop,
  getCompactRenderProfile,
  syncShadowMapSize
} from './webglRenderLoop';

export type { CrystalId };

interface CrystalAtom {
  pos: [number, number, number]; // Fractional coordinates in [0, 1]
  color: number;
  radius: number;
  species: string;
}

interface CrystalDef {
  id: CrystalId;
  formula: Record<Locale, string>;
  spaceGroup: string;
  cn: Record<Locale, string>;
  zCount: string;
  nearestNeighborExpr: string;
  packingText: Record<Locale, string>;
  radiusRatioText?: Record<Locale, string>;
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
  const graph = buildDiamondGraph();
  const atoms: CrystalAtom[] = graph.sites.map((site) => ({
    pos: site.frac,
    color: site.kind === 'interior' ? 0xc84324 : 0x2c2d31,
    radius: 0.28,
    species: site.kind === 'interior' ? 'C (tứ diện)' : 'C (FCC)'
  }));
  return { atoms, bonds: graph.bonds };
}

const DIAMOND_GRAPH = buildDiamondGraph();
const ADAMANTANE_CAGE = extractAdamantaneCage(DIAMOND_GRAPH);
const ADAMANTANE_INDEX_SET = new Set<number>(ADAMANTANE_CAGE.carbonIndices);
const ADAMANTANE_BOND_SET = new Set<string>(
  ADAMANTANE_CAGE.bonds.map(([i, j]) => (i < j ? `${i}-${j}` : `${j}-${i}`))
);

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
    spaceGroup: 'Fm3̄m',
    cn: { vi: '6 : 6', en: '6 : 6' },
    zCount: '4 NaCl',
    nearestNeighborExpr: 'a / 2',
    packingText: {
      vi: 'Mô hình cầu cứng tiếp xúc (q = 0.414): ~79.3%',
      en: 'Ideal touching hard-sphere limit (q = 0.414): ~79.3%'
    },
    radiusRatioText: {
      vi: 'Tỉ lệ r₊/r₋ bát diện lý tưởng: 0.414–0.732',
      en: 'Ideal octahedral r₊/r₋ heuristic: 0.414–0.732'
    },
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
    spaceGroup: 'Pm3̄m',
    cn: { vi: '8 : 8', en: '8 : 8' },
    zCount: '1 CsCl',
    nearestNeighborExpr: '√3a / 2',
    packingText: {
      vi: 'Mô hình cầu cứng tiếp xúc (q = 0.732): ~72.9%',
      en: 'Ideal touching hard-sphere limit (q = 0.732): ~72.9%'
    },
    radiusRatioText: {
      vi: 'Tỉ lệ r₊/r₋ lập phương lý tưởng: 0.732–1.000',
      en: 'Ideal cubic r₊/r₋ heuristic: 0.732–1.000'
    },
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
    spaceGroup: 'Fd3̄m',
    cn: { vi: '4 (tứ diện sp³)', en: '4 (sp³ tetrahedral)' },
    zCount: '8 C',
    nearestNeighborExpr: '√3a / 4',
    packingText: {
      vi: 'π√3 / 16 = 34.01% (mạng cộng hoá trị mở)',
      en: 'π√3 / 16 = 34.01% (open covalent network)'
    },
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
    spaceGroup: 'Fm3̄m',
    cn: { vi: '12 (ABCABC)', en: '12 (ABCABC)' },
    zCount: '4 Cu',
    nearestNeighborExpr: 'a / √2',
    packingText: {
      vi: 'π√2 / 6 = 74.05% (4 hốc bát diện + 8 hốc tứ diện)',
      en: 'π√2 / 6 = 74.05% (4 octahedral + 8 tetrahedral voids)'
    },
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
      vi: 'Xếp chặt lập phương tâm diện đạt độ đặc khít cực đại 74.05% theo thứ tự lớp ABCABC. Bật chế độ Hốc tinh thể để quan sát 4 hốc bát diện (r/R ≤ 0.414) và 8 hốc tứ diện (r/R ≤ 0.225).',
      en: 'Face-centered cubic closest packing reaches 74.05% efficiency (ABCABC stacking). Toggle interstitial voids to inspect the 4 octahedral (r/R ≤ 0.414) and 8 tetrahedral (r/R ≤ 0.225) holes.'
    },
    buildUnitCell: buildFccMetal
  },
  {
    id: 'bcc',
    formula: { vi: 'α-Fe (BCC)', en: 'α-Fe (BCC)' },
    spaceGroup: 'Im3̄m',
    cn: { vi: '8', en: '8' },
    zCount: '2 Fe',
    nearestNeighborExpr: '√3a / 2',
    packingText: {
      vi: `π√3 / 8 = ${(bccPackingEfficiency() * 100).toFixed(2)}% (quả cầu kim loại đồng nhất)`,
      en: `π√3 / 8 = ${(bccPackingEfficiency() * 100).toFixed(2)}% (identical touching metal spheres)`
    },
    sharingBreakdown: {
      vi: [
        { label: '8 nguyên tử Fe ở đỉnh', calc: '8 × 1/8', total: '1 Fe' },
        { label: '1 nguyên tử Fe ở tâm khối', calc: '1 × 1', total: '1 Fe' }
      ],
      en: [
        { label: '8 corner Fe atoms', calc: '8 × 1/8', total: '1 Fe' },
        { label: '1 body-centered Fe atom', calc: '1 × 1', total: '1 Fe' }
      ]
    },
    note: {
      vi: 'Mạng lập phương tâm khối (BCC) thực sự có nguyên tử cùng loại ở 8 đỉnh và 1 tâm khối (Z = 2, CN = 8). Khác hoàn toàn với CsCl dù hình học đỉnh giống nhau.',
      en: 'True body-centered cubic (BCC) metal places identical Fe atoms at all 8 corners and the body center (Z = 2, CN = 8). Do not confuse with CsCl (two distinct ions).'
    },
    buildUnitCell: buildBccCell
  },
  {
    id: 'zns',
    formula: { vi: 'ZnS (Sphalerite)', en: 'ZnS (Sphalerite)' },
    spaceGroup: 'F4̄3m',
    cn: { vi: '4 : 4 (tứ diện)', en: '4 : 4 (tetrahedral)' },
    zCount: '4 ZnS',
    nearestNeighborExpr: '√3a / 4',
    packingText: {
      vi: `Mô hình cầu cứng tiếp xúc (q = √(3/2)−1 = 0.225): ${(znsPackingEfficiency() * 100).toFixed(2)}%`,
      en: `Ideal touching hard-sphere limit (q = 0.225): ${(znsPackingEfficiency() * 100).toFixed(2)}%`
    },
    radiusRatioText: {
      vi: 'Tỉ lệ r₊/r₋ tứ diện lý tưởng: 0.225–0.414',
      en: 'Ideal tetrahedral r₊/r₋ heuristic: 0.225–0.414'
    },
    sharingBreakdown: {
      vi: [
        { label: 'S²⁻ khung FCC (8 đỉnh + 6 mặt)', calc: '8×1/8 + 6×1/2', total: '4 S²⁻' },
        { label: 'Zn²⁺ chiếm 1/2 số hốc tứ diện', calc: '4 × 1', total: '4 Zn²⁺' }
      ],
      en: [
        { label: 'S²⁻ FCC frame (8 corners + 6 faces)', calc: '8×1/8 + 6×1/2', total: '4 S²⁻' },
        { label: 'Zn²⁺ in half of tetrahedral voids', calc: '4 × 1', total: '4 Zn²⁺' }
      ]
    },
    note: {
      vi: 'Cấu trúc blende kẽm (sphalerite): giống mạng kim cương nhưng hai phân mạng là S²⁻ (FCC) và Zn²⁺ (4 trong 8 hốc tứ diện), cho 16 liên kết Zn–S trong ô cơ sở.',
      en: 'Zincblende (sphalerite) shares the diamond topology with S²⁻ on FCC sites and Zn²⁺ occupying half (4 of 8) of the tetrahedral voids (16 Zn–S edges per cell).'
    },
    buildUnitCell: buildZnSCell
  },
  {
    id: 'caf2',
    formula: { vi: 'CaF₂ (Fluorite)', en: 'CaF₂ (Fluorite)' },
    spaceGroup: 'Fm3̄m',
    cn: { vi: 'Ca²⁺: 8, F⁻: 4', en: 'Ca²⁺: 8, F⁻: 4' },
    zCount: '4 CaF₂',
    nearestNeighborExpr: '√3a / 4',
    packingText: {
      vi: `Mô hình cầu cứng tiếp xúc (q = √3−1 = 0.732): ${(caf2PackingEfficiency() * 100).toFixed(2)}%`,
      en: `Ideal touching hard-sphere limit (q = 0.732): ${(caf2PackingEfficiency() * 100).toFixed(2)}%`
    },
    radiusRatioText: {
      vi: 'Tỉ lệ r₊/r₋ lập phương lý tưởng: 0.732–1.000',
      en: 'Ideal cubic r₊/r₋ heuristic: 0.732–1.000'
    },
    sharingBreakdown: {
      vi: [
        { label: 'Ca²⁺ khung FCC (8 đỉnh + 6 mặt)', calc: '8×1/8 + 6×1/2', total: '4 Ca²⁺' },
        { label: 'F⁻ lấp kín cả 8 hốc tứ diện', calc: '8 × 1', total: '8 F⁻' }
      ],
      en: [
        { label: 'Ca²⁺ FCC frame (8 corners + 6 faces)', calc: '8×1/8 + 6×1/2', total: '4 Ca²⁺' },
        { label: 'F⁻ occupying all 8 tetrahedral voids', calc: '8 × 1', total: '8 F⁻' }
      ]
    },
    note: {
      vi: 'Trong mạng fluorite CaF₂, ion F⁻ lấp đầy toàn bộ 8 hốc tứ diện của khung Ca²⁺ lập phương tâm diện (32 liên kết Ca–F trong ô cơ sở, phối trí 8 : 4).',
      en: 'In fluorite (CaF₂), F⁻ ions occupy all 8 tetrahedral holes of the Ca²⁺ FCC lattice, producing 32 Ca–F bonds per cell and 8 : 4 coordination.'
    },
    buildUnitCell: buildCaF2Cell
  },
  {
    id: 'hcp',
    formula: { vi: 'Mg (HCP)', en: 'Mg (HCP)' },
    spaceGroup: 'P6₃/mmc',
    cn: { vi: '12 (ABAB)', en: '12 (ABAB)' },
    zCount: '6 (hex) / 2 (prim)',
    nearestNeighborExpr: 'a (c/a = √(8/3) ≈ 1.633)',
    packingText: {
      vi: `π√2 / 6 = ${(hcpPackingEfficiency() * 100).toFixed(2)}% (xếp chặt lục phương lý tưởng; Mg thực đo c/a ≈ 1.624)`,
      en: `π√2 / 6 = ${(hcpPackingEfficiency() * 100).toFixed(2)}% (ideal HCP c/a = 1.633; measured Mg c/a ≈ 1.624)`
    },
    sharingBreakdown: {
      vi: [
        { label: '12 đỉnh lục giác (lớp A trên/dưới)', calc: '12 × 1/6', total: '2 Mg' },
        { label: '2 tâm đáy lục giác (lớp A)', calc: '2 × 1/2', total: '1 Mg' },
        { label: '3 nguyên tử lớp giữa B hoàn toàn bên trong', calc: '3 × 1', total: '3 Mg' }
      ],
      en: [
        { label: '12 hexagonal prism corners (A layers)', calc: '12 × 1/6', total: '2 Mg' },
        { label: '2 basal face centers (A layers)', calc: '2 × 1/2', total: '1 Mg' },
        { label: '3 interior mid-plane B-layer atoms', calc: '3 × 1', total: '3 Mg' }
      ]
    },
    note: {
      vi: 'Mạng xếp chặt lục phương ABAB đạt cùng độ đặc khít 74.05% và số phối trí CN = 12 như FCC nhưng khác chu kỳ lớp (ABAB thay vì ABCABC). Ô cơ sở nguyên thủy chứa Z = 2; ô lăng trụ lục giác hiển thị chứa Z = 6.',
      en: 'Hexagonal close packing (ABAB) matches FCC at 74.05% packing efficiency and CN = 12, differing in layer repeat (ABAB vs ABCABC). Primitive cell Z = 2; displayed hexagonal prism Z = 6.'
    },
    buildUnitCell: () => ({ atoms: [], bonds: [] })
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
  initialCrystal?: CrystalId;
  initialCage?: boolean;
  initialVoids?: FccVoidMode;
  initialMiller?: MillerPlaneId;
  onStateChange?: (state: {
    crystalId: CrystalId;
    showAdamantane: boolean;
    voids: FccVoidMode;
    miller: MillerPlaneId;
  }) => void;
  onViewportChange?: () => void;
  overlay?: React.ReactNode;
}

export const CrystalStudio: React.FC<CrystalStudioProps> = ({
  locale,
  strings,
  presentMode,
  drawingActive = false,
  initialCrystal = 'nacl',
  initialCage = false,
  initialVoids = 'none',
  initialMiller = 'none',
  onStateChange,
  onViewportChange,
  overlay
}) => {
  const [crystalId, setCrystalId] = useState<CrystalId>(initialCrystal);
  const [explode, setExplode] = useState<number>(0);
  const [slice, setSlice] = useState<number>(1);
  const [supercell, setSupercell] = useState<boolean>(false);
  const [showAdamantane, setShowAdamantane] = useState<boolean>(
    initialCrystal === 'diamond' && initialCage
  );
  const [voidsMode, setVoidsMode] = useState<FccVoidMode>(
    initialCrystal === 'fcc' ? initialVoids : 'none'
  );
  const [millerPlane, setMillerPlane] = useState<MillerPlaneId>(
    initialCrystal !== 'hcp' ? initialMiller : 'none'
  );
  const savedLatticeRef = useRef<{ explode: number; slice: number; supercell: boolean }>({
    explode: 0,
    slice: 1,
    supercell: false
  });
  const cageActive = crystalId === 'diamond' && showAdamantane;
  const activeVoids: FccVoidMode = crystalId === 'fcc' ? voidsMode : 'none';
  const activeMiller: MillerPlaneId = crystalId !== 'hcp' ? millerPlane : 'none';
  const effectiveSupercell = cageActive || crystalId === 'hcp' ? false : supercell;
  const effectiveExplode = cageActive ? 0 : explode;
  const effectiveSlice = cageActive ? 1 : slice;

  useEffect(() => {
    onStateChange?.({
      crystalId,
      showAdamantane: cageActive,
      voids: activeVoids,
      miller: activeMiller
    });
  }, [crystalId, cageActive, activeVoids, activeMiller, onStateChange]);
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
  const renderLoopRef = useRef<DemandRenderLoop | null>(null);
  const contextLostRef = useRef<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf1eee7, 10, 28);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    const profile = getCompactRenderProfile(width);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(6.4, 5.0, 7.6);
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
    controls.minDistance = 4;
    controls.maxDistance = 20;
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
    key.position.set(6, 11, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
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

    const demandLoop = createDemandRenderLoop(() => {
      if (contextLostRef.current || document.hidden) return false;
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
      bumpRenderTelemetry();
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
      const disposedMats = new Set<THREE.Material>();
      const sg = sharedGeoRef.current;
      while (grp.children.length > 0) {
        const obj = grp.children[0];
        grp.remove(obj);
        const geo = (obj as THREE.Mesh).geometry;
        if (geo && geo !== sg?.sphere && geo !== sg?.cylinder) {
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
      key.shadow.map?.dispose();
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
    renderLoopRef.current?.setContinuous(autoRotate && !drawingActive);
    renderLoopRef.current?.requestRender();
  }, [autoRotate, drawingActive]);

  useEffect(() => {
    if (resetSignal === 0) return;
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(6.4, 5.0, 7.6);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
      renderLoopRef.current?.requestRender();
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

    const cellSize = effectiveSupercell ? 2.1 : 3.0;
    const repeats = effectiveSupercell ? [0, 1] : [0];
    const centerOffset = effectiveSupercell ? cellSize : cellSize * 0.5;
    const up = new THREE.Vector3(0, 1, 0);

    // Dedicated HCP hexagonal prism renderer (ABAB stacking, ideal c/a = sqrt(8/3))
    if (crystal.id === 'hcp') {
      const hcp = buildHcpHexPrism();
      const scale = 2.05;
      const halfC = (IDEAL_HCP_C_OVER_A * scale) / 2;
      const explodeScale = 1 + effectiveExplode * 0.45;
      const matA = new THREE.MeshPhysicalMaterial({ color: 0xb45309, roughness: 0.25, clearcoat: 0.48 });
      const matB = new THREE.MeshPhysicalMaterial({ color: 0x0f766e, roughness: 0.25, clearcoat: 0.48 });
      let minAtomY = -2.2;
      for (const atom of hcp.atoms) {
        const yFrac = atom.pos[1] / IDEAL_HCP_C_OVER_A;
        if (yFrac > effectiveSlice + 0.01) continue;
        const wx = atom.pos[0] * scale * explodeScale;
        const wy = (atom.pos[1] * scale - halfC) * explodeScale;
        const wz = atom.pos[2] * scale * explodeScale;
        minAtomY = Math.min(minAtomY, wy - atom.radius);
        const m = new THREE.Mesh(shared.sphere, atom.layer === 'A' ? matA : matB);
        m.position.set(wx, wy, wz);
        m.scale.setScalar(atom.radius * 1.05);
        m.castShadow = true;
        grp.add(m);
      }
      if (showBox) {
        const edgePts: number[] = [];
        for (const [p1, p2] of hcp.prismEdges) {
          edgePts.push(
            p1[0] * scale * explodeScale,
            (p1[1] * scale - halfC) * explodeScale,
            p1[2] * scale * explodeScale,
            p2[0] * scale * explodeScale,
            (p2[1] * scale - halfC) * explodeScale,
            p2[2] * scale * explodeScale
          );
        }
        const edgeGeo = new THREE.BufferGeometry();
        edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));
        const edgeMat = new THREE.LineBasicMaterial({
          color: 0x78736a,
          transparent: true,
          opacity: 0.65
        });
        grp.add(new THREE.LineSegments(edgeGeo, edgeMat));
      }
      if (floorGroupRef.current) {
        floorGroupRef.current.position.y = Math.min(-2.8, minAtomY - 0.85);
      }
      renderLoopRef.current?.requestRender();
      return;
    }

    const seen = new Map<
      string,
      { pos: THREE.Vector3; yFrac: number; color: number; radius: number; faded: boolean }
    >();

    for (const rx of repeats) {
      for (const ry of repeats) {
        for (const rz of repeats) {
          for (let atomIdx = 0; atomIdx < unitData.atoms.length; atomIdx++) {
            const a = unitData.atoms[atomIdx];
            const fx = a.pos[0] + rx;
            const fy = a.pos[1] + ry;
            const fz = a.pos[2] + rz;
            const keyStr = `${Math.round(fx * 4)}_${Math.round(fy * 4)}_${Math.round(fz * 4)}`;
            if (seen.has(keyStr)) continue;

            const yMax = effectiveSupercell ? 2 : 1;
            const yFrac = fy / yMax;

            const wx = fx * cellSize - centerOffset;
            const wy = fy * cellSize - centerOffset;
            const wz = fz * cellSize - centerOffset;

            const explodeScale = 1 + effectiveExplode * 0.65;
            const layerLift = effectiveExplode * (yFrac - 0.5) * 1.4;
            const atomColor = crystal.id === 'fcc' ? fccLayerColor(fx, fy, fz) : a.color;
            const faded = cageActive && !ADAMANTANE_INDEX_SET.has(atomIdx);
            seen.set(keyStr, {
              pos: new THREE.Vector3(wx * explodeScale, wy * explodeScale + layerLift, wz * explodeScale),
              yFrac,
              color: atomColor,
              radius: a.radius * (effectiveSupercell ? 0.72 : faded ? 0.78 : 1),
              faded
            });
          }

          if (showBox) {
            const boxGeo = new THREE.BoxGeometry(cellSize, cellSize, cellSize);
            const edges = new THREE.EdgesGeometry(boxGeo);
            const lineMat = new THREE.LineBasicMaterial({
              color: 0x78736a,
              transparent: true,
              opacity: cageActive ? 0.32 : 0.55
            });
            const wire = new THREE.LineSegments(edges, lineMat);
            const bx = (rx + 0.5) * cellSize - centerOffset;
            const by = (ry + 0.5) * cellSize - centerOffset;
            const bz = (rz + 0.5) * cellSize - centerOffset;
            const sc = 1 + effectiveExplode * 0.65;
            wire.position.set(bx * sc, by * sc, bz * sc);
            grp.add(wire);
            boxGeo.dispose();
          }
        }
      }
    }

    const matCache = new Map<string, THREE.MeshPhysicalMaterial>();
    let minAtomY = -2.2;
    for (const item of seen.values()) {
      if (item.yFrac > effectiveSlice + 0.01) continue;
      minAtomY = Math.min(minAtomY, item.pos.y - item.radius);
      const matKey = `${item.color}_${item.faded ? 'fade' : 'solid'}`;
      let mat = matCache.get(matKey);
      if (!mat) {
        mat = new THREE.MeshPhysicalMaterial({
          color: item.faded ? 0xa39d93 : item.color,
          roughness: item.faded ? 0.55 : 0.25,
          clearcoat: item.faded ? 0.1 : 0.48,
          transparent: item.faded,
          opacity: item.faded ? 0.24 : 1,
          depthWrite: !item.faded
        });
        matCache.set(matKey, mat);
      }
      const m = new THREE.Mesh(shared.sphere, mat);
      m.position.copy(item.pos);
      m.scale.setScalar(item.radius);
      m.castShadow = !item.faded;
      grp.add(m);
    }

    // Keep shadow floor safely beneath the lowest exploded supercell atom!
    if (floorGroupRef.current) {
      floorGroupRef.current.position.y = Math.min(-2.8, minAtomY - 0.85);
    }

    // Render internal bonds in BOTH single unit cell AND 2x2x2 supercell (highlighting the C10 cage when active)
    if (unitData.bonds.length > 0) {
      const bondMat = new THREE.MeshStandardMaterial({
        color: cageActive ? 0xc84324 : 0x6b665e,
        roughness: 0.4,
        transparent: true,
        opacity: cageActive ? 0.94 : Math.max(0.18, 1 - effectiveExplode * 0.7)
      });
      const fadedBondMat = cageActive
        ? new THREE.MeshStandardMaterial({
            color: 0xa39d93,
            roughness: 0.55,
            transparent: true,
            opacity: 0.16,
            depthWrite: false
          })
        : null;
      const seenBonds = new Set<string>();
      const bondScaleR = effectiveSupercell ? 0.72 : 1;
      let usedBondMat = false;
      let usedFadedBondMat = false;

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
              if (itemA.yFrac > effectiveSlice + 0.01 || itemB.yFrac > effectiveSlice + 0.01) continue;

              const dir = new THREE.Vector3().subVectors(itemB.pos, itemA.pos);
              const len = dir.length();
              if (len < 0.01) continue;
              const pairKey = i < j ? `${i}-${j}` : `${j}-${i}`;
              const isCageBond = !cageActive || ADAMANTANE_BOND_SET.has(pairKey);
              const chosenMat = isCageBond || !fadedBondMat ? bondMat : fadedBondMat;
              if (chosenMat === bondMat) usedBondMat = true;
              else usedFadedBondMat = true;
              const cyl = new THREE.Mesh(shared.cylinder, chosenMat);
              cyl.position.copy(itemA.pos).addScaledVector(dir, 0.5);
              cyl.quaternion.setFromUnitVectors(up, dir.normalize());
              const radiusScale = cageActive && isCageBond ? 1.25 : bondScaleR;
              cyl.scale.set(radiusScale, len, radiusScale);
              grp.add(cyl);
            }
          }
        }
      }
      if (!usedBondMat) bondMat.dispose();
      if (fadedBondMat && !usedFadedBondMat) fadedBondMat.dispose();
    }

    // Render FCC octahedral (4) and/or tetrahedral (8) interstitial void markers (never counted as atoms)
    if (crystal.id === 'fcc' && activeVoids !== 'none') {
      const octGeo = new THREE.OctahedronGeometry(effectiveSupercell ? 0.16 : 0.23);
      const tetGeo = new THREE.TetrahedronGeometry(effectiveSupercell ? 0.13 : 0.19);
      const octMat = new THREE.MeshPhysicalMaterial({
        color: 0x2563eb,
        roughness: 0.25,
        transparent: true,
        opacity: 0.78
      });
      const tetMat = new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.25,
        transparent: true,
        opacity: 0.82
      });
      const voidMarkers = [
        ...(activeVoids === 'oct' || activeVoids === 'both' ? fccOctahedralVoidMarkers() : []),
        ...(activeVoids === 'tet' || activeVoids === 'both' ? fccTetrahedralVoidMarkers() : [])
      ];
      const seenVoids = new Set<string>();
      const explodeScale = 1 + effectiveExplode * 0.65;
      const yMax = effectiveSupercell ? 2 : 1;
      let usedOct = false;
      let usedTet = false;

      for (const rx of repeats) {
        for (const ry of repeats) {
          for (const rz of repeats) {
            for (const vm of voidMarkers) {
              const fx = vm.pos[0] + rx;
              const fy = vm.pos[1] + ry;
              const fz = vm.pos[2] + rz;
              const vKey = `${vm.kind}_${Math.round(fx * 4)}_${Math.round(fy * 4)}_${Math.round(fz * 4)}`;
              if (seenVoids.has(vKey)) continue;
              seenVoids.add(vKey);

              const yFrac = fy / yMax;
              if (yFrac > effectiveSlice + 0.01) continue;

              const wx = fx * cellSize - centerOffset;
              const wy = fy * cellSize - centerOffset;
              const wz = fz * cellSize - centerOffset;
              const layerLift = effectiveExplode * (yFrac - 0.5) * 1.4;

              const mesh = new THREE.Mesh(
                vm.kind === 'oct' ? octGeo : tetGeo,
                vm.kind === 'oct' ? octMat : tetMat
              );
              if (vm.kind === 'oct') usedOct = true;
              else usedTet = true;
              mesh.position.set(wx * explodeScale, wy * explodeScale + layerLift, wz * explodeScale);
              grp.add(mesh);
            }
          }
        }
      }
      if (!usedOct) {
        octGeo.dispose();
        octMat.dispose();
      }
      if (!usedTet) {
        tetGeo.dispose();
        tetMat.dispose();
      }
    }

    // Render translucent Miller crystallographic plane (100), (110), or (111) inside unit cell
    if (activeMiller !== 'none') {
      const vertsFrac = cubicMillerPlaneVertices(activeMiller);
      const sc = 1 + effectiveExplode * 0.65;
      const yMax = effectiveSupercell ? 2 : 1;
      const pts3 = vertsFrac.map((v) => {
        const yFrac = v[1] / yMax;
        const layerLift = effectiveExplode * (yFrac - 0.5) * 1.4;
        return new THREE.Vector3(
          (v[0] * cellSize - centerOffset) * sc,
          (v[1] * cellSize - centerOffset) * sc + layerLift,
          (v[2] * cellSize - centerOffset) * sc
        );
      });
      const triVerts: number[] = [];
      for (let i = 1; i < pts3.length - 1; i++) {
        triVerts.push(
          pts3[0].x, pts3[0].y, pts3[0].z,
          pts3[i].x, pts3[i].y, pts3[i].z,
          pts3[i + 1].x, pts3[i + 1].y, pts3[i + 1].z
        );
      }
      const planeGeo = new THREE.BufferGeometry();
      planeGeo.setAttribute('position', new THREE.Float32BufferAttribute(triVerts, 3));
      planeGeo.computeVertexNormals();
      const planeMat = new THREE.MeshBasicMaterial({
        color: 0xc84324,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      grp.add(new THREE.Mesh(planeGeo, planeMat));

      const loopPts = [...pts3, pts3[0]];
      const borderGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
      const borderMat = new THREE.LineBasicMaterial({ color: 0xc84324 });
      grp.add(new THREE.Line(borderGeo, borderMat));
    }
    renderLoopRef.current?.requestRender();
  }, [crystal.id, unitData, effectiveExplode, effectiveSlice, effectiveSupercell, showBox, cageActive, activeVoids, activeMiller]);

  const crystalLabels: Record<CrystalId, string> = {
    nacl: strings.crystalNacl,
    cscl: strings.crystalCscl,
    diamond: strings.crystalDiamond,
    fcc: strings.crystalFcc,
    bcc: 'α-Fe (BCC)',
    zns: 'ZnS (Sphalerite)',
    caf2: 'CaF₂ (Fluorite)',
    hcp: 'Mg (HCP)'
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
                CN {crystal.cn[locale]}, Z = {crystal.zCount} ({crystal.spaceGroup})
              </span>
            </div>
          </div>

          <div className="stage-float-tr" role="toolbar">
            {crystal.id === 'fcc' && (
              <button
                type="button"
                className={`hud-btn ${activeVoids !== 'none' ? 'is-active' : ''}`}
                aria-pressed={activeVoids !== 'none'}
                onClick={() => {
                  const next: FccVoidMode =
                    activeVoids === 'none'
                      ? 'both'
                      : activeVoids === 'both'
                        ? 'oct'
                        : activeVoids === 'oct'
                          ? 'tet'
                          : 'none';
                  setVoidsMode(next);
                }}
              >
                <Layers size={14} aria-hidden="true" />
                <span>
                  {activeVoids === 'none'
                    ? locale === 'vi'
                      ? 'Hốc tinh thể'
                      : 'FCC Voids'
                    : activeVoids === 'both'
                      ? locale === 'vi'
                        ? 'Hốc: Bát + Tứ diện'
                        : 'Voids: Oct + Tet'
                      : activeVoids === 'oct'
                        ? locale === 'vi'
                          ? 'Hốc bát diện (4)'
                          : 'Octahedral (4)'
                        : locale === 'vi'
                          ? 'Hốc tứ diện (8)'
                          : 'Tetrahedral (8)'}
                </span>
              </button>
            )}
            {crystal.id === 'diamond' && (
              <button
                type="button"
                className={`hud-btn ${cageActive ? 'is-active' : ''}`}
                aria-pressed={cageActive}
                onClick={() => {
                  if (!showAdamantane) {
                    savedLatticeRef.current = { explode, slice, supercell };
                    setShowAdamantane(true);
                  } else {
                    setShowAdamantane(false);
                    setExplode(savedLatticeRef.current.explode);
                    setSlice(savedLatticeRef.current.slice);
                    setSupercell(savedLatticeRef.current.supercell);
                  }
                }}
              >
                <Hexagon size={14} aria-hidden="true" />
                <span>{locale === 'vi' ? 'Khung adamantan' : 'Adamantane cage'}</span>
              </button>
            )}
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
              className={`hud-btn ${effectiveSupercell ? 'is-active' : ''}`}
              aria-pressed={effectiveSupercell}
              disabled={cageActive || crystal.id === 'hcp'}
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
          {contextLost && (
            <div className="webgl-recovery-banner" role="alert">
              <p className="body-copy-sm">
                {locale === 'vi'
                  ? 'Ngữ cảnh đồ họa 3D tạm gián đoạn. Tinh thể đang chọn vẫn được giữ nguyên.'
                  : '3D graphics context was interrupted. Your selected crystal lattice is preserved.'}
              </p>
              <button type="button" className="btn-vermilion" onClick={() => window.location.reload()}>
                {locale === 'vi' ? 'Khởi động lại 3D' : 'Restore 3D'}
              </button>
            </div>
          )}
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
                  if (c.id !== 'diamond') setShowAdamantane(false);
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
                disabled={cageActive}
                value={Math.round(effectiveExplode * 100)}
                onChange={(e) => setExplode(Number(e.target.value) / 100)}
              />
              <span className="mono-figure">{Math.round(effectiveExplode * 100)}%</span>
            </label>
            <label className="inline-slider">
              <span>{strings.sliceLabel}</span>
              <input
                type="range"
                min={0}
                max={100}
                disabled={cageActive}
                value={Math.round(effectiveSlice * 100)}
                onChange={(e) => setSlice(Number(e.target.value) / 100)}
              />
              <span className="mono-figure">{Math.round(effectiveSlice * 100)}%</span>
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
            {crystal.id !== 'hcp' && (
              <div className="composer-row" style={{ marginTop: '10px' }}>
                <span className="composer-label">
                  {locale === 'vi' ? 'Mặt Miller' : 'Miller plane'}
                </span>
                <div className="composer-chips" role="group" aria-label="Miller planes">
                  {(
                    [
                      ['none', locale === 'vi' ? 'Tắt' : 'Off'],
                      ['100', '(100)'],
                      ['110', '(110)'],
                      ['111', '(111)']
                    ] as Array<[MillerPlaneId, string]>
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      className={`mini-chip ${activeMiller === id ? 'is-active' : ''}`}
                      aria-pressed={activeMiller === id}
                      onClick={() => setMillerPlane(id)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {crystal.id === 'fcc' && (
              <div className="composer-row" style={{ marginTop: '10px' }}>
                <span className="composer-label">
                  {locale === 'vi' ? 'Hốc FCC' : 'FCC Voids'}
                </span>
                <div className="composer-chips" role="group">
                  {(
                    [
                      ['none', locale === 'vi' ? 'Tắt' : 'Off'],
                      ['oct', locale === 'vi' ? 'Bát diện (4)' : 'Oct (4)'],
                      ['tet', locale === 'vi' ? 'Tứ diện (8)' : 'Tet (8)'],
                      ['both', locale === 'vi' ? 'Cả hai' : 'Both']
                    ] as Array<[FccVoidMode, string]>
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      className={`mini-chip ${activeVoids === id ? 'is-active' : ''}`}
                      aria-pressed={activeVoids === id}
                      onClick={() => setVoidsMode(id)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {cageActive && (
              <div className="cage-callout" role="note">
                <div className="cage-callout-head">
                  <strong className="mono-figure">C₁₀H₁₆</strong>
                  <span className="provenance-tag">
                    {ADAMANTANE_CAGE.degreeThreeCount} CH + {ADAMANTANE_CAGE.degreeTwoCount} CH₂ ({ADAMANTANE_CAGE.carbonIndices.length} C, {ADAMANTANE_CAGE.bonds.length}{' '}
                    C<span className="glyph-bond-line" aria-hidden="true" />C)
                  </span>
                </div>
                <p className="body-copy-sm">
                  {locale === 'vi'
                    ? 'Khung 10 nguyên tử carbon trong mạng kim cương tạo thành adamantan khi 16 liên kết còn trống được bão hòa bằng H (khung carbon trích từ ô mạng Z = 8 C).'
                    : 'This ten-carbon diamond skeleton becomes adamantane when its sixteen open valences are capped with hydrogen (fragment isolated inside the Z = 8 C conventional cell).'}
                </p>
              </div>
            )}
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
                <span className="telemetry-label">
                  {locale === 'vi' ? 'Nhóm không gian' : 'Space group'}
                </span>
                <span className="mono-figure">{crystal.spaceGroup}</span>
              </div>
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
                <span className="telemetry-label">
                  {locale === 'vi' ? 'Độ đặc khít' : 'Packing efficiency'}
                </span>
                <span className="telemetry-note">{crystal.packingText[locale]}</span>
              </div>
              {crystal.radiusRatioText && (
                <div className="telemetry-row" role="row">
                  <span className="telemetry-label">
                    {locale === 'vi' ? 'Gợi ý tỉ lệ bán kính' : 'Radius-ratio guide'}
                  </span>
                  <span className="telemetry-note">{crystal.radiusRatioText[locale]}</span>
                </div>
              )}
              <div className="telemetry-row" role="row">
                <span className="telemetry-label">{strings.formulaUnits}</span>
                <span className="stage-indicator">{crystal.zCount}</span>
              </div>
            </div>
          </section>

          <SelfCheckPanel topic="crystals" locale={locale} />
        </aside>
      )}
    </main>
  );
};
