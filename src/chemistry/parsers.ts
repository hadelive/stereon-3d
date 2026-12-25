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

export interface ParsedMolecule {
  name: string;
  formula: string;
  molecularWeight?: string;
  iupacName?: string;
  cid?: number;
  source: 'pubchem' | 'file' | 'builtin';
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
  B: { symbol: 'B', color: 0xd97757, hex: '#d97757', radius: 0.4, vdwRadius: 1.92, covalentRadius: 0.84, atomicNumber: 5 },
  C: { symbol: 'C', color: 0x2c2d31, hex: '#2c2d31', radius: 0.4, vdwRadius: 1.7, covalentRadius: 0.76, atomicNumber: 6 },
  N: { symbol: 'N', color: 0x2455b8, hex: '#2455b8', radius: 0.39, vdwRadius: 1.55, covalentRadius: 0.71, atomicNumber: 7 },
  O: { symbol: 'O', color: 0xcf3726, hex: '#cf3726', radius: 0.38, vdwRadius: 1.52, covalentRadius: 0.66, atomicNumber: 8 },
  F: { symbol: 'F', color: 0x4d9f3c, hex: '#4d9f3c', radius: 0.35, vdwRadius: 1.47, covalentRadius: 0.57, atomicNumber: 9 },
  Na: { symbol: 'Na', color: 0x7b3fb8, hex: '#7b3fb8', radius: 0.52, vdwRadius: 2.27, covalentRadius: 1.66, atomicNumber: 11 },
  Mg: { symbol: 'Mg', color: 0x16a34a, hex: '#16a34a', radius: 0.48, vdwRadius: 1.73, covalentRadius: 1.41, atomicNumber: 12 },
  Si: { symbol: 'Si', color: 0xb48c64, hex: '#b48c64', radius: 0.48, vdwRadius: 2.1, covalentRadius: 1.11, atomicNumber: 14 },
  P: { symbol: 'P', color: 0xd97706, hex: '#d97706', radius: 0.46, vdwRadius: 1.8, covalentRadius: 1.07, atomicNumber: 15 },
  S: { symbol: 'S', color: 0xca8a04, hex: '#ca8a04', radius: 0.47, vdwRadius: 1.8, covalentRadius: 1.05, atomicNumber: 16 },
  Cl: { symbol: 'Cl', color: 0x1a7f46, hex: '#1a7f46', radius: 0.48, vdwRadius: 1.75, covalentRadius: 1.02, atomicNumber: 17 },
  K: { symbol: 'K', color: 0x6d28d9, hex: '#6d28d9', radius: 0.56, vdwRadius: 2.75, covalentRadius: 2.03, atomicNumber: 19 },
  Ca: { symbol: 'Ca', color: 0x15803d, hex: '#15803d', radius: 0.54, vdwRadius: 2.31, covalentRadius: 1.76, atomicNumber: 20 },
  Fe: { symbol: 'Fe', color: 0xb45309, hex: '#b45309', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.32, atomicNumber: 26 },
  Cu: { symbol: 'Cu', color: 0xb85c2b, hex: '#b85c2b', radius: 0.5, vdwRadius: 1.4, covalentRadius: 1.32, atomicNumber: 29 },
  Zn: { symbol: 'Zn', color: 0x475569, hex: '#475569', radius: 0.5, vdwRadius: 1.39, covalentRadius: 1.22, atomicNumber: 30 },
  Br: { symbol: 'Br', color: 0x8f3414, hex: '#8f3414', radius: 0.52, vdwRadius: 1.85, covalentRadius: 1.2, atomicNumber: 35 },
  I: { symbol: 'I', color: 0x6b21a8, hex: '#6b21a8', radius: 0.56, vdwRadius: 1.98, covalentRadius: 1.39, atomicNumber: 53 },
  Pt: { symbol: 'Pt', color: 0x64748b, hex: '#64748b', radius: 0.54, vdwRadius: 1.75, covalentRadius: 1.36, atomicNumber: 78 },
  Li: { symbol: 'Li', color: 0x7b3fb8, hex: '#7b3fb8', radius: 0.44, vdwRadius: 1.82, covalentRadius: 1.28, atomicNumber: 3 }
};

export function getElementStyle(sym: string): ExtendedElementStyle {
  return PERIODIC_STYLES[sym] ?? { ...DEFAULT_ELEMENT, symbol: sym };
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
 * Parses standard MDL Molfile / SDF (V2000) returned by PubChem 3D or ChemDraw/Avogadro.
 */
export function parseSdfV2000(
  text: string,
  name: string,
  source: 'pubchem' | 'file' | 'builtin'
): ParsedMolecule {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  // Find counts line (usually index 3, containing V2000 or two leading 3-char integers)
  let countsIdx = 3;
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    if (lines[i].includes('V2000')) {
      countsIdx = i;
      break;
    }
  }
  const countsLine = lines[countsIdx] ?? '';
  const atomCount = parseInt(countsLine.slice(0, 3).trim(), 10);
  const bondCount = parseInt(countsLine.slice(3, 6).trim(), 10);

  if (!Number.isFinite(atomCount) || atomCount <= 0) {
    throw new Error('Không đọc được cấu trúc V2000 (.sdf / .mol).');
  }

  const rawAtoms: ParsedAtom[] = [];
  for (let i = 0; i < atomCount; i++) {
    const line = lines[countsIdx + 1 + i] ?? '';
    const x = parseFloat(line.slice(0, 10).trim());
    const y = parseFloat(line.slice(10, 20).trim());
    const z = parseFloat(line.slice(20, 30).trim());
    const el = line.slice(31, 34).trim() || 'C';
    rawAtoms.push({
      index: i,
      element: el.charAt(0).toUpperCase() + el.slice(1).toLowerCase(),
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      z: Number.isFinite(z) ? z : 0
    });
  }

  const bonds: ParsedBond[] = [];
  const bondStart = countsIdx + 1 + atomCount;
  for (let i = 0; i < (Number.isFinite(bondCount) ? bondCount : 0); i++) {
    const line = lines[bondStart + i] ?? '';
    const a1 = parseInt(line.slice(0, 3).trim(), 10) - 1;
    const a2 = parseInt(line.slice(3, 6).trim(), 10) - 1;
    const rawOrder = parseInt(line.slice(6, 9).trim(), 10);
    if (a1 >= 0 && a2 >= 0 && a1 < rawAtoms.length && a2 < rawAtoms.length) {
      bonds.push({
        from: a1,
        to: a2,
        order: rawOrder === 4 ? 1.5 : rawOrder >= 1 && rawOrder <= 3 ? rawOrder : 1
      });
    }
  }

  const atoms = centerAtoms(rawAtoms);
  return {
    name,
    formula: deriveFormula(atoms),
    source,
    atoms,
    bonds
  };
}

/**
 * Parses standard XYZ coordinates (xTB / ORCA / Gaussian output) and infers bonds from covalent radii.
 */
export function parseXyz(text: string, name: string): ParsedMolecule {
  const lines = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 3) {
    throw new Error('File .xyz không hợp lệ.');
  }

  const count = parseInt(lines[0], 10);
  const startIdx = Number.isFinite(count) ? 2 : 0;
  const maxAtoms = Number.isFinite(count) ? count : lines.length;

  const rawAtoms: ParsedAtom[] = [];
  for (let i = 0; i < maxAtoms && startIdx + i < lines.length; i++) {
    const parts = lines[startIdx + i].split(/\s+/);
    if (parts.length < 4) continue;
    const el = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
    const x = parseFloat(parts[1]);
    const y = parseFloat(parts[2]);
    const z = parseFloat(parts[3]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      rawAtoms.push({ index: rawAtoms.length, element: el, x, y, z });
    }
  }

  if (rawAtoms.length === 0) {
    throw new Error('Không tìm thấy tọa độ nguyên tử trong file .xyz.');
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
    atoms,
    bonds
  };
}

function looksLikeSmiles(q: string): boolean {
  return /[=()[\]#@]/.test(q) && !/\s/.test(q);
}

/**
 * Fetches real 3D MMFF94 conformer + metadata for ANY chemical compound via PubChem PUG REST.
 */
export async function fetchMoleculeFromPubChem(rawQuery: string): Promise<ParsedMolecule> {
  const query = normalizeChemQuery(rawQuery);
  const encoded = encodeURIComponent(query);
  const isCid = /^\d+$/.test(query);
  const isSmiles = !isCid && looksLikeSmiles(query);

  const primaryPath = isCid
    ? `cid/${encoded}`
    : isSmiles
      ? `smiles/${encoded}`
      : `name/${encoded}`;

  const tryPaths = isSmiles
    ? [`smiles/${encoded}`, `name/${encoded}`]
    : [primaryPath, `smiles/${encoded}`];

  let sdfText: string | null = null;
  let matchedPath = primaryPath;

  for (const path of tryPaths) {
    const res3d = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${path}/SDF?record_type=3d`
    );
    if (res3d.ok) {
      sdfText = await res3d.text();
      matchedPath = path;
      break;
    }
  }

  if (!sdfText) {
    // Fallback to 2D SDF if PubChem lacks a 3D conformer (e.g. inorganic salts/complexes)
    const res2d = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${primaryPath}/SDF`
    );
    if (res2d.ok) {
      sdfText = await res2d.text();
      matchedPath = primaryPath;
    }
  }

  if (!sdfText) {
    throw new Error(`Không tìm thấy chất "${rawQuery}" trong cơ sở dữ liệu PubChem 3D.`);
  }

  const parsed = parseSdfV2000(sdfText, rawQuery.trim(), 'pubchem');

  // Enrich with IUPAC name, formula & molecular weight (non-blocking if fails)
  try {
    const propRes = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${matchedPath}/property/MolecularFormula,MolecularWeight,IUPACName/JSON`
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
  } catch {
    // Keep parsed SDF intact even if metadata endpoint fails
  }

  return parsed;
}

/**
 * Exact 3D staggered Ethanol (C2H5OH) built-in fallback for instant offline rendering.
 */
export const BUILTIN_ETHANOL: ParsedMolecule = parseSdfV2000(
  `Ethanol
  Stereon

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
  'builtin'
);
BUILTIN_ETHANOL.molecularWeight = '46.07 g/mol';
BUILTIN_ETHANOL.iupacName = 'ethanol';
