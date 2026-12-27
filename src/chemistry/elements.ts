import { ElementSymbol } from './types';

export interface ElementStyle {
  symbol: string;
  name: string;
  vietnameseName: string;
  color: number;
  hex: string;
  radius: number; // Ball-and-stick display radius in Å
  vdwRadius: number; // Physical van der Waals radius in Å
  covalentRadius: number; // Covalent radius in Å
  atomicNumber: number;
}

/**
 * Physical lacquer / ceramic CPK palette calibrated for warm daylight archival paper.
 */
export const ELEMENT_STYLES: Record<string, ElementStyle> = {
  H: {
    symbol: 'H',
    name: 'Hydrogen',
    vietnameseName: 'Hiđro',
    color: 0xf7f5ef,
    hex: '#f7f5ef',
    radius: 0.25,
    vdwRadius: 1.2,
    covalentRadius: 0.31,
    atomicNumber: 1
  },
  He: {
    symbol: 'He',
    name: 'Helium',
    vietnameseName: 'Heli',
    color: 0xd9ffff,
    hex: '#d9ffff',
    radius: 0.3,
    vdwRadius: 1.4,
    covalentRadius: 0.28,
    atomicNumber: 2
  },
  Li: {
    symbol: 'Li',
    name: 'Lithium',
    vietnameseName: 'Liti',
    color: 0x7b3fb8,
    hex: '#7b3fb8',
    radius: 0.44,
    vdwRadius: 1.82,
    covalentRadius: 1.28,
    atomicNumber: 3
  },
  B: {
    symbol: 'B',
    name: 'Boron',
    vietnameseName: 'Bo',
    color: 0xd97757,
    hex: '#d97757',
    radius: 0.41,
    vdwRadius: 1.92,
    covalentRadius: 0.84,
    atomicNumber: 5
  },
  C: {
    symbol: 'C',
    name: 'Carbon',
    vietnameseName: 'Cacbon',
    color: 0x2c2d31,
    hex: '#2c2d31',
    radius: 0.42,
    vdwRadius: 1.7,
    covalentRadius: 0.76,
    atomicNumber: 6
  },
  N: {
    symbol: 'N',
    name: 'Nitrogen',
    vietnameseName: 'Nitơ',
    color: 0x2455b8,
    hex: '#2455b8',
    radius: 0.4,
    vdwRadius: 1.55,
    covalentRadius: 0.71,
    atomicNumber: 7
  },
  O: {
    symbol: 'O',
    name: 'Oxygen',
    vietnameseName: 'Oxi',
    color: 0xcf3726,
    hex: '#cf3726',
    radius: 0.39,
    vdwRadius: 1.52,
    covalentRadius: 0.66,
    atomicNumber: 8
  },
  F: {
    symbol: 'F',
    name: 'Fluorine',
    vietnameseName: 'Flo',
    color: 0x4d9f3c,
    hex: '#4d9f3c',
    radius: 0.35,
    vdwRadius: 1.47,
    covalentRadius: 0.57,
    atomicNumber: 9
  },
  Na: {
    symbol: 'Na',
    name: 'Sodium',
    vietnameseName: 'Natri',
    color: 0x7b3fb8,
    hex: '#7b3fb8',
    radius: 0.52,
    vdwRadius: 2.27,
    covalentRadius: 1.66,
    atomicNumber: 11
  },
  Mg: {
    symbol: 'Mg',
    name: 'Magnesium',
    vietnameseName: 'Magie',
    color: 0x16a34a,
    hex: '#16a34a',
    radius: 0.48,
    vdwRadius: 1.73,
    covalentRadius: 1.41,
    atomicNumber: 12
  },
  Al: {
    symbol: 'Al',
    name: 'Aluminium',
    vietnameseName: 'Nhôm',
    color: 0x64748b,
    hex: '#64748b',
    radius: 0.48,
    vdwRadius: 1.84,
    covalentRadius: 1.21,
    atomicNumber: 13
  },
  Si: {
    symbol: 'Si',
    name: 'Silicon',
    vietnameseName: 'Silic',
    color: 0xb48c64,
    hex: '#b48c64',
    radius: 0.48,
    vdwRadius: 2.1,
    covalentRadius: 1.11,
    atomicNumber: 14
  },
  P: {
    symbol: 'P',
    name: 'Phosphorus',
    vietnameseName: 'Photpho',
    color: 0xd97706,
    hex: '#d97706',
    radius: 0.48,
    vdwRadius: 1.8,
    covalentRadius: 1.07,
    atomicNumber: 15
  },
  S: {
    symbol: 'S',
    name: 'Sulfur',
    vietnameseName: 'Lưu huỳnh',
    color: 0xca8a04,
    hex: '#ca8a04',
    radius: 0.49,
    vdwRadius: 1.8,
    covalentRadius: 1.05,
    atomicNumber: 16
  },
  Cl: {
    symbol: 'Cl',
    name: 'Chlorine',
    vietnameseName: 'Clo',
    color: 0x1a7f46,
    hex: '#1a7f46',
    radius: 0.5,
    vdwRadius: 1.75,
    covalentRadius: 1.02,
    atomicNumber: 17
  },
  K: {
    symbol: 'K',
    name: 'Potassium',
    vietnameseName: 'Kali',
    color: 0x6d28d9,
    hex: '#6d28d9',
    radius: 0.56,
    vdwRadius: 2.75,
    covalentRadius: 2.03,
    atomicNumber: 19
  },
  Ca: {
    symbol: 'Ca',
    name: 'Calcium',
    vietnameseName: 'Canxi',
    color: 0x15803d,
    hex: '#15803d',
    radius: 0.54,
    vdwRadius: 2.31,
    covalentRadius: 1.76,
    atomicNumber: 20
  },
  Fe: {
    symbol: 'Fe',
    name: 'Iron',
    vietnameseName: 'Sắt',
    color: 0xb45309,
    hex: '#b45309',
    radius: 0.52,
    vdwRadius: 2.0,
    covalentRadius: 1.32,
    atomicNumber: 26
  },
  Cu: {
    symbol: 'Cu',
    name: 'Copper',
    vietnameseName: 'Đồng',
    color: 0xb85c2b,
    hex: '#b85c2b',
    radius: 0.5,
    vdwRadius: 1.4,
    covalentRadius: 1.32,
    atomicNumber: 29
  },
  Zn: {
    symbol: 'Zn',
    name: 'Zinc',
    vietnameseName: 'Kẽm',
    color: 0x475569,
    hex: '#475569',
    radius: 0.5,
    vdwRadius: 1.39,
    covalentRadius: 1.22,
    atomicNumber: 30
  },
  Se: {
    symbol: 'Se',
    name: 'Selenium',
    vietnameseName: 'Selen',
    color: 0xd97706,
    hex: '#d97706',
    radius: 0.5,
    vdwRadius: 1.9,
    covalentRadius: 1.2,
    atomicNumber: 34
  },
  Br: {
    symbol: 'Br',
    name: 'Bromine',
    vietnameseName: 'Brom',
    color: 0x8f3414,
    hex: '#8f3414',
    radius: 0.56,
    vdwRadius: 1.85,
    covalentRadius: 1.2,
    atomicNumber: 35
  },
  Pd: {
    symbol: 'Pd',
    name: 'Palladium',
    vietnameseName: 'Paladi',
    color: 0x0f766e,
    hex: '#0f766e',
    radius: 0.55,
    vdwRadius: 1.63,
    covalentRadius: 1.39,
    atomicNumber: 46
  },
  Ag: {
    symbol: 'Ag',
    name: 'Silver',
    vietnameseName: 'Bạc',
    color: 0x94a3b8,
    hex: '#94a3b8',
    radius: 0.55,
    vdwRadius: 1.72,
    covalentRadius: 1.45,
    atomicNumber: 47
  },
  I: {
    symbol: 'I',
    name: 'Iodine',
    vietnameseName: 'Iốt',
    color: 0x6b21a8,
    hex: '#6b21a8',
    radius: 0.61,
    vdwRadius: 1.98,
    covalentRadius: 1.39,
    atomicNumber: 53
  },
  Xe: {
    symbol: 'Xe',
    name: 'Xenon',
    vietnameseName: 'Xenon',
    color: 0x2563eb,
    hex: '#2563eb',
    radius: 0.54,
    vdwRadius: 2.16,
    covalentRadius: 1.4,
    atomicNumber: 54
  },
  Cs: {
    symbol: 'Cs',
    name: 'Cesium',
    vietnameseName: 'Xesi',
    color: 0x6d28d9,
    hex: '#6d28d9',
    radius: 0.6,
    vdwRadius: 3.43,
    covalentRadius: 2.44,
    atomicNumber: 55
  },
  Pt: {
    symbol: 'Pt',
    name: 'Platinum',
    vietnameseName: 'Bạch kim (Pt)',
    color: 0x525a66,
    hex: '#525a66',
    radius: 0.56,
    vdwRadius: 1.75,
    covalentRadius: 1.36,
    atomicNumber: 78
  },
  Au: {
    symbol: 'Au',
    name: 'Gold',
    vietnameseName: 'Vàng',
    color: 0xca8a04,
    hex: '#ca8a04',
    radius: 0.56,
    vdwRadius: 1.66,
    covalentRadius: 1.36,
    atomicNumber: 79
  }
};

export function getReactionElementStyle(sym: ElementSymbol): ElementStyle {
  const norm = sym.charAt(0).toUpperCase() + sym.slice(1).toLowerCase();
  return (
    ELEMENT_STYLES[norm] ?? {
      symbol: norm,
      name: norm,
      vietnameseName: norm,
      color: 0x64748b,
      hex: '#64748b',
      radius: 0.45,
      vdwRadius: 1.75,
      covalentRadius: 1.0,
      atomicNumber: 0
    }
  );
}
