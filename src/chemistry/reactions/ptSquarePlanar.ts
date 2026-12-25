import { ReactionMechanism, Vec3 } from '../types';
import {
  addVec3,
  bezier3,
  lerp,
  reactionEnergyCurve,
  smootherstep,
  smoothstep
} from '../math';

/**
 * Inorganic Coordination Chemistry — Associative (Ia) Ligand Substitution on d8 Square Planar Pt(II):
 * [PtCl4]2- + NH3 -> [PtCl3(NH3)]- + Cl-
 * Demonstrates attack along the empty pz axis -> 5-coordinate trigonal bipyramidal transition state ->
 * expulsion of leaving Cl- with complete retention of square-planar stereochemistry (basis of the trans effect).
 */
const ptPos = (): Vec3 => [0, 0, 0];

// Two axial Cl ligands (cis to leaving group) stay in the z-axis (180° trans to each other)
const clCis1Pos = (): Vec3 => [0, 0, 2.3];
const clCis2Pos = (): Vec3 => [0, 0, -2.3];

// Trans Cl ligand stays along -x (equatorial in TBP TS!)
const clTransPos = (t: number): Vec3 => [lerp(-2.3, -2.32, smootherstep(0, 1, t)), 0, 0];

// Leaving Cl starts in square plane (+x), bends down into TBP equatorial (120° from -x), then departs downward (-y)
const clLeavePos = (t: number): Vec3 =>
  bezier3([2.3, 0, 0], [1.22, -2.08, 0], [0.65, -4.1, 0], t);

// Incoming NH3 approaches from top (+y), enters TBP equatorial (120° from -x), then settles into square plane (+x)!
const nInPos = (t: number): Vec3 =>
  bezier3([0.55, 3.85, 0], [1.1, 1.88, 0], [2.04, 0, 0], t);

const nh3H1Pos = (t: number): Vec3 => {
  const n = nInPos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(n, [lerp(0.5, 0.36, s), lerp(0.84, 0.94, s), 0]);
};
const nh3H2Pos = (t: number): Vec3 => {
  const n = nInPos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(n, [lerp(-0.45, 0.36, s), lerp(0.55, -0.47, s), 0.82]);
};
const nh3H3Pos = (t: number): Vec3 => {
  const n = nInPos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(n, [lerp(-0.45, 0.36, s), lerp(0.55, -0.47, s), -0.82]);
};

export const ptSquarePlanar: ReactionMechanism = {
  id: 'pt-square-planar',
  index: '06',
  code: 'Pt(II)',
  shortTitle: 'Pt(II) Phối trí',
  vietnameseTitle: 'Thế phối tử liên hợp trên phức vuông phẳng Pt(II)',
  equation: '[PtCl₄]²⁻ + NH₃ → [PtCl₃(NH₃)]⁻ + Cl⁻',
  category: 'Hoá Vô cơ · Phức chất',
  summary:
    'Phối tử NH₃ tấn công từ mặt trống phía trên vào phức vuông phẳng d⁸, mở rộng số phối trí từ 4 lên 5 (lưỡng tháp tam giác) rồi đẩy Cl⁻ tách ra và bảo toàn hoàn toàn cấu hình hình học.',
  keyInsight:
    'Khác với phức bát diện (thường tách trước rồi mới cộng), phức vuông phẳng d⁸ (Pt(II), Pd(II), Au(III)) có orbital pz trống rộng rãi trên và dưới mặt phẳng nên ưu tiên cơ chế liên hợp (associative) qua trạng thái 5 phối trí.',
  cameraPosition: [2.6, 3.0, 10.2],
  cameraTarget: [0.2, 0.35, 0],
  atoms: [
    {
      id: 'pt',
      element: 'Pt',
      label: 'Pt(II)',
      role: 'center',
      pos: ptPos,
      charge: () => '2+'
    },
    { id: 'cl_trans', element: 'Cl', label: 'Cl (trans)', role: 'spectator', pos: clTransPos },
    { id: 'cl_cis1', element: 'Cl', label: 'Cl', role: 'spectator', pos: clCis1Pos },
    { id: 'cl_cis2', element: 'Cl', label: 'Cl', role: 'spectator', pos: clCis2Pos },
    {
      id: 'cl_leave',
      element: 'Cl',
      label: 'Cl (xuất)',
      role: 'leaving',
      pos: clLeavePos,
      charge: (t) => (t < 0.25 ? null : t < 0.78 ? 'δ−' : '−')
    },
    {
      id: 'n_in',
      element: 'N',
      label: 'NH₃',
      role: 'nucleophile',
      pos: nInPos
    },
    { id: 'nh1', element: 'H', pos: nh3H1Pos },
    { id: 'nh2', element: 'H', pos: nh3H2Pos },
    { id: 'nh3', element: 'H', pos: nh3H3Pos }
  ],
  bonds: [
    { id: 'b_pt_t', from: 'pt', to: 'cl_trans', order: () => 1 },
    { id: 'b_pt_c1', from: 'pt', to: 'cl_cis1', order: () => 1 },
    { id: 'b_pt_c2', from: 'pt', to: 'cl_cis2', order: () => 1 },
    { id: 'b_nh1', from: 'n_in', to: 'nh1', order: () => 1 },
    { id: 'b_nh2', from: 'n_in', to: 'nh2', order: () => 1 },
    { id: 'b_nh3', from: 'n_in', to: 'nh3', order: () => 1 },
    {
      id: 'b_pt_n_form',
      from: 'pt',
      to: 'n_in',
      kind: 'forming',
      order: (t) => smoothstep(0.14, 0.86, t)
    },
    {
      id: 'b_pt_cl_break',
      from: 'pt',
      to: 'cl_leave',
      kind: 'breaking',
      order: (t) => 1 - smoothstep(0.14, 0.86, t)
    }
  ],
  orbitals: [
    {
      id: 'orb_pt_pz',
      kind: 'LUMO',
      label: 'LUMO: 6pz trống của Pt(II)',
      description:
        'Orbital pz trống hướng vuông góc mặt phẳng vuông phẳng, đón trực tiếp cặp electron tự do của NH₃ từ phía trên.',
      lobes: (t) => {
        const fade = 1 - smoothstep(0.65, 0.96, t);
        return [
          { position: [0, 0.1, 0], direction: [0, 1, 0], size: [0.58, 1.6], phase: 1, opacity: 0.42 * fade },
          { position: [0, -0.1, 0], direction: [0, -1, 0], size: [0.58, 1.6], phase: -1, opacity: 0.34 * fade }
        ];
      }
    },
    {
      id: 'orb_nh3_lp',
      kind: 'HOMO',
      label: 'HOMO: Cặp e tự do n(NH₃)',
      description: 'Cặp electron tự do trên nguyên tử N tấn công dọc trục vào mặt trên của ion Pt(II).',
      lobes: (t) => {
        const n = nInPos(t);
        const fade = 1 - smoothstep(0.55, 0.9, t);
        return [
          {
            position: [n[0], n[1] - 0.1, n[2]],
            direction: [-0.25, -0.96, 0],
            size: [0.46, 1.18],
            phase: 1,
            opacity: 0.42 * fade
          }
        ];
      }
    }
  ],
  planeGuides: [
    {
      label: 'Mặt phẳng vuông phẳng (xz)',
      center: ptPos,
      normal: () => [0, 1, 0],
      radius: 2.55,
      opacity: (t) => 0.16 * (1 - 0.55 * Math.exp(-Math.pow((t - 0.5) / 0.22, 2)))
    }
  ],
  trajectoryGuides: [
    {
      from: nInPos,
      to: ptPos,
      opacity: (t) => 0.45 * (1 - smoothstep(0.6, 0.9, t))
    }
  ],
  readouts: [
    {
      id: 'r_pt_n',
      label: 'd(Pt···N)',
      kind: 'distance',
      atomIds: ['pt', 'n_in'],
      highlightNote: 'Tạo liên kết phối trí Pt–N (2.04 Å)',
      unit: 'Å'
    },
    {
      id: 'r_pt_cl',
      label: 'd(Pt···Cl)',
      kind: 'distance',
      atomIds: ['pt', 'cl_leave'],
      highlightNote: 'Đứt liên kết Pt–Cl từ 2.30 Å',
      unit: 'Å'
    },
    {
      id: 'r_tbp_ang',
      label: '∠N–Pt–Cl(trans)',
      kind: 'angle',
      atomIds: ['n_in', 'pt', 'cl_trans'],
      highlightNote: '90° → 120° (lưỡng tháp tam giác) → 180° (vuông phẳng)',
      unit: '°'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Phức vuông phẳng [PtCl₄]²⁻',
      shortName: 'Vuông phẳng',
      hybridization: 'Pt(II) d⁸ · lai hoá dsp² (90°)',
      stereochemistry: '4 phối tử Cl nằm đồng phẳng, hai mặt trên/dưới bỏ trống',
      explanation:
        'Cấu hình d⁸ tạo phức vuông phẳng có năng lượng ổn định trường phối tử cao, để lộ mặt trên và mặt dưới cho phối tử mới tiếp cận.'
    },
    {
      t: 0.5,
      name: 'Trạng thái 5 phối trí ‡',
      shortName: '5 phối trí ‡',
      hybridization: 'Lưỡng tháp tam giác (TBP · 120° xích đạo)',
      stereochemistry: 'NH₃, Cl(xuất) và Cl(trans) cùng nằm trên mặt phẳng tam giác 120°',
      explanation:
        'Phối tử ở vị trí trans dùng chung orbital kim loại với cả nhóm đi vào và nhóm đi ra trên mặt xích đạo — đây chính là cơ sở của Hiệu ứng trans (trans effect) trong tổng hợp vô cơ.'
    },
    {
      t: 1,
      name: 'Sản phẩm [PtCl₃(NH₃)]⁻',
      shortName: 'Sản phẩm',
      hybridization: 'Trở về vuông phẳng dsp² (90°)',
      stereochemistry: 'Bảo toàn tuyệt đối lập thể cis/trans (Retention 100%)',
      explanation:
        'Cl⁻ tách ra phía dưới còn NH₃ hạ xuống đúng vị trí cũ trên mặt phẳng vuông phẳng, tạo thành sản phẩm thế có định hướng lập thể hoàn toàn xác định.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(76, -28, 0.5),
    ea: 76,
    deltaH: -28,
    tsT: 0.5,
    reactantLabel: '[PtCl₄]²⁻ + NH₃',
    tsLabel: '[PtCl₄(NH₃)]²⁻ ‡',
    productLabel: '[PtCl₃(NH₃)]⁻ + Cl⁻'
  },
  reference: {
    domain: 'Hoá Vô cơ · Phức chất kim loại chuyển tiếp',
    principle: 'Cơ chế thế liên hợp (Associative Ia) & Hiệu ứng trans',
    bondTheoryNote:
      'Trên phức vuông phẳng d⁸, phối tử trans mạnh (như CO, CN⁻, C₂H₄, PR₃) làm bền hóa trạng thái chuyển tiếp 5 phối trí lưỡng tháp tam giác bằng liên kết ngược π và suy yếu liên kết đối diện.'
  }
};
