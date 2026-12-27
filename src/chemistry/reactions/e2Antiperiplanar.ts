import { ReactionMechanism, Vec3 } from '../types';
import {
  addVec3,
  bezier3,
  lerp,
  lerpVec3,
  methylHydrogens,
  normVec3,
  reactionEnergyCurve,
  scaleVec3,
  smootherstep,
  smoothstep
} from '../math';

/**
 * E2 Anti-Periplanar Elimination: HO- + 2-bromobutane -> (E)-but-2-ene + H2O + Br-
 * Exact 180° dihedral between H_beta (on C3, pointing +y) and Br (on C2, pointing -y).
 * Methyl groups are staggered anti -> flattens smoothly into planar (E)-but-2-ene in xz plane.
 */
const TS_T = 0.5;
const c2Pos = (t: number): Vec3 => [lerp(0.77, 0.67, smootherstep(0, 1, t)), 0, 0];
const c3Pos = (t: number): Vec3 => [lerp(-0.77, -0.67, smootherstep(0, 1, t)), 0, 0];

const hBetaPos = (t: number): Vec3 =>
  bezier3([-1.13, 1.03, 0], [-1.32, 1.48, 0], [-1.85, 2.54, 0], t, TS_T);

const oBasePos = (t: number): Vec3 =>
  bezier3([-1.95, 3.2, 0], [-1.62, 2.68, 0], [-2.05, 3.48, 0], t, TS_T);

// Product H2O keeps exact O-H = 0.96 Å and ∠H-O-H = 104.5°!
const hBasePos = (t: number): Vec3 => {
  const o = oBasePos(t);
  const s = smootherstep(0, 1, t);
  const dir = normVec3(lerpVec3([-0.92, 0.37, 0.14], [-0.999, 0.041, 0], s));
  return addVec3(o, scaleVec3(dir, 0.96));
};

const brPos = (t: number): Vec3 =>
  bezier3([1.42, -1.83, 0], [1.62, -2.35, 0], [2.15, -3.75, 0], t, TS_T);

const me2Pos = (t: number): Vec3 => {
  const c2 = c2Pos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(c2, [lerp(0.51, 0.76, s), lerp(0.72, 0, s), lerp(1.25, 1.31, s)]);
};

const h2Pos = (t: number): Vec3 => {
  const c2 = c2Pos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(c2, [lerp(0.36, 0.54, s), lerp(0.51, 0, s), lerp(-0.89, -0.94, s)]);
};

const me3Pos = (t: number): Vec3 => {
  const c3 = c3Pos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(c3, [lerp(-0.51, -0.76, s), lerp(-0.72, 0, s), lerp(-1.25, -1.31, s)]);
};

const h3Pos = (t: number): Vec3 => {
  const c3 = c3Pos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(c3, [lerp(-0.36, -0.54, s), lerp(-0.51, 0, s), lerp(0.89, 0.94, s)]);
};

export const e2Antiperiplanar: ReactionMechanism = {
  id: 'e2-antiperiplanar',
  index: '02',
  code: 'E2',
  shortTitle: 'E2 Đối song',
  vietnameseTitle: 'Tách lưỡng phân tử E2 đồng phẳng đối song',
  equation: 'HO⁻ + 2-bromobutane → (E)-but-2-ene + H₂O + Br⁻',
  category: 'Phản ứng tách',
  summary:
    'Base rút proton Hβ đồng thời cặp electron σ(C–H) đổ trực tiếp vào orbital phản liên kết σ*(C–Br) nằm đối song 180°, tạo nối đôi C=C và đẩy Br⁻ ra chỉ trong một giai đoạn.',
  keyInsight:
    'Góc nhị diện ∠Hβ–C3–C2–Br = 180° (anti-periplanar) giúp orbital σ(C–H) song song tối đa với thùy sau của σ*(C–Br), chuyển mượt thành hai orbital 2p song song của liên kết π.',
  cameraPosition: [1.2, 2.1, 9.2],
  cameraTarget: [0, 0.2, 0],
  atoms: [
    { id: 'c2', element: 'C', label: 'C2 (α)', role: 'center', pos: c2Pos },
    { id: 'c3', element: 'C', label: 'C3 (β)', role: 'center', pos: c3Pos },
    {
      id: 'h_beta',
      element: 'H',
      label: 'Hβ',
      role: 'hydrogen',
      pos: hBetaPos,
      charge: (t) => (t > 0.25 && t < 0.72 ? 'δ+' : null)
    },
    {
      id: 'br',
      element: 'Br',
      label: 'Br (LG)',
      role: 'leaving',
      pos: brPos,
      charge: (t) => (t < 0.2 ? null : t < 0.78 ? 'δ−' : '−')
    },
    {
      id: 'o_base',
      element: 'O',
      label: 'O (base)',
      role: 'nucleophile',
      pos: oBasePos,
      charge: (t) => (t < 0.2 ? '−' : t < 0.72 ? 'δ−' : null)
    },
    { id: 'h_base', element: 'H', pos: hBasePos },
    { id: 'me2', element: 'C', label: 'CH₃', role: 'spectator', pos: me2Pos },
    { id: 'me2_h1', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), me2Pos(t), 20, [0, 1, 0])[0] },
    { id: 'me2_h2', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), me2Pos(t), 20, [0, 1, 0])[1] },
    { id: 'me2_h3', element: 'H', pos: (t) => methylHydrogens(c2Pos(t), me2Pos(t), 20, [0, 1, 0])[2] },
    { id: 'h2', element: 'H', pos: h2Pos },
    { id: 'me3', element: 'C', label: 'CH₃', role: 'spectator', pos: me3Pos },
    { id: 'me3_h1', element: 'H', pos: (t) => methylHydrogens(c3Pos(t), me3Pos(t), 40, [0, 1, 0])[0] },
    { id: 'me3_h2', element: 'H', pos: (t) => methylHydrogens(c3Pos(t), me3Pos(t), 40, [0, 1, 0])[1] },
    { id: 'me3_h3', element: 'H', pos: (t) => methylHydrogens(c3Pos(t), me3Pos(t), 40, [0, 1, 0])[2] },
    { id: 'h3', element: 'H', pos: h3Pos }
  ],
  bonds: [
    {
      id: 'b_cc',
      from: 'c2',
      to: 'c3',
      order: (t) => 1 + smoothstep(0.18, 0.85, t)
    },
    { id: 'b_oh_base', from: 'o_base', to: 'h_base', order: () => 1 },
    { id: 'b_c2me', from: 'c2', to: 'me2', order: () => 1 },
    { id: 'b_c2h2', from: 'c2', to: 'h2', order: () => 1 },
    { id: 'b_me2h1', from: 'me2', to: 'me2_h1', order: () => 1 },
    { id: 'b_me2h2', from: 'me2', to: 'me2_h2', order: () => 1 },
    { id: 'b_me2h3', from: 'me2', to: 'me2_h3', order: () => 1 },
    { id: 'b_c3me', from: 'c3', to: 'me3', order: () => 1 },
    { id: 'b_c3h3', from: 'c3', to: 'h3', order: () => 1 },
    { id: 'b_me3h1', from: 'me3', to: 'me3_h1', order: () => 1 },
    { id: 'b_me3h2', from: 'me3', to: 'me3_h2', order: () => 1 },
    { id: 'b_me3h3', from: 'me3', to: 'me3_h3', order: () => 1 },
    {
      id: 'b_oh_form',
      from: 'o_base',
      to: 'h_beta',
      kind: 'forming',
      order: (t) => smoothstep(0.14, 0.84, t)
    },
    {
      id: 'b_ch_break',
      from: 'c3',
      to: 'h_beta',
      kind: 'breaking',
      order: (t) => 1 - smoothstep(0.14, 0.82, t)
    },
    {
      id: 'b_cbr_break',
      from: 'c2',
      to: 'br',
      kind: 'breaking',
      order: (t) => 1 - smoothstep(0.16, 0.86, t)
    }
  ],
  orbitals: [
    {
      id: 'orb_e2_sigma_ch',
      kind: 'HOMO',
      label: 'HOMO: σ(C3–Hβ) → 2p(C3)',
      description:
        'Electron từ liên kết C3–Hβ đang đứt đổ sang tạo thành orbital 2p trên C3 (cùng pha với thùy sau của σ* C2–Br).',
      lobes: (t) => {
        const c3 = c3Pos(t);
        const fade = 1 - smoothstep(0.75, 1.0, t);
        const piGrow = smoothstep(0.2, 0.75, t);
        return [
          {
            position: [c3[0], c3[1] + 0.08, c3[2]],
            direction: [-0.25 * (1 - piGrow), 1, 0],
            size: [0.46, 1.35],
            phase: 1,
            opacity: 0.42 * fade
          },
          {
            position: [c3[0], c3[1] - 0.08, c3[2]],
            direction: [0.25 * (1 - piGrow), -1, 0],
            size: [lerp(0.24, 0.44, piGrow), lerp(0.65, 1.28, piGrow)],
            phase: -1,
            opacity: 0.36 * fade
          }
        ];
      }
    },
    {
      id: 'orb_e2_sigma_star_cbr',
      kind: 'LUMO',
      label: 'LUMO: σ*(C2–Br) → 2p(C2)',
      description:
        'Thùy lớn phía sau của σ*(C2–Br) hướng lên trên (+y), song song đồng pha với σ(C3–Hβ) để khép kín thành liên kết π.',
      lobes: (t) => {
        const c2 = c2Pos(t);
        const fade = 1 - smoothstep(0.75, 1.0, t);
        const piGrow = smoothstep(0.2, 0.75, t);
        return [
          {
            position: [c2[0], c2[1] + 0.08, c2[2]],
            direction: [-0.25 * (1 - piGrow), 1, 0],
            size: [0.48, 1.38],
            phase: 1,
            opacity: 0.44 * fade
          },
          {
            position: [c2[0], c2[1] - 0.08, c2[2]],
            direction: [0.25 * (1 - piGrow), -1, 0],
            size: [lerp(0.28, 0.44, piGrow), lerp(0.75, 1.28, piGrow)],
            phase: -1,
            opacity: 0.36 * fade
          }
        ];
      }
    }
  ],
  planeGuides: [
    {
      label: 'Mặt phẳng liên kết π (alkene)',
      center: () => [0, 0, 0],
      normal: () => [0, 1, 0],
      radius: 2.35,
      opacity: (t) => 0.16 * smoothstep(0.35, 0.9, t)
    }
  ],
  readouts: [
    {
      id: 'r_e2_dih',
      label: 'Góc nhị diện ∠Hβ–C3–C2–Br',
      shortLabel: '∠H–C–C–Br',
      kind: 'dihedral',
      atomIds: ['h_beta', 'c3', 'c2', 'br'],
      highlightNote: 'Cố định 180.0° (đồng phẳng đối song)',
      unit: '°'
    },
    {
      id: 'r_e2_cc',
      label: 'Độ dài liên kết d(C2–C3)',
      shortLabel: 'C2–C3',
      kind: 'distance',
      atomIds: ['c2', 'c3'],
      highlightNote: 'Co ngắn từ 1.54 Å (đơn) → 1.34 Å (đôi C=C)',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_e2_ch',
      label: 'd(C3···Hβ) đang đứt',
      shortLabel: 'C3···Hβ',
      kind: 'distance',
      atomIds: ['c3', 'h_beta'],
      highlightNote: 'Giãn dần khi base rút proton',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_e2_me_dih',
      label: 'Góc nhị diện ∠Me(C2)–C2–C3–Me(C3)',
      shortLabel: '∠Me–C–C–Me',
      kind: 'dihedral',
      atomIds: ['me2', 'c2', 'c3', 'me3'],
      highlightNote: '180° — giữ nguyên cấu hình trans → (E)-alkene',
      unit: '°'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Cấu dạng Anti-periplanar',
      shortName: 'Cấu dạng 180°',
      hybridization: 'C2, C3 lai hoá sp³ (xen kẽ)',
      stereochemistry: 'Hβ và Br đối song 180°; hai nhóm CH₃ ở vị trí anti',
      explanation:
        'Trước khi tách, phân tử xoay quanh trục C2–C3 vào cấu dạng xen kẽ mà Hβ và Br nằm chính xác đối song 180° — cấu dạng bền hơn trong hai cấu dạng anti-periplanar vì hai nhóm CH₃ tránh nhau.'
    },
    {
      t: TS_T,
      name: 'Trạng thái chuyển tiếp E2 ‡',
      shortName: 'TS ‡',
      hybridization: 'C2, C3 đang chuyển từ sp³ → sp²',
      stereochemistry: '4 liên kết tổ chức lại đồng bộ',
      explanation:
        'O–Hβ hình thành, C3–Hβ và C2–Br cùng giãn, nối đôi C2=C3 hình thành từng phần. Hai nhóm CH₃ duỗi phẳng và giữ nguyên vị trí đối diện nhau.'
    },
    {
      t: 1,
      name: 'Sản phẩm (E)-but-2-ene',
      shortName: '(E)-alkene',
      hybridization: 'C2, C3 lai hoá sp² (phẳng, 120°)',
      stereochemistry: 'Đồng phân hình học (E) chiếm ưu thế',
      explanation:
        'Liên kết π hoàn chỉnh (d = 1.34 Å) cùng H₂O và Br⁻. Do cấu dạng ban đầu quyết định trực tiếp sản phẩm, phản ứng E2 mang tính đặc thù lập thể (stereospecific).'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(96, -32, TS_T),
    ea: 96,
    deltaH: -32,
    tsT: TS_T,
    qualitative: true,
    reactantLabel: 'HO⁻ + 2-bromobutane',
    tsLabel: '[HO···Hβ···C=C···Br]‡',
    productLabel: '(E)-but-2-ene + H₂O + Br⁻'
  },
  provenance: {
    origin: 'illustrated',
    labelVi: 'Mô hình minh hoạ định tính',
    labelEn: 'Qualitative illustrated model'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Phản ứng tách tạo liên kết π',
    principle: 'Cấu dạng đồng phẳng đối song (180°) & Đặc thù lập thể E2',
    bondTheoryNote:
      'Trong cấu dạng đối song 180°, các nhóm thế trên C2 và C3 giảm lực đẩy xoắn đồng thời cho phép xen phủ tối đa giữa σ(C–H) và σ*(C–Br) khi hình thành liên kết π.'
  }
};
