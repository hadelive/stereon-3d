import { ReactionMechanism, Vec3 } from '../types';
import {
  addVec3,
  bezier3,
  lerpVec3,
  normVec3,
  reactionEnergyCurve,
  scaleVec3,
  smootherstep,
  smoothstep
} from '../math';

/**
 * Diels-Alder [4+2] Cycloaddition (Endo approach):
 * s-cis-1,3-butadiene + acrolein -> cyclohex-3-ene-1-carbaldehyde (endo)
 *
 * All substituent bonds (C-H, C-CHO, C=O) are generated via normalized direction vectors
 * anchored to their parent carbon at exact covalent bond lengths across all t in [0, 1],
 * eliminating any bond-collapse artifacts, and product ring distances match sp3/sp2 standards
 * (C1-C5 = C4-C6 = 1.55 Å, C5-C6 = 1.54 Å, C2=C3 = 1.34 Å).
 */
const TS_T = 0.5;

// Helper: anchor child atom at exact constant bond length along smoothly rotated unit direction
function anchoredDir(parent: (t: number) => Vec3, d0: Vec3, d1: Vec3, len: number): (t: number) => Vec3 {
  const u0 = normVec3(d0);
  const u1 = normVec3(d1);
  return (t: number) => {
    const s = smootherstep(0, 1, t);
    const dir = normVec3(lerpVec3(u0, u1, s));
    return addVec3(parent(t), scaleVec3(dir, len));
  };
}

// Diene carbons (upper plane -> cyclohexene half-chair ring)
const c1Pos = (t: number): Vec3 => bezier3([-1.42, 1.55, 0.02], [-1.42, 0.98, 0.08], [-1.42, 0.45, 0.05], t, TS_T);
const c2Pos = (t: number): Vec3 => bezier3([-0.73, 1.55, -1.14], [-0.70, 1.08, -1.18], [-0.67, 0.45, -1.25], t, TS_T);
const c3Pos = (t: number): Vec3 => bezier3([0.73, 1.55, -1.14], [0.70, 1.08, -1.18], [0.67, 0.45, -1.25], t, TS_T);
const c4Pos = (t: number): Vec3 => bezier3([1.42, 1.55, 0.02], [1.42, 0.98, 0.08], [1.42, 0.45, 0.05], t, TS_T);

// Dienophile carbons (acrolein C5=C6 below C1 & C4; forms 1.55 Å C1-C5 & C4-C6 bonds)
const c5Pos = (t: number): Vec3 => bezier3([-0.67, -1.55, 0.65], [-0.72, -0.82, 0.94], [-0.77, -0.34, 1.21], t, TS_T);
const c6Pos = (t: number): Vec3 => bezier3([0.67, -1.55, 0.65], [0.72, -0.82, 0.94], [0.77, -0.34, 1.21], t, TS_T);

// Diene hydrogens: exact 1.09 Å and exact tetrahedral product H-C-H = 109.5° on C1 & C4!
const h1OutPos = anchoredDir(c1Pos, [-0.99, 0.0, 0.14], [-0.904, -0.392, -0.169], 1.09);
const h1InPos = anchoredDir(c1Pos, [0.42, 0.0, 0.91], [-0.10, 0.95, 0.297], 1.09);
const h2Pos = anchoredDir(c2Pos, [-0.50, 0.0, -0.866], [-0.50, 0.12, -0.858], 1.09);
const h3Pos = anchoredDir(c3Pos, [0.50, 0.0, -0.866], [0.50, 0.12, -0.858], 1.09);
const h4OutPos = anchoredDir(c4Pos, [0.99, 0.0, 0.14], [0.904, -0.392, -0.169], 1.09);
const h4InPos = anchoredDir(c4Pos, [-0.42, 0.0, 0.91], [0.10, 0.95, 0.297], 1.09);

// Dienophile hydrogens on C5 & C6: exact 1.09 Å and exact tetrahedral product H-C-H = 109.5°!
const h5aPos = anchoredDir(c5Pos, [-0.50, 0.0, 0.866], [-0.31, 0.40, 0.86], 1.09);
const h5bPos = anchoredDir(c5Pos, [-0.50, 0.0, -0.866], [-0.31, -0.95, -0.06], 1.09);
const h6Pos = anchoredDir(c6Pos, [0.50, 0.0, 0.866], [0.31, 0.40, 0.86], 1.09);

// Aldehyde group (-CHO) tucked ENDO underneath C3-C2 at exact 1.48 Å C6-C7, 1.21 Å C7=O8, 1.09 Å C7-H7
const c7Pos = anchoredDir(c6Pos, [0.50, 0.0, -0.866], [0.31, -0.95, -0.06], 1.48);
const o8Pos = anchoredDir(c7Pos, [-0.50, 0.0, -0.866], [-0.48, -0.42, -0.77], 1.21);
const h7Pos = anchoredDir(c7Pos, [0.99, 0.0, 0.10], [0.92, 0.10, -0.38], 1.09);

export const dielsAlderEndo: ReactionMechanism = {
  id: 'diels-alder-endo',
  index: '03',
  code: '[4+2]',
  shortTitle: 'Diels–Alder',
  vietnameseTitle: 'Cộng đóng vòng Diels–Alder [4+2] và hướng Endo',
  equation: '1,3-butadiene (s-cis) + acrolein → cyclohex-3-ene-1-carbaldehyde',
  category: 'Phản ứng đồng bộ vòng',
  summary:
    'Phản ứng cộng đóng vòng đồng bộ [4πs + 2πs] cho phép nhiệt theo Woodward–Hoffmann: tạo đồng thời 2 liên kết σ mới, với hướng tiếp cận endo được ổn định động học nhờ tương tác orbital thứ cấp.',
  keyInsight:
    'Ở hướng tiếp cận endo, orbital π* của nhóm hút electron –CHO nằm gần khung C2–C3 của diene, tạo tương tác orbital thứ cấp đồng pha hạ năng lượng TS (hiệu ứng này rõ rệt nhất ở hệ vòng cầu như cyclopentadiene).',
  cameraPosition: [6.2, 2.6, 7.2],
  cameraTarget: [0.15, -0.1, -0.1],
  atoms: [
    { id: 'c1', element: 'C', label: 'C1', role: 'center', pos: c1Pos },
    { id: 'c2', element: 'C', label: 'C2', role: 'center', pos: c2Pos },
    { id: 'c3', element: 'C', label: 'C3', role: 'center', pos: c3Pos },
    { id: 'c4', element: 'C', label: 'C4', role: 'center', pos: c4Pos },
    { id: 'h1o', element: 'H', pos: h1OutPos },
    { id: 'h1i', element: 'H', pos: h1InPos },
    { id: 'h2', element: 'H', pos: h2Pos },
    { id: 'h3', element: 'H', pos: h3Pos },
    { id: 'h4o', element: 'H', pos: h4OutPos },
    { id: 'h4i', element: 'H', pos: h4InPos },
    { id: 'c5', element: 'C', label: 'C5', role: 'electrophile', pos: c5Pos },
    { id: 'c6', element: 'C', label: 'C6', role: 'electrophile', pos: c6Pos },
    { id: 'h5a', element: 'H', pos: h5aPos },
    { id: 'h5b', element: 'H', pos: h5bPos },
    { id: 'h6', element: 'H', pos: h6Pos },
    { id: 'c7', element: 'C', label: 'C=O (endo)', role: 'spectator', pos: c7Pos },
    { id: 'o8', element: 'O', label: 'O', role: 'spectator', pos: o8Pos },
    { id: 'h7', element: 'H', pos: h7Pos }
  ],
  bonds: [
    { id: 'b_c1c2', from: 'c1', to: 'c2', order: (t) => 2 - smoothstep(0.18, 0.85, t) },
    { id: 'b_c2c3', from: 'c2', to: 'c3', order: (t) => 1 + smoothstep(0.18, 0.85, t) },
    { id: 'b_c3c4', from: 'c3', to: 'c4', order: (t) => 2 - smoothstep(0.18, 0.85, t) },
    { id: 'b_c5c6', from: 'c5', to: 'c6', order: (t) => 2 - smoothstep(0.18, 0.85, t) },
    { id: 'b_c6c7', from: 'c6', to: 'c7', order: () => 1 },
    { id: 'b_c7o8', from: 'c7', to: 'o8', order: () => 2 },
    { id: 'b_c7h7', from: 'c7', to: 'h7', order: () => 1 },
    { id: 'b_c1h1o', from: 'c1', to: 'h1o', order: () => 1 },
    { id: 'b_c1h1i', from: 'c1', to: 'h1i', order: () => 1 },
    { id: 'b_c2h2', from: 'c2', to: 'h2', order: () => 1 },
    { id: 'b_c3h3', from: 'c3', to: 'h3', order: () => 1 },
    { id: 'b_c4h4o', from: 'c4', to: 'h4o', order: () => 1 },
    { id: 'b_c4h4i', from: 'c4', to: 'h4i', order: () => 1 },
    { id: 'b_c5h5a', from: 'c5', to: 'h5a', order: () => 1 },
    { id: 'b_c5h5b', from: 'c5', to: 'h5b', order: () => 1 },
    { id: 'b_c6h6', from: 'c6', to: 'h6', order: () => 1 },
    {
      id: 'b_c1c5_form',
      from: 'c1',
      to: 'c5',
      kind: 'forming',
      order: (t) => smoothstep(0.15, 0.86, t)
    },
    {
      id: 'b_c4c6_form',
      from: 'c4',
      to: 'c6',
      kind: 'forming',
      order: (t) => smoothstep(0.15, 0.86, t)
    }
  ],
  orbitals: [
    {
      id: 'orb_da_homo_diene',
      kind: 'HOMO',
      label: 'HOMO Diene (ψ₂)',
      description:
        'Mặt nút giữa C2–C3: pha dưới của C1 (−) và C4 (+) ngược dấu nhau, đối xứng khớp hoàn toàn với LUMO dienophile.',
      lobes: (t) => {
        const fade = 1 - smoothstep(0.55, 0.9, t);
        const p1 = c1Pos(t);
        const p2 = c2Pos(t);
        const p3 = c3Pos(t);
        const p4 = c4Pos(t);
        return [
          { position: p1, direction: [0, 1, 0], size: [0.36, 0.95], phase: 1, opacity: 0.36 * fade },
          { position: p1, direction: [0, -1, 0], size: [0.42, 1.05], phase: -1, opacity: 0.44 * fade },
          { position: p2, direction: [0, -1, 0], size: [0.32, 0.82], phase: -1, opacity: 0.28 * fade },
          { position: p3, direction: [0, -1, 0], size: [0.34, 0.88], phase: 1, opacity: 0.36 * fade },
          { position: p4, direction: [0, 1, 0], size: [0.36, 0.95], phase: -1, opacity: 0.36 * fade },
          { position: p4, direction: [0, -1, 0], size: [0.42, 1.05], phase: 1, opacity: 0.44 * fade }
        ];
      }
    },
    {
      id: 'orb_da_lumo_dienophile',
      kind: 'LUMO',
      label: 'LUMO Dienophile (π* + tương tác thứ cấp)',
      description:
        'C5 (−) khớp C1 (−), C6 (+) khớp C4 (+), đồng thời thùy π* của C7 (+) hướng lên gặp thùy C3 (+) tạo tương tác thứ cấp endo.',
      lobes: (t) => {
        const fade = 1 - smoothstep(0.55, 0.9, t);
        const p5 = c5Pos(t);
        const p6 = c6Pos(t);
        const p7 = c7Pos(t);
        return [
          { position: p5, direction: [0, 1, 0], size: [0.42, 1.05], phase: -1, opacity: 0.44 * fade },
          { position: p5, direction: [0, -1, 0], size: [0.32, 0.82], phase: 1, opacity: 0.28 * fade },
          { position: p6, direction: [0, 1, 0], size: [0.42, 1.05], phase: 1, opacity: 0.44 * fade },
          { position: p6, direction: [0, -1, 0], size: [0.32, 0.82], phase: -1, opacity: 0.28 * fade },
          { position: p7, direction: [0, 1, 0], size: [0.36, 0.92], phase: 1, opacity: 0.4 * fade }
        ];
      }
    }
  ],
  trajectoryGuides: [
    {
      from: c3Pos,
      to: c7Pos,
      opacity: (t) => 0.55 * (1 - smoothstep(0.55, 0.85, t))
    }
  ],
  readouts: [
    {
      id: 'r_da_c1c5',
      label: 'Liên kết σ mới d(C1···C5)',
      shortLabel: 'C1···C5',
      kind: 'distance',
      atomIds: ['c1', 'c5'],
      highlightNote: '3.25 Å → 2.11 Å (TS) → 1.55 Å',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_da_c4c6',
      label: 'Liên kết σ mới d(C4···C6)',
      shortLabel: 'C4···C6',
      kind: 'distance',
      atomIds: ['c4', 'c6'],
      highlightNote: 'Hình thành đồng bộ cùng C1···C5 → 1.55 Å',
      unit: 'Å',
      showIn3D: true
    },
    {
      id: 'r_da_c2c3',
      label: 'Liên kết trung tâm d(C2–C3)',
      shortLabel: 'C2–C3',
      kind: 'distance',
      atomIds: ['c2', 'c3'],
      highlightNote: 'Co ngắn từ 1.46 Å thành nối đôi 1.34 Å',
      unit: 'Å'
    },
    {
      id: 'r_da_endo',
      label: 'Tương tác thứ cấp d(C3···C7)',
      shortLabel: 'C3···C=O',
      kind: 'distance',
      atomIds: ['c3', 'c7'],
      highlightNote: 'Khoảng cách thứ cấp ở hướng tiếp cận endo',
      unit: 'Å'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Tiếp cận song song (s-cis + endo)',
      shortName: 'Tiếp cận endo',
      hybridization: 'Cả 6 carbon đều lai hoá sp²',
      stereochemistry: 'Diene ở cấu dạng s-cis; nhóm –CHO hướng vào trong (endo)',
      explanation:
        'Diene bắt buộc ở cấu dạng s-cis để hai đầu C1 và C4 đủ gần đóng vòng. Acrolein tiếp cận song song với nhóm –CHO nép dưới khung C2–C3.'
    },
    {
      t: TS_T,
      name: 'Trạng thái chuyển tiếp vòng 6 cạnh ‡',
      shortName: 'TS vòng ‡',
      hybridization: 'Vòng chuyển tiếp 6 electron π đồng bộ',
      stereochemistry: 'Đồng bộ suprafacial [4πs + 2πs] (có thể bất đối xứng nhẹ ở hệ không đối xứng)',
      explanation:
        '6 electron π tuần hoàn trong trạng thái chuyển tiếp thơm 6 tâm. Hai liên kết σ mới đồng thời đạt ~2.1 Å; tương tác thứ cấp C3···C7 góp phần ổn định con đường endo.'
    },
    {
      t: 1,
      name: 'Sản phẩm cộng vòng (Cyclohexene)',
      shortName: 'Vòng 6 cạnh',
      hybridization: 'C1, C4, C5, C6 thành sp³; C2=C3 thành nối đôi sp² (1.34 Å)',
      stereochemistry: 'Bảo toàn cấu hình cis/trans của tác chất (stereospecific)',
      explanation:
        'Phản ứng tỏa nhiệt mạnh vì đổi 2 liên kết π lấy 2 liên kết σ mới (1.55 Å). Với hệ hở butadiene + acrolein thực nghiệm thu được hỗn hợp ưu tiên nhẹ endo (~64:36), còn hệ vòng cầu cho chọn lọc endo cao hơn rõ rệt.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(82, -145, TS_T),
    ea: 82,
    deltaH: -145,
    tsT: TS_T,
    qualitative: true,
    reactantLabel: 's-cis Diene + Acrolein',
    tsLabel: '[TS vòng 6e (endo)]‡',
    productLabel: 'Cyclohexene'
  },
  provenance: {
    origin: 'illustrated',
    labelVi: 'Mô hình minh hoạ định tính',
    labelEn: 'Qualitative illustrated model'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Phản ứng đồng bộ vòng (Pericyclic)',
    principle: 'Bảo toàn đối xứng orbital Woodward–Hoffmann [4πs + 2πs] & Hướng Endo',
    bondTheoryNote:
      'Quá trình cộng đồng bộ một giai đoạn tuân theo bảo toàn đối xứng orbital [4πs + 2πs] với trạng thái chuyển tiếp 6 electron π và giữ nguyên lập thể cis/trans của cả diene lẫn dienophile.'
  }
};
