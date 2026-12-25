import { ElementSymbol } from './types';

export interface ElementStyle {
  symbol: ElementSymbol;
  name: string;
  vietnameseName: string;
  color: number;
  hex: string;
  radius: number; // Ball-and-stick display radius in Å
  vdwRadius: number; // Physical van der Waals radius in Å
  atomicNumber: number;
}

/**
 * Physical lacquer / ceramic CPK palette calibrated for warm daylight archival paper.
 */
export const ELEMENT_STYLES: Record<ElementSymbol, ElementStyle> = {
  C: {
    symbol: 'C',
    name: 'Carbon',
    vietnameseName: 'Cacbon',
    color: 0x2c2d31,
    hex: '#2c2d31',
    radius: 0.42,
    vdwRadius: 1.7,
    atomicNumber: 6
  },
  H: {
    symbol: 'H',
    name: 'Hydrogen',
    vietnameseName: 'Hiđro',
    color: 0xf7f5ef,
    hex: '#f7f5ef',
    radius: 0.25,
    vdwRadius: 1.2,
    atomicNumber: 1
  },
  O: {
    symbol: 'O',
    name: 'Oxygen',
    vietnameseName: 'Oxi',
    color: 0xcf3726,
    hex: '#cf3726',
    radius: 0.39,
    vdwRadius: 1.52,
    atomicNumber: 8
  },
  Br: {
    symbol: 'Br',
    name: 'Bromine',
    vietnameseName: 'Brom',
    color: 0x8f3414,
    hex: '#8f3414',
    radius: 0.56,
    vdwRadius: 1.85,
    atomicNumber: 35
  },
  Cl: {
    symbol: 'Cl',
    name: 'Chlorine',
    vietnameseName: 'Clo',
    color: 0x1a7f46,
    hex: '#1a7f46',
    radius: 0.5,
    vdwRadius: 1.75,
    atomicNumber: 17
  },
  N: {
    symbol: 'N',
    name: 'Nitrogen',
    vietnameseName: 'Nitơ',
    color: 0x2455b8,
    hex: '#2455b8',
    radius: 0.4,
    vdwRadius: 1.55,
    atomicNumber: 7
  },
  Li: {
    symbol: 'Li',
    name: 'Lithium',
    vietnameseName: 'Liti',
    color: 0x7b3fb8,
    hex: '#7b3fb8',
    radius: 0.44,
    vdwRadius: 1.82,
    atomicNumber: 3
  },
  S: {
    symbol: 'S',
    name: 'Sulfur',
    vietnameseName: 'Lưu huỳnh',
    color: 0xca8a04,
    hex: '#ca8a04',
    radius: 0.49,
    vdwRadius: 1.8,
    atomicNumber: 16
  },
  I: {
    symbol: 'I',
    name: 'Iodine',
    vietnameseName: 'Iốt',
    color: 0x6b21a8,
    hex: '#6b21a8',
    radius: 0.61,
    vdwRadius: 1.98,
    atomicNumber: 53
  },
  F: {
    symbol: 'F',
    name: 'Fluorine',
    vietnameseName: 'Flo',
    color: 0x4d9f3c,
    hex: '#4d9f3c',
    radius: 0.35,
    vdwRadius: 1.47,
    atomicNumber: 9
  },
  P: {
    symbol: 'P',
    name: 'Phosphorus',
    vietnameseName: 'Photpho',
    color: 0xd97706,
    hex: '#d97706',
    radius: 0.48,
    vdwRadius: 1.8,
    atomicNumber: 15
  },
  Pt: {
    symbol: 'Pt',
    name: 'Platinum',
    vietnameseName: 'Bạch kim (Pt)',
    color: 0x525a66,
    hex: '#525a66',
    radius: 0.56,
    vdwRadius: 1.75,
    atomicNumber: 78
  }
};
