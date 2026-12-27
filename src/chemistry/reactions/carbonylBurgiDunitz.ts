import { ReactionMechanism, Vec3 } from '../types';
import {
  addVec3,
  bezier3,
  crossVec3,
  lerp,
  methylHydrogens,
  normVec3,
  reactionEnergyCurve,
  scaleVec3,
  smootherstep,
  smoothstep,
  subVec3
} from '../math';

/**
 * Nucleophilic Addition to Carbonyl:
 * CH3- (MeLi / MeMgBr) + (S)-2-chloropropanal -> (2S,3S)-3-chlorobutan-2-olate (syn Felkin-Anh major diastereomer)
 *
 * Verified stereochemistry & local coordination:
 * - Existing Cα (C3) stays exact (S) with all 6 tetrahedral bond angles = 109.5° across t in [0, 1].
 * - Cl stays strictly perpendicular (90.0° dihedral to C1=O) per Anh-Eisenstein polar model.
 * - CH3- approaches along the ~107° Bürgi-Dunitz trajectory past the smallest substituent (H2),
 *   forging a genuine new (2S) stereocenter -> (2S,3S) syn-Felkin-Anh alkoxide!
 */
const TS_T = 0.5;

const c1Pos = (t: number): Vec3 => [0, lerp(0, 0.08, smootherstep(0, 1, t)), 0];

// C=O lengthens from 1.21 Å to 1.41 Å and tilts downward as C1 pyramidalizes sp2 -> sp3
const o1Pos = (t: number): Vec3 => {
  const s = smootherstep(0, 1, t);
  const c1 = c1Pos(t);
  const len = lerp(1.21, 1.41, s);
  const dipRad = (lerp(0, -19.5, s) * Math.PI) / 180;
  return addVec3(c1, [Math.cos(dipRad) * len, Math.sin(dipRad) * len, 0]);
};

// Aldehyde H1 tilts downward as C1 pyramidalizes (constant 1.09 Å)
const h1Pos = (t: number): Vec3 => {
  const s = smootherstep(0, 1, t);
  const c1 = c1Pos(t);
  const dir = normVec3([lerp(-0.5, -0.47, s), lerp(0, -0.34, s), lerp(0.866, 0.815, s)]);
  return addVec3(c1, scaleVec3(dir, 1.09));
};

// Chiral C2 (Cα*, C3 in IUPAC numbering) tilts downward (constant 1.52 Å)
const c2Pos = (t: number): Vec3 => {
  const s = smootherstep(0, 1, t);
  const c1 = c1Pos(t);
  const dir = normVec3([lerp(-0.5, -0.47, s), lerp(0, -0.34, s), lerp(-0.866, -0.815, s)]);
  return addVec3(c1, scaleVec3(dir, 1.52));
};

/**
 * Exact tetrahedral frame on (3S)-Cα* anchored on the C2-C1-O1 plane normal:
 * - Slot 0 (0°): Cl at -planeNorm (strictly 90.0° dihedral to C1=O!)
 * - Slot 1 (-120°): Small H2 on the +x/+y side (C=O face that CH3- glides past!)
 * - Slot 2 (+120°): Medium CH3 on the -x/+y side away from the attacking trajectory
 * Guarantees exact 109.47° for all 6 angles at Cα* and exact (3S) chirality for all t.
 */
function cAlphaSubstituent(t: number, phiDeg: number, bondLen: number): Vec3 {
  const c1 = c1Pos(t);
  const o1 = o1Pos(t);
  const c2 = c2Pos(t);
  const axisBack = normVec3(subVec3(c2, c1)); // C1 -> C2
  const planeNorm = normVec3(crossVec3(subVec3(c1, c2), subVec3(o1, c1))); // +y normal to C2-C1-O1
  const e1 = scaleVec3(planeNorm, -1); // -y (perpendicular to C=O)
  const e2 = normVec3(crossVec3(axisBack, e1)); // points away from C=O (-x/+z)

  const cosBack = 1 / 3; // cos(70.5288°) -> 109.47° from C2->C1
  const sinBack = Math.sqrt(8 / 9);
  const phi = (phiDeg * Math.PI) / 180;
  const radial = addVec3(scaleVec3(e1, Math.cos(phi)), scaleVec3(e2, Math.sin(phi)));
  const dir = normVec3(addVec3(scaleVec3(axisBack, cosBack), scaleVec3(radial, sinBack)));
  return addVec3(c2, scaleVec3(dir, bondLen));
}

const clPos = (t: number): Vec3 => cAlphaSubstituent(t, 0, 1.78);
const h2Pos = (t: number): Vec3 => cAlphaSubstituent(t, -120, 1.09);
const mePos = (t: number): Vec3 => cAlphaSubstituent(t, 120, 1.53);

// Attacking methyl nucleophile (CH3-) tracks exact Bürgi-Dunitz angle relative to LIVE C1=O vector:
// 107.0° at approach -> 108.2° at TS -> 109.5° in tetrahedral (2S,3S) alkoxide product!
const cNuPos = (t: number): Vec3 => {
  const s = smootherstep(0, 1, t);
  const c1 = c1Pos(t);
  const o1 = o1Pos(t);
  const uO = normVec3([o1[0] - c1[0], o1[1] - c1[1], 0]);
  const uPerp: Vec3 = [-uO[1], uO[0], 0];
  const bdDeg = lerp(107.0, 109.5, s);
  const bdRad = (bdDeg * Math.PI) / 180;
  const dist = bezier3([3.2, 0, 0], [2.05, 0, 0], [1.53, 0, 0], t, TS_T)[0];
  const dir: Vec3 = [
    Math.cos(bdRad) * uO[0] + Math.sin(bdRad) * uPerp[0],
    Math.cos(bdRad) * uO[1] + Math.sin(bdRad) * uPerp[1],
    0
  ];
  return addVec3(c1, scaleVec3(dir, dist));
};

const nuMethylH = (t: number): [Vec3, Vec3, Vec3] =>
  methylHydrogens(c1Pos(t), cNuPos(t), 30, [0, 0, 1]);

export const carbonylBurgiDunitz: ReactionMechanism = {
  id: 'carbonyl-burgi-dunitz',
  index: '04',
  code: 'AdN',
  shortTitle: 'Bürgi–Dunitz 107°',
  vietnameseTitle: 'Cộng nucleophile vào Carbonyl theo góc 107° và Felkin–Anh',
  equation: 'CH₃⁻ + (S)-2-chloropropanal → (2S,3S)-3-chlorobutan-2-olate',
  category: 'Hoá học Carbonyl',
  summary:
    'Tác nhân nucleophile CH₃⁻ tiếp cận theo quỹ đạo Bürgi–Dunitz ~107° vào π*(C=O), chọn mặt lướt qua nhóm H nhỏ đối diện Cl (mô hình Felkin–Anh) để tạo đồng phân syn (2S,3S) với chọn lọc lập thể cao.',
  keyInsight:
    'Góc 107° tối đa hoá xen phủ với thùy π* lớn trên C1 và tránh lực đẩy tĩnh điện của oxy. Khi CH₃⁻ tấn công mặt đối diện Cl trên (S)-2-chloropropanal, tâm mới có cấu hình (2S) — tạo đồng phân không đối quang chính (2S,3S) (syn-Felkin–Anh).',
  cameraPosition: [3.8, 2.7, 8.2],
  cameraTarget: [-0.2, 0.45, -0.3],
  atoms: [
    {
      id: 'c1',
      element: 'C',
      label: 'C=O',
      role: 'center',
      pos: c1Pos,
      charge: (t) => (t < 0.65 ? 'δ+' : null)
    },
    {
      id: 'o1',
      element: 'O',
      label: 'O',
      role: 'spectator',
      pos: o1Pos,
      charge: (t) => (t < 0.35 ? 'δ−' : '−')
    },
    { id: 'h1', element: 'H', label: 'H', pos: h1Pos },
    { id: 'c2', element: 'C', label: 'Cα* (S)', role: 'spectator', pos: c2Pos },
    { id: 'cl', element: 'Cl', label: 'Cl (⊥ C=O)', role: 'spectator', pos: clPos },
    { id: 'h2', element: 'H', label: 'H (nhỏ)', role: 'hydrogen', pos: h2Pos },
    { id: 'me', element: 'C', label: 'CH₃', role: 'spectator', pos: mePos },
    { id: 'me_h1', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), mePos(t), 10, subVec3(c1Pos(t), c2Pos(t)))[0] },
    { id: 'me_h2', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), mePos(t), 10, subVec3(c1Pos(t), c2Pos(t)))[1] },
    { id: 'me_h3', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), mePos(t), 10, subVec3(c1Pos(t), c2Pos(t)))[2] },
    {
      id: 'c_nu',
      element: 'C',
      label: 'CH₃ (Nu)',
      role: 'nucleophile',
      pos: cNuPos,
      charge: (t) => (t < 0.25 ? '−' : t < 0.65 ? 'δ−' : null)
    },
    { id: 'nu_h1', element: 'H', pos: (t) => nuMethylH(t)[0] },
    { id: 'nu_h2', element: 'H', pos: (t) => nuMethylH(t)[1] },
    { id: 'nu_h3', element: 'H', pos: (t) => nuMethylH(t)[2] }
  ],
  bonds: [
    {
      id: 'b_co',
      from: 'c1',
      to: 'o1',
      order: (t) => 2 - smoothstep(0.2, 0.85, t)
    },
    { id: 'b_c1h1', from: 'c1', to: 'h1', order: () => 1 },
    { id: 'b_c1c2', from: 'c1', to: 'c2', order: () => 1 },
    { id: 'b_c2cl', from: 'c2', to: 'cl', order: () => 1 },
    { id: 'b_c2h2', from: 'c2', to: 'h2', order: () => 1 },
    { id: 'b_c2me', from: 'c2', to: 'me', order: () => 1 },
    { id: 'b_meh1', from: 'me', to: 'me_h1', order: () => 1 },
    { id: 'b_meh2', from: 'me', to: 'me_h2', order: () => 1 },
    { id: 'b_meh3', from: 'me', to: 'me_h3', order: () => 1 },
    { id: 'b_nuh1', from: 'c_nu', to: 'nu_h1', order: () => 1 },
    { id: 'b_nuh2', from: 'c_nu', to: 'nu_h2', order: () => 1 },
    { id: 'b_nuh3', from: 'c_nu', to: 'nu_h3', order: () => 1 },
    {
      id: 'b_cc_form',
      from: 'c_nu',
      to: 'c1',
      kind: 'forming',
      order: (t) => smoothstep(0.18, 0.86, t)
    }
  ],
  orbitals: [
    {
      id: 'orb_bd_homo',
      kind: 'HOMO',
      label: 'HOMO: sp³ n(CH₃⁻)',
      description: 'Orbital lai hoá sp³ giàu electron của tác nhân carbanion CH₃⁻ hướng dọc góc ~107° về phía C1.',
      lobes: (t) => {
        const cn = cNuPos(t);
        const c1 = c1Pos(t);
        const dir = normVec3([c1[0] - cn[0], c1[1] - cn[1], c1[2] - cn[2]]);
        const fade = 1 - smoothstep(0.55, 0.9, t);
        return [
          {
            position: cn,
            direction: dir,
            size: [0.48, 1.1],
            phase: 1,
            opacity: 0.44 * fade
          }
        ];
      }
    },
    {
      id: 'orb_bd_lumo_pi_star',
      kind: 'LUMO',
      label: 'LUMO: π*(C=O) nghiêng ~107°',
      description:
        'Do O có độ âm điện lớn hơn C, thùy π* tập trung chủ yếu trên C1 và hơi nghiêng xa O — khớp quỹ đạo tiếp cận Bürgi–Dunitz.',
      lobes: (t) => {
        const c1 = c1Pos(t);
        const o1 = o1Pos(t);
        const fade = 1 - smoothstep(0.58, 0.92, t);
        return [
          {
            position: [c1[0] - 0.04, c1[1] + 0.06, c1[2]],
            direction: [-0.29, 0.96, 0],
            size: [0.56, 1.48],
            phase: 1,
            opacity: 0.46 * fade
          },
          {
            position: [c1[0] - 0.04, c1[1] - 0.06, c1[2]],
            direction: [-0.29, -0.96, 0],
            size: [0.44, 1.1],
            phase: -1,
            opacity: 0.32 * fade
          },
          {
            position: [o1[0] + 0.04, o1[1] + 0.04, o1[2]],
            direction: [0.25, 0.97, 0],
            size: [0.3, 0.82],
            phase: -1,
            opacity: 0.34 * fade
          },
          {
            position: [o1[0] + 0.04, o1[1] - 0.04, o1[2]],
            direction: [0.25, -0.97, 0],
            size: [0.3, 0.82],
            phase: 1,
            opacity: 0.28 * fade
          }
        ];
      }
    }
  ],
  trajectoryGuides: [
    {
      from: cNuPos,
      to: c1Pos,
      opacity: (t) => 0.55 * (1 - smoothstep(0.68, 0.95, t))
    }
  ],
  readouts: [
    {
      id: 'r_bd_angle',
      label: 'Góc Bürgi–Dunitz ∠C(Nu)–C1–O',
      shortLabel: '∠Nu–C–O',
      kind: 'angle',
      atomIds: ['c_nu', 'c1', 'o1'],
      highlightNote: 'Duy trì ~107°–109.5° (không phải 90°)',
      unit: '°',
      showIn3D: true
    },
    {
      id: 'r_bd_co',
      label: 'Độ dài nối d(C1=O)',
      shortLabel: 'C1–O',
      kind: 'distance',
      atomIds: ['c1', 'o1'],
      highlightNote: 'Giãn từ 1.21 Å (C=O) → 1.41 Å (C–O⁻)',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_bd_cc',
      label: 'd(CH₃···C1) đang hình thành',
      shortLabel: 'Nu···C1',
      kind: 'distance',
      atomIds: ['c_nu', 'c1'],
      highlightNote: 'Tiếp cận qua phía nhóm H nhỏ (Felkin–Anh)',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_bd_cl_dih',
      label: 'Góc nhị diện ∠Cl–Cα–C1–O',
      shortLabel: '∠Cl–C–C–O',
      kind: 'dihedral',
      atomIds: ['cl', 'c2', 'c1', 'o1'],
      highlightNote: 'Cố định 90.0° (cấu dạng Anh–Eisenstein bền nhất)',
      unit: '°'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Cấu dạng Felkin–Anh',
      shortName: 'Felkin–Anh',
      hybridization: 'C1 lai hoá sp² (tam giác phẳng 120°)',
      stereochemistry: '(S)-2-chloropropanal với Cα–Cl vuông góc 90° với C=O',
      explanation:
        'Theo mô hình Felkin–Anh (bổ sung hiệu ứng phân cực Anh–Eisenstein), liên kết C–Cl đặt vuông góc 90° với C=O để σ*(C–Cl) trộn hạ thấp năng lượng π*(C=O). Tác nhân CH₃⁻ tiến từ phía đối diện Cl theo góc ~107°.'
    },
    {
      t: TS_T,
      name: 'Trạng thái chuyển tiếp ~107° ‡',
      shortName: 'TS 107° ‡',
      hybridization: 'C1 bắt đầu tháp hoá (pyramidalization)',
      stereochemistry: 'CH₃⁻ lướt qua phía nhóm H nhỏ (ít cản trở lập thể nhất)',
      explanation:
        'Trên đường tiến Bürgi–Dunitz, CH₃⁻ tránh được cả nguyên tử Cl phía dưới lẫn nhóm CH₃ bên cạnh, đồng thời xen phủ tối ưu với thùy π* trên C1 khi liên kết C=O giãn dần.'
    },
    {
      t: 1,
      name: 'Trung gian Alkoxide (2S,3S)',
      shortName: 'Alkoxide',
      hybridization: 'C1 hoàn toàn tứ diện sp³ (109.5°)',
      stereochemistry: 'Tâm bất đối mới (2S) → diastereomer chính syn (2S,3S)-3-chlorobutan-2-olate',
      explanation:
        'C1 mang 4 nhóm khác nhau (–O⁻, –H, –CH₃, –CH(Cl)CH₃), tạo thành tâm bất đối mới (2S) có chọn lọc lập thể cao (cảm ứng bất đối 1,2); sau khi proton hoá thu được syn-chlorohydrin (2S,3S).'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(48, -72, TS_T),
    ea: 48,
    deltaH: -72,
    tsT: TS_T,
    qualitative: true,
    reactantLabel: 'CH₃⁻ + (S)-2-Cl-propanal',
    tsLabel: '[TS Bürgi–Dunitz]‡',
    productLabel: '(2S,3S)-Alkoxide'
  },
  provenance: {
    origin: 'illustrated',
    labelVi: 'Mô hình minh hoạ định tính',
    labelEn: 'Qualitative illustrated model'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Hoá học nhóm Carbonyl',
    principle: 'Quỹ đạo Bürgi–Dunitz (~107°) & Cảm ứng bất đối Felkin–Anh',
    bondTheoryNote:
      'Hiệu ứng điện tử Anh–Eisenstein: khi liên kết C–Cl nằm vuông góc với mặt phẳng C=O, orbital phản liên kết σ*(C–Cl) trộn với π*(C=O) làm hạ năng lượng LUMO và định hướng mặt tấn công ưu tiên của nucleophile.'
  }
};
