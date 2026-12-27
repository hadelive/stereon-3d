import { ReactionMechanism, Vec3 } from '../types';
import {
  addVec3,
  bezier3,
  lerpVec3,
  methylHydrogens,
  normVec3,
  reactionEnergyCurve,
  scaleVec3,
  smootherstep,
  smoothstep
} from '../math';

/**
 * Stereoselective Aldol C-C Bond Formation via 6-Membered Zimmerman-Traxler Chair TS:
 * (Z)-Lithium enolate + Acetaldehyde -> Lithium-chelated syn-aldol alkoxide
 * (Acidic workup H3O+ in a subsequent step yields the neutral syn-beta-hydroxycarbonyl.)
 *
 * Verified bond-length consistency:
 * - Enolate C1-O shortens cleanly 1.34 Å -> 1.22 Å as C=O reforms.
 * - Aldehyde C=O lengthens cleanly 1.23 Å -> 1.41 Å as alkoxide forms.
 * - New C-C bond closes 2.66 Å -> 1.97 Å (TS) -> 1.52 Å.
 */
const TS_T = 0.5;

const liPos = (t: number): Vec3 => bezier3([0.0, 0.85, -1.78], [0.0, 0.72, -1.65], [0.0, 0.68, -1.58], t, TS_T);
const oEnPos = (t: number): Vec3 => bezier3([-1.42, 0.12, -0.82], [-1.35, 0.14, -0.68], [-1.30, 0.14, -0.60], t, TS_T);
const cEn1Pos = (t: number): Vec3 => bezier3([-1.36, 0.36, 0.50], [-1.26, 0.34, 0.56], [-1.20, 0.32, 0.60], t, TS_T);
const cEn2Pos = (t: number): Vec3 => bezier3([-0.72, -0.40, 1.48], [-0.40, -0.36, 1.32], [-0.14, -0.34, 1.24], t, TS_T);
const cAldPos = (t: number): Vec3 => bezier3([1.72, 0.42, 0.82], [1.34, 0.36, 0.76], [1.14, 0.30, 0.72], t, TS_T);
const oAldPos = (t: number): Vec3 => bezier3([1.48, -0.02, -0.30], [1.38, -0.04, -0.54], [1.32, -0.06, -0.64], t, TS_T);

function anchoredDir(parent: (t: number) => Vec3, d0: Vec3, d1: Vec3, len: number): (t: number) => Vec3 {
  const u0 = normVec3(d0);
  const u1 = normVec3(d1);
  return (t: number) => {
    const s = smootherstep(0, 1, t);
    return addVec3(parent(t), scaleVec3(normVec3(lerpVec3(u0, u1, s)), len));
  };
}

const hEn1Pos = anchoredDir(cEn1Pos, [-0.86, 0.49, 0.13], [-0.86, 0.49, 0.13], 1.09);

// (Z)-enolate methyl on C4: exact 1.52 Å C-C bond length across all t, bends into AXIAL-DOWN (-y)
const meEnPos = anchoredDir(cEn2Pos, [-0.08, -0.94, -0.34], [-0.06, -0.99, -0.06], 1.52);

// (Z)-enolate H on C4: exact 1.09 Å, EQUATORIAL-OUT (+z)
const hEn2Pos = anchoredDir(cEn2Pos, [0.35, 0.18, 0.92], [0.05, 0.24, 0.97], 1.09);

// Aldehyde methyl on C5: exact 1.52 Å, EQUATORIAL-OUT (+x, avoids 1,3-diaxial clash!)
const meAldPos = anchoredDir(cAldPos, [0.80, -0.34, 0.49], [0.80, -0.32, 0.50], 1.52);

// Aldehyde H on C5: exact 1.09 Å, AXIAL-UP (+y)
const hAldPos = anchoredDir(cAldPos, [-0.24, 0.94, 0.24], [-0.04, 0.99, 0.10], 1.09);

export const aldolZimmermanTraxler: ReactionMechanism = {
  id: 'aldol-zimmerman-traxler',
  index: '05',
  code: 'Aldol',
  shortTitle: 'Aldol Ghế ZT',
  vietnameseTitle: 'Phản ứng Aldol qua trạng thái chuyển tiếp ghế Zimmerman–Traxler',
  equation: '(Z)-Li-enolate + CH₃CHO → Phức vòng càng Li (syn-aldol alkoxide)',
  category: 'Tạo liên kết C–C lập thể',
  summary:
    'Ion Li⁺ tạo vòng càng phối trí với cả hai nguyên tử oxy, khóa enolate và aldehyde vào trạng thái chuyển tiếp vòng ghế 6 cạnh Zimmerman–Traxler để truyền lập thể (Z) → syn.',
  keyInsight:
    'Trong vòng ghế 6 cạnh đơn phân tử, nhóm R của aldehyde ưu tiên vị trí xích đạo để giảm đẩy 1,3-diaxial. Vì vậy cấu hình (Z)/(E) của enolate định hướng mạnh đồng phân syn/anti (trong thực tế còn chịu ảnh hưởng của kim loại, dung môi và mức độ kết tụ).',
  cameraPosition: [2.4, 3.5, 9.6],
  cameraTarget: [0.25, -0.4, 0.1],
  atoms: [
    {
      id: 'li',
      element: 'Li',
      label: 'Li',
      role: 'catalyst',
      pos: liPos,
      charge: () => '+'
    },
    {
      id: 'o_en',
      element: 'O',
      label: 'O (enolate)',
      role: 'nucleophile',
      pos: oEnPos,
      charge: (t) => (t < 0.28 ? '−' : t < 0.72 ? 'δ−' : null)
    },
    { id: 'c_en1', element: 'C', label: 'C1', role: 'center', pos: cEn1Pos },
    { id: 'c_en2', element: 'C', label: 'Cα', role: 'center', pos: cEn2Pos },
    { id: 'c_ald', element: 'C', label: 'Cβ (ald)', role: 'electrophile', pos: cAldPos },
    {
      id: 'o_ald',
      element: 'O',
      label: 'O (ald)',
      role: 'electrophile',
      pos: oAldPos,
      charge: (t) => (t < 0.28 ? null : t < 0.72 ? 'δ−' : '−')
    },
    { id: 'h_en1', element: 'H', pos: hEn1Pos },
    { id: 'me_en', element: 'C', label: 'CH₃ (Z, trục)', role: 'spectator', pos: meEnPos },
    { id: 'me_en_h1', element: 'H', pos: (t) => methylHydrogens(cEn2Pos(t), meEnPos(t), 15, [1, 0, 0])[0] },
    { id: 'me_en_h2', element: 'H', pos: (t) => methylHydrogens(cEn2Pos(t), meEnPos(t), 15, [1, 0, 0])[1] },
    { id: 'me_en_h3', element: 'H', pos: (t) => methylHydrogens(cEn2Pos(t), meEnPos(t), 15, [1, 0, 0])[2] },
    { id: 'h_en2', element: 'H', pos: hEn2Pos },
    { id: 'me_ald', element: 'C', label: 'CH₃ (xích đạo)', role: 'spectator', pos: meAldPos },
    { id: 'me_ald_h1', element: 'H', pos: (t) => methylHydrogens(cAldPos(t), meAldPos(t), 30, [0, 1, 0])[0] },
    { id: 'me_ald_h2', element: 'H', pos: (t) => methylHydrogens(cAldPos(t), meAldPos(t), 30, [0, 1, 0])[1] },
    { id: 'me_ald_h3', element: 'H', pos: (t) => methylHydrogens(cAldPos(t), meAldPos(t), 30, [0, 1, 0])[2] },
    { id: 'h_ald', element: 'H', label: 'H (trục)', pos: hAldPos }
  ],
  bonds: [
    {
      id: 'b_li_oen',
      from: 'li',
      to: 'o_en',
      kind: 'coordination',
      order: (t) => 0.72 - 0.38 * smoothstep(0.3, 0.9, t)
    },
    {
      id: 'b_li_oald',
      from: 'li',
      to: 'o_ald',
      kind: 'coordination',
      order: (t) => 0.34 + 0.45 * smoothstep(0.15, 0.85, t)
    },
    {
      id: 'b_oen_c1',
      from: 'o_en',
      to: 'c_en1',
      order: (t) => 1 + smoothstep(0.2, 0.85, t)
    },
    {
      id: 'b_c1_c2',
      from: 'c_en1',
      to: 'c_en2',
      order: (t) => 2 - smoothstep(0.2, 0.85, t)
    },
    {
      id: 'b_cald_oald',
      from: 'c_ald',
      to: 'o_ald',
      order: (t) => 2 - smoothstep(0.2, 0.85, t)
    },
    {
      id: 'b_cc_aldol',
      from: 'c_en2',
      to: 'c_ald',
      kind: 'forming',
      order: (t) => smoothstep(0.18, 0.86, t)
    },
    { id: 'b_c1_hen1', from: 'c_en1', to: 'h_en1', order: () => 1 },
    { id: 'b_c2_meen', from: 'c_en2', to: 'me_en', order: () => 1 },
    { id: 'b_c2_hen2', from: 'c_en2', to: 'h_en2', order: () => 1 },
    { id: 'b_meen_h1', from: 'me_en', to: 'me_en_h1', order: () => 1 },
    { id: 'b_meen_h2', from: 'me_en', to: 'me_en_h2', order: () => 1 },
    { id: 'b_meen_h3', from: 'me_en', to: 'me_en_h3', order: () => 1 },
    { id: 'b_cald_meald', from: 'c_ald', to: 'me_ald', order: () => 1 },
    { id: 'b_cald_hald', from: 'c_ald', to: 'h_ald', order: () => 1 },
    { id: 'b_meald_h1', from: 'me_ald', to: 'me_ald_h1', order: () => 1 },
    { id: 'b_meald_h2', from: 'me_ald', to: 'me_ald_h2', order: () => 1 },
    { id: 'b_meald_h3', from: 'me_ald', to: 'me_ald_h3', order: () => 1 }
  ],
  orbitals: [
    {
      id: 'orb_zt_homo',
      kind: 'HOMO',
      label: 'HOMO: π(enolate) trên Cα',
      description: 'Mật độ electron giàu tại Cα của enolate tấn công ngang vòng ghế vào Cβ của aldehyde.',
      lobes: (t) => {
        const c2 = cEn2Pos(t);
        const fade = 1 - smoothstep(0.58, 0.92, t);
        return [
          {
            position: c2,
            direction: [0.88, 0.36, -0.3],
            size: [0.46, 1.18],
            phase: 1,
            opacity: 0.44 * fade
          }
        ];
      }
    },
    {
      id: 'orb_zt_lumo',
      kind: 'LUMO',
      label: 'LUMO: π*(C=O aldehyde)',
      description: 'Thùy π* được hoạt hoá mạnh nhờ phối trí của O với acid Lewis Li⁺.',
      lobes: (t) => {
        const ca = cAldPos(t);
        const fade = 1 - smoothstep(0.58, 0.92, t);
        return [
          {
            position: ca,
            direction: [-0.88, -0.36, 0.3],
            size: [0.48, 1.2],
            phase: 1,
            opacity: 0.44 * fade
          },
          {
            position: ca,
            direction: [0.88, 0.36, -0.3],
            size: [0.34, 0.85],
            phase: -1,
            opacity: 0.28 * fade
          }
        ];
      }
    }
  ],
  trajectoryGuides: [
    {
      from: cEn2Pos,
      to: cAldPos,
      opacity: (t) => 0.55 * (1 - smoothstep(0.65, 0.92, t))
    }
  ],
  readouts: [
    {
      id: 'r_zt_cc',
      label: 'Liên kết C–C mới d(Cα···Cβ)',
      shortLabel: 'Cα···Cβ',
      kind: 'distance',
      atomIds: ['c_en2', 'c_ald'],
      highlightNote: 'Khép vòng ghế từ 2.66 Å → 1.97 Å (TS) → 1.52 Å',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_zt_co_en',
      label: 'd(C1–O enolate)',
      shortLabel: 'C1–O(en)',
      kind: 'distance',
      atomIds: ['c_en1', 'o_en'],
      highlightNote: 'Co ngắn từ 1.34 Å → 1.22 Å khi tái lập C=O',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_zt_syn_dih',
      label: 'Góc nhị diện ∠CH₃(Z)–Cα–Cβ–O(ald)',
      shortLabel: '∠syn-dih',
      kind: 'dihedral',
      atomIds: ['me_en', 'c_en2', 'c_ald', 'o_ald'],
      highlightNote: 'Gauche (~60°) cùng phía mạch zíc-zắc → syn',
      unit: '°'
    },
    {
      id: 'r_zt_backbone',
      label: 'Góc nhị diện mạch chính ∠C1–Cα–Cβ–CH₃(ald)',
      shortLabel: '∠mạch',
      kind: 'dihedral',
      atomIds: ['c_en1', 'c_en2', 'c_ald', 'me_ald'],
      highlightNote: 'Gần 180° (mạch chính duỗi thẳng zíc-zắc)',
      unit: '°'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Phức phối trí Li⁺ (Tiền ghế)',
      shortName: 'Phối trí Li⁺',
      hybridization: 'Cα=C1 (sp²) và Cβ=O (sp²)',
      stereochemistry: '(Z)-enolate (CH₃ cis với O⁻); CH₃ của aldehyde hướng xích đạo',
      explanation:
        'Li⁺ đóng vai trò acid Lewis kéo hai phân tử lại gần và định hướng cấu dạng ghế 6 cạnh. Nhóm CH₃ của aldehyde chọn vị trí xích đạo để giảm tương tác 1,3-diaxial.'
    },
    {
      t: TS_T,
      name: 'Trạng thái chuyển tiếp ghế Zimmerman–Traxler ‡',
      shortName: 'Ghế ZT ‡',
      hybridization: 'Chuyển electron vòng 6 tâm khép kín',
      stereochemistry: 'CH₃(enolate) ở trục xuống; CH₃(aldehyde) ở xích đạo ngoài',
      explanation:
        'Liên kết Cα–Cβ hình thành đồng thời C1=O tái lập và điện tích âm chuyển dần sang O của aldehyde. Mạch chính C1–Cα–Cβ–CH₃ duỗi thẳng (~180°), đặt CH₃(Z) và O(ald) cùng phía.'
    },
    {
      t: 1,
      name: 'Phức vòng càng Li (syn-aldol alkoxide)',
      shortName: 'Li-Chelate',
      hybridization: 'Cα và Cβ đều thành tâm bất đối sp³ mới',
      stereochemistry: 'Ưu tiên đồng phân syn-aldol (cần bước H₃O⁺ sau đó để thu alcohol trung hoà)',
      explanation:
        'Bước cộng kết thúc ở phức vòng càng Li-alkoxide (trung hoà điện tích). Sau khi xử lý acid nhẹ (H₃O⁺) tách Li⁺, ta thu được hợp chất β-hydroxycarbonyl đồng phân syn.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(58, -54, TS_T),
    ea: 58,
    deltaH: -54,
    tsT: TS_T,
    qualitative: true,
    reactantLabel: '(Z)-Li-Enolate + RCHO',
    tsLabel: '[Ghế 6 cạnh Li⁺]‡',
    productLabel: 'Li-Chelate (syn)'
  },
  provenance: {
    origin: 'illustrated',
    labelVi: 'Mô hình minh hoạ định tính',
    labelEn: 'Qualitative illustrated model'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Tổng hợp chọn lọc lập thể',
    principle: 'Trạng thái chuyển tiếp vòng ghế 6 cạnh Zimmerman–Traxler',
    bondTheoryNote:
      'Vòng 6 cạnh phối trí với kim loại (Li⁺ hoặc B) biến đẩy 1,3-diaxial thành bộ lọc lập thể: nhóm thế aldehyde ưu tiên vị trí xích đạo nên (Z)-enolate ưu tiên tạo syn-aldol và (E)-enolate ưu tiên tạo anti-aldol.'
  }
};
