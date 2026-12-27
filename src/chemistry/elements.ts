export interface ElementStyle {
  symbol: string;
  name: string;
  vietnameseName: string;
  color: number;
  hex: string;
  radius: number; // Ball-and-stick display radius in Å
  vdwRadius: number | null; // Verified physical van der Waals radius in Å, or null if uncalibrated
  covalentRadius: number | null; // Verified covalent radius in Å, or null if uncalibrated
  atomicNumber: number;
}

/**
 * Complete IUPAC periodic table symbol list (Z = 1..118) for strict symbol validation
 * and accurate atomic number lookup without fabricating uncalibrated radii.
 */
const PERIODIC_SYMBOLS: readonly string[] = [
  'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne',
  'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca',
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn',
  'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr',
  'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn',
  'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd',
  'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb',
  'Lu', 'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg',
  'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn', 'Fr', 'Ra', 'Ac', 'Th',
  'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm',
  'Md', 'No', 'Lr', 'Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds',
  'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og'
];

const ATOMIC_NUMBER_BY_SYMBOL = new Map<string, number>(
  PERIODIC_SYMBOLS.map((sym, idx) => [sym, idx + 1])
);

/**
 * Canonical CPK palette & calibrated physical radii shared across Reactions, IRC, and Explorer.
 * Preserves calibrated reaction sphere sizes while covering all 43 Explorer + transition-metal elements.
 */
export const ELEMENT_STYLES: Record<string, ElementStyle> = {
  H: { symbol: 'H', name: 'Hydrogen', vietnameseName: 'Hiđro', color: 0xf7f5ef, hex: '#f7f5ef', radius: 0.25, vdwRadius: 1.2, covalentRadius: 0.31, atomicNumber: 1 },
  He: { symbol: 'He', name: 'Helium', vietnameseName: 'Heli', color: 0xd9ffff, hex: '#d9ffff', radius: 0.3, vdwRadius: 1.4, covalentRadius: 0.28, atomicNumber: 2 },
  Li: { symbol: 'Li', name: 'Lithium', vietnameseName: 'Liti', color: 0x7b3fb8, hex: '#7b3fb8', radius: 0.44, vdwRadius: 1.82, covalentRadius: 1.28, atomicNumber: 3 },
  Be: { symbol: 'Be', name: 'Beryllium', vietnameseName: 'Beri', color: 0x65a30d, hex: '#65a30d', radius: 0.4, vdwRadius: 1.53, covalentRadius: 0.96, atomicNumber: 4 },
  B: { symbol: 'B', name: 'Boron', vietnameseName: 'Bo', color: 0xd97757, hex: '#d97757', radius: 0.41, vdwRadius: 1.92, covalentRadius: 0.84, atomicNumber: 5 },
  C: { symbol: 'C', name: 'Carbon', vietnameseName: 'Cacbon', color: 0x2c2d31, hex: '#2c2d31', radius: 0.42, vdwRadius: 1.7, covalentRadius: 0.76, atomicNumber: 6 },
  N: { symbol: 'N', name: 'Nitrogen', vietnameseName: 'Nitơ', color: 0x2455b8, hex: '#2455b8', radius: 0.4, vdwRadius: 1.55, covalentRadius: 0.71, atomicNumber: 7 },
  O: { symbol: 'O', name: 'Oxygen', vietnameseName: 'Oxi', color: 0xcf3726, hex: '#cf3726', radius: 0.39, vdwRadius: 1.52, covalentRadius: 0.66, atomicNumber: 8 },
  F: { symbol: 'F', name: 'Fluorine', vietnameseName: 'Flo', color: 0x4d9f3c, hex: '#4d9f3c', radius: 0.35, vdwRadius: 1.47, covalentRadius: 0.57, atomicNumber: 9 },
  Ne: { symbol: 'Ne', name: 'Neon', vietnameseName: 'Neon', color: 0x93c5fd, hex: '#93c5fd', radius: 0.35, vdwRadius: 1.54, covalentRadius: 0.58, atomicNumber: 10 },
  Na: { symbol: 'Na', name: 'Sodium', vietnameseName: 'Natri', color: 0x7b3fb8, hex: '#7b3fb8', radius: 0.52, vdwRadius: 2.27, covalentRadius: 1.66, atomicNumber: 11 },
  Mg: { symbol: 'Mg', name: 'Magnesium', vietnameseName: 'Magie', color: 0x16a34a, hex: '#16a34a', radius: 0.48, vdwRadius: 1.73, covalentRadius: 1.41, atomicNumber: 12 },
  Al: { symbol: 'Al', name: 'Aluminium', vietnameseName: 'Nhôm', color: 0x64748b, hex: '#64748b', radius: 0.48, vdwRadius: 1.84, covalentRadius: 1.21, atomicNumber: 13 },
  Si: { symbol: 'Si', name: 'Silicon', vietnameseName: 'Silic', color: 0xb48c64, hex: '#b48c64', radius: 0.48, vdwRadius: 2.1, covalentRadius: 1.11, atomicNumber: 14 },
  P: { symbol: 'P', name: 'Phosphorus', vietnameseName: 'Photpho', color: 0xd97706, hex: '#d97706', radius: 0.48, vdwRadius: 1.8, covalentRadius: 1.07, atomicNumber: 15 },
  S: { symbol: 'S', name: 'Sulfur', vietnameseName: 'Lưu huỳnh', color: 0xca8a04, hex: '#ca8a04', radius: 0.49, vdwRadius: 1.8, covalentRadius: 1.05, atomicNumber: 16 },
  Cl: { symbol: 'Cl', name: 'Chlorine', vietnameseName: 'Clo', color: 0x1a7f46, hex: '#1a7f46', radius: 0.5, vdwRadius: 1.75, covalentRadius: 1.02, atomicNumber: 17 },
  Ar: { symbol: 'Ar', name: 'Argon', vietnameseName: 'Argon', color: 0x60a5fa, hex: '#60a5fa', radius: 0.45, vdwRadius: 1.88, covalentRadius: 1.06, atomicNumber: 18 },
  K: { symbol: 'K', name: 'Potassium', vietnameseName: 'Kali', color: 0x6d28d9, hex: '#6d28d9', radius: 0.56, vdwRadius: 2.75, covalentRadius: 2.03, atomicNumber: 19 },
  Ca: { symbol: 'Ca', name: 'Calcium', vietnameseName: 'Canxi', color: 0x15803d, hex: '#15803d', radius: 0.54, vdwRadius: 2.31, covalentRadius: 1.76, atomicNumber: 20 },
  Ti: { symbol: 'Ti', name: 'Titanium', vietnameseName: 'Titan', color: 0x64748b, hex: '#64748b', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.6, atomicNumber: 22 },
  Cr: { symbol: 'Cr', name: 'Chromium', vietnameseName: 'Crom', color: 0x3b82f6, hex: '#3b82f6', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.39, atomicNumber: 24 },
  Mn: { symbol: 'Mn', name: 'Manganese', vietnameseName: 'Mangan', color: 0x7c3aed, hex: '#7c3aed', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.39, atomicNumber: 25 },
  Fe: { symbol: 'Fe', name: 'Iron', vietnameseName: 'Sắt', color: 0xb45309, hex: '#b45309', radius: 0.52, vdwRadius: 2.0, covalentRadius: 1.32, atomicNumber: 26 },
  Co: { symbol: 'Co', name: 'Cobalt', vietnameseName: 'Coban', color: 0xbe185d, hex: '#be185d', radius: 0.5, vdwRadius: 2.0, covalentRadius: 1.26, atomicNumber: 27 },
  Ni: { symbol: 'Ni', name: 'Nickel', vietnameseName: 'Niken', color: 0x15803d, hex: '#15803d', radius: 0.5, vdwRadius: 1.63, covalentRadius: 1.24, atomicNumber: 28 },
  Cu: { symbol: 'Cu', name: 'Copper', vietnameseName: 'Đồng', color: 0xb85c2b, hex: '#b85c2b', radius: 0.5, vdwRadius: 1.4, covalentRadius: 1.32, atomicNumber: 29 },
  Zn: { symbol: 'Zn', name: 'Zinc', vietnameseName: 'Kẽm', color: 0x475569, hex: '#475569', radius: 0.5, vdwRadius: 1.39, covalentRadius: 1.22, atomicNumber: 30 },
  As: { symbol: 'As', name: 'Arsenic', vietnameseName: 'Asen', color: 0x9333ea, hex: '#9333ea', radius: 0.49, vdwRadius: 1.85, covalentRadius: 1.19, atomicNumber: 33 },
  Se: { symbol: 'Se', name: 'Selenium', vietnameseName: 'Selen', color: 0xd97706, hex: '#d97706', radius: 0.5, vdwRadius: 1.9, covalentRadius: 1.2, atomicNumber: 34 },
  Br: { symbol: 'Br', name: 'Bromine', vietnameseName: 'Brom', color: 0x8f3414, hex: '#8f3414', radius: 0.56, vdwRadius: 1.85, covalentRadius: 1.2, atomicNumber: 35 },
  Kr: { symbol: 'Kr', name: 'Krypton', vietnameseName: 'Kripton', color: 0x3b82f6, hex: '#3b82f6', radius: 0.5, vdwRadius: 2.02, covalentRadius: 1.16, atomicNumber: 36 },
  Pd: { symbol: 'Pd', name: 'Palladium', vietnameseName: 'Paladi', color: 0x0f766e, hex: '#0f766e', radius: 0.55, vdwRadius: 1.63, covalentRadius: 1.39, atomicNumber: 46 },
  Ag: { symbol: 'Ag', name: 'Silver', vietnameseName: 'Bạc', color: 0x94a3b8, hex: '#94a3b8', radius: 0.55, vdwRadius: 1.72, covalentRadius: 1.45, atomicNumber: 47 },
  Sn: { symbol: 'Sn', name: 'Tin', vietnameseName: 'Thiếc', color: 0x475569, hex: '#475569', radius: 0.54, vdwRadius: 2.17, covalentRadius: 1.39, atomicNumber: 50 },
  I: { symbol: 'I', name: 'Iodine', vietnameseName: 'Iốt', color: 0x6b21a8, hex: '#6b21a8', radius: 0.61, vdwRadius: 1.98, covalentRadius: 1.39, atomicNumber: 53 },
  Xe: { symbol: 'Xe', name: 'Xenon', vietnameseName: 'Xenon', color: 0x2563eb, hex: '#2563eb', radius: 0.54, vdwRadius: 2.16, covalentRadius: 1.4, atomicNumber: 54 },
  Cs: { symbol: 'Cs', name: 'Cesium', vietnameseName: 'Xesi', color: 0x6d28d9, hex: '#6d28d9', radius: 0.6, vdwRadius: 3.43, covalentRadius: 2.44, atomicNumber: 55 },
  Ba: { symbol: 'Ba', name: 'Barium', vietnameseName: 'Bari', color: 0x15803d, hex: '#15803d', radius: 0.58, vdwRadius: 2.68, covalentRadius: 2.15, atomicNumber: 56 },
  Pt: { symbol: 'Pt', name: 'Platinum', vietnameseName: 'Bạch kim (Pt)', color: 0x525a66, hex: '#525a66', radius: 0.56, vdwRadius: 1.75, covalentRadius: 1.36, atomicNumber: 78 },
  Au: { symbol: 'Au', name: 'Gold', vietnameseName: 'Vàng', color: 0xca8a04, hex: '#ca8a04', radius: 0.56, vdwRadius: 1.66, covalentRadius: 1.36, atomicNumber: 79 },
  Hg: { symbol: 'Hg', name: 'Mercury', vietnameseName: 'Thủy ngân', color: 0x64748b, hex: '#64748b', radius: 0.54, vdwRadius: 1.55, covalentRadius: 1.32, atomicNumber: 80 },
  Pb: { symbol: 'Pb', name: 'Lead', vietnameseName: 'Chì', color: 0x334155, hex: '#334155', radius: 0.56, vdwRadius: 2.02, covalentRadius: 1.46, atomicNumber: 82 }
};

export function normalizeElementSymbol(raw: string): string {
  const clean = raw.trim();
  if (!/^[A-Za-z]{1,2}$/.test(clean)) {
    throw new Error(`Invalid element symbol: "${raw}".`);
  }
  const norm = clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  if (!ATOMIC_NUMBER_BY_SYMBOL.has(norm)) {
    throw new Error(`Unknown chemical element symbol: "${raw}".`);
  }
  return norm;
}

export function isValidElementSymbol(raw: string): boolean {
  const clean = raw.trim();
  if (!/^[A-Za-z]{1,2}$/.test(clean)) return false;
  const norm = clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  return ATOMIC_NUMBER_BY_SYMBOL.has(norm);
}

export function getElementStyle(raw: string): ElementStyle {
  const clean = raw.trim();
  const norm = clean.length > 0 ? clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase() : 'X';
  const calibrated = ELEMENT_STYLES[norm];
  if (calibrated) return calibrated;

  const atomicNumber = ATOMIC_NUMBER_BY_SYMBOL.get(norm) ?? 0;
  return {
    symbol: norm,
    name: norm,
    vietnameseName: norm,
    color: 0x64748b,
    hex: '#64748b',
    radius: 0.45,
    vdwRadius: null,
    covalentRadius: null,
    atomicNumber
  };
}
