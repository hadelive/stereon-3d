import { ReactionMechanism, Vec3 } from '../types';
import {
  addVec3,
  bezier3,
  lerp,
  methylHydrogens,
  reactionEnergyCurve,
  smootherstep,
  smoothstep
} from '../math';

/**
 * Nucleophilic Addition to Carbonyl: H- + (S)-2-chloropropanal -> Felkin-Anh major alkoxide
 * Demonstrates exact 107° Bürgi-Dunitz trajectory + Anh-Eisenstein perpendicular Cl alignment
 * + smooth sp2 -> sp3 pyramidalization of carbonyl carbon C1.
 */
const c1Pos = (t: number): Vec3 => [0, lerp(0, 0.08, smootherstep(0, 1, t)), 0];

// C=O lengthens from 1.21 Å to 1.41 Å and tilts downward (pyramidalization)
const o1Pos = (t: number): Vec3 => {
  const s = smootherstep(0, 1, t);
  return [lerp(1.21, 1.33, s), lerp(0, -0.47, s), 0];
};

// Aldehyde H1 tilts downward as C1 pyramidalizes
const h1Pos = (t: number): Vec3 => {
  const s = smootherstep(0, 1, t);
  return [lerp(-0.55, -0.51, s), lerp(0, -0.37, s), lerp(0.95, 0.89, s)];
};

// Chiral C2 tilts slightly downward
const c2Pos = (t: number): Vec3 => {
  const s = smootherstep(0, 1, t);
  return [lerp(-0.76, -0.72, s), lerp(0, -0.50, s), lerp(-1.31, -1.24, s)];
};

// Felkin-Anh / Anh-Eisenstein conformation on C2:
// Electronegative Cl is perpendicular (-y, 90° to C=O) for maximal σ*(C-Cl) / π*(C=O) hyperconjugation!
const clPos = (t: number): Vec3 => addVec3(c2Pos(t), [0.02, -1.73, -0.24]);
// Small H sits on the +x/+y side (the face H_nu glides past!)
const h2Pos = (t: number): Vec3 => addVec3(c2Pos(t), [0.64, 0.68, -0.56]);
// Medium CH3 points away toward -x/+y
const mePos = (t: number): Vec3 => addVec3(c2Pos(t), [-1.20, 0.72, -0.60]);

// Attacking hydride approaches at exact 107° Bürgi-Dunitz angle relative to C1=O (+x):
// cos(107°) = -0.2924, sin(107°) = +0.9563
const hNuPos = (t: number): Vec3 =>
  bezier3([-0.94, 3.06, 0], [-0.54, 1.77, 0], [-0.32, 1.15, 0], t);

export const carbonylBurgiDunitz: ReactionMechanism = {
  id: 'carbonyl-burgi-dunitz',
  index: '04',
  code: 'AdN',
  shortTitle: 'Bürgi–Dunitz 107°',
  vietnameseTitle: 'Cộng nucleophile vào Carbonyl theo góc 107° và Felkin–Anh',
  equation: 'H⁻ + (S)-2-chloropropanal → Alkoxide Felkin–Anh',
  category: 'Hoá học Carbonyl',
  summary:
    'Tác nhân nucleophile không tấn công vuông góc 90° mà đi theo quỹ đạo Bürgi–Dunitz ~107° vào π*(C=O), đồng thời chọn hướng lướt qua nhóm nhỏ nhất (H) đối diện nhóm hút electron Cl (mô hình Felkin–Anh).',
  keyInsight:
    'Góc 107° tối đa hoá xen phủ với thùy π* lớn nằm trên C1 (bị nghiêng xa O) và giảm đẩy tĩnh điện với mật độ electron giàu trên oxy; đồng thời Cl nằm vuông góc 90° với C=O để hạ năng lượng LUMO nhờ siêu liên hợp σ*(C–Cl).',
  cameraPosition: [3.6, 2.5, 7.6],
  cameraTarget: [-0.2, 0.35, -0.35],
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
      role: 'electrophile',
      pos: o1Pos,
      charge: (t) => (t < 0.35 ? 'δ−' : '−')
    },
    { id: 'h1', element: 'H', label: 'H', pos: h1Pos },
    { id: 'c2', element: 'C', label: 'Cα*', role: 'spectator', pos: c2Pos },
    { id: 'cl', element: 'Cl', label: 'Cl (⊥ C=O)', role: 'leaving', pos: clPos },
    { id: 'h2', element: 'H', label: 'H (nhỏ)', role: 'hydrogen', pos: h2Pos },
    { id: 'me', element: 'C', label: 'CH₃', role: 'spectator', pos: mePos },
    { id: 'me_h1', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), mePos(t), 10)[0] },
    { id: 'me_h2', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), mePos(t), 10)[1] },
    { id: 'me_h3', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), mePos(t), 10)[2] },
    {
      id: 'h_nu',
      element: 'H',
      label: 'H (Nu)',
      role: 'nucleophile',
      pos: hNuPos,
      charge: (t) => (t < 0.25 ? '−' : t < 0.65 ? 'δ−' : null)
    }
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
    {
      id: 'b_ch_form',
      from: 'h_nu',
      to: 'c1',
      kind: 'forming',
      order: (t) => smoothstep(0.18, 0.86, t)
    }
  ],
  orbitals: [
    {
      id: 'orb_bd_homo',
      kind: 'HOMO',
      label: 'HOMO: 1s (H⁻)',
      description: 'Orbital chứa cặp electron của tác nhân khử H⁻ tiến dọc góc 107°.',
      lobes: (t) => {
        const h = hNuPos(t);
        const fade = 1 - smoothstep(0.55, 0.9, t);
        return [
          {
            position: h,
            direction: [0.29, -0.96, 0],
            size: [0.46, 0.95],
            phase: 1,
            opacity: 0.42 * fade
          }
        ];
      }
    },
    {
      id: 'orb_bd_lumo_pi_star',
      kind: 'LUMO',
      label: 'LUMO: π*(C=O) nghiêng 107°',
      description:
        'Do O có độ âm điện lớn hơn C, thùy π* tập trung chủ yếu trên C1 và hơi nghiêng xa O — khớp chính xác quỹ đạo tấn công 107°.',
      lobes: (t) => {
        const c1 = c1Pos(t);
        const o1 = o1Pos(t);
        const fade = 1 - smoothstep(0.58, 0.92, t);
        return [
          // Large upper pi* lobe on C1 tilted slightly toward -x (107° trajectory!)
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
          // Smaller opposite-phase pi* lobes on O1
          {
            position: [o1[0] + 0.04, o1[1] + 0.04, o1[2]],
            direction: [0.25, 0.97, 0],
            size: [0.30, 0.82],
            phase: -1,
            opacity: 0.34 * fade
          },
          {
            position: [o1[0] + 0.04, o1[1] - 0.04, o1[2]],
            direction: [0.25, -0.97, 0],
            size: [0.30, 0.82],
            phase: 1,
            opacity: 0.28 * fade
          }
        ];
      }
    }
  ],
  trajectoryGuides: [
    {
      from: hNuPos,
      to: c1Pos,
      opacity: (t) => 0.55 * (1 - smoothstep(0.68, 0.95, t))
    }
  ],
  readouts: [
    {
      id: 'r_bd_angle',
      label: 'Góc Bürgi–Dunitz ∠H⁻–C1–O',
      kind: 'angle',
      atomIds: ['h_nu', 'c1', 'o1'],
      highlightNote: 'Duy trì ~107° (không phải 90°!)',
      unit: '°'
    },
    {
      id: 'r_bd_co',
      label: 'Độ dài nối d(C1=O)',
      kind: 'distance',
      atomIds: ['c1', 'o1'],
      highlightNote: 'Giãn từ 1.21 Å (C=O) → 1.41 Å (C–O⁻)',
      unit: 'Å'
    },
    {
      id: 'r_bd_ch',
      label: 'd(H⁻···C1) đang hình thành',
      kind: 'distance',
      atomIds: ['h_nu', 'c1'],
      highlightNote: 'Tiếp cận qua phía nhóm H nhỏ (Felkin–Anh)',
      unit: 'Å'
    },
    {
      id: 'r_bd_cl_dih',
      label: 'Góc nhị diện ∠Cl–Cα–C1–O',
      kind: 'dihedral',
      atomIds: ['cl', 'c2', 'c1', 'o1'],
      highlightNote: 'Gần 90° (cấu dạng Anh–Eisenstein bền nhất)',
      unit: '°'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Cấu dạng Felkin–Anh',
      shortName: 'Felkin–Anh',
      hybridization: 'C1 lai hoá sp² (tam giác phẳng 120°)',
      stereochemistry: 'Cα–Cl vuông góc 90° với mặt phẳng C=O',
      explanation:
        'Theo mô hình Felkin–Anh (bổ sung hiệu ứng phân cực Anh–Eisenstein), nhóm có độ âm điện lớn nhất (–Cl) đặt vuông góc 90° với C=O để orbital σ*(C–Cl) xen phủ hạ thấp năng lượng π*(C=O). H⁻ tiếp cận từ phía đối diện Cl theo góc 107°.'
    },
    {
      t: 0.5,
      name: 'Trạng thái chuyển tiếp 107° ‡',
      shortName: 'TS 107° ‡',
      hybridization: 'C1 bắt đầu tháp hoá (pyramidalization)',
      stereochemistry: 'H⁻ lướt qua phía nhóm H nhỏ (ít cản trở lập thể)',
      explanation:
        'Trên đường tiến 107°, H⁻ tránh được cả nguyên tử Cl lớn phía dưới lẫn nhóm CH₃ bên cạnh, đồng thời xen phủ tối ưu với thùy π* lớn trên C1. Liên kết C=O bắt đầu dài ra và nhóm thế trên C1 gập xuống.'
    },
    {
      t: 1,
      name: 'Trung gian Alkoxide (sp³)',
      shortName: 'Alkoxide',
      hybridization: 'C1 hoàn toàn sp³ (tứ diện 109.5°)',
      stereochemistry: 'Sản phẩm chính diastereomer Felkin–Anh (syn-chlorohydrin sau proton hoá)',
      explanation:
        'Tâm bất đối mới được tạo thành có chọn lọc lập thể cao (diastereoselective) mà không cần xúc tác bất đối bên ngoài — nguyên lý cốt lõi của cảm ứng bất đối 1,2.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(48, -72, 0.42),
    ea: 48,
    deltaH: -72,
    tsT: 0.42,
    reactantLabel: 'H⁻ + (S)-2-Cl-propanal',
    tsLabel: '[TS Bürgi–Dunitz 107°]‡',
    productLabel: 'Alkoxide (Felkin–Anh)'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Hoá học nhóm Carbonyl',
    principle: 'Quỹ đạo Bürgi–Dunitz (107°) & Cảm ứng bất đối Felkin–Anh',
    bondTheoryNote:
      'Hiệu ứng điện tử Anh–Eisenstein: khi liên kết C–Cl nằm vuông góc với mặt phẳng C=O, orbital phản liên kết σ*(C–Cl) trộn với π*(C=O) làm hạ năng lượng LUMO, dẫn đường tấn công của nucleophile về phía đối diện Cl.'
  }
};
