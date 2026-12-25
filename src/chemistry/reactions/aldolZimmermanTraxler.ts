import { ReactionMechanism, Vec3 } from '../types';
import {
  addVec3,
  bezier3,
  methylHydrogens,
  reactionEnergyCurve,
  smoothstep
} from '../math';

/**
 * Stereoselective Aldol Reaction via 6-Membered Zimmerman-Traxler Chair TS:
 * (Z)-Lithium enolate + Acetaldehyde -> syn-Aldol chelate
 * Chair vertices: 1=Li (UP), 2=O_en (DOWN), 3=C_en1 (UP), 4=C_en2 (DOWN), 5=C_ald (UP), 6=O_ald (DOWN).
 * On (Z)-enolate, Me_en is cis to O_en -> occupies AXIAL-DOWN on C4.
 * On aldehyde, Me_ald occupies EQUATORIAL on C5 to avoid 1,3-diaxial clash -> yields exact SYN-aldol!
 */
const liPos = (t: number): Vec3 => bezier3([0.0, 0.85, -1.78], [0.0, 0.72, -1.65], [0.0, 0.68, -1.58], t);
const oEnPos = (t: number): Vec3 => bezier3([-1.42, 0.12, -0.82], [-1.36, 0.08, -0.78], [-1.32, 0.06, -0.76], t);
const cEn1Pos = (t: number): Vec3 => bezier3([-1.36, 0.36, 0.50], [-1.26, 0.34, 0.56], [-1.20, 0.32, 0.60], t);
const cEn2Pos = (t: number): Vec3 => bezier3([-0.72, -0.40, 1.48], [-0.40, -0.36, 1.32], [-0.14, -0.34, 1.24], t);
const cAldPos = (t: number): Vec3 => bezier3([1.72, 0.42, 0.82], [1.34, 0.36, 0.76], [1.14, 0.30, 0.72], t);
const oAldPos = (t: number): Vec3 => bezier3([1.48, -0.02, -0.34], [1.38, -0.04, -0.58], [1.32, -0.06, -0.70], t);

// Enolate C3 substituent (H on propanal enolate, equatorial-out)
const hEn1Pos = (t: number): Vec3 => addVec3(cEn1Pos(t), [-0.94, 0.54, 0.14]);

// (Z)-enolate methyl on C4: cis to O_en -> bends smoothly into AXIAL-DOWN (-y) position!
const meEnPos = (t: number): Vec3 =>
  bezier3([-0.78, -1.58, 1.04], [-0.46, -1.78, 1.12], [-0.22, -1.86, 1.16], t);

// (Z)-enolate H on C4: trans to O_en -> EQUATORIAL-OUT (+z)
const hEn2Pos = (t: number): Vec3 =>
  bezier3([-0.34, -0.22, 2.50], [-0.24, -0.18, 2.38], [-0.10, -0.08, 2.30], t);

// Aldehyde methyl on C5: EQUATORIAL-OUT (+x, slightly down-front) — avoids 1,3-diaxial clash!
const meAldPos = (t: number): Vec3 =>
  bezier3([2.92, -0.08, 1.54], [2.56, -0.12, 1.48], [2.36, -0.18, 1.44], t);

// Aldehyde H on C5: AXIAL-UP (+y)
const hAldPos = (t: number): Vec3 =>
  bezier3([1.46, 1.44, 1.08], [1.26, 1.42, 0.92], [1.10, 1.38, 0.82], t);

export const aldolZimmermanTraxler: ReactionMechanism = {
  id: 'aldol-zimmerman-traxler',
  index: '05',
  code: 'Aldol',
  shortTitle: 'Aldol Ghế ZT',
  vietnameseTitle: 'Phản ứng Aldol qua trạng thái chuyển tiếp ghế Zimmerman–Traxler',
  equation: '(Z)-Lithium enolate + CH₃CHO → syn-β-hydroxycarbonyl',
  category: 'Tạo liên kết C–C lập thể',
  summary:
    'Ion Li⁺ tạo vòng càng phối trí với cả hai nguyên tử oxy, khóa chặt enolate và aldehyde vào trạng thái chuyển tiếp vòng ghế 6 cạnh Zimmerman–Traxler để truyền chính xác lập thể (Z) → syn.',
  keyInsight:
    'Trong vòng ghế 6 cạnh, nhóm R của aldehyde luôn chọn vị trí xích đạo (equatorial) để tránh đẩy 1,3-diaxial. Vì thế cấu hình hình học của enolate quyết định tuyệt đối sản phẩm: (Z)-enolate → syn-aldol, còn (E)-enolate → anti-aldol.',
  cameraPosition: [2.4, 3.5, 9.4],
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
    { id: 'o_en', element: 'O', label: 'O (enolate)', role: 'nucleophile', pos: oEnPos },
    { id: 'c_en1', element: 'C', label: 'C1', role: 'center', pos: cEn1Pos },
    { id: 'c_en2', element: 'C', label: 'Cα', role: 'center', pos: cEn2Pos },
    { id: 'c_ald', element: 'C', label: 'Cβ (ald)', role: 'electrophile', pos: cAldPos },
    { id: 'o_ald', element: 'O', label: 'O (ald)', role: 'electrophile', pos: oAldPos },
    { id: 'h_en1', element: 'H', pos: hEn1Pos },
    { id: 'me_en', element: 'C', label: 'CH₃ (Z, trục)', role: 'spectator', pos: meEnPos },
    { id: 'me_en_h1', element: 'H', pos: (t) => methylHydrogens(cEn2Pos(t), meEnPos(t), 15)[0] },
    { id: 'me_en_h2', element: 'H', pos: (t) => methylHydrogens(cEn2Pos(t), meEnPos(t), 15)[1] },
    { id: 'me_en_h3', element: 'H', pos: (t) => methylHydrogens(cEn2Pos(t), meEnPos(t), 15)[2] },
    { id: 'h_en2', element: 'H', pos: hEn2Pos },
    { id: 'me_ald', element: 'C', label: 'CH₃ (xích đạo)', role: 'spectator', pos: meAldPos },
    { id: 'me_ald_h1', element: 'H', pos: (t) => methylHydrogens(cAldPos(t), meAldPos(t), 30)[0] },
    { id: 'me_ald_h2', element: 'H', pos: (t) => methylHydrogens(cAldPos(t), meAldPos(t), 30)[1] },
    { id: 'me_ald_h3', element: 'H', pos: (t) => methylHydrogens(cAldPos(t), meAldPos(t), 30)[2] },
    { id: 'h_ald', element: 'H', label: 'H (trục)', pos: hAldPos }
  ],
  bonds: [
    // Li chelation ring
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
    // Enolate C=O forms while C=C breaks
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
    // Aldehyde C=O -> C-O
    {
      id: 'b_cald_oald',
      from: 'c_ald',
      to: 'o_ald',
      order: (t) => 2 - smoothstep(0.2, 0.85, t)
    },
    // New C-C bond closing the chair!
    {
      id: 'b_cc_aldol',
      from: 'c_en2',
      to: 'c_ald',
      kind: 'forming',
      order: (t) => smoothstep(0.18, 0.86, t)
    },
    // Substituent bonds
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
      kind: 'distance',
      atomIds: ['c_en2', 'c_ald'],
      highlightNote: 'Khép vòng ghế từ 2.66 Å → 1.97 Å (TS) → 1.54 Å',
      unit: 'Å'
    },
    {
      id: 'r_zt_co_en',
      label: 'd(C1–O enolate)',
      kind: 'distance',
      atomIds: ['c_en1', 'o_en'],
      highlightNote: 'Tái lập nối đôi carbonyl C=O',
      unit: 'Å'
    },
    {
      id: 'r_zt_syn_dih',
      label: 'Góc nhị diện ∠CH₃(Z)–Cα–Cβ–O(ald)',
      kind: 'dihedral',
      atomIds: ['me_en', 'c_en2', 'c_ald', 'o_ald'],
      highlightNote: 'Gauche (~60°) cùng phía mạch zíc-zắc → đồng phân syn',
      unit: '°'
    },
    {
      id: 'r_zt_backbone',
      label: 'Góc nhị diện mạch chính ∠C1–Cα–Cβ–CH₃(ald)',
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
      stereochemistry: '(Z)-enolate (CH₃ cis với O); CH₃ của aldehyde hướng xích đạo',
      explanation:
        'Li⁺ đóng vai trò acid Lewis kéo hai phân tử lại gần và cố định cấu dạng ghế 6 cạnh. Nhóm CH₃ của aldehyde chọn vị trí xích đạo để tránh tương tác đẩy 1,3-diaxial.'
    },
    {
      t: 0.5,
      name: 'Trạng thái chuyển tiếp ghế Zimmerman–Traxler ‡',
      shortName: 'Ghế ZT ‡',
      hybridization: 'Chuyển electron vòng 6 tâm khép kín',
      stereochemistry: 'CH₃(enolate) ở trục xuống; CH₃(aldehyde) ở xích đạo ngoài',
      explanation:
        'Liên kết Cα–Cβ hình thành ngay trong khung ghế cứng nhắc. Khi chiếu dọc trục Cα–Cβ, mạch chính C1–Cα–Cβ–CH₃ đã nằm ở dạng anti (~180°), đặt CH₃(enolate) và O(aldehyde) về cùng một phía!'
    },
    {
      t: 1,
      name: 'Phức vòng càng syn-Aldol',
      shortName: 'syn-Aldol',
      hybridization: 'Cα và Cβ đều thành tâm bất đối sp³ mới',
      stereochemistry: 'Chọn lọc cao đồng phân syn-aldol (threo/erythro theo hệ)',
      explanation:
        'Sau bước acid hoá nhẹ (H₃O⁺) phá phức Li⁺, ta thu được hợp chất β-hydroxycarbonyl đồng phân syn tinh khiết lập thể.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(58, -54, 0.48),
    ea: 58,
    deltaH: -54,
    tsT: 0.48,
    reactantLabel: '(Z)-Enolate + RCHO',
    tsLabel: '[Ghế 6 cạnh Li⁺]‡',
    productLabel: 'syn-Aldol chelate'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Tổng hợp chọn lọc lập thể',
    principle: 'Trạng thái chuyển tiếp vòng ghế 6 cạnh Zimmerman–Traxler',
    bondTheoryNote:
      'Vòng 6 cạnh phối trí với kim loại (Li⁺ hoặc B) biến tương tác không gian 1,3-diaxial thành bộ lọc lập thể chính xác: nhóm thế aldehyde luôn giữ vị trí xích đạo nên cấu hình (Z)/(E) của enolate chuyển thẳng thành đồng phân syn/anti.'
  }
};
