import type { Vec3 } from './types';

export interface DiamondSite {
  id: string;
  frac: Vec3;
  kind: 'corner' | 'face' | 'interior';
}

export interface DiamondGraph {
  sites: DiamondSite[];
  bonds: Array<[number, number]>;
}

export interface AdamantaneCage {
  carbonIndices: number[];
  bonds: Array<[number, number]>;
  hydrogenCount: number;
  degreeThreeCount: number;
  degreeTwoCount: number;
}

const CORNER_SITES: Vec3[] = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1],
  [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]
];

const FACE_SITES: Vec3[] = [
  [0.5, 0.5, 0], [0.5, 0.5, 1], [0.5, 0, 0.5],
  [0.5, 1, 0.5], [0, 0.5, 0.5], [1, 0.5, 0.5]
];

const INTERIOR_SITES: Vec3[] = [
  [0.25, 0.25, 0.25],
  [0.75, 0.75, 0.25],
  [0.75, 0.25, 0.75],
  [0.25, 0.75, 0.75]
];

/**
 * Pure conventional diamond cubic unit-cell graph (18 physical sites: 8 corners,
 * 6 face centers, 4 interior tetrahedral sites; Z = 8 effective carbons per cell).
 */
export function buildDiamondGraph(): DiamondGraph {
  const sites: DiamondSite[] = [
    ...CORNER_SITES.map((frac, idx) => ({ id: `c_corner_${idx}`, frac, kind: 'corner' as const })),
    ...FACE_SITES.map((frac, idx) => ({ id: `c_face_${idx}`, frac, kind: 'face' as const })),
    ...INTERIOR_SITES.map((frac, idx) => ({ id: `c_int_${idx}`, frac, kind: 'interior' as const }))
  ];

  const bondDist = Math.sqrt(3) / 4;
  const bonds: Array<[number, number]> = [];
  for (let i = 0; i < sites.length; i++) {
    for (let j = i + 1; j < sites.length; j++) {
      const a = sites[i].frac;
      const b = sites[j].frac;
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (Math.abs(d - bondDist) < 0.03) {
        bonds.push([i, j]);
      }
    }
  }
  return { sites, bonds };
}

/**
 * Extracts the exact C10 adamantane carbon skeleton embedded in the conventional diamond unit cell:
 * the 6 face-centered sites (CH2 bridges, deg 2) + 4 interior tetrahedral sites (CH bridgeheads, deg 3)
 * form 10 vertices, 12 internal C-C bonds, and 16 open valences (C10H16 when capped with H).
 */
export function extractAdamantaneCage(graph: DiamondGraph): AdamantaneCage {
  const carbonIndices: number[] = [];
  const selectedSet = new Set<number>();
  graph.sites.forEach((site, idx) => {
    if (site.kind !== 'corner') {
      carbonIndices.push(idx);
      selectedSet.add(idx);
    }
  });

  const bonds = graph.bonds.filter(([i, j]) => selectedSet.has(i) && selectedSet.has(j));
  const degree = new Map<number, number>();
  for (const idx of carbonIndices) degree.set(idx, 0);
  for (const [i, j] of bonds) {
    degree.set(i, (degree.get(i) ?? 0) + 1);
    degree.set(j, (degree.get(j) ?? 0) + 1);
  }

  let hydrogenCount = 0;
  let degreeThreeCount = 0;
  let degreeTwoCount = 0;
  for (const idx of carbonIndices) {
    const deg = degree.get(idx) ?? 0;
    hydrogenCount += Math.max(0, 4 - deg);
    if (deg === 3) degreeThreeCount += 1;
    if (deg === 2) degreeTwoCount += 1;
  }

  return {
    carbonIndices,
    bonds,
    hydrogenCount,
    degreeThreeCount,
    degreeTwoCount
  };
}
