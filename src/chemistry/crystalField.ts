import type { Locale } from '../i18n';
import type { ComplexId, DOrbitalId } from '../lessonState';
import type { Vec3 } from './types';

export type DOrbitalSet = 't2g' | 'eg';

export interface DOrbitalSpec {
  id: DOrbitalId;
  symbol: string;
  set: DOrbitalSet;
  relativeEnergyDeltaO: number;
  orientationNote: Record<Locale, string>;
  evaluate: (x: number, y: number, z: number) => number;
}

const NORM_XY = Math.sqrt(15 / (4 * Math.PI));
const NORM_X2Y2 = Math.sqrt(15 / (16 * Math.PI));
const NORM_Z2 = Math.sqrt(5 / (16 * Math.PI));

/**
 * Exact orthonormal real l = 2 spherical harmonics Y_{2,m}(u) on unit sphere u = (x, y, z).
 * Fixed canonical order: [xy, xz, yz, x2y2, z2].
 */
export const D_ORBITALS: readonly DOrbitalSpec[] = [
  {
    id: 'xy',
    symbol: 'd_xy',
    set: 't2g',
    relativeEnergyDeltaO: -0.4,
    orientationNote: {
      vi: '4 thùy nằm giữa trục x và y (né trực diện phối tử → mức năng lượng thấp t₂g, −0.4 Δₒ).',
      en: 'Four lobes bisect the x and y axes between ligands (lower-energy t₂g set, −0.4 Δₒ).'
    },
    evaluate: (x, y, _z) => NORM_XY * x * y
  },
  {
    id: 'xz',
    symbol: 'd_xz',
    set: 't2g',
    relativeEnergyDeltaO: -0.4,
    orientationNote: {
      vi: '4 thùy nằm giữa trục x và z trong mặt phẳng xz (thuộc bộ t₂g, −0.4 Δₒ).',
      en: 'Four lobes bisect the x and z axes in the xz plane (t₂g set, −0.4 Δₒ).'
    },
    evaluate: (x, _y, z) => NORM_XY * x * z
  },
  {
    id: 'yz',
    symbol: 'd_yz',
    set: 't2g',
    relativeEnergyDeltaO: -0.4,
    orientationNote: {
      vi: '4 thùy nằm giữa trục y và z trong mặt phẳng yz (thuộc bộ t₂g, −0.4 Δₒ).',
      en: 'Four lobes bisect the y and z axes in the yz plane (t₂g set, −0.4 Δₒ).'
    },
    evaluate: (_x, y, z) => NORM_XY * y * z
  },
  {
    id: 'x2y2',
    symbol: 'd_{x²-y²}',
    set: 'eg',
    relativeEnergyDeltaO: 0.6,
    orientationNote: {
      vi: '4 thùy chĩa thẳng dọc các trục ±x, ±y hướng trực diện vào 4 phối tử xích đạo (tương tác đẩy mạnh → mức cao e_g, +0.6 Δₒ).',
      en: 'Four lobes point directly along ±x and ±y straight at the four equatorial ligands (strong repulsion → higher-energy e_g set, +0.6 Δₒ).'
    },
    evaluate: (x, y, _z) => NORM_X2Y2 * (x * x - y * y)
  },
  {
    id: 'z2',
    symbol: 'd_{z²}',
    set: 'eg',
    relativeEnergyDeltaO: 0.6,
    orientationNote: {
      vi: 'Hai thùy cực (+) chĩa thẳng vào 2 phối tử trục ±z, kèm vành xích đạo ngược pha (−) sinh tự nhiên từ hài cầu 3z² − 1 (mặt nón nút tại z = ±1/√3).',
      en: 'Two positive polar lobes point directly at the ±z axial ligands, paired with an opposite-phase equatorial belt emerging naturally from 3z² − 1 (nodal cones at z = ±1/√3).'
    },
    evaluate: (_x, _y, z) => NORM_Z2 * (3 * z * z - 1)
  }
];

export const D_ORBITAL_BY_ID: Record<DOrbitalId, DOrbitalSpec> = {
  xy: D_ORBITALS[0],
  xz: D_ORBITALS[1],
  yz: D_ORBITALS[2],
  x2y2: D_ORBITALS[3],
  z2: D_ORBITALS[4]
};

export interface PhaseSplitMeshData {
  positivePositions: Float32Array;
  positiveIndices: number[];
  negativePositions: Float32Array;
  negativeIndices: number[];
}

/**
 * Generates phase-separated angular wavefunction surface buffers r(u) = scale * |Y(u)|
 * for a real d-orbital, collapsing sign boundaries to the origin so no triangle bridges
 * opposite wavefunction phases.
 */
export function buildDOrbitalMeshData(
  orbitalId: DOrbitalId,
  scale = 2.05,
  thetaSteps = 56,
  phiSteps = 112
): PhaseSplitMeshData {
  const fn = D_ORBITAL_BY_ID[orbitalId].evaluate;
  const cols = phiSteps + 1;
  const count = (thetaSteps + 1) * cols;

  const posPos = new Float32Array(count * 3);
  const negPos = new Float32Array(count * 3);
  const amps = new Float32Array(count);

  for (let i = 0; i <= thetaSteps; i++) {
    const theta = (i / thetaSteps) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let j = 0; j <= phiSteps; j++) {
      const phi = (j / phiSteps) * Math.PI * 2;
      const x = sinT * Math.cos(phi);
      const y = sinT * Math.sin(phi);
      const z = cosT;
      const amp = fn(x, y, z);
      const idx = i * cols + j;
      amps[idx] = amp;

      const r = scale * Math.abs(amp);
      if (amp > 0) {
        posPos[idx * 3] = r * x;
        posPos[idx * 3 + 1] = r * y;
        posPos[idx * 3 + 2] = r * z;
      } else if (amp < 0) {
        negPos[idx * 3] = r * x;
        negPos[idx * 3 + 1] = r * y;
        negPos[idx * 3 + 2] = r * z;
      }
    }
  }

  const positiveIndices: number[] = [];
  const negativeIndices: number[] = [];

  const pushTri = (a: number, b: number, c: number) => {
    const sa = amps[a];
    const sb = amps[b];
    const sc = amps[c];
    if (sa > 1e-6 || sb > 1e-6 || sc > 1e-6) {
      positiveIndices.push(a, b, c);
    }
    if (sa < -1e-6 || sb < -1e-6 || sc < -1e-6) {
      negativeIndices.push(a, b, c);
    }
  };

  for (let i = 0; i < thetaSteps; i++) {
    for (let j = 0; j < phiSteps; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      pushTri(a, b, d);
      pushTri(b, c, d);
    }
  }

  return {
    positivePositions: posPos,
    positiveIndices,
    negativePositions: negPos,
    negativeIndices
  };
}

export type LigandKind = 'H2O' | 'CN' | 'F';

export interface ComplexSpec {
  id: ComplexId;
  formula: string;
  shortLabel: string;
  metal: string;
  metalColor: number;
  dCount: number;
  spinState: 'HS' | 'LS' | 'unique';
  fieldStrength: Record<Locale, string>;
  ligandKind: LigandKind;
  donorElement: 'O' | 'C' | 'F';
  /** Fixed canonical order [xy, xz, yz, x2y2, z2] */
  occupancy: [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2];
  supportsJahnTeller: boolean;
  summary: Record<Locale, string>;
  olympiadNote: Record<Locale, string>;
}

export interface DerivedCftMetrics {
  t2gCount: number;
  egCount: number;
  totalD: number;
  /** Signed orbital energy relative to barycenter in units of Delta_o (excludes pairing energy P) */
  cfseDeltaO: number;
  unpairedCount: number;
  totalSpinS: number;
  spinOnlyMuBM: number;
  magnetism: 'diamagnetic' | 'paramagnetic';
}

export function deriveCftMetrics(
  occupancy: readonly [number, number, number, number, number]
): DerivedCftMetrics {
  const t2gCount = occupancy[0] + occupancy[1] + occupancy[2];
  const egCount = occupancy[3] + occupancy[4];
  const totalD = t2gCount + egCount;
  const cfseDeltaO = (-2 * t2gCount + 3 * egCount) / 5;
  const unpairedCount = occupancy.filter((v) => v === 1).length;
  const totalSpinS = unpairedCount / 2;
  const spinOnlyMuBM = Math.sqrt(unpairedCount * (unpairedCount + 2));
  return {
    t2gCount,
    egCount,
    totalD,
    cfseDeltaO,
    unpairedCount,
    totalSpinS,
    spinOnlyMuBM,
    magnetism: unpairedCount === 0 ? 'diamagnetic' : 'paramagnetic'
  };
}

export const OCTAHEDRAL_COMPLEXES: readonly ComplexSpec[] = [
  {
    id: 'fe-h2o-2',
    formula: '[Fe(H₂O)₆]²⁺',
    shortLabel: '[Fe(H₂O)₆]²⁺ (HS)',
    metal: 'Fe²⁺',
    metalColor: 0xb45309,
    dCount: 6,
    spinState: 'HS',
    fieldStrength: { vi: 'Trường yếu (H₂O, phối trí qua O)', en: 'Weak field (O-donor H₂O)' },
    ligandKind: 'H2O',
    donorElement: 'O',
    occupancy: [2, 1, 1, 1, 1],
    supportsJahnTeller: false,
    summary: {
      vi: 'H₂O gây tách mức Δₒ nhỏ hơn năng lượng ghép đôi P nên electron ưu tiên điền lên e_g trước khi ghép đôi: t₂g⁴ e_g², 4 electron độc thân (spin cao, thuận từ mạnh).',
      en: 'Aqua ligands produce Δₒ < P, so electrons populate e_g before pairing: t₂g⁴ e_g² with 4 unpaired electrons (high spin, strongly paramagnetic).'
    },
    olympiadNote: {
      vi: 'So sánh trực tiếp cặp d⁶ với [Fe(CN)₆]⁴⁻: chỉ cần đổi phối tử từ H₂O sang CN⁻, số electron độc thân giảm từ 4 xuống 0.',
      en: 'Direct d⁶ contrast with [Fe(CN)₆]⁴⁻: replacing H₂O by CN⁻ switches the complex from 4 unpaired electrons to 0.'
    }
  },
  {
    id: 'fe-cn-4',
    formula: '[Fe(CN)₆]⁴⁻',
    shortLabel: '[Fe(CN)₆]⁴⁻ (LS)',
    metal: 'Fe²⁺',
    metalColor: 0xb45309,
    dCount: 6,
    spinState: 'LS',
    fieldStrength: { vi: 'Trường mạnh (CN⁻, phối trí qua C)', en: 'Strong field (C-donor CN⁻)' },
    ligandKind: 'CN',
    donorElement: 'C',
    occupancy: [2, 2, 2, 0, 0],
    supportsJahnTeller: false,
    summary: {
      vi: 'CN⁻ phối trí qua nguyên tử C là phối tử trường mạnh (Δₒ > P), ép toàn bộ 6 electron ghép đôi gọn trong t₂g⁶ e_g⁰ → nghịch từ (μₛ = 0 BM) và CFSE = −2.4 Δₒ.',
      en: 'Carbon-bound cyanide is a strong-field ligand (Δₒ > P), forcing all six electrons into t₂g⁶ e_g⁰ → diamagnetic (μₛ = 0 BM) with CFSE = −2.4 Δₒ.'
    },
    olympiadNote: {
      vi: 'Phức ferrocyanide rất bền về mặt động học nhờ cấu hình t₂g⁶ đối xứng kín.',
      en: 'Ferrocyanide is kinetically inert thanks to its closed-shell t₂g⁶ configuration.'
    }
  },
  {
    id: 'fe-f-3',
    formula: '[FeF₆]³⁻',
    shortLabel: '[FeF₆]³⁻ (HS)',
    metal: 'Fe³⁺',
    metalColor: 0x9a3412,
    dCount: 5,
    spinState: 'HS',
    fieldStrength: { vi: 'Trường yếu (F⁻, phối trí qua F)', en: 'Weak field (F-donor F⁻)' },
    ligandKind: 'F',
    donorElement: 'F',
    occupancy: [1, 1, 1, 1, 1],
    supportsJahnTeller: false,
    summary: {
      vi: 'Ion d⁵ trong trường yếu F⁻ điền nửa đầy đều cả 5 orbital d (t₂g³ e_g²), cho 5 electron độc thân (μₛ = 5.92 BM) và CFSE = 0 Δₒ.',
      en: 'A d⁵ ion in the weak F⁻ field half-fills all five d-orbitals (t₂g³ e_g²), yielding 5 unpaired electrons (μₛ = 5.92 BM) and zero CFSE.'
    },
    olympiadNote: {
      vi: 'Tổng năng lượng 3(−0.4) + 2(+0.6) = 0 Δₒ: minh họa trực quan quy tắc bảo toàn trọng tâm năng lượng (barycenter).',
      en: '3(−0.4) + 2(+0.6) = 0 Δₒ directly demonstrates preservation of the orbital energy barycenter.'
    }
  },
  {
    id: 'fe-cn-3',
    formula: '[Fe(CN)₆]³⁻',
    shortLabel: '[Fe(CN)₆]³⁻ (LS)',
    metal: 'Fe³⁺',
    metalColor: 0x9a3412,
    dCount: 5,
    spinState: 'LS',
    fieldStrength: { vi: 'Trường mạnh (CN⁻, phối trí qua C)', en: 'Strong field (C-donor CN⁻)' },
    ligandKind: 'CN',
    donorElement: 'C',
    occupancy: [2, 2, 1, 0, 0],
    supportsJahnTeller: false,
    summary: {
      vi: 'Phức ferricyanide (d⁵ spin thấp): 5 electron dồn hết vào bộ t₂g⁵ e_g⁰, chỉ còn 1 electron độc thân (μₛ = 1.73 BM) và CFSE = −2.0 Δₒ.',
      en: 'Ferricyanide (d⁵ low spin) packs all five electrons into t₂g⁵ e_g⁰, leaving 1 unpaired electron (μₛ = 1.73 BM) and CFSE = −2.0 Δₒ.'
    },
    olympiadNote: {
      vi: 'HSGQG 2016 (Vô cơ): Hệ phức sắt [Fe(CN)₆]⁴⁻ / [Fe(CN)₆]³⁻ là ví dụ kinh điển phân biệt phức spin thấp qua từ tính thực nghiệm.',
      en: '2016 Inorganic Olympiad theme: [Fe(CN)₆]⁴⁻ vs [Fe(CN)₆]³⁻ is the classic magnetic-moment benchmark for low-spin iron complexes.'
    }
  },
  {
    id: 'cr-h2o-3',
    formula: '[Cr(H₂O)₆]³⁺',
    shortLabel: '[Cr(H₂O)₆]³⁺ (d³)',
    metal: 'Cr³⁺',
    metalColor: 0x1d4ed8,
    dCount: 3,
    spinState: 'unique',
    fieldStrength: { vi: 'Trường trung bình (H₂O, phối trí qua O)', en: 'Intermediate field (O-donor H₂O)' },
    ligandKind: 'H2O',
    donorElement: 'O',
    occupancy: [1, 1, 1, 0, 0],
    supportsJahnTeller: false,
    summary: {
      vi: 'Với cấu hình d³, quy tắc Hund luôn điền 3 electron độc thân vào 3 orbital t₂g (t₂g³ e_g⁰, μₛ = 3.87 BM, CFSE = −1.2 Δₒ) bất kể trường yếu hay mạnh.',
      en: 'For d³, Hund’s rule always places one electron in each t₂g orbital (t₂g³ e_g⁰, μₛ = 3.87 BM, CFSE = −1.2 Δₒ), with no HS/LS alternative.'
    },
    olympiadNote: {
      vi: 'HSGQG 2016 (Vô cơ, nhóm Cr/Fe/Co/Ni): d³ không có phân nhánh spin cao/spin thấp trong trường bát diện đều.',
      en: '2016 Inorganic Olympiad (Cr/Fe/Co/Ni): octahedral d³ has a single ground-state spin configuration regardless of ligand strength.'
    }
  },
  {
    id: 'cu-jt',
    formula: '[Cu(H₂O)₆]²⁺',
    shortLabel: 'Cu²⁺ (d⁹ Jahn–Teller)',
    metal: 'Cu²⁺',
    metalColor: 0x0f766e,
    dCount: 9,
    spinState: 'unique',
    fieldStrength: { vi: 'Biến dạng Jahn–Teller kéo dài trục ±z', en: 'Jahn–Teller axial elongation (±z)' },
    ligandKind: 'H2O',
    donorElement: 'O',
    occupancy: [2, 2, 2, 1, 2],
    supportsJahnTeller: true,
    summary: {
      vi: 'Cấu hình d⁹ (t₂g⁶ e_g³) điền không đối xứng ở mức e_g suy biến. Kéo dài hai liên kết trục ±z làm hạ năng lượng d_{z²} (chứa 2 e) và đẩy d_{x²-y²} lên cao hơn (chứa 1 e độc thân).',
      en: 'Octahedral d⁹ (t₂g⁶ e_g³) has an unevenly occupied degenerate e_g set. Axial elongation along ±z stabilizes d_{z²} (2 e) relative to d_{x²-y²} (1 unpaired e), lowering total electronic energy.'
    },
    olympiadNote: {
      vi: 'Giá trị CFSE = −0.6 Δₒ áp dụng cho bát diện đều chưa biến dạng; thanh kéo dài trục (0–30%) minh họa định tính trật tự tách mức D₄h (không gán công thức ΔE/Å tùy tiện).',
      en: 'CFSE = −0.6 Δₒ belongs to the undistorted octahedral parent; the 0–30% elongation slider is a qualitative schematic of D₄h level ordering without an invented energy-vs-bond-length formula.'
    }
  }
];

export function getComplexById(id: ComplexId): ComplexSpec {
  return OCTAHEDRAL_COMPLEXES.find((c) => c.id === id) ?? OCTAHEDRAL_COMPLEXES[0];
}

/**
 * Returns the 6 octahedral ligand donor positions in canonical Cartesian (x, y, z) Å.
 * Axial elongation applies ONLY to ±z ligands (for Cu2+ Jahn-Teller schematic).
 */
export function octahedralDonorPositions(
  equatorialDist = 2.55,
  elongation = 0
): Array<{ axis: string; pos: Vec3; isAxial: boolean }> {
  const axialDist = equatorialDist * (1 + Math.max(0, Math.min(0.3, elongation)));
  return [
    { axis: '+x', pos: [equatorialDist, 0, 0], isAxial: false },
    { axis: '−x', pos: [-equatorialDist, 0, 0], isAxial: false },
    { axis: '+y', pos: [0, equatorialDist, 0], isAxial: false },
    { axis: '−y', pos: [0, -equatorialDist, 0], isAxial: false },
    { axis: '+z', pos: [0, 0, axialDist], isAxial: true },
    { axis: '−z', pos: [0, 0, -axialDist], isAxial: true }
  ];
}
