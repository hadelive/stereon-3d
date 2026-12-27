import { ReactionMechanism, Vec3 } from '../types';
import {
  bezier3,
  lerp,
  reactionEnergyCurve,
  smootherstep,
  smoothstep,
  tetrahedralTriad
} from '../math';

/**
 * Inorganic Coordination Chemistry — Associative (Ia) Substitution & Kinetic Trans Effect
 * on d8 Square-Planar Pt(II) (Classic Cisplatin Synthesis Step!):
 * [PtCl3(NH3)]- + NH3 -> cis-[PtCl2(NH3)2] + Cl-
 *
 * Starting from [PtCl3(NH3)]- provides genuinely inequivalent chloride sites:
 * - Two mutually trans Cl ligands along the x-axis (stronger trans-director Cl- > NH3)
 * - One Cl ligand trans to existing NH3 along the z-axis (less labilized)
 * Incoming NH3 selectively replaces a Cl trans to Cl via the 5-coordinate TBP TS,
 * yielding cis-[PtCl2(NH3)2] (Cisplatin) with exact 1.01 Å / 107° NH3 geometry throughout!
 */
const TS_T = 0.5;
const ptPos = (): Vec3 => [0, 0, 0];

// Spectator ligands along z-axis (axial in the 5-coordinate TBP TS):
// Existing NH3 sits at -z (weaker trans effect), Cl(cis) sits at +z
const clCisPos = (): Vec3 => [0, 0, 2.3];
const nCisPos = (): Vec3 => [0, 0, -2.04];

// Strong trans-directing Cl stays along -x (equatorial in TBP TS)
const clTransPos = (t: number): Vec3 => [lerp(-2.3, -2.32, smootherstep(0, 1, t)), 0, 0];

// Labilized leaving Cl (trans to Cl) bends down into TBP equatorial then departs (-y)
const clLeavePos = (t: number): Vec3 =>
  bezier3([2.3, 0, 0], [1.22, -2.08, 0], [0.65, -4.1, 0], t, TS_T);

// Incoming NH3 attacks from top (+y), enters TBP equatorial, settles at +x (cis to existing NH3 at -z!)
const nInPos = (t: number): Vec3 =>
  bezier3([0.55, 3.85, 0], [1.1, 1.88, 0], [2.04, 0, 0], t, TS_T);

// Exact tetrahedral-pyramidal NH3 geometry (d(N-H) = 1.01 Å, ∠H-N-H = 107.0°, ∠Pt-N-H = 111.84°) for all t
const nInH = (t: number): [Vec3, Vec3, Vec3] =>
  tetrahedralTriad([0, 0, 0], nInPos(t), 0, 1.01, [0, 0, 1], 111.84);

const nCisH = (): [Vec3, Vec3, Vec3] =>
  tetrahedralTriad([0, 0, 0], nCisPos(), 30, 1.01, [1, 0, 0], 111.84);

export const ptSquarePlanar: ReactionMechanism = {
  id: 'pt-square-planar',
  index: '06',
  code: 'Pt(II)',
  shortTitle: 'Pt(II) Trans',
  vietnameseTitle: 'Thế phối tử Pt(II) & Hiệu ứng trans tổng hợp Cisplatin',
  equation: '[PtCl₃(NH₃)]⁻ + NH₃ → cis-[PtCl₂(NH₃)₂] + Cl⁻',
  category: 'Hoá Vô cơ · Phức chất',
  summary:
    'Vì phối tử Cl⁻ có hiệu ứng trans mạnh hơn NH₃, phối tử NH₃ thứ hai tấn công liên hợp qua trạng thái 5 phối trí lưỡng tháp tam giác để thế chọn lọc Cl nằm đối diện (trans) với Cl, tạo đồng phân cis-[PtCl₂(NH₃)₂] (Cisplatin).',
  keyInsight:
    'Trên phức vuông phẳng d⁸, phối tử đi vào, phối tử đi ra và phối tử đối diện (trans) cùng chia sẻ mặt phẳng xích đạo 120° trong trạng thái chuyển tiếp 5 phối trí — giải thích vì sao Cl⁻ (hiệu ứng trans > NH₃) định hướng chọn lọc tạo sản phẩm cis.',
  cameraPosition: [2.8, 3.2, 10.6],
  cameraTarget: [0.2, 0.2, 0],
  atoms: [
    {
      id: 'pt',
      element: 'Pt',
      label: 'Pt(II)',
      role: 'center',
      pos: ptPos,
      charge: () => '2+'
    },
    { id: 'cl_trans', element: 'Cl', label: 'Cl (trans mạnh)', role: 'spectator', pos: clTransPos },
    { id: 'cl_cis', element: 'Cl', label: 'Cl', role: 'spectator', pos: clCisPos },
    { id: 'n_cis', element: 'N', label: 'NH₃ (có sẵn)', role: 'spectator', pos: nCisPos },
    { id: 'ncis_h1', element: 'H', pos: () => nCisH()[0] },
    { id: 'ncis_h2', element: 'H', pos: () => nCisH()[1] },
    { id: 'ncis_h3', element: 'H', pos: () => nCisH()[2] },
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
      label: 'NH₃ (vào)',
      role: 'nucleophile',
      pos: nInPos
    },
    { id: 'nh1', element: 'H', pos: (t) => nInH(t)[0] },
    { id: 'nh2', element: 'H', pos: (t) => nInH(t)[1] },
    { id: 'nh3', element: 'H', pos: (t) => nInH(t)[2] }
  ],
  bonds: [
    { id: 'b_pt_t', from: 'pt', to: 'cl_trans', order: () => 1 },
    { id: 'b_pt_c1', from: 'pt', to: 'cl_cis', order: () => 1 },
    { id: 'b_pt_ncis', from: 'pt', to: 'n_cis', order: () => 1 },
    { id: 'b_ncis_h1', from: 'n_cis', to: 'ncis_h1', order: () => 1 },
    { id: 'b_ncis_h2', from: 'n_cis', to: 'ncis_h2', order: () => 1 },
    { id: 'b_ncis_h3', from: 'n_cis', to: 'ncis_h3', order: () => 1 },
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
      id: 'orb_pt_acc',
      kind: 'LUMO',
      label: 'LUMO minh hoạ (trục trống trên Pt)',
      description:
        'Mặt phẳng trống trên/dưới của phức vuông phẳng d⁸ cho phép phối tử NH₃ tiếp cận theo hướng trục để tạo trung gian 5 phối trí.',
      lobes: (t) => {
        const fade = 1 - smoothstep(0.65, 0.96, t);
        return [
          { position: [0, 0.1, 0], direction: [0, 1, 0], size: [0.58, 1.55], phase: 1, opacity: 0.4 * fade },
          { position: [0, -0.1, 0], direction: [0, -1, 0], size: [0.58, 1.55], phase: -1, opacity: 0.32 * fade }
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
            size: [0.46, 1.15],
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
      opacity: (t) => 0.16 * (1 - 0.55 * Math.exp(-Math.pow((t - TS_T) / 0.22, 2)))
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
      shortLabel: 'Pt···N',
      kind: 'distance',
      atomIds: ['pt', 'n_in'],
      highlightNote: 'Tạo liên kết phối trí Pt–N (2.04 Å)',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_pt_cl',
      label: 'd(Pt···Cl)',
      shortLabel: 'Pt···Cl',
      kind: 'distance',
      atomIds: ['pt', 'cl_leave'],
      highlightNote: 'Đứt liên kết Pt–Cl đối diện Cl từ 2.30 Å',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_tbp_ang',
      label: '∠N(vào)–Pt–Cl(trans)',
      shortLabel: '∠N–Pt–Cl',
      kind: 'angle',
      atomIds: ['n_in', 'pt', 'cl_trans'],
      highlightNote: '90° → 120° (lưỡng tháp tam giác) → 180° (vuông phẳng)',
      unit: '°',
      showIn3D: true
    },
    {
      id: 'r_cis_nn',
      label: 'Góc ∠N(vào)–Pt–N(sẵn)',
      shortLabel: '∠N–Pt–N',
      kind: 'angle',
      atomIds: ['n_in', 'pt', 'n_cis'],
      highlightNote: 'Giữ góc 90° → đồng phân cis-[PtCl₂(NH₃)₂]',
      unit: '°'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Phức [PtCl₃(NH₃)]⁻',
      shortName: 'Vuông phẳng',
      hybridization: 'Pt(II) d⁸ vuông phẳng (90°)',
      stereochemistry: 'Hai phối tử Cl đối diện nhau mạnh hơn cặp Cl–NH₃',
      explanation:
        'Trong [PtCl₃(NH₃)]⁻, hai vị trí Cl không tương đương: Cl nằm đối diện Cl bị hoạt hoá mạnh hơn Cl nằm đối diện NH₃ do hiệu ứng trans (Cl⁻ > NH₃).'
    },
    {
      t: TS_T,
      name: 'Trạng thái 5 phối trí ‡',
      shortName: '5 phối trí ‡',
      hybridization: 'Lưỡng tháp tam giác (TBP · 120° xích đạo)',
      stereochemistry: 'NH₃(vào), Cl(xuất) và Cl(trans) đồng phẳng xích đạo 120°',
      explanation:
        'Phối tử Cl đối diện chia sẻ mặt phẳng xích đạo với cả nhóm đi vào và nhóm đi ra, làm bền hóa trạng thái chuyển tiếp 5 phối trí và hạ rào năng lượng cho con đường thế vị trí trans với Cl.'
    },
    {
      t: 1,
      name: 'Sản phẩm cis-[PtCl₂(NH₃)₂]',
      shortName: 'Cisplatin',
      hybridization: 'Trở về vuông phẳng d⁸ (90°)',
      stereochemistry: 'Hai nhóm NH₃ nằm kề nhau (∠N–Pt–N = 90°, đồng phân cis)',
      explanation:
        'Cl⁻ tách ra phía dưới còn NH₃ thế vào đúng vị trí cũ trên mặt phẳng vuông phẳng, tạo chọn lọc đồng phân cis-[PtCl₂(NH₃)₂] — thuốc chống ung thư Cisplatin.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(76, -28, TS_T),
    ea: 76,
    deltaH: -28,
    tsT: TS_T,
    qualitative: true,
    reactantLabel: '[PtCl₃(NH₃)]⁻ + NH₃',
    tsLabel: '[PtCl₃(NH₃)₂]⁻ ‡',
    productLabel: 'cis-[PtCl₂(NH₃)₂] + Cl⁻'
  },
  provenance: {
    origin: 'illustrated',
    labelVi: 'Mô hình minh hoạ định tính',
    labelEn: 'Qualitative illustrated model'
  },
  reference: {
    domain: 'Hoá Vô cơ · Phức chất kim loại chuyển tiếp',
    principle: 'Cơ chế thế liên hợp (Associative Ia) & Hiệu ứng trans (Cl⁻ > NH₃)',
    bondTheoryNote:
      'Trong tổng hợp phức vuông phẳng Pt(II), thứ tự thêm phối tử quyết định đồng phân cis/trans nhờ dãy hiệu ứng trans (CO, CN⁻, C₂H₄ > PR₃ > I⁻ > Br⁻ > Cl⁻ > NH₃ > H₂O).'
  }
};
