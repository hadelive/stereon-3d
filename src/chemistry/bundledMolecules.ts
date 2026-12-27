import { buildDiamondGraph, extractAdamantaneCage } from './diamond';
import { addVec3, normVec3, scaleVec3, subVec3 } from './math';
import { BUILTIN_ETHANOL, deriveFormula, ParsedAtom, ParsedBond, ParsedMolecule } from './parsers';
import { Vec3 } from './types';

function makeMolecule(
  name: string,
  iupacName: string,
  molecularWeight: string,
  cid: number | undefined,
  rawAtoms: Array<[string, number, number, number]>,
  bonds: Array<[number, number, number]>
): ParsedMolecule {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const [, x, y, z] of rawAtoms) {
    cx += x;
    cy += y;
    cz += z;
  }
  const n = Math.max(1, rawAtoms.length);
  cx /= n;
  cy /= n;
  cz /= n;
  const atoms: ParsedAtom[] = rawAtoms.map(([element, x, y, z], index) => ({
    index,
    element,
    x: x - cx,
    y: y - cy,
    z: z - cz
  }));
  const parsedBonds: ParsedBond[] = bonds.map(([from, to, order]) => ({ from, to, order }));
  return {
    name,
    formula: deriveFormula(atoms),
    molecularWeight,
    iupacName,
    cid,
    source: 'builtin',
    dimension: 3,
    atoms,
    bonds: parsedBonds
  };
}

function buildWater(): ParsedMolecule {
  const r = 0.958;
  const half = (104.5 * Math.PI) / 360;
  return makeMolecule(
    'Water',
    'oxidane',
    '18.02 g/mol',
    962,
    [
      ['O', 0, 0, 0],
      ['H', r * Math.sin(half), r * Math.cos(half), 0],
      ['H', -r * Math.sin(half), r * Math.cos(half), 0]
    ],
    [
      [0, 1, 1],
      [0, 2, 1]
    ]
  );
}

function buildMethane(): ParsedMolecule {
  const s = 1.09 / Math.sqrt(3);
  return makeMolecule(
    'Methane',
    'methane',
    '16.04 g/mol',
    297,
    [
      ['C', 0, 0, 0],
      ['H', s, s, s],
      ['H', s, -s, -s],
      ['H', -s, s, -s],
      ['H', -s, -s, s]
    ],
    [
      [0, 1, 1],
      [0, 2, 1],
      [0, 3, 1],
      [0, 4, 1]
    ]
  );
}

function buildAmmonia(): ParsedMolecule {
  const r = 1.012;
  const tilt = (67.9 * Math.PI) / 180; // yields exact ~107.0° H-N-H
  const ringR = r * Math.sin(tilt);
  const y = -r * Math.cos(tilt);
  const raw: Array<[string, number, number, number]> = [['N', 0, 0, 0]];
  for (let k = 0; k < 3; k++) {
    const phi = (k * 2 * Math.PI) / 3;
    raw.push(['H', ringR * Math.cos(phi), y, ringR * Math.sin(phi)]);
  }
  return makeMolecule('Ammonia', 'azane', '17.03 g/mol', 222, raw, [
    [0, 1, 1],
    [0, 2, 1],
    [0, 3, 1]
  ]);
}

function buildBenzene(): ParsedMolecule {
  const rC = 1.397;
  const rH = 1.397 + 1.087;
  const raw: Array<[string, number, number, number]> = [];
  const bonds: Array<[number, number, number]> = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    raw.push(['C', rC * Math.cos(a), rC * Math.sin(a), 0]);
  }
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    raw.push(['H', rH * Math.cos(a), rH * Math.sin(a), 0]);
    bonds.push([k, (k + 1) % 6, 1.5]);
    bonds.push([k, k + 6, 1]);
  }
  return makeMolecule('Benzene', 'benzene', '78.11 g/mol', 241, raw, bonds);
}

function buildAceticAcid(): ParsedMolecule {
  return makeMolecule(
    'Acetic Acid',
    'acetic acid',
    '60.05 g/mol',
    176,
    [
      ['C', -1.362, -0.104, 0.0],
      ['C', 0.132, 0.088, 0.0],
      ['O', 0.684, 1.17, 0.0],
      ['O', 0.822, -1.074, 0.0],
      ['H', 1.771, -0.896, 0.0],
      ['H', -1.805, 0.891, 0.0],
      ['H', -1.688, -0.648, 0.889],
      ['H', -1.688, -0.648, -0.889]
    ],
    [
      [0, 1, 1],
      [1, 2, 2],
      [1, 3, 1],
      [3, 4, 1],
      [0, 5, 1],
      [0, 6, 1],
      [0, 7, 1]
    ]
  );
}

/**
 * Exact 3D Adamantane (C10H16) derived mathematically from the Diamond unit-cell C10 cage
 * (C-C = 1.54 Å, exact 109.47° tetrahedral geometry, 4 CH + 6 CH2 with 1.09 Å C-H bonds).
 */
function buildAdamantane(): ParsedMolecule {
  const graph = buildDiamondGraph();
  const cage = extractAdamantaneCage(graph);
  const latticeA = 3.567; // Experimental diamond lattice constant in Å (d_CC = sqrt(3)/4 * a = 1.5445 Å)

  const indexMap = new Map<number, number>();
  const cCoords: Vec3[] = [];
  const raw: Array<[string, number, number, number]> = [];
  const bonds: Array<[number, number, number]> = [];

  cage.carbonIndices.forEach((origIdx, newIdx) => {
    indexMap.set(origIdx, newIdx);
    const f = graph.sites[origIdx].frac;
    const p: Vec3 = [(f[0] - 0.5) * latticeA, (f[1] - 0.5) * latticeA, (f[2] - 0.5) * latticeA];
    cCoords.push(p);
    raw.push(['C', p[0], p[1], p[2]]);
  });

  const adj: number[][] = Array.from({ length: cCoords.length }, () => []);
  for (const [oi, oj] of cage.bonds) {
    const i = indexMap.get(oi)!;
    const j = indexMap.get(oj)!;
    bonds.push([i, j, 1]);
    adj[i].push(j);
    adj[j].push(i);
  }

  // Cap every degree-3 CH bridgehead (1 H) and degree-2 CH2 bridge (2 H) at exact tetrahedral vectors
  const chLen = 1.09;
  for (let i = 0; i < cCoords.length; i++) {
    const c = cCoords[i];
    const nbs = adj[i];
    if (nbs.length === 3) {
      let sum: Vec3 = [0, 0, 0];
      for (const nb of nbs) {
        sum = addVec3(sum, normVec3(subVec3(cCoords[nb], c)));
      }
      const hDir = normVec3(scaleVec3(sum, -1));
      const hPos = addVec3(c, scaleVec3(hDir, chLen));
      const hIdx = raw.length;
      raw.push(['H', hPos[0], hPos[1], hPos[2]]);
      bonds.push([i, hIdx, 1]);
    } else if (nbs.length === 2) {
      const u1 = normVec3(subVec3(cCoords[nbs[0]], c));
      const u2 = normVec3(subVec3(cCoords[nbs[1]], c));
      const bisectorOut = normVec3(scaleVec3(addVec3(u1, u2), -1));
      const perp: Vec3 = normVec3([
        u1[1] * u2[2] - u1[2] * u2[1],
        u1[2] * u2[0] - u1[0] * u2[2],
        u1[0] * u2[1] - u1[1] * u2[0]
      ]);
      const halfTet = (109.4712 * Math.PI) / 360;
      const cosH = Math.cos(halfTet);
      const sinH = Math.sin(halfTet);
      for (const sign of [1, -1]) {
        const hDir = normVec3(
          addVec3(scaleVec3(bisectorOut, cosH), scaleVec3(perp, sign * sinH))
        );
        const hPos = addVec3(c, scaleVec3(hDir, chLen));
        const hIdx = raw.length;
        raw.push(['H', hPos[0], hPos[1], hPos[2]]);
        bonds.push([i, hIdx, 1]);
      }
    }
  }

  return makeMolecule('Adamantane', 'adamantane', '136.23 g/mol', 9238, raw, bonds);
}

function buildCyclohexaneChair(): ParsedMolecule {
  // Idealized D3d chair cyclohexane (C-C = 1.54 Å, tetrahedral angles)
  const r = 1.452;
  const dz = 0.256;
  const raw: Array<[string, number, number, number]> = [];
  const bonds: Array<[number, number, number]> = [];
  const cPts: Vec3[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const y = k % 2 === 0 ? dz : -dz;
    const p: Vec3 = [r * Math.cos(a), y, r * Math.sin(a)];
    cPts.push(p);
    raw.push(['C', p[0], p[1], p[2]]);
  }
  for (let k = 0; k < 6; k++) {
    bonds.push([k, (k + 1) % 6, 1]);
  }
  for (let k = 0; k < 6; k++) {
    const c = cPts[k];
    const prev = cPts[(k + 5) % 6];
    const next = cPts[(k + 1) % 6];
    const u1 = normVec3(subVec3(prev, c));
    const u2 = normVec3(subVec3(next, c));
    const out = normVec3(scaleVec3(addVec3(u1, u2), -1));
    const axSign = k % 2 === 0 ? 1 : -1;
    const hAx = addVec3(c, [0, axSign * 1.09, 0]);
    const eqDir = normVec3([out[0], -axSign * 0.34, out[2]]);
    const hEq = addVec3(c, scaleVec3(eqDir, 1.09));
    const idx1 = raw.length;
    raw.push(['H', hAx[0], hAx[1], hAx[2]]);
    const idx2 = raw.length;
    raw.push(['H', hEq[0], hEq[1], hEq[2]]);
    bonds.push([k, idx1, 1]);
    bonds.push([k, idx2, 1]);
  }
  return makeMolecule('Cyclohexane', 'cyclohexane', '84.16 g/mol', 8078, raw, bonds);
}

function buildUrea(): ParsedMolecule {
  return makeMolecule(
    'Urea',
    'urea',
    '60.06 g/mol',
    1176,
    [
      ['C', 0.0, 0.14, 0.0],
      ['O', 0.0, 1.38, 0.0],
      ['N', -1.16, -0.56, 0.0],
      ['N', 1.16, -0.56, 0.0],
      ['H', -2.02, -0.04, 0.0],
      ['H', -1.18, -1.56, 0.0],
      ['H', 2.02, -0.04, 0.0],
      ['H', 1.18, -1.56, 0.0]
    ],
    [
      [0, 1, 2],
      [0, 2, 1],
      [0, 3, 1],
      [2, 4, 1],
      [2, 5, 1],
      [3, 6, 1],
      [3, 7, 1]
    ]
  );
}

export const BUNDLED_MOLECULES: readonly ParsedMolecule[] = [
  BUILTIN_ETHANOL,
  buildAdamantane(),
  buildBenzene(),
  buildCyclohexaneChair(),
  buildAceticAcid(),
  buildUrea(),
  buildWater(),
  buildMethane(),
  buildAmmonia()
];

const BUNDLED_BY_NAME = new Map<string, ParsedMolecule>();
for (const mol of BUNDLED_MOLECULES) {
  BUNDLED_BY_NAME.set(mol.name.toLowerCase(), mol);
  if (mol.iupacName) BUNDLED_BY_NAME.set(mol.iupacName.toLowerCase(), mol);
  if (mol.cid !== undefined) BUNDLED_BY_NAME.set(String(mol.cid), mol);
}

// Strict case-sensitive SMILES lookup (e.g. 'c1ccccc1' Benzene != 'C1CCCCC1' Cyclohexane!)
const BUNDLED_BY_EXACT_SMILES = new Map<string, ParsedMolecule>([
  ['CCO', BUILTIN_ETHANOL],
  ['c1ccccc1', BUNDLED_BY_NAME.get('benzene')!],
  ['C1CCCCC1', BUNDLED_BY_NAME.get('cyclohexane')!],
  ['CC(=O)O', BUNDLED_BY_NAME.get('acetic acid')!],
  ['NC(=O)N', BUNDLED_BY_NAME.get('urea')!],
  ['O', BUNDLED_BY_NAME.get('water')!],
  ['C', BUNDLED_BY_NAME.get('methane')!],
  ['N', BUNDLED_BY_NAME.get('ammonia')!]
]);

const BUNDLED_BY_FORMULA = new Map<string, ParsedMolecule>([
  ['h2o', BUNDLED_BY_NAME.get('water')!],
  ['nh3', BUNDLED_BY_NAME.get('ammonia')!],
  ['ch4', BUNDLED_BY_NAME.get('methane')!]
]);

export function findBundledMolecule(
  rawQuery: string,
  mode: 'auto' | 'name' | 'smiles' | 'cid' = 'auto'
): ParsedMolecule | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;
  if (mode === 'smiles') {
    return BUNDLED_BY_EXACT_SMILES.get(trimmed) ?? null;
  }
  if (mode === 'cid') {
    return /^\d+$/.test(trimmed) ? (BUNDLED_BY_NAME.get(trimmed) ?? null) : null;
  }
  // Exact SMILES match takes priority in auto mode so case-sensitive SMILES never collides with lowercased names
  const exactSmiles = BUNDLED_BY_EXACT_SMILES.get(trimmed);
  if (exactSmiles) return exactSmiles;
  const lower = trimmed.toLowerCase();
  return BUNDLED_BY_NAME.get(lower) ?? BUNDLED_BY_FORMULA.get(lower) ?? null;
}
