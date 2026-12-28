import type { Vec3 } from './types';
import { buildDiamondGraph } from './diamond';

export interface LatticeAtomSite {
  pos: Vec3;
  color: number;
  radius: number;
  species: string;
}

export interface LatticeUnitCell {
  atoms: LatticeAtomSite[];
  bonds: Array<[number, number]>;
}

export interface InterstitialVoidSite {
  pos: Vec3;
  kind: 'oct' | 'tet';
}

const F_BASIS: Vec3[] = [
  [0, 0, 0],
  [0, 0.5, 0.5],
  [0.5, 0, 0.5],
  [0.5, 0.5, 0]
];

const CLOSED_FCC_SITES: Vec3[] = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 1, 0],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
  [0.5, 0.5, 0],
  [0.5, 0.5, 1],
  [0.5, 0, 0.5],
  [0.5, 1, 0.5],
  [0, 0.5, 0.5],
  [1, 0.5, 0.5]
];

const T4_SITES: Vec3[] = [
  [0.25, 0.25, 0.25],
  [0.75, 0.75, 0.25],
  [0.75, 0.25, 0.75],
  [0.25, 0.75, 0.75]
];

const T8_SITES: Vec3[] = [
  [0.25, 0.25, 0.25],
  [0.75, 0.25, 0.25],
  [0.25, 0.75, 0.25],
  [0.75, 0.75, 0.25],
  [0.25, 0.25, 0.75],
  [0.75, 0.25, 0.75],
  [0.25, 0.75, 0.75],
  [0.75, 0.75, 0.75]
];

/**
 * BCC alpha-Fe conventional cell: 8 corners + 1 body center (9 closed-cell sites, Z = 2, 8 NN edges).
 * Quarter-cell integer distance squared: d2 === 12 (sqrt(3)/2).
 */
export function buildBccCell(): LatticeUnitCell {
  const atoms: LatticeAtomSite[] = [];
  const bonds: Array<[number, number]> = [];
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      for (const z of [0, 1]) {
        atoms.push({ pos: [x, y, z], color: 0x6b7280, radius: 0.38, species: 'Fe' });
      }
    }
  }
  const centerIdx = atoms.length;
  atoms.push({ pos: [0.5, 0.5, 0.5], color: 0x9a3412, radius: 0.38, species: 'Fe' });
  for (let i = 0; i < centerIdx; i++) {
    bonds.push([i, centerIdx]);
  }
  return { atoms, bonds };
}

/**
 * ZnS (Sphalerite / zincblende, F-43m): S2- on FCC (14 closed sites, Z = 4),
 * Zn2+ in half the tetrahedral voids T4 (4 interior sites, Z = 4).
 * Total: 18 closed-cell sites, 16 unlike-ion NN edges (d2 === 3 on quarter-cell grid).
 */
export function buildZnSCell(): LatticeUnitCell {
  const graph = buildDiamondGraph();
  const atoms: LatticeAtomSite[] = graph.sites.map((site) =>
    site.kind === 'interior'
      ? { pos: site.frac, color: 0x64748b, radius: 0.25, species: 'Zn²⁺' }
      : { pos: site.frac, color: 0xd97706, radius: 0.36, species: 'S²⁻' }
  );
  return { atoms, bonds: graph.bonds };
}

/**
 * CaF2 (Fluorite, Fm-3m): Ca2+ on FCC (14 closed sites, Z = 4),
 * F- in ALL 8 tetrahedral voids T8 (8 interior sites, Z = 8).
 * Total: 22 closed-cell sites, 32 unlike-ion NN edges (d2 === 3 on quarter-cell grid).
 */
export function buildCaF2Cell(): LatticeUnitCell {
  const atoms: LatticeAtomSite[] = [
    ...CLOSED_FCC_SITES.map((pos) => ({
      pos,
      color: 0x475569,
      radius: 0.33,
      species: 'Ca²⁺'
    })),
    ...T8_SITES.map((pos) => ({
      pos,
      color: 0x16a34a,
      radius: 0.24,
      species: 'F⁻'
    }))
  ];

  const bonds: Array<[number, number]> = [];
  for (let i = 0; i < CLOSED_FCC_SITES.length; i++) {
    for (let j = CLOSED_FCC_SITES.length; j < atoms.length; j++) {
      const dx = Math.round((atoms[i].pos[0] - atoms[j].pos[0]) * 4);
      const dy = Math.round((atoms[i].pos[1] - atoms[j].pos[1]) * 4);
      const dz = Math.round((atoms[i].pos[2] - atoms[j].pos[2]) * 4);
      if (dx * dx + dy * dy + dz * dz === 3) {
        bonds.push([i, j]);
      }
    }
  }
  return { atoms, bonds };
}

/**
 * Rendered FCC octahedral interstitial markers (12 edge centers + 1 body center).
 * Effective weighted count per unit cell = 12 * (1/4) + 1 = 4.
 * Max hard-sphere radius ratio r/R = sqrt(2) - 1 ≈ 0.4142.
 */
export function fccOctahedralVoidMarkers(): InterstitialVoidSite[] {
  const coords: Vec3[] = [
    [0.5, 0.5, 0.5],
    // 4 edges along x
    [0.5, 0, 0],
    [0.5, 1, 0],
    [0.5, 0, 1],
    [0.5, 1, 1],
    // 4 edges along y
    [0, 0.5, 0],
    [1, 0.5, 0],
    [0, 0.5, 1],
    [1, 0.5, 1],
    // 4 edges along z
    [0, 0, 0.5],
    [1, 0, 0.5],
    [0, 1, 0.5],
    [1, 1, 0.5]
  ];
  return coords.map((pos) => ({ pos, kind: 'oct' }));
}

/**
 * Rendered FCC tetrahedral interstitial markers (all 8 interior quarter-cell sites).
 * Effective weighted count per unit cell = 8 * 1 = 8.
 * Max hard-sphere radius ratio r/R = sqrt(3/2) - 1 ≈ 0.2247.
 */
export function fccTetrahedralVoidMarkers(): InterstitialVoidSite[] {
  return T8_SITES.map((pos) => ({ pos, kind: 'tet' }));
}

/**
 * Crystallographic site weight inside a closed conventional unit cell [0,1]^3:
 * corner = 1/8, edge = 1/4, face = 1/2, interior = 1.
 */
export function fractionalSiteWeight(p: Vec3): number {
  let onBoundary = 0;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(p[k]) < 1e-6 || Math.abs(p[k] - 1) < 1e-6) {
      onBoundary++;
    }
  }
  if (onBoundary === 3) return 1 / 8;
  if (onBoundary === 2) return 1 / 4;
  if (onBoundary === 1) return 1 / 2;
  return 1;
}

export function computeWeightedCountBySpecies(atoms: LatticeAtomSite[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const a of atoms) {
    counts[a.species] = (counts[a.species] ?? 0) + fractionalSiteWeight(a.pos);
  }
  return counts;
}

/**
 * Computes exact periodic coordination number for each species in a cubic basis
 * by scanning periodic images in [-1, 0, 1]^3.
 */
export function computePeriodicCoordination(
  basis: Array<{ pos: Vec3; species: string }>,
  nnDist: number,
  unlikeOnly = false
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const ref of basis) {
    if (result[ref.species] !== undefined) continue;
    let cn = 0;
    for (let tx = -1; tx <= 1; tx++) {
      for (let ty = -1; ty <= 1; ty++) {
        for (let tz = -1; tz <= 1; tz++) {
          for (const other of basis) {
            if (unlikeOnly && other.species === ref.species) continue;
            const d = Math.hypot(
              other.pos[0] + tx - ref.pos[0],
              other.pos[1] + ty - ref.pos[1],
              other.pos[2] + tz - ref.pos[2]
            );
            if (Math.abs(d - nnDist) < 1e-4) cn++;
          }
        }
      }
    }
    result[ref.species] = cn;
  }
  return result;
}

export const BCC_BASIS = [
  { pos: [0, 0, 0] as Vec3, species: 'Fe' },
  { pos: [0.5, 0.5, 0.5] as Vec3, species: 'Fe' }
];

export const ZNS_BASIS = [
  ...F_BASIS.map((pos) => ({ pos, species: 'S²⁻' })),
  ...T4_SITES.map((pos) => ({ pos, species: 'Zn²⁺' }))
];

export const CAF2_BASIS = [
  ...F_BASIS.map((pos) => ({ pos, species: 'Ca²⁺' })),
  ...T8_SITES.map((pos) => ({ pos, species: 'F⁻' }))
];

export function bccPackingEfficiency(): number {
  return (Math.PI * Math.sqrt(3)) / 8;
}

export function znsPackingEfficiency(q = Math.sqrt(3 / 2) - 1): number {
  return ((Math.PI * Math.sqrt(3)) / 4) * ((q * q * q + 1) / Math.pow(1 + q, 3));
}

export function caf2PackingEfficiency(q = Math.sqrt(3) - 1): number {
  return ((Math.PI * Math.sqrt(3)) / 4) * ((q * q * q + 2) / Math.pow(1 + q, 3));
}

export const IDEAL_HCP_C_OVER_A = Math.sqrt(8 / 3); // 1.632993...

/**
 * Ideal HCP (Mg prototype, P6_3/mmc) hexagonal prism cell in Cartesian units (a = 1, c = sqrt(8/3)):
 * - 12 hexagon corner atoms (6 bottom y=0, 6 top y=c): weight 1/6 each -> 2 Mg
 * - 2 basal face-center atoms (bottom & top centers): weight 1/2 each -> 1 Mg
 * - 3 interior mid-layer (B-layer, y=c/2) atoms: weight 1 each -> 3 Mg
 * Total closed hexagonal prism: 17 sites, Z = 6 (primitive rhombic cell Z = 2), CN = 12, packing = 74.05%.
 * Note: Ideal c/a = sqrt(8/3) ≈ 1.633; experimental Mg is slightly compressed at c/a ≈ 1.624.
 */
export function buildHcpHexPrism(): {
  atoms: Array<{ pos: Vec3; color: number; radius: number; species: string; layer: 'A' | 'B' }>;
  prismEdges: Array<[Vec3, Vec3]>;
} {
  const c = IDEAL_HCP_C_OVER_A;
  const atoms: Array<{ pos: Vec3; color: number; radius: number; species: string; layer: 'A' | 'B' }> = [];
  const bottomRing: Vec3[] = [];
  const topRing: Vec3[] = [];

  for (let k = 0; k < 6; k++) {
    const ang = (k * Math.PI) / 3;
    const x = Math.cos(ang);
    const z = Math.sin(ang);
    bottomRing.push([x, 0, z]);
    topRing.push([x, c, z]);
    atoms.push({ pos: [x, 0, z], color: 0xb45309, radius: 0.34, species: 'Mg', layer: 'A' });
    atoms.push({ pos: [x, c, z], color: 0xb45309, radius: 0.34, species: 'Mg', layer: 'A' });
  }

  // Basal face centers (layer A)
  atoms.push({ pos: [0, 0, 0], color: 0xb45309, radius: 0.34, species: 'Mg', layer: 'A' });
  atoms.push({ pos: [0, c, 0], color: 0xb45309, radius: 0.34, species: 'Mg', layer: 'A' });

  // 3 interior B-layer atoms sitting at centroids of alternating A-layer triangles (30°, 150°, 270°)
  // Exact distance to every nearest A-layer atom = sqrt((1/3) + (c/2)^2) = sqrt(1/3 + 2/3) = 1.0000 a!
  const rMid = 1 / Math.sqrt(3);
  for (let k = 0; k < 3; k++) {
    const ang = ((4 * k + 1) * Math.PI) / 6;
    atoms.push({
      pos: [rMid * Math.cos(ang), c / 2, rMid * Math.sin(ang)],
      color: 0x0f766e,
      radius: 0.34,
      species: 'Mg',
      layer: 'B'
    });
  }

  const prismEdges: Array<[Vec3, Vec3]> = [];
  for (let k = 0; k < 6; k++) {
    const next = (k + 1) % 6;
    prismEdges.push([bottomRing[k], bottomRing[next]]);
    prismEdges.push([topRing[k], topRing[next]]);
    prismEdges.push([bottomRing[k], topRing[k]]);
  }

  return { atoms, prismEdges };
}

/**
 * Verifies exact periodic coordination number (CN = 12) for the ideal HCP primitive 2-atom basis:
 * a1 = (1, 0, 0), a2 = (1/2, 0, sqrt(3)/2), a3 = (0, sqrt(8/3), 0);
 * basis = (0,0,0) and (1/2, sqrt(8/3)/2, 1/(2*sqrt(3))).
 */
export function computeHcpPeriodicCN(): number {
  const c = IDEAL_HCP_C_OVER_A;
  const a1: Vec3 = [1, 0, 0];
  const a2: Vec3 = [0.5, 0, Math.sqrt(3) / 2];
  const a3: Vec3 = [0, c, 0];
  const basis: Vec3[] = [
    [0, 0, 0],
    [0.5, c / 2, 1 / (2 * Math.sqrt(3))]
  ];
  let cn = 0;
  for (let n1 = -1; n1 <= 1; n1++) {
    for (let n2 = -1; n2 <= 1; n2++) {
      for (let n3 = -1; n3 <= 1; n3++) {
        for (const b of basis) {
          const x = b[0] + n1 * a1[0] + n2 * a2[0] + n3 * a3[0];
          const y = b[1] + n1 * a1[1] + n2 * a2[1] + n3 * a3[1];
          const z = b[2] + n1 * a1[2] + n2 * a2[2] + n3 * a3[2];
          const d = Math.hypot(x, y, z);
          if (Math.abs(d - 1.0) < 1e-4) cn++;
        }
      }
    }
  }
  return cn;
}

export function hcpPackingEfficiency(): number {
  return (Math.PI * Math.sqrt(2)) / 6;
}

/**
 * Exact fractional-coordinate vertices in [0,1]^3 for cubic Miller planes (100), (110), and (111).
 */
export function cubicMillerPlaneVertices(plane: '100' | '110' | '111'): Vec3[] {
  if (plane === '100') {
    return [
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
      [1, 0, 1]
    ];
  }
  if (plane === '110') {
    return [
      [1, 0, 0],
      [0, 1, 0],
      [0, 1, 1],
      [1, 0, 1]
    ];
  }
  return [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ];
}
