import { ReactionMechanism, Vec3 } from '../types';
import { bezier3, reactionEnergyCurve, smoothstep } from '../math';

/**
 * Diels-Alder [4+2] Cycloaddition (Endo approach):
 * s-cis-1,3-butadiene + acrolein -> cyclohex-3-ene-1-carbaldehyde (endo)
 * Shows suprafacial concerted bond formation + secondary orbital interaction of C=O tucked under C2-C3.
 */
// Diene carbons (upper plane -> cyclohexene ring)
const c1Pos = (t: number): Vec3 => bezier3([-1.42, 1.55, 0.12], [-1.36, 0.88, 0.12], [-1.34, 0.18, 0.08], t);
const c2Pos = (t: number): Vec3 => bezier3([-0.73, 1.55, -1.04], [-0.70, 1.05, -1.12], [-0.67, 0.34, -1.20], t);
const c3Pos = (t: number): Vec3 => bezier3([0.73, 1.55, -1.04], [0.70, 1.05, -1.12], [0.67, 0.34, -1.20], t);
const c4Pos = (t: number): Vec3 => bezier3([1.42, 1.55, 0.12], [1.36, 0.88, 0.12], [1.34, 0.18, 0.08], t);

// Diene hydrogens (terminal hydrogens twist upward/outward as C1/C4 rehybridize sp2 -> sp3)
const h1OutPos = (t: number): Vec3 => bezier3([-2.49, 1.55, 0.14], [-2.35, 1.25, 0.25], [-2.34, 0.58, 0.22], t);
const h1InPos = (t: number): Vec3 => bezier3([-0.92, 1.55, 1.08], [-1.05, 1.48, 0.98], [-1.36, 0.84, 0.94], t);
const h2Pos = (t: number): Vec3 => bezier3([-1.28, 1.55, -1.97], [-1.24, 1.15, -2.06], [-1.22, 0.50, -2.14], t);
const h3Pos = (t: number): Vec3 => bezier3([1.28, 1.55, -1.97], [1.24, 1.15, -2.06], [1.22, 0.50, -2.14], t);
const h4OutPos = (t: number): Vec3 => bezier3([2.49, 1.55, 0.14], [2.35, 1.25, 0.25], [2.34, 0.58, 0.22], t);
const h4InPos = (t: number): Vec3 => bezier3([0.92, 1.55, 1.08], [1.05, 1.48, 0.98], [1.36, 0.84, 0.94], t);

// Dienophile (acrolein) in ENDO orientation: C5=C6 below C1 & C4, -CHO tucked toward -z under C2-C3!
const c5Pos = (t: number): Vec3 => bezier3([-0.68, -1.55, 0.45], [-0.74, -0.96, 0.62], [-0.77, -0.44, 0.94], t);
const c6Pos = (t: number): Vec3 => bezier3([0.68, -1.55, 0.45], [0.74, -0.96, 0.62], [0.77, -0.44, 0.94], t);
const h5aPos = (t: number): Vec3 => bezier3([-1.24, -1.55, 1.38], [-1.30, -1.35, 1.46], [-1.42, -1.24, 1.28], t);
const h5bPos = (t: number): Vec3 => bezier3([-1.22, -1.55, -0.48], [-1.18, -1.58, -0.25], [-0.70, 0.20, 1.82], t);
const h6Pos = (t: number): Vec3 => bezier3([1.24, -1.55, 1.38], [1.32, -1.28, 1.48], [1.44, -0.22, 1.78], t);

// Aldehyde group (-CHO) tucked ENDO underneath C3-C2
const c7Pos = (t: number): Vec3 => bezier3([1.36, -1.55, -0.82], [1.28, -1.38, -0.62], [1.18, -1.68, 0.16], t);
const o8Pos = (t: number): Vec3 => bezier3([0.74, -1.55, -1.86], [0.68, -1.32, -1.68], [0.58, -2.68, -0.14], t);
const h7Pos = (t: number): Vec3 => bezier3([2.45, -1.55, -0.78], [2.36, -1.56, -0.62], [2.22, -1.62, -0.18], t);

export const dielsAlderEndo: ReactionMechanism = {
  id: 'diels-alder-endo',
  index: '03',
  code: '[4+2]',
  shortTitle: 'Diels–Alder',
  vietnameseTitle: 'Cộng đóng vòng Diels–Alder [4+2] và hướng Endo',
  equation: '1,3-butadiene (s-cis) + acrolein → cyclohex-3-ene-1-carbaldehyde',
  category: 'Phản ứng đồng bộ vòng',
  summary:
    'Phản ứng cộng đóng vòng đồng bộ [4πs + 2πs] cho phép nhiệt theo Woodward–Hoffmann: tạo đồng thời 2 liên kết σ mới, với nhóm –CHO ưu tiên hướng vào trong (endo) nhờ tương tác orbital thứ cấp.',
  keyInsight:
    'Ở hướng tiếp cận endo, orbital π* của nhóm hút electron –CHO nằm ngay dưới C2–C3 của diene, tạo tương tác orbital thứ cấp đồng pha giúp hạ năng lượng trạng thái chuyển tiếp (kiểm soát động học).',
  cameraPosition: [6.0, 2.5, 6.9],
  cameraTarget: [0.2, -0.15, -0.1],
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
    // Diene backbone: C1=C2 -> C1-C2, C2-C3 -> C2=C3, C3=C4 -> C3-C4
    { id: 'b_c1c2', from: 'c1', to: 'c2', order: (t) => 2 - smoothstep(0.18, 0.85, t) },
    { id: 'b_c2c3', from: 'c2', to: 'c3', order: (t) => 1 + smoothstep(0.18, 0.85, t) },
    { id: 'b_c3c4', from: 'c3', to: 'c4', order: (t) => 2 - smoothstep(0.18, 0.85, t) },
    // Dienophile backbone: C5=C6 -> C5-C6
    { id: 'b_c5c6', from: 'c5', to: 'c6', order: (t) => 2 - smoothstep(0.18, 0.85, t) },
    { id: 'b_c6c7', from: 'c6', to: 'c7', order: () => 1 },
    { id: 'b_c7o8', from: 'c7', to: 'o8', order: () => 2 },
    { id: 'b_c7h7', from: 'c7', to: 'h7', order: () => 1 },
    // Hydrogens
    { id: 'b_c1h1o', from: 'c1', to: 'h1o', order: () => 1 },
    { id: 'b_c1h1i', from: 'c1', to: 'h1i', order: () => 1 },
    { id: 'b_c2h2', from: 'c2', to: 'h2', order: () => 1 },
    { id: 'b_c3h3', from: 'c3', to: 'h3', order: () => 1 },
    { id: 'b_c4h4o', from: 'c4', to: 'h4o', order: () => 1 },
    { id: 'b_c4h4i', from: 'c4', to: 'h4i', order: () => 1 },
    { id: 'b_c5h5a', from: 'c5', to: 'h5a', order: () => 1 },
    { id: 'b_c5h5b', from: 'c5', to: 'h5b', order: () => 1 },
    { id: 'b_c6h6', from: 'c6', to: 'h6', order: () => 1 },
    // Two newly forming sigma bonds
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
          // C1: top +, bottom -
          { position: p1, direction: [0, 1, 0], size: [0.36, 0.95], phase: 1, opacity: 0.36 * fade },
          { position: p1, direction: [0, -1, 0], size: [0.42, 1.05], phase: -1, opacity: 0.44 * fade },
          // C2: top +, bottom - (smaller)
          { position: p2, direction: [0, -1, 0], size: [0.32, 0.82], phase: -1, opacity: 0.28 * fade },
          // C3: top -, bottom + (secondary interaction partner with C7!)
          { position: p3, direction: [0, -1, 0], size: [0.34, 0.88], phase: 1, opacity: 0.36 * fade },
          // C4: top -, bottom +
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
        'C5 (−) khớp C1 (−), C6 (+) khớp C4 (+), đồng thời thùy π* của C7 (+) hướng lên gặp thùy C3 (+) tạo hiệu ứng ổn định endo.',
      lobes: (t) => {
        const fade = 1 - smoothstep(0.55, 0.9, t);
        const p5 = c5Pos(t);
        const p6 = c6Pos(t);
        const p7 = c7Pos(t);
        return [
          // C5: top -, bottom + (matches C1 bottom -)
          { position: p5, direction: [0, 1, 0], size: [0.42, 1.05], phase: -1, opacity: 0.44 * fade },
          { position: p5, direction: [0, -1, 0], size: [0.32, 0.82], phase: 1, opacity: 0.28 * fade },
          // C6: top +, bottom - (matches C4 bottom +)
          { position: p6, direction: [0, 1, 0], size: [0.42, 1.05], phase: 1, opacity: 0.44 * fade },
          { position: p6, direction: [0, -1, 0], size: [0.32, 0.82], phase: -1, opacity: 0.28 * fade },
          // C7 carbonyl: top + (secondary overlap with C3 bottom +!)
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
      kind: 'distance',
      atomIds: ['c1', 'c5'],
      highlightNote: '3.21 Å → 2.02 Å (TS) → 1.54 Å',
      unit: 'Å'
    },
    {
      id: 'r_da_c4c6',
      label: 'Liên kết σ mới d(C4···C6)',
      kind: 'distance',
      atomIds: ['c4', 'c6'],
      highlightNote: 'Hình thành đồng bộ cùng C1···C5',
      unit: 'Å'
    },
    {
      id: 'r_da_c2c3',
      label: 'Liên kết trung tâm d(C2–C3)',
      kind: 'distance',
      atomIds: ['c2', 'c3'],
      highlightNote: 'Ngắn lại từ 1.46 Å thành nối đôi 1.34 Å',
      unit: 'Å'
    },
    {
      id: 'r_da_endo',
      label: 'Khoảng cách thứ cấp d(C3···C=O)',
      kind: 'distance',
      atomIds: ['c3', 'c7'],
      highlightNote: 'Gần nhau ở hướng endo, tạo tương tác orbital thứ cấp',
      unit: 'Å'
    }
  ],
  stages: [
    {
      t: 0,
      name: 'Tiếp cận song song (s-cis + endo)',
      shortName: 'Tiếp cận endo',
      hybridization: 'Cả 6 carbon đều lai hoá sp²',
      stereochemistry: 'Diene ở cấu dạng s-cis; nhóm –CHO gập vào trong (endo)',
      explanation:
        'Diene bắt buộc xoay về cấu dạng s-cis để hai đầu C1 và C4 đủ gần tạo vòng. Acrolein tiếp cận theo mặt phẳng song song với nhóm –CHO nép dưới khung C2–C3.'
    },
    {
      t: 0.5,
      name: 'Trạng thái chuyển tiếp vòng 6 cạnh ‡',
      shortName: 'TS vòng ‡',
      hybridization: 'Vòng thơm chuyển tiếp 6 electron π (quy tắc Hückel)',
      stereochemistry: 'Đồng bộ suprafacial [4πs + 2πs]',
      explanation:
        '6 electron π tuần hoàn trong trạng thái chuyển tiếp thơm kiểu thuyền. Hai liên kết σ hình thành đồng thời (~2.0 Å), còn tương tác thứ cấp C3···C7 giúp hạ năng lượng hoạt hoá của con đường endo.'
    },
    {
      t: 1,
      name: 'Sản phẩm cộng vòng (Endo adduct)',
      shortName: 'Vòng 6 cạnh',
      hybridization: 'C1, C4, C5, C6 thành sp³; C2=C3 thành nối đôi sp²',
      stereochemistry: 'Bảo toàn tuyệt đối cấu hình cis/trans của cả hai tác chất',
      explanation:
        'Phản ứng tỏa nhiệt mạnh (ΔH ≈ −145 kJ/mol) vì đổi 2 liên kết π kém bền lấy 2 liên kết σ bền vững, hình thành nhân cyclohexene với nhóm thế nằm ở vị trí endo.'
    }
  ],
  energy: {
    curve: reactionEnergyCurve(82, -145, 0.46),
    ea: 82,
    deltaH: -145,
    tsT: 0.46,
    reactantLabel: 's-cis Diene + Acrolein',
    tsLabel: '[TS vòng 6e thơm (endo)]‡',
    productLabel: 'Cyclohexene (endo)'
  },
  reference: {
    domain: 'Hoá Hữu cơ · Phản ứng đồng bộ vòng (Pericyclic)',
    principle: 'Bảo toàn đối xứng orbital Woodward–Hoffmann [4πs + 2πs] & Tương tác thứ cấp Endo',
    bondTheoryNote:
      'Quá trình cộng đồng bộ một giai đoạn tuân theo bảo toàn đối xứng orbital [4πs + 2πs]: trạng thái chuyển tiếp mang tính thơm 6 electron π và giữ nguyên tuyệt đối lập thể cis/trans của tác chất.'
  }
};
