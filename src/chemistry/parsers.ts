export interface ParsedAtom {
  index: number;
  element: string;
  x: number;
  y: number;
  z: number;
}

export interface ParsedBond {
  from: number;
  to: number;
  order: number; // 1, 2, 3, or 1.5 (aromatic)
}

export type QueryMode = 'auto' | 'name' | 'smiles' | 'cid';

export interface ParsedMolecule {
  name: string;
  formula: string;
  molecularWeight?: string;
  iupacName?: string;
  cid?: number;
  source: 'pubchem' | 'file' | 'builtin';
  /** Distinguishes genuine 3D physical coordinates from planar 2D schematics */
  dimension: 2 | 3;
  /** True when connectivity was inferred from interatomic distances (e.g. XYZ) */
  bondsInferred?: boolean;
  atoms: ParsedAtom[];
  bonds: ParsedBond[];
}

export interface ExtendedElementStyle {
  symbol: string;
  color: number;
  hex: string;
  radius: number;
  vdwRadius: number;
  covalentRadius: number;
  atomicNumber: number;
}

const DEFAULT_ELEMENT: ExtendedElementStyle = {
  symbol: 'X',
  color: 0x64748b,
  hex: '#64748b',
  radius: 0.42,
  vdwRadius: 1.75,
  covalentRadius: 0.85,
  atomicNumber: 0
};

export const PERIODIC_STYLES: Record<string, ExtendedElementStyle> = {
  H: { symbol: 'H', color: 0xf7f5ef, hex: '#f7f5ef', radius: 0.24, vdwRadius: 1.2, covalentRadius: 0.31, atomicNumber: 1 },
  He: { symbol: 'He', color: 0xd9ffff, hex: '#d9ffff', radius: 0.3, vdwRadius: 1.4, covalentRadius: 0.28, atomicNumber: 2 },
  Li: { symbol: 'Li', color: 0x7b3fb8, hex: '#7b3fb8', radius: 0.44, vdwRadius: 1.82, covalentRadius: 1.28, atomicNumber: 3 },
  Be: { symbol: 'Be', color: 0x65a30d, hex: '#65a30d', radius: 0.4, vdwRadius: 1.53, covalentRadius: 0.96, atomicNumber: 4 },
  B: { symbol: 'B', color: 0xd97757, hex: '#d97757', radius: 0.4, vdwRadius: 1.92, covalentRadius: 0.84, atomicNumber: 5 },
  C: { symbol: 'C', color: 0x2c2d31, hex: '#2c2d31', radius: 0.4, vdwRadius: 1.7, covalentRadius: 0.76, atomicNumber: 6 },
  N: { symbol: 'N', color: 0x2455b8, hex: '#2455b8', radius: 0.39, vdwRadius: 1.55, covalentRadius: 0.71, atomicNumber: 7 },
  O: { symbol: 'O', color: 0xcf3726, hex: '#cf3726', radius: 0.38, vdwRadius: 1.52, covalentRadius: 0.66, atomicNumber: 8 },
  F: { symbol: 'F', color: 0x4d9f3c, hex: '#4d9f3c', radius: 0.35, vdwRadius: 1.47, covalentRadius: 0.57, atomicNumber: 9 },
  Ne: { symbol: 'Ne', color: 0x93c5fd, hex: '#93c5fd', radius: 0.35, vdwRadius: 1.54, covalentRadius: 0.58, atomicNumber: 10 },
  Na: { symbol: 'Na', color: 0x7b3fb8, hex: '#7b3fb8', radius: 0.52, vdwRadius: 2.27, covalentRadius: 1.66, atomicNumber: 11 },
  Mg: { symbol: 'Mg', color: 0x16a34a, hex: '#16a34a', radius: 0.48, vdwRadius: 1.73, covalentRadius: 1.41, atomicNumber: 12 },
  Al: { symbol: 'Al', color: 0x64748b, hex: '#64748b', radius: 0.48, vdwRadius: 1.84, covalentRadius: 1.21, atomicNumber: 13 },
  Si: { symbol: 'Si', color: 0xb48c64, hex: '#b48c64', radius: 0.48, vdwRadius: 2.1, covalentRadius: 1.11, atomicNumber: 14 },
  P: { symbol: 'P', color: 0xd97706, hex: '#d97706', radius: 0.46, vdwRadius: 1.8, covalentRadius: 1.07, atomicNumber: 15 },
  S: { symbol: 'S', color: 0xca8a04, hex: '#ca8a04', radius: 0.47, vdwRadius: 1.8, covalentRadius: 1.05, atomicNumber: 16 },
  Cl: { symbol: 'Cl', color: 0x1a7f46, hex: '#1a7f46', radius: 0.48, vdwRadius: 1.75, covalentRadius: 1.02, atomicNumber: 17 },
  Ar: { symbol: 'Ar', color: 0x60a5fa, hex: '#60a5fa', radius: 0.45, vdwRadius: 1.88, covalentRadius: 1.06, atomicNumber: 18 },
  K: { symbol: 'K', color: 0x6d28d9, hex: '#6d28d9', radius: 0.56, vdwRadius: 2.75, covalentRadius: 2.03, atomicNumber: 19 },
  Ca: { symbol: 'Ca', color: 0x15803d, hex: '#15803d', radius: 0.54, vdwRadius: 2.31, covalentRadius: 1.76, atomicNumber: 20 },
  Ti: { symbol: 'Ti', color: 0x64748b, hex: '#64748b', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.6, atomicNumber: 22 },
  Cr: { symbol: 'Cr', color: 0x3b82f6, hex: '#3b82f6', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.39, atomicNumber: 24 },
  Mn: { symbol: 'Mn', color: 0x7c3aed, hex: '#7c3aed', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.39, atomicNumber: 25 },
  Fe: { symbol: 'Fe', color: 0xb45309, hex: '#b45309', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.32, atomicNumber: 26 },
  Co: { symbol: 'Co', color: 0xbe185d, hex: '#be185d', radius: 0.5, vdwRadius: 2.0, covalentRadius: 1.26, atomicNumber: 27 },
  Ni: { symbol: 'Ni', color: 0x15803d, hex: '#15803d', radius: 0.5, vdwRadius: 1.63, covalentRadius: 1.24, atomicNumber: 28 },
  Cu: { symbol: 'Cu', color: 0xb85c2b, hex: '#b85c2b', radius: 0.5, vdwRadius: 1.4, covalentRadius: 1.32, atomicNumber: 29 },
  Zn: { symbol: 'Zn', color: 0x475569, hex: '#475569', radius: 0.5, vdwRadius: 1.39, covalentRadius: 1.22, atomicNumber: 30 },
  As: { symbol: 'As', color: 0x9333ea, hex: '#9333ea', radius: 0.49, vdwRadius: 1.85, covalentRadius: 1.19, atomicNumber: 33 },
  Se: { symbol: 'Se', color: 0xd97706, hex: '#d97706', radius: 0.5, vdwRadius: 1.9, covalentRadius: 1.2, atomicNumber: 34 },
  Br: { symbol: 'Br', color: 0x8f3414, hex: '#8f3414', radius: 0.52, vdwRadius: 1.85, covalentRadius: 1.2, atomicNumber: 35 },
  Kr: { symbol: 'Kr', color: 0x3b82f6, hex: '#3b82f6', radius: 0.5, vdwRadius: 2.02, covalentRadius: 1.16, atomicNumber: 36 },
  Pd: { symbol: 'Pd', color: 0x0f766e, hex: '#0f766e', radius: 0.54, vdwRadius: 1.63, covalentRadius: 1.39, atomicNumber: 46 },
  Ag: { symbol: 'Ag', color: 0x94a3b8, hex: '#94a3b8', radius: 0.54, vdwRadius: 1.72, covalentRadius: 1.45, atomicNumber: 47 },
  Sn: { symbol: 'Sn', color: 0x475569, hex: '#475569', radius: 0.54, vdwRadius: 2.17, covalentRadius: 1.39, atomicNumber: 50 },
  I: { symbol: 'I', color: 0x6b21a8, hex: '#6b21a8', radius: 0.56, vdwRadius: 1.98, covalentRadius: 1.39, atomicNumber: 53 },
  Xe: { symbol: 'Xe', color: 0x2563eb, hex: '#2563eb', radius: 0.54, vdwRadius: 2.16, covalentRadius: 1.4, atomicNumber: 54 },
  Cs: { symbol: 'Cs', color: 0x6d28d9, hex: '#6d28d9', radius: 0.6, vdwRadius: 3.43, covalentRadius: 2.44, atomicNumber: 55 },
  Ba: { symbol: 'Ba', color: 0x15803d, hex: '#15803d', radius: 0.58, vdwRadius: 2.68, covalentRadius: 2.15, atomicNumber: 56 },
  Pt: { symbol: 'Pt', color: 0x64748b, hex: '#64748b', radius: 0.54, vdwRadius: 1.75, covalentRadius: 1.36, atomicNumber: 78 },
  Au: { symbol: 'Au', color: 0xca8a04, hex: '#ca8a04', radius: 0.54, vdwRadius: 1.66, covalentRadius: 1.36, atomicNumber: 79 },
  Hg: { symbol: 'Hg', color: 0x64748b, hex: '#64748b', radius: 0.54, vdwRadius: 1.55, covalentRadius: 1.32, atomicNumber: 80 },
  Pb: { symbol: 'Pb', color: 0x334155, hex: '#334155', radius: 0.56, vdwRadius: 2.02, covalentRadius: 1.46, atomicNumber: 82 }
};

export function getElementStyle(sym: string): ExtendedElementStyle {
  const norm = sym.charAt(0).toUpperCase() + sym.slice(1).toLowerCase();
  return PERIODIC_STYLES[norm] ?? { ...DEFAULT_ELEMENT, symbol: norm };
}

/**
 * Common Vietnamese chemical name aliases -> standard IUPAC/English PubChem query.
 */
const VI_ALIASES: Record<string, string> = {
  'nuoc': 'water',
  'nước': 'water',
  'amoniac': 'ammonia',
  'metan': 'methane',
  'etan': 'ethane',
  'etilen': 'ethylene',
  'axetilen': 'acetylene',
  'benzen': 'benzene',
  'toluen': 'toluene',
  'phenol': 'phenol',
  'etanol': 'ethanol',
  'rượu etylic': 'ethanol',
  'ruou etylic': 'ethanol',
  'metanol': 'methanol',
  'axit axetic': 'acetic acid',
  'axit fomic': 'formic acid',
  'axit sunfuric': 'sulfuric acid',
  'axit nitric': 'nitric acid',
  'axit photphoric': 'phosphoric acid',
  'axeton': 'acetone',
  'glucozo': 'glucose',
  'glucozơ': 'glucose',
  'fructozo': 'fructose',
  'saccarozo': 'sucrose',
  'saccarozơ': 'sucrose',
  'cafein': 'caffeine',
  'cà phê': 'caffeine',
  'vitamin c': 'ascorbic acid',
  'axit ascorbic': 'ascorbic acid',
  'paracetamol': 'acetaminophen',
  'ure': 'urea',
  'anilin': 'aniline',
  'glixerol': 'glycerol',
  'axit lactic': 'lactic acid',
  'axit citric': 'citric acid',
  'axit xitric': 'citric acid'
};

export function normalizeChemQuery(raw: string): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  return VI_ALIASES[lower] ?? trimmed;
}

function centerAtoms(atoms: ParsedAtom[]): ParsedAtom[] {
  if (atoms.length === 0) return atoms;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const a of atoms) {
    cx += a.x;
    cy += a.y;
    cz += a.z;
  }
  cx /= atoms.length;
  cy /= atoms.length;
  cz /= atoms.length;
  return atoms.map((a) => ({
    ...a,
    x: a.x - cx,
    y: a.y - cy,
    z: a.z - cz
  }));
}

function deriveFormula(atoms: ParsedAtom[]): string {
  const counts: Record<string, number> = {};
  for (const a of atoms) {
    counts[a.element] = (counts[a.element] ?? 0) + 1;
  }
  const order: string[] = [];
  if (counts.C) order.push('C');
  if (counts.H) order.push('H');
  for (const k of Object.keys(counts).sort()) {
    if (k !== 'C' && k !== 'H') order.push(k);
  }
  const subDigits = '₀₁₂₃₄₅₆₇₈₉';
  const toSub = (n: number) =>
    n === 1 ? '' : String(n).replace(/\d/g, (d) => subDigits[Number(d)]);
  return order.map((el) => `${el}${toSub(counts[el])}`).join('');
}

/**
 * Parses standard MDL Molfile / SDF (V2000) returned by PubChem or ChemDraw/Avogadro.
 * Strictly validates atom block completeness and detects 2D vs 3D dimensionality.
 */
export function parseSdfV2000(
  text: string,
  name: string,
  source: 'pubchem' | 'file' | 'builtin',
  forcedDimension?: 2 | 3
): ParsedMolecule {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let countsIdx = -1;
  for (let i = 0; i < Math.min(12, lines.length); i++) {
    if (lines[i].includes('V2000')) {
      countsIdx = i;
      break;
    }
  }
  if (countsIdx < 0) {
    if (lines.slice(0, 12).some((l) => l.includes('V3000'))) {
      throw new Error('Hiện chỉ hỗ trợ định dạng MDL V2000 (.sdf/.mol); V3000 chưa được hỗ trợ.');
    }
    countsIdx = 3;
  }

  const countsLine = lines[countsIdx] ?? '';
  const atomCount = parseInt(countsLine.slice(0, 3).trim(), 10);
  const bondCount = parseInt(countsLine.slice(3, 6).trim(), 10);

  if (!Number.isFinite(atomCount) || atomCount <= 0) {
    throw new Error('Không đọc được dòng đếm nguyên tử V2000 (.sdf / .mol).');
  }
  if (countsIdx + 1 + atomCount > lines.length) {
    throw new Error(`File V2000 bị cắt ngắn: khai báo ${atomCount} nguyên tử nhưng không đủ dòng dữ liệu.`);
  }

  // Inspect line 2 (header program/timestamp line) for explicit "2D" or "3D" dimensional code
  const headerLine = countsIdx >= 2 ? lines[countsIdx - 2] ?? '' : '';
  const colDim = headerLine.slice(20, 22).trim().toUpperCase();
  const dimToken =
    colDim === '2D' || colDim === '3D'
      ? colDim
      : /\b2D\b/i.test(headerLine)
        ? '2D'
        : /\b3D\b/i.test(headerLine)
          ? '3D'
          : '';

  const rawAtoms: ParsedAtom[] = [];
  let maxAbsZ = 0;
  for (let i = 0; i < atomCount; i++) {
    const line = lines[countsIdx + 1 + i];
    if (!line || line.length < 32) {
      throw new Error(`File V2000 lỗi tại dòng nguyên tử #${i + 1}: thiếu tọa độ hoặc ký hiệu nguyên tố.`);
    }
    const xStr = line.slice(0, 10).trim();
    const yStr = line.slice(10, 20).trim();
    const zStr = line.slice(20, 30).trim();
    const rawEl = line.slice(31, 34).trim();
    if (!xStr || !yStr || !zStr) {
      throw new Error(`File V2000 lỗi tại nguyên tử #${i + 1}: ô tọa độ bị bỏ trống.`);
    }
    const x = Number(xStr);
    const y = Number(yStr);
    const z = Number(zStr);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !/^[A-Za-z]{1,2}$/.test(rawEl)) {
      throw new Error(`File V2000 lỗi tại nguyên tử #${i + 1}: tọa độ hoặc nguyên tố không hợp lệ.`);
    }
    maxAbsZ = Math.max(maxAbsZ, Math.abs(z));
    rawAtoms.push({
      index: i,
      element: rawEl.charAt(0).toUpperCase() + rawEl.slice(1).toLowerCase(),
      x,
      y,
      z
    });
  }

  const bonds: ParsedBond[] = [];
  const bondStart = countsIdx + 1 + atomCount;
  const expectedBonds = Number.isFinite(bondCount) && bondCount > 0 ? bondCount : 0;
  for (let i = 0; i < expectedBonds; i++) {
    const line = lines[bondStart + i];
    if (!line || line.length < 9) {
      throw new Error(`File V2000 bị cắt ngắn tại dòng liên kết #${i + 1}.`);
    }
    const a1Str = line.slice(0, 3).trim();
    const a2Str = line.slice(3, 6).trim();
    const ordStr = line.slice(6, 9).trim();
    const a1 = parseInt(a1Str, 10) - 1;
    const a2 = parseInt(a2Str, 10) - 1;
    const rawOrder = parseInt(ordStr, 10);
    if (
      !Number.isFinite(a1) ||
      !Number.isFinite(a2) ||
      a1 < 0 ||
      a2 < 0 ||
      a1 >= rawAtoms.length ||
      a2 >= rawAtoms.length ||
      a1 === a2
    ) {
      throw new Error(`File V2000 lỗi liên kết #${i + 1}: chỉ số nguyên tử nằm ngoài phạm vi.`);
    }
    if (![1, 2, 3, 4].includes(rawOrder)) {
      throw new Error(`File V2000 lỗi liên kết #${i + 1}: bậc liên kết không được hỗ trợ (${ordStr}).`);
    }
    bonds.push({
      from: a1,
      to: a2,
      order: rawOrder === 4 ? 1.5 : rawOrder
    });
  }

  // Unmarked planar MOL/SDF files (all z = 0 with >3 atoms and no explicit '3D' tag) are treated as 2D!
  const dimension: 2 | 3 =
    forcedDimension ??
    (dimToken === '2D'
      ? 2
      : dimToken === '3D'
        ? 3
        : maxAbsZ < 1e-4 && rawAtoms.length > 3
          ? 2
          : 3);

  const atoms = centerAtoms(rawAtoms);
  return {
    name,
    formula: deriveFormula(atoms),
    source,
    dimension,
    atoms,
    bonds
  };
}

/**
 * Parses standard XYZ coordinates (xTB / ORCA / Gaussian output) and infers bonds from covalent radii.
 * Strictly preserves blank comment lines (line 2 of XYZ spec) so the first atom is never dropped!
 */
export function parseXyz(text: string, name: string): ParsedMolecule {
  const allLines = text.replace(/\r\n/g, '\n').split('\n');

  // Skip only leading blank lines before the atom-count header
  let start = 0;
  while (start < allLines.length && allLines[start].trim() === '') {
    start++;
  }

  if (start + 2 >= allLines.length) {
    throw new Error('File .xyz không hợp lệ (cần tối thiểu dòng số nguyên tử, dòng ghi chú và tọa độ).');
  }

  const countStr = allLines[start].trim();
  if (!/^\d+$/.test(countStr)) {
    throw new Error(`Dòng đầu tiên của file .xyz phải là số lượng nguyên tử (nhận được "${countStr}").`);
  }
  const count = parseInt(countStr, 10);
  if (count <= 0) {
    throw new Error('Số lượng nguyên tử trong file .xyz phải lớn hơn 0.');
  }

  // Line `start + 1` is ALWAYS the mandatory XYZ comment line (may legitimately be blank!)
  const atomStart = start + 2;
  const rawAtoms: ParsedAtom[] = [];
  for (let i = 0; i < count; i++) {
    const line = allLines[atomStart + i];
    if (line === undefined) {
      throw new Error(`File .xyz bị thiếu tọa độ (khai báo ${count} nguyên tử nhưng chỉ có ${i}).`);
    }
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4) {
      throw new Error(`File .xyz lỗi ở nguyên tử #${i + 1}: cần đủ 4 cột (Nguyên tố X Y Z).`);
    }
    const rawEl = parts[0];
    if (!/^[A-Za-z]{1,2}$/.test(rawEl)) {
      throw new Error(`Ký hiệu nguyên tố không hợp lệ ở nguyên tử #${i + 1}: "${rawEl}".`);
    }
    const el = rawEl.charAt(0).toUpperCase() + rawEl.slice(1).toLowerCase();
    const x = Number(parts[1]);
    const y = Number(parts[2]);
    const z = Number(parts[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error(`Tọa độ không phải số hợp lệ ở nguyên tử #${i + 1}.`);
    }
    rawAtoms.push({ index: rawAtoms.length, element: el, x, y, z });
  }

  const atoms = centerAtoms(rawAtoms);
  const bonds: ParsedBond[] = [];
  for (let i = 0; i < atoms.length; i++) {
    const rA = getElementStyle(atoms[i].element).covalentRadius;
    for (let j = i + 1; j < atoms.length; j++) {
      const rB = getElementStyle(atoms[j].element).covalentRadius;
      const d = Math.hypot(
        atoms[i].x - atoms[j].x,
        atoms[i].y - atoms[j].y,
        atoms[i].z - atoms[j].z
      );
      if (d > 0.4 && d <= (rA + rB) * 1.24) {
        bonds.push({ from: i, to: j, order: 1 });
      }
    }
  }

  return {
    name,
    formula: deriveFormula(atoms),
    source: 'file',
    dimension: 3,
    bondsInferred: true,
    atoms,
    bonds
  };
}

/**
 * Heuristic SMILES detector for Auto mode: catches explicit SMILES syntax AND compact
 * linear organic-subset chains like "CCO", "CCN", "CCC", "CCOCC", "CCCl", "c1ccccc1".
 */
export function looksLikeSmiles(q: string): boolean {
  if (/\s/.test(q) || q.length < 2) return false;
  if (/[=()[\]#@\\/]/.test(q)) return true;
  // Aromatic ring SMILES (e.g. c1ccccc1, c1ccncc1)
  if (/^[a-z0-9]+$/.test(q) && /\d/.test(q) && /[cnos]/.test(q)) return true;
  // Short linear organic-subset SMILES containing only organic uppercase symbols (C, N, O, S, P, F, Cl, Br, I)
  // e.g. CCO (ethanol), CCN (ethylamine), CCCO (propanol), CCOCC (diethyl ether)
  if (/^(?:Cl|Br|[CNOSPFI])+$/.test(q) && q.includes('C') && q.length >= 2) return true;
  return false;
}

/**
 * Fetches a 3D conformer (or honest 2D fallback flagged with dimension = 2) + metadata
 * from PubChem PUG REST with explicit query mode and AbortSignal support.
 */
export async function fetchMoleculeFromPubChem(
  rawQuery: string,
  mode: QueryMode = 'auto',
  signal?: AbortSignal
): Promise<ParsedMolecule> {
  const trimmed = rawQuery.trim();
  const query = mode === 'smiles' || mode === 'cid' ? trimmed : normalizeChemQuery(trimmed);
  const encoded = encodeURIComponent(query);

  let tryPaths: string[];
  if (mode === 'cid') {
    if (!/^\d+$/.test(query)) {
      throw new Error(`CID phải là số nguyên dương (nhận được "${rawQuery}").`);
    }
    tryPaths = [`cid/${encoded}`];
  } else if (mode === 'smiles') {
    tryPaths = [`smiles/${encoded}`];
  } else if (mode === 'name') {
    tryPaths = [`name/${encoded}`];
  } else {
    const isCid = /^\d+$/.test(query);
    const isSmiles = !isCid && looksLikeSmiles(query);
    tryPaths = isCid
      ? [`cid/${encoded}`]
      : isSmiles
        ? [`smiles/${encoded}`, `name/${encoded}`]
        : [`name/${encoded}`, `smiles/${encoded}`];
  }

  let sdfText: string | null = null;
  let matchedPath = tryPaths[0];
  let fetchedDimension: 2 | 3 = 3;

  for (const path of tryPaths) {
    const res3d = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${path}/SDF?record_type=3d`,
      { signal }
    );
    if (res3d.ok) {
      sdfText = await res3d.text();
      matchedPath = path;
      fetchedDimension = 3;
      break;
    }
  }

  if (!sdfText) {
    // Fallback to 2D SDF if PubChem lacks a 3D conformer (e.g. transition-metal complexes like cisplatin)
    for (const path of tryPaths) {
      const res2d = await fetch(
        `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${path}/SDF`,
        { signal }
      );
      if (res2d.ok) {
        sdfText = await res2d.text();
        matchedPath = path;
        fetchedDimension = 2;
        break;
      }
    }
  }

  if (!sdfText) {
    throw new Error(`Không tìm thấy chất "${rawQuery}" trong cơ sở dữ liệu PubChem.`);
  }

  const parsed = parseSdfV2000(sdfText, trimmed, 'pubchem', fetchedDimension);

  try {
    const propRes = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${matchedPath}/property/MolecularFormula,MolecularWeight,IUPACName/JSON`,
      { signal }
    );
    if (propRes.ok) {
      const json = (await propRes.json()) as {
        PropertyTable?: {
          Properties?: Array<{
            CID?: number;
            MolecularFormula?: string;
            MolecularWeight?: string | number;
            IUPACName?: string;
          }>;
        };
      };
      const props = json.PropertyTable?.Properties?.[0];
      if (props) {
        parsed.cid = props.CID;
        if (props.MolecularWeight !== undefined) {
          parsed.molecularWeight = `${Number(props.MolecularWeight).toFixed(2)} g/mol`;
        }
        if (props.IUPACName) parsed.iupacName = props.IUPACName;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  return parsed;
}

/**
 * Exact 3D staggered Ethanol (C2H5OH) built-in fallback for instant offline rendering.
 */
export const BUILTIN_ETHANOL: ParsedMolecule = parseSdfV2000(
  `Ethanol
  Stereon         3D

  9  8  0  0  0  0  0  0  0  0999 V2000
   -1.1860   -0.2280    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    0.2250    0.3400    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    1.1580   -0.7370    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
   -1.9130    0.5880    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
   -1.3510   -0.8480    0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
   -1.3510   -0.8480   -0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
    0.3910    0.9610    0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
    0.3910    0.9610   -0.8880 H   0  0  0  0  0  0  0  0  0  0  0  0
    2.0410   -0.3480    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0  0  0  0
  2  3  1  0  0  0  0
  1  4  1  0  0  0  0
  1  5  1  0  0  0  0
  1  6  1  0  0  0  0
  2  7  1  0  0  0  0
  2  8  1  0  0  0  0
  3  9  1  0  0  0  0
M  END`,
  'Ethanol',
  'builtin',
  3
);
BUILTIN_ETHANOL.molecularWeight = '46.07 g/mol';
BUILTIN_ETHANOL.iupacName = 'ethanol';
