import type { Locale } from '../i18n';
import type { Vec3 } from './types';
import {
  addVec3,
  methylHydrogens,
  rotateAroundAxis,
  signedDihedralDeg
} from './math';
import { e2Antiperiplanar } from './reactions/e2Antiperiplanar';

export type ConformationSampleId = 'butane' | 'e2' | 'cyclohexane';
export type ConformationChallengeId = 'none' | 'lowest' | 'highest' | 'e2' | 'chair';

export interface ConformationAtom {
  id: string;
  element: string;
  label?: string;
  pos: Vec3;
  rotatable: boolean;
  highlight?: 'primary' | 'secondary' | 'leaving';
  charge?: string | null;
}

export interface ConformationBond {
  id: string;
  from: string;
  to: string;
  order: number;
  kind?: 'normal' | 'covalent' | 'forming' | 'breaking' | 'coordination';
}

export interface ConformationChallengeSpec {
  id: Exclude<ConformationChallengeId, 'none'>;
  sample: ConformationSampleId;
  startPhi: number;
  toleranceDeg: number;
  title: Record<Locale, string>;
  prompt: Record<Locale, string>;
  hints: [Record<Locale, string>, Record<Locale, string>];
  successExplanation: Record<Locale, string>;
}

export const CONFORMATION_CHALLENGES: Record<
  Exclude<ConformationChallengeId, 'none'>,
  ConformationChallengeSpec
> = {
  lowest: {
    id: 'lowest',
    sample: 'butane',
    startPhi: 25,
    toleranceDeg: 8,
    title: {
      vi: 'Tìm cấu dạng bền nhất của Butane',
      en: 'Find Butane’s Lowest-Energy Conformation'
    },
    prompt: {
      vi: 'Xoay trục C2–C3 để đặt hai nhóm –CH₃ vào cấu dạng có năng lượng thấp nhất.',
      en: 'Rotate around the C2–C3 bond to place the two –CH₃ groups in the lowest-energy conformation.'
    },
    hints: [
      {
        vi: 'Tránh cấu dạng che khuất (0°, 120°, 240°): các nhóm thế càng cách xa nhau thì lực đẩy xoắn và lập thể càng giảm.',
        en: 'Move away from eclipsed angles (0°, 120°, 240°): staggered arrangements reduce both torsional and steric repulsion.'
      },
      {
        vi: 'Đặt hai nhóm –CH₃ nằm đối diện nhau hoàn toàn (cấu dạng Anti, góc nhị diện 180°).',
        en: 'Place the two bulky –CH₃ groups directly opposite each other (Anti conformation, 180° dihedral).'
      }
    ],
    successExplanation: {
      vi: 'Chính xác! Cấu dạng Anti (180°) là cực tiểu toàn cục vì mọi liên kết đều xen kẽ và hai nhóm –CH₃ cồng kềnh cách xa nhau tối đa (xa hơn cấu dạng Gauche ±60°).',
      en: 'Correct! The Anti (180°) conformer is the global energy minimum: all bonds are staggered and the two bulky –CH₃ groups sit as far apart as possible (more stable than Gauche ±60°).'
    }
  },
  highest: {
    id: 'highest',
    sample: 'butane',
    startPhi: 135,
    toleranceDeg: 8,
    title: {
      vi: 'Tìm cấu dạng năng lượng cao nhất của Butane',
      en: 'Find Butane’s Highest-Energy Conformation'
    },
    prompt: {
      vi: 'Xoay trục C2–C3 để tìm cấu dạng kém bền nhất (cực đại thế năng toàn cục).',
      en: 'Rotate around the C2–C3 bond to reach the least stable conformation (global energy maximum).'
    },
    hints: [
      {
        vi: 'Cấu dạng kém bền nhất xảy ra khi các liên kết trên C2 và C3 che khuất hoàn toàn lẫn nhau.',
        en: 'The highest energy occurs when substituents on C2 and C3 eclipse one another directly.'
      },
      {
        vi: 'Đưa hai nhóm –CH₃ chồng khít ngay trước–sau nhau (che khuất syn, góc nhị diện 0°).',
        en: 'Align the two bulky –CH₃ groups directly in front of each other (syn-eclipsed, 0° dihedral).'
      }
    ],
    successExplanation: {
      vi: 'Chính xác! Cấu dạng che khuất syn (0°) có năng lượng cao nhất vì kết hợp sức căng xoắn của 3 cặp liên kết che khuất với va chạm lập thể trực diện giữa hai nhóm –CH₃.',
      en: 'Correct! The syn-eclipsed (0°) conformer is the global maximum, combining three eclipsing bond pairs with direct steric clash between both –CH₃ groups.'
    }
  },
  e2: {
    id: 'e2',
    sample: 'e2',
    startPhi: 90,
    toleranceDeg: 8,
    title: {
      vi: 'Kích hoạt phản ứng tách E2 → (E)-but-2-ene',
      en: 'Align E2 Elimination → (E)-but-2-ene'
    },
    prompt: {
      vi: 'Xoay 2-bromobutane quanh trục C2–C3 để căn nguyên tử Hβ (tô nổi) vào đúng hướng mở khóa con đường tách E2 tạo (E)-but-2-ene.',
      en: 'Rotate 2-bromobutane about C2–C3 to align the highlighted Hβ into the geometry that unlocks the illustrated (E)-but-2-ene elimination.'
    },
    hints: [
      {
        vi: 'Bật góc nhìn Chiếu Newman để quan sát trực diện góc nhị diện giữa Hβ trên C3 và nhóm xuất Br trên C2.',
        en: 'Switch to Newman View to sight straight down C2–C3 and inspect the dihedral between Hβ and leaving group Br.'
      },
      {
        vi: 'Đưa Hβ và Br về đối song 180° (anti-periplanar) để orbital σ(C3–Hβ) song song đồng pha với thùy sau σ*(C2–Br).',
        en: 'Place Hβ and Br 180° anti-periplanar so σ(C3–Hβ) aligns coplanar with the backside lobe of σ*(C2–Br).'
      }
    ],
    successExplanation: {
      vi: 'Đã mở khóa phản ứng E2! Ở cấu dạng anti-periplanar 180°, cặp electron σ(C3–Hβ) đổ thẳng vào thùy sau σ*(C2–Br) đồng thời hai nhóm –CH₃ nằm đối diện nhau nên tạo chọn lọc (E)-but-2-ene.',
      en: 'E2 unlocked! In the 180° anti-periplanar conformer, σ(C3–Hβ) flows straight into the backside σ*(C2–Br) lobe while the two –CH₃ groups sit opposite each other, yielding (E)-but-2-ene.'
    }
  },
  chair: {
    id: 'chair',
    sample: 'cyclohexane',
    startPhi: 0,
    toleranceDeg: 0,
    title: {
      vi: 'Lật ghế trans-1,2-dimethylcyclohexane bền nhất',
      en: 'Flip trans-1,2-Dimethylcyclohexane to Lowest Energy'
    },
    prompt: {
      vi: 'Kéo nguyên tử C1 đi xuống (hoặc kéo thanh lật ghế) để chuyển vòng cyclohexane sang cấu dạng ghế ổn định nhất.',
      en: 'Pull carbon C1 downward (or scrub the ring-flip bar) to invert the ring into its lowest-energy chair conformer.'
    },
    hints: [
      {
        vi: 'Ở Ghế 1 ban đầu, hai nhóm –CH₃ đang nằm ở vị trí trục (axial) gây cản trở 1,3-diaxial mạnh (bật Vỏ vdW để thấy rõ).',
        en: 'In starting Chair 1, both –CH₃ groups sit axial and suffer severe 1,3-diaxial steric clash (toggle vdW Shell to see it).'
      },
      {
        vi: 'Lật hoàn toàn vòng qua Nửa ghế và Thuyền xoắn sang Ghế 2 (100%) để đưa cả hai nhóm –CH₃ ra vị trí lưỡng xích đạo (eq, eq).',
        en: 'Invert completely through Half-Chair and Twist-Boat to Chair 2 (100%) so both –CH₃ groups move diequatorial (eq, eq).'
      }
    ],
    successExplanation: {
      vi: 'Chính xác! Lật ghế sang Ghế 2 chuyển đồng thời cả hai nhóm –CH₃ từ lưỡng trục (ax, ax) sang lưỡng xích đạo (eq, eq) mà vẫn giữ nguyên cấu hình trans (C1 hướng lên, C2 hướng xuống), giải phóng hoàn toàn cản trở 1,3-diaxial.',
      en: 'Correct! Ring inversion to Chair 2 moves both –CH₃ groups from crowded diaxial (ax, ax) to stable diequatorial (eq, eq) while preserving trans (C1 up, C2 down) stereochemistry.'
    }
  }
};

export function normalizePhi360(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const m = ((deg % 360) + 360) % 360;
  return Math.abs(m - 360) < 1e-9 ? 0 : m;
}

export function wrapSigned180(deg: number): number {
  const m = normalizePhi360(deg);
  return m > 180 ? m - 360 : m;
}

export function angularDistanceDeg(aDeg: number, bDeg: number): number {
  const diff = Math.abs(normalizePhi360(aDeg) - normalizePhi360(bDeg));
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Smooth C¹ periodic, strictly qualitative relative conformational energy for n-butane in [0, 1].
 * Exact 6 landmarks following OpenStax Organic Chemistry §3.7:
 *   0° / 360° = 1.00 (CH3–CH3 eclipsed, global max)
 *   60° / 300° = 0.20 (Gauche, local min)
 *   120° / 240° = 0.78 (CH3–H eclipsed, local max)
 *   180° = 0.00 (Anti, global min)
 * Never labeled with fabricated kJ/mol values.
 */
export function butaneQualitativeEnergy(phiDeg: number): number {
  const m = normalizePhi360(phiDeg);
  const sym = m <= 180 ? m : 360 - m; // exact symmetry on [0, 180]
  const cosEase = (a: number, b: number, u: number) => a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * u));
  if (sym <= 60) return cosEase(1.0, 0.2, sym / 60);
  if (sym <= 120) return cosEase(0.2, 0.78, (sym - 60) / 60);
  return cosEase(0.78, 0.0, (sym - 120) / 60);
}

export type ButaneZone = 'syn-eclipsed' | 'gauche' | 'eclipsed' | 'anti' | 'intermediate';

export function classifyButaneConformation(phiDeg: number): {
  zone: ButaneZone;
  label: Record<Locale, string>;
} {
  const s = Math.abs(wrapSigned180(phiDeg));
  if (s <= 10) {
    return {
      zone: 'syn-eclipsed',
      label: { vi: 'Che khuất syn (CH₃–CH₃)', en: 'Syn-eclipsed (CH₃–CH₃)' }
    };
  }
  if (Math.abs(s - 60) <= 10) {
    return {
      zone: 'gauche',
      label: { vi: 'Xen kẽ Gauche (±60°)', en: 'Staggered Gauche (±60°)' }
    };
  }
  if (Math.abs(s - 120) <= 10) {
    return {
      zone: 'eclipsed',
      label: { vi: 'Che khuất (CH₃–H)', en: 'Eclipsed (CH₃–H)' }
    };
  }
  if (180 - s <= 10) {
    return {
      zone: 'anti',
      label: { vi: 'Xen kẽ Anti (180°)', en: 'Staggered Anti (180°)' }
    };
  }
  return {
    zone: 'intermediate',
    label: { vi: 'Góc xoắn trung gian', en: 'Intermediate torsion' }
  };
}

// Canonical exact tetrahedral n-butane at phi = 0° (syn-eclipsed CH3–CH3 along +y).
// Central C2–C3 bond lies on the x-axis: C2 = (+0.77, 0, 0), C3 = (-0.77, 0, 0), d = 1.54 Å.
const CC_LEN = 1.54;
const CH_LEN = 1.09;
const TET_COS = 1 / 3; // cos(180° - 109.4712°) = +1/3
const TET_SIN = Math.sqrt(8) / 3; // sin(70.5288°)

const C2_BUTANE: Vec3 = [CC_LEN / 2, 0, 0];
const C3_BUTANE: Vec3 = [-CC_LEN / 2, 0, 0];

function butaneTriad(center: Vec3, signX: 1 | -1, lens: [number, number, number]): [Vec3, Vec3, Vec3] {
  // Angles around x-axis: 0° (+y), 120° (-y/2, +z*sqrt(3)/2), 240° (-y/2, -z*sqrt(3)/2)
  const angles = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];
  return angles.map((a, idx) => {
    const r = lens[idx];
    return addVec3(center, [
      signX * r * TET_COS,
      r * TET_SIN * Math.cos(a),
      r * TET_SIN * Math.sin(a)
    ]);
  }) as [Vec3, Vec3, Vec3];
}

const [BUT_ME2, BUT_H2A, BUT_H2B] = butaneTriad(C2_BUTANE, 1, [CC_LEN, CH_LEN, CH_LEN]);
const [BUT_ME3_0, BUT_H3A_0, BUT_H3B_0] = butaneTriad(C3_BUTANE, -1, [CC_LEN, CH_LEN, CH_LEN]);
const BUT_ME2_HS = methylHydrogens(C2_BUTANE, BUT_ME2, 60, [1, 0, 0]);
const BUT_ME3_HS_0 = methylHydrogens(C3_BUTANE, BUT_ME3_0, 60, [-1, 0, 0]);

const BUTANE_BONDS: readonly ConformationBond[] = [
  { id: 'b_c2c3', from: 'c2', to: 'c3', order: 1 },
  { id: 'b_c2me2', from: 'c2', to: 'me2', order: 1 },
  { id: 'b_c2h2a', from: 'c2', to: 'h2a', order: 1 },
  { id: 'b_c2h2b', from: 'c2', to: 'h2b', order: 1 },
  { id: 'b_me2h1', from: 'me2', to: 'me2_h1', order: 1 },
  { id: 'b_me2h2', from: 'me2', to: 'me2_h2', order: 1 },
  { id: 'b_me2h3', from: 'me2', to: 'me2_h3', order: 1 },
  { id: 'b_c3me3', from: 'c3', to: 'me3', order: 1 },
  { id: 'b_c3h3a', from: 'c3', to: 'h3a', order: 1 },
  { id: 'b_c3h3b', from: 'c3', to: 'h3b', order: 1 },
  { id: 'b_me3h1', from: 'me3', to: 'me3_h1', order: 1 },
  { id: 'b_me3h2', from: 'me3', to: 'me3_h2', order: 1 },
  { id: 'b_me3h3', from: 'me3', to: 'me3_h3', order: 1 }
];

// Sighting down C2 -> C3 (into screen along [-1, 0, 0]), right-hand rotation by +theta around [-1, 0, 0]
// rotates C3 substituents clockwise on screen and yields IUPAC signedDihedralDeg(me2, c2, c3, me3) = +theta!
const C2_TO_C3_AXIS: Vec3 = [-1, 0, 0];

export function buildButaneConformation(phiDeg: number): {
  atoms: ConformationAtom[];
  bonds: ConformationBond[];
  signedPhi: number;
  energy: number;
  axisOrigin: Vec3;
  axisDir: Vec3; // C2 -> C3
} {
  const rad = (normalizePhi360(phiDeg) * Math.PI) / 180;
  const rot = (pt: Vec3): Vec3 => rotateAroundAxis(pt, C3_BUTANE, C2_TO_C3_AXIS, rad);

  const me3 = rot(BUT_ME3_0);
  const h3a = rot(BUT_H3A_0);
  const h3b = rot(BUT_H3B_0);
  const me3Hs = BUT_ME3_HS_0.map(rot) as [Vec3, Vec3, Vec3];

  const atoms: ConformationAtom[] = [
    { id: 'c2', element: 'C', label: 'C2', pos: C2_BUTANE, rotatable: false },
    { id: 'c3', element: 'C', label: 'C3', pos: C3_BUTANE, rotatable: false },
    { id: 'me2', element: 'C', label: 'CH₃', pos: BUT_ME2, rotatable: false, highlight: 'primary' },
    { id: 'me2_h1', element: 'H', pos: BUT_ME2_HS[0], rotatable: false },
    { id: 'me2_h2', element: 'H', pos: BUT_ME2_HS[1], rotatable: false },
    { id: 'me2_h3', element: 'H', pos: BUT_ME2_HS[2], rotatable: false },
    { id: 'h2a', element: 'H', label: 'H', pos: BUT_H2A, rotatable: false },
    { id: 'h2b', element: 'H', label: 'H', pos: BUT_H2B, rotatable: false },
    { id: 'me3', element: 'C', label: 'CH₃', pos: me3, rotatable: true, highlight: 'secondary' },
    { id: 'me3_h1', element: 'H', pos: me3Hs[0], rotatable: true },
    { id: 'me3_h2', element: 'H', pos: me3Hs[1], rotatable: true },
    { id: 'me3_h3', element: 'H', pos: me3Hs[2], rotatable: true },
    { id: 'h3a', element: 'H', label: 'H', pos: h3a, rotatable: true },
    { id: 'h3b', element: 'H', label: 'H', pos: h3b, rotatable: true }
  ];

  const signedPhi = signedDihedralDeg(BUT_ME2, C2_BUTANE, C3_BUTANE, me3);
  return {
    atoms,
    bonds: [...BUTANE_BONDS],
    signedPhi,
    energy: butaneQualitativeEnergy(signedPhi),
    axisOrigin: [0, 0, 0],
    axisDir: [-1, 0, 0]
  };
}

// E2 2-bromobutane rotatable substrate derived directly from canonical e2Antiperiplanar at t = 0.
const E2_ROTATABLE_IDS = new Set(['h_beta', 'me3', 'me3_h1', 'me3_h2', 'me3_h3', 'h3']);
const E2_BASE_IDS = new Set(['o_base', 'h_base']);

const E2_T0_MAP = new Map<string, Vec3>();
for (const a of e2Antiperiplanar.atoms) {
  E2_T0_MAP.set(a.id, a.pos(0));
}
const E2_C2_T0 = E2_T0_MAP.get('c2')!;
const E2_C3_T0 = E2_T0_MAP.get('c3')!;

export interface E2AlignmentEvaluation {
  phiHBeta: number; // signed dihedral ∠Hβ-C3-C2-Br in (-180, 180]
  phiAltH: number; // signed dihedral ∠H3-C3-C2-Br in (-180, 180]
  antiErrorDeg: number;
  alignedForE: boolean;
  altHAntiAligned: boolean;
  synAligned: boolean;
}

export function buildE2Conformation(
  phiDeg: number,
  options?: { reactionT?: number; includeBase?: boolean }
): {
  atoms: ConformationAtom[];
  bonds: ConformationBond[];
  alignment: E2AlignmentEvaluation;
  axisOrigin: Vec3;
  axisDir: Vec3;
} {
  const includeBase = Boolean(options?.includeBase);
  const reactionT = options?.reactionT ?? 0;

  // When playback is active (includeBase and aligned at canonical 180°), stream exact e2Antiperiplanar coordinates
  // so there is ZERO positional discontinuity between the aligned pose and the reaction animation!
  if (includeBase && reactionT > 0) {
    const atoms: ConformationAtom[] = e2Antiperiplanar.atoms.map((a) => ({
      id: a.id,
      element: a.element,
      label: a.label,
      pos: a.pos(reactionT),
      rotatable: E2_ROTATABLE_IDS.has(a.id),
      highlight:
        a.id === 'h_beta' ? 'primary' : a.id === 'br' ? 'leaving' : undefined,
      charge: a.charge?.(reactionT) ?? null
    }));
    const bonds: ConformationBond[] = e2Antiperiplanar.bonds.map((b) => ({
      id: b.id,
      from: b.from,
      to: b.to,
      order: b.order(reactionT),
      kind: b.kind
    }));
    const posById = new Map(atoms.map((a) => [a.id, a.pos]));
    const phiHBeta = signedDihedralDeg(
      posById.get('h_beta')!,
      posById.get('c3')!,
      posById.get('c2')!,
      posById.get('br')!
    );
    const phiAltH = signedDihedralDeg(
      posById.get('h3')!,
      posById.get('c3')!,
      posById.get('c2')!,
      posById.get('br')!
    );
    const antiErrorDeg = Number.isFinite(phiHBeta) ? 180 - Math.abs(phiHBeta) : Number.NaN;
    return {
      atoms,
      bonds,
      alignment: {
        phiHBeta,
        phiAltH,
        antiErrorDeg,
        alignedForE: true,
        altHAntiAligned: false,
        synAligned: false
      },
      axisOrigin: [0, 0, 0],
      axisDir: [-1, 0, 0]
    };
  }

  // Rigid C3-fragment rotation relative to canonical 180° (delta = phi - 180°).
  // Rotating clockwise around C2->C3 = [-1, 0, 0] yields IUPAC signedDihedralDeg(h_beta, c3, c2, br) = +wrapSigned180(phi)!
  const deltaRad = ((normalizePhi360(phiDeg) - 180) * Math.PI) / 180;
  const rotAxis: Vec3 = [-1, 0, 0];

  const atoms: ConformationAtom[] = [];
  for (const a of e2Antiperiplanar.atoms) {
    if (!includeBase && E2_BASE_IDS.has(a.id)) continue;
    const basePos = a.pos(0);
    const isRot = E2_ROTATABLE_IDS.has(a.id);
    const pos = isRot ? rotateAroundAxis(basePos, E2_C3_T0, rotAxis, deltaRad) : basePos;
    atoms.push({
      id: a.id,
      element: a.element,
      label: a.label,
      pos,
      rotatable: isRot,
      highlight:
        a.id === 'h_beta' ? 'primary' : a.id === 'br' ? 'leaving' : undefined,
      charge: includeBase ? (a.charge?.(0) ?? null) : null
    });
  }

  const bonds: ConformationBond[] = [];
  for (const b of e2Antiperiplanar.bonds) {
    if (!includeBase && (E2_BASE_IDS.has(b.from) || E2_BASE_IDS.has(b.to))) continue;
    const ord = b.order(0);
    if (ord <= 0.05) continue;
    bonds.push({
      id: b.id,
      from: b.from,
      to: b.to,
      order: ord,
      kind: includeBase ? b.kind : 'normal'
    });
  }

  const posById = new Map(atoms.map((a) => [a.id, a.pos]));
  const phiHBeta = signedDihedralDeg(
    posById.get('h_beta')!,
    posById.get('c3')!,
    posById.get('c2')!,
    posById.get('br')!
  );
  const phiAltH = signedDihedralDeg(
    posById.get('h3')!,
    posById.get('c3')!,
    posById.get('c2')!,
    posById.get('br')!
  );
  const antiErrorDeg = Number.isFinite(phiHBeta) ? 180 - Math.abs(phiHBeta) : Number.NaN;
  const alignedForE = Number.isFinite(phiHBeta) && antiErrorDeg <= 8;
  const altHAntiAligned =
    !alignedForE && Number.isFinite(phiAltH) && 180 - Math.abs(phiAltH) <= 8;
  const synAligned = !alignedForE && Number.isFinite(phiHBeta) && Math.abs(phiHBeta) <= 12;

  return {
    atoms,
    bonds,
    alignment: {
      phiHBeta,
      phiAltH,
      antiErrorDeg,
      alignedForE,
      altHAntiAligned,
      synAligned
    },
    axisOrigin: [(E2_C2_T0[0] + E2_C3_T0[0]) / 2, 0, 0],
    axisDir: [-1, 0, 0]
  };
}

export interface ProjectedNewmanSpoke {
  id: string;
  label: string;
  angleDeg: number; // SVG screen angle in degrees (0 = right, +90 = down, -90 = up)
  accent: boolean;
}

/**
 * Projects live 3D atom coordinates onto the exact C2 -> C3 Newman plane
 * (matching a Three.js camera at +x looking toward -x with up = +y, right = -z).
 * Guarantees 1:1 stereochemical agreement with the 3D viewport!
 */
export function projectNewmanSpokes(
  sample: ConformationSampleId,
  atoms: readonly ConformationAtom[]
): { front: ProjectedNewmanSpoke[]; rear: ProjectedNewmanSpoke[] } {
  const byId = new Map(atoms.map((a) => [a.id, a.pos]));
  const c2 = byId.get('c2');
  const c3 = byId.get('c3');
  if (!c2 || !c3) return { front: [], rear: [] };

  const project = (center: Vec3, atomId: string, label: string, accent: boolean): ProjectedNewmanSpoke | null => {
    const p = byId.get(atomId);
    if (!p) return null;
    // Screen right = -z, Screen down (SVG +y) = -y
    const sx = -(p[2] - center[2]);
    const sy = -(p[1] - center[1]);
    const angleDeg = (Math.atan2(sy, sx) * 180) / Math.PI;
    return { id: atomId, label, angleDeg, accent };
  };

  const frontSpec: Array<[string, string, boolean]> =
    sample === 'butane'
      ? [
          ['me2', 'CH₃', true],
          ['h2a', 'H', false],
          ['h2b', 'H', false]
        ]
      : [
          ['br', 'Br', true],
          ['me2', 'CH₃', false],
          ['h2', 'H', false]
        ];

  const rearSpec: Array<[string, string, boolean]> =
    sample === 'butane'
      ? [
          ['me3', 'CH₃', true],
          ['h3a', 'H', false],
          ['h3b', 'H', false]
        ]
      : [
          ['h_beta', 'Hβ', true],
          ['me3', 'CH₃', false],
          ['h3', 'H', false]
        ];

  return {
    front: frontSpec
      .map(([id, lbl, acc]) => project(c2, id, lbl, acc))
      .filter((x): x is ProjectedNewmanSpoke => x !== null),
    rear: rearSpec
      .map(([id, lbl, acc]) => project(c3, id, lbl, acc))
      .filter((x): x is ProjectedNewmanSpoke => x !== null)
  };
}

export function evaluateButaneChallenge(
  challenge: 'lowest' | 'highest',
  phiDeg: number
): boolean {
  const s = Math.abs(wrapSigned180(phiDeg));
  if (challenge === 'lowest') {
    return 180 - s <= CONFORMATION_CHALLENGES.lowest.toleranceDeg;
  }
  return s <= CONFORMATION_CHALLENGES.highest.toleranceDeg;
}
