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
 * SN2 Walden Inversion: HO- + (R)-2-bromobutane -> (S)-butan-2-ol + Br-
 * Exact chiral handedness verified via signed volume determinant:
 * At t=0: (R)-2-bromobutane; at t=0.5: trigonal bipyramidal sp2 TS; at t=1: (S)-butan-2-ol.
 */
const cStarPos = (t: number): Vec3 => [lerp(0.08, -0.08, smootherstep(0, 1, t)), 0, 0];

// Umbrella flip angle: cosine goes from -0.333 (109.5 deg toward -x) -> 0 (90 deg planar) -> +0.333 (109.5 deg toward +x)
const umbrellaX = (t: number, bondLen: number): number => {
  const s = smootherstep(0, 1, t);
  const cosAngle = lerp(-0.3338, 0.3338, s);
  return cosAngle * bondLen;
};

const umbrellaR = (t: number, bondLen: number): number => {
  const s = smootherstep(0, 1, t);
  const cosAngle = lerp(-0.3338, 0.3338, s);
  return Math.sqrt(Math.max(0.01, 1 - cosAngle * cosAngle)) * bondLen;
};

const hCenterPos = (t: number): Vec3 => {
  const c = cStarPos(t);
  const len = 1.09;
  const r = umbrellaR(t, len);
  return [c[0] + umbrellaX(t, len), c[1] + r, c[2]];
};

// Ethyl C1 at azimuth -150 deg (y = -0.5*r, z = -0.866*r) -> ensures (R) at t=0
const etC1Pos = (t: number): Vec3 => {
  const c = cStarPos(t);
  const len = 1.53;
  const r = umbrellaR(t, len);
  return [c[0] + umbrellaX(t, len), c[1] - 0.5 * r, c[2] - 0.866 * r];
};

const etC2Pos = (t: number): Vec3 => {
  const c1 = etC1Pos(t);
  const s = smootherstep(0, 1, t);
  return addVec3(c1, [lerp(-0.42, 0.42, s), -1.36, -0.58]);
};

// Methyl C at azimuth -30 deg (y = -0.5*r, z = +0.866*r)
const meCPos = (t: number): Vec3 => {
  const c = cStarPos(t);
  const len = 1.53;
  const r = umbrellaR(t, len);
  return [c[0] + umbrellaX(t, len), c[1] - 0.5 * r, c[2] + 0.866 * r];
};

const oNuPos = (t: number): Vec3 =>
  bezier3([-3.75, 0, 0], [-2.05, 0, 0], [-1.51, 0, 0], t);

const hNuPos = (t: number): Vec3 => {
  const o = oNuPos(t);
  return [o[0] - 0.32, o[1] + 0.91, o[2]];
};

const brPos = (t: number): Vec3 =>
  bezier3([2.02, 0, 0], [2.42, 0, 0], [3.95, 0, 0], t);

export const sn2Walden: ReactionMechanism = {
  id: 'sn2-walden',
  index: '01',
  code: 'SN2',
  shortTitle: 'SN2 Walden',
  vietnameseTitle: 'Thế nucleophile SN2 và nghịch đảo Walden',
  equation: 'HO⁻ + (R)-2-bromobutane → (S)-butan-2-ol + Br⁻',
  category: 'Thế nucleophile',
  summary:
    'Tác nhân nucleophile HO⁻ tấn công từ phía sau (180°) vào orbital phản liên kết σ*(C–Br), đẩy 3 nhóm thế lật ngược qua trạng thái chuyển tiếp lưỡng tháp tam giác sp².',
  keyInsight:
    'Tấn công phía sau (backside attack) là bắt buộc vì thùy lớn của orbital LUMO σ*(C–Br) nằm đối diện liên kết C–Br, không bị mặt nút triệt tiêu và tránh lực đẩy tĩnh điện của Br.',
  cameraPosition: [2.4, 2.2, 8.2],
  cameraTarget: [0.1, -0.35, 0],
  atoms: [
    {
      id: 'c_star',
      element: 'C',
      label: 'C*',
      role: 'center',
      pos: cStarPos,
      charge: (t) => (t > 0.25 && t < 0.75 ? 'δ+' : null)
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
      id: 'o_nu',
      element: 'O',
      label: 'O (Nu)',
      role: 'nucleophile',
      pos: oNuPos,
      charge: (t) => (t < 0.22 ? '−' : t < 0.78 ? 'δ−' : null)
    },
    { id: 'h_nu', element: 'H', pos: hNuPos },
    { id: 'h_c', element: 'H', label: 'H', role: 'hydrogen', pos: hCenterPos },
    { id: 'me_c', element: 'C', label: 'CH₃', role: 'spectator', pos: meCPos },
    { id: 'me_h1', element: 'H', pos: (t) => methylHydrogens(cStarPos(t), meCPos(t), 15)[0] },
    { id: 'me_h2', element: 'H', pos: (t) => methylHydrogens(cStarPos(t), meCPos(t), 15)[1] },
    { id: 'me_h3', element: 'H', pos: (t) => methylHydrogens(cStarPos(t), meCPos(t), 15)[2] },
    { id: 'et_c1', element: 'C', label: 'CH₂', role: 'spectator', pos: etC1Pos },
    { id: 'et_c2', element: 'C', label: 'CH₃', role: 'spectator', pos: etC2Pos },
    { id: 'et_h1', element: 'H', pos: (t) => methylHydrogens(cStarPos(t), etC1Pos(t), 40)[0] },
    { id: 'et_h2', element: 'H', pos: (t) => methylHydrogens(cStarPos(t), etC1Pos(t), 40)[1] },
    { id: 'et2_h1', element: 'H', pos: (t) => methylHydrogens(etC1Pos(t), etC2Pos(t), 0)[0] },
    { id: 'et2_h2', element: 'H', pos: (t) => methylHydrogens(etC1Pos(t), etC2Pos(t), 0)[1] },
    { id: 'et2_h3', element: 'H', pos: (t) => methylHydrogens(etC1Pos(t), etC2Pos(t), 0)[2] }
  ],
  bonds: [
    { id: 'b_oh', from: 'o_nu', to: 'h_nu', order: () => 1 },
    { id: 'b_ch', from: 'c_star', to: 'h_c', order: () => 1 },
    { id: 'b_cme', from: 'c_star', to: 'me_c', order: () => 1 },
    { id: 'b_meh1', from: 'me_c', to: 'me_h1', order: () => 1 },
    { id: 'b_meh2', from: 'me_c', to: 'me_h2', order: () => 1 },
    { id: 'b_meh3', from: 'me_c', to: 'me_h3', order: () => 1 },
    { id: 'b_cet1', from: 'c_star', to: 'et_c1', order: () => 1 },
    { id: 'b_cet2', from: 'et_c1', to: 'et_c2', order: () => 1 },
    { id: 'b_eth1', from: 'et_c1', to: 'et_h1', order: () => 1 },
    { id: 'b_eth2', from: 'et_c1', to: 'et_h2', order: () => 1 },
    { id: 'b_et2h1', from: 'et_c2', to: 'et2_h1', order: () => 1 },
    { id: 'b_et2h2', from: 'et_c2', to: 'et2_h2', order: () => 1 },
    { id: 'b_et2h3', from: 'et_c2', to: 'et2_h3', order: () => 1 },
    {
      id: 'b_co_form',
      from: 'o_nu',
      to: 'c_star',
      kind: 'forming',
      order: (t) => smoothstep(0.12, 0.88, t)
    },
    {
      id: 'b_cbr_break',
      from: 'c_star',
      to: 'br',
      kind: 'breaking',
      order: (t) => 1 - smoothstep(0.12, 0.88, t)
    }
  ],
  orbitals: [
    {
      id: 'orb_homo_nu',
      kind: 'HOMO',
      label: 'HOMO: n(HO⁻)',
      description: 'Cặp electron tự do trên nguyên tử O tiến thẳng dọc trục O···C*···Br.',
      lobes: (t) => {
        const o = oNuPos(t);
        const fade = 1 - smoothstep(0.55, 0.92, t);
        return [
          {
            position: [o[0] + 0.12, o[1], o[2]],
            direction: [1, 0, 0],
            size: [0.52, 1.35],
            phase: 1,
            opacity: 0.42 * fade
          }
        ];
      }
    },
    {
      id: 'orb_lumo_sigma_star',
      kind: 'LUMO',
      label: 'LUMO: σ*(C–Br) & 2p(TS)',
      description:
        'Thùy lớn phía sau của σ*(C–Br) xen phủ đồng pha với HOMO n(O). Tại trạng thái chuyển tiếp, chuyển thành orbital 2p thuần túy vuông góc mặt phẳng xích đạo.',
      lobes: (t) => {
        const c = cStarPos(t);
        const br = brPos(t);
        const fade = 1 - smoothstep(0.62, 0.96, t);
        const tsFactor = Math.exp(-Math.pow((t - 0.5) / 0.26, 2));
        return [
          // Big backside lobe on C* (in-phase +1 with attacking HO-)
          {
            position: [c[0] - 0.06, c[1], c[2]],
            direction: [-1, 0, 0],
            size: [0.58, lerp(1.45, 1.6, tsFactor)],
            phase: 1,
            opacity: 0.44 * fade
          },
          // Opposite phase lobe on C* pointing toward Br (grows into symmetric 2p at TS)
          {
            position: [c[0] + 0.06, c[1], c[2]],
            direction: [1, 0, 0],
            size: [lerp(0.32, 0.56, tsFactor), lerp(0.75, 1.52, tsFactor)],
            phase: -1,
            opacity: 0.4 * fade
          },
          // Outer antibonding lobe on Br (fades after TS)
          {
            position: [br[0] + 0.1, br[1], br[2]],
            direction: [1, 0, 0],
            size: [0.46, 1.15],
            phase: 1,
            opacity: 0.34 * (1 - smoothstep(0.35, 0.72, t))
          }
        ];
      }
    }
  ],
  planeGuides: [
    {
      label: 'Mặt phẳng xích đạo sp² (TS)',
      center: cStarPos,
      normal: () => [1, 0, 0],
      radius: 2.0,
      opacity: (t) => 0.22 * Math.exp(-Math.pow((t - 0.5) / 0.2, 2))
    }
  ],
  trajectoryGuides: [
    {
      from: oNuPos,
      to: brPos,
      opacity: (t) => 0.45 * (1 - smoothstep(0.75, 1, t))
    }
  ],
  readouts: [
    {
      id: 'r_co',
      label: 'd(O···C*) đang hình thành',
      kind: 'distance',
      atomIds: ['o_nu', 'c_star'],
      highlightNote: 'Giảm từ 3.83 Å xuống 1.43 Å (liên kết C–O)',
      unit: 'Å'
    },
    {
      id: 'r_cbr',
      label: 'd(C*···Br) đang đứt gãy',
      kind: 'distance',
      atomIds: ['c_star', 'br'],
      highlightNote: 'Giãn từ 1.94 Å qua 2.42 Å (TS) rồi tách hẳn',
      unit: 'Å'
    },
    {
      id: 'r_attack',
      label: 'Góc tấn công ∠O–C*–Br',
      kind: 'angle',
      atomIds: ['o_nu', 'c_star', 'br'],
      highlightNote: 'Thẳng hàng 180° (tấn công phía sau)',
      unit: '°'
    },
    {
      id: 'r_pyr',
      label: 'Góc lật dù ∠H–C*–Br',
      kind: 'angle',
      atomIds: ['h_c', 'c_star', 'br'],
      highlightNote: '109.5° (sp³) → 90.0° (sp² phẳng) → 70.5° (nghịch đảo)',
      unit: '°'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Chất đầu (Reactants)',
      shortName: 'Chất đầu',
      hybridization: 'C* lai hoá sp³ (tứ diện, 109.5°)',
      stereochemistry: '(R)-2-bromobutane',
      explanation:
        'Tâm bất đối C* có cấu hình (R). Cặp electron tự do của HO⁻ định hướng thẳng hàng 180° với liên kết C–Br để tiếp cận thùy lớn của orbital phản liên kết σ*(C–Br).'
    },
    {
      t: 0.5,
      name: 'Trạng thái chuyển tiếp ‡',
      shortName: 'TS ‡',
      hybridization: 'C* lai hoá sp² (lưỡng tháp tam giác)',
      stereochemistry: 'Ba nhóm H, CH₃, C₂H₅ đồng phẳng (120°)',
      explanation:
        'Ở đỉnh năng lượng (Ea = 88 kJ/mol), liên kết O···C* mới hình thành một nửa trong khi C*···Br đứt một nửa. Cả O và Br đều mang điện tích âm riêng phần δ−; ba nhóm thế nằm phẳng trên mặt phẳng xích đạo.'
    },
    {
      t: 1,
      name: 'Sản phẩm (Products)',
      shortName: 'Sản phẩm',
      hybridization: 'C* lai hoá sp³ (tứ diện nghịch đảo)',
      stereochemistry: '(S)-butan-2-ol (nghịch đảo 100%)',
      explanation:
        'Hiệu ứng lật dù (Walden inversion) hoàn tất: tâm bất đối chuyển hoàn toàn từ (R) sang (S), ion Br⁻ tách ra dung dịch.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(88, -45, 0.5),
    ea: 88,
    deltaH: -45,
    tsT: 0.5,
    reactantLabel: 'HO⁻ + (R)-RBr',
    tsLabel: '[HO···C*···Br]‡',
    productLabel: '(S)-ROH + Br⁻'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Phản ứng thế trên carbon no',
    principle: 'Tương tác orbital biên n → σ* & Nghịch đảo cấu hình Walden',
    bondTheoryNote:
      'Tại trạng thái chuyển tiếp 5 phối trí, ba nhóm thế nằm phẳng nhờ ba liên kết sp², trong khi trục O···C*···Br tạo thành liên kết 3 tâm – 4 electron (3c–4e) dọc theo orbital 2p thuần túy.'
  }
};
