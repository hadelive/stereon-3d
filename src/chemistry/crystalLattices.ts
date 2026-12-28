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
