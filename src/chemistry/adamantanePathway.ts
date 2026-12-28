import type { Locale } from '../i18n';
import type { PathwayStepId } from '../lessonState';
import { buildDiamondGraph, extractAdamantaneCage } from './diamond';
import { addVec3, crossVec3, dotVec3, lenVec3, normVec3, scaleVec3, subVec3 } from './math';
import type { Vec3 } from './types';

export interface PathwayAtom {
  id: string;
  element: 'C' | 'H';
  pos: Vec3;
  carbonNum?: number;
  highlighted?: boolean;
}

export type PathwayBondHighlight =
  | 'normal'
  | 'formed'
  | 'order-changed'
  | 'rearranged';

export interface PathwayBond {
  a: number;
  b: number;
  order: 1 | 2;
  highlight: PathwayBondHighlight;
}

export interface PathwayTransitionSpec {
  from: PathwayStepId;
  to: PathwayStepId;
  reagents: Record<Locale, string>;
  conditions: Record<Locale, string>;
  reactionType: Record<Locale, string>;
  note: Record<Locale, string>;
}

export interface PathwayStageSpec {
  id: PathwayStepId;
  title: Record<Locale, string>;
  iupacName: string;
  formula: string;
  carbonCount: number;
  hydrogenCount: number;
  ccEdgeCount: number;
  doubleBondCount: number;
  cycleRank: number;
  atoms: PathwayAtom[];
  bonds: PathwayBond[];
  summary: Record<Locale, string>;
  changeSummary: Record<Locale, string>;
}

const CYCLOPENTADIENE: Vec3[] = [
  [-1.1704, 0, 0],
  [-0.735, 0, -1.2673],
  [0.735, 0, -1.2673],
  [1.1704, 0, 0],
  [0, 0, 0.9541]
];

// Array index = carbon ID minus one (1..10)
const ENDO_DCPD: Vec3[] = [
  [-1.1313, 0, 0],
  [-0.7703, -1.3093, -0.7268],
  [-1.1656, -1.3559, -2.1834],
  [-0.0912, -1.378, -2.9839],
  [1.2047, -1.3502, -2.2093],
  [0.77, -1.3061, -0.7324],
  [1.1313, 0, 0],
  [0.6699, 1.1942, -0.8011],
  [-0.6702, 1.1944, -0.8011],
  [0, 0, 1.0447]
];

const ENDO_THDCPD: Vec3[] = [
  [-1.1369, 0, 0],
  [-0.7701, -1.2679, -0.794],
  [-1.2113, -1.259, -2.2696],
  [0, -0.6991, -3.0383],
  [1.2113, -1.259, -2.2696],
  [0.7701, -1.2679, -0.794],
  [1.1369, 0, 0],
  [0.7701, 1.2678, -0.794],
  [-0.7701, 1.2678, -0.794],
  [0, 0, 1.0385]
];

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function centerPositions(atoms: PathwayAtom[]): PathwayAtom[] {
  if (atoms.length === 0) return atoms;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const a of atoms) {
    sx += a.pos[0];
    sy += a.pos[1];
    sz += a.pos[2];
  }
  const c: Vec3 = [sx / atoms.length, sy / atoms.length, sz / atoms.length];
  return atoms.map((a) => ({ ...a, pos: subVec3(a.pos, c) }));
}

function addIdealizedHydrogens(
  carbonAtoms: PathwayAtom[],
  ccBonds: PathwayBond[],
  prefix: string,
  highlightNewHOnCarbons?: ReadonlySet<number>
): { atoms: PathwayAtom[]; bonds: PathwayBond[]; hydrogenCount: number } {
  const atoms: PathwayAtom[] = [...carbonAtoms];
  const bonds: PathwayBond[] = [...ccBonds];
  const chLen = 1.09;
  let hydrogenCount = 0;

  for (let i = 0; i < carbonAtoms.length; i++) {
    const cPos = carbonAtoms[i].pos;
    const neighbors: Array<{ idx: number; order: 1 | 2 }> = [];
    let bondOrderSum = 0;
    for (const b of ccBonds) {
      if (b.a === i) {
        neighbors.push({ idx: b.b, order: b.order });
        bondOrderSum += b.order;
      } else if (b.b === i) {
        neighbors.push({ idx: b.a, order: b.order });
        bondOrderSum += b.order;
      }
    }
    const needH = Math.max(0, 4 - bondOrderSum);
    const unitDirs = neighbors.map((nb) => normVec3(subVec3(carbonAtoms[nb.idx].pos, cPos)));
    const isHHighlighted = Boolean(highlightNewHOnCarbons?.has(i));

    if (needH === 1) {
      let sum: Vec3 = [0, 0, 0];
      for (const u of unitDirs) sum = addVec3(sum, u);
      const hDir =
        lenVec3(sum) > 1e-4 ? normVec3(scaleVec3(sum, -1)) : ([0, 1, 0] as Vec3);
      const hIdx = atoms.length;
      atoms.push({
        id: `${prefix}_h_${i}_0`,
        element: 'H',
        pos: addVec3(cPos, scaleVec3(hDir, chLen)),
        highlighted: isHHighlighted
      });
      bonds.push({
        a: i,
        b: hIdx,
        order: 1,
        highlight: isHHighlighted ? 'formed' : 'normal'
      });
      hydrogenCount += 1;
    } else if (needH === 2 && unitDirs.length >= 2) {
      const sum = addVec3(unitDirs[0], unitDirs[1]);
      const b = lenVec3(sum) > 1e-4 ? normVec3(scaleVec3(sum, -1)) : ([0, 1, 0] as Vec3);
      const cr = crossVec3(unitDirs[0], unitDirs[1]);
      const n =
        lenVec3(cr) > 1e-4
          ? normVec3(cr)
          : normVec3(crossVec3(b, Math.abs(b[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0]));
      const cB = 1 / Math.sqrt(3);
      const cN = Math.sqrt(2 / 3);
      const hDirs: [Vec3, Vec3] = [
        normVec3(addVec3(scaleVec3(b, cB), scaleVec3(n, cN))),
        normVec3(addVec3(scaleVec3(b, cB), scaleVec3(n, -cN)))
      ];
      hDirs.forEach((hDir, k) => {
        const hIdx = atoms.length;
        atoms.push({
          id: `${prefix}_h_${i}_${k}`,
          element: 'H',
          pos: addVec3(cPos, scaleVec3(hDir, chLen)),
          highlighted: isHHighlighted && k === 0
        });
        bonds.push({
          a: i,
          b: hIdx,
          order: 1,
          highlight: isHHighlighted && k === 0 ? 'formed' : 'normal'
        });
        hydrogenCount += 1;
      });
    }
  }

  return { atoms: centerPositions(atoms), bonds, hydrogenCount };
}

export function computeCycleRank(vertexCount: number, edges: Array<[number, number]>): number {
  const parent = Array.from({ length: vertexCount }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (const [a, b] of edges) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }
  const roots = new Set<number>();
  for (let i = 0; i < vertexCount; i++) roots.add(find(i));
  return edges.length - vertexCount + roots.size;
}

/**
 * Verifies endo stereochemistry of B or C:
 * n = (p7 - p1) x ((p2 + p6)/2 - p1). C3 and C5 must lie on the same side as C8 and C9,
 * and on the opposite side from the methylene bridge C10.
 */
export function verifyEndoOrientation(carbonPositions: Vec3[]): boolean {
  const p1 = carbonPositions[0];
  const p2 = carbonPositions[1];
  const p3 = carbonPositions[2];
  const p5 = carbonPositions[4];
  const p6 = carbonPositions[5];
  const p7 = carbonPositions[6];
  const p8 = carbonPositions[7];
  const p9 = carbonPositions[8];
  const p10 = carbonPositions[9];

  const mid26: Vec3 = [(p2[0] + p6[0]) * 0.5, (p2[1] + p6[1]) * 0.5, (p2[2] + p6[2]) * 0.5];
  const n = crossVec3(subVec3(p7, p1), subVec3(mid26, p1));
  const side = (p: Vec3) => dotVec3(subVec3(p, p1), n);

  const s3 = side(p3);
  const s5 = side(p5);
  const s8 = side(p8);
  const s9 = side(p9);
  const s10 = side(p10);

  const sameSign = (a: number, b: number) => a * b > 0;
  return (
    sameSign(s3, s8) &&
    sameSign(s5, s8) &&
    sameSign(s9, s8) &&
    s10 * s8 < 0
  );
}

function buildStageA(): PathwayStageSpec {
  // Two non-overlapping independent rings separated by ±3.45 Å along x (min intermolecular H···H > 2.4 Å)
  const carbons: PathwayAtom[] = new Array(10);
  const dieneOrder = [0, 8, 7, 6, 9]; // C1, C9, C8, C7, C10
  const dienophileOrder = [5, 1, 2, 3, 4]; // C6, C2, C3, C4, C5
  const ringOffset = 3.45;

  dieneOrder.forEach((cIdx, k) => {
    const p = CYCLOPENTADIENE[k];
    carbons[cIdx] = {
      id: `a_c${cIdx + 1}`,
      element: 'C',
      pos: [p[0] - ringOffset, p[1], p[2]],
      carbonNum: cIdx + 1,
      highlighted: cIdx === 0 || cIdx === 6
    };
  });
  dienophileOrder.forEach((cIdx, k) => {
    const p = CYCLOPENTADIENE[k];
    carbons[cIdx] = {
      id: `a_c${cIdx + 1}`,
      element: 'C',
      pos: [p[0] + ringOffset, p[1], p[2]],
      carbonNum: cIdx + 1,
      highlighted: cIdx === 1 || cIdx === 5
    };
  });

  const ccBonds: PathwayBond[] = [
    // Diene 1=9-8=7-10-1
    { a: 0, b: 8, order: 2, highlight: 'order-changed' },
    { a: 8, b: 7, order: 1, highlight: 'order-changed' },
    { a: 7, b: 6, order: 2, highlight: 'order-changed' },
    { a: 6, b: 9, order: 1, highlight: 'normal' },
    { a: 9, b: 0, order: 1, highlight: 'normal' },
    // Dienophile 6=2-3=4-5-6
    { a: 5, b: 1, order: 2, highlight: 'order-changed' },
    { a: 1, b: 2, order: 1, highlight: 'normal' },
    { a: 2, b: 3, order: 2, highlight: 'normal' },
    { a: 3, b: 4, order: 1, highlight: 'normal' },
    { a: 4, b: 5, order: 1, highlight: 'normal' }
  ];

  const built = addIdealizedHydrogens(carbons, ccBonds, 'a');
  const ccEdges = ccBonds.map((b) => [b.a, b.b] as [number, number]);

  return {
    id: 'A',
    title: {
      vi: 'Giai đoạn A: 2 × Cyclopenta-1,3-diene',
      en: 'Stage A: 2 × Cyclopenta-1,3-diene'
    },
    iupacName: '2 × cyclopenta-1,3-diene',
    formula: '2 C₅H₆',
    carbonCount: 10,
    hydrogenCount: built.hydrogenCount,
    ccEdgeCount: ccBonds.length,
    doubleBondCount: ccBonds.filter((b) => b.order === 2).length,
    cycleRank: computeCycleRank(10, ccEdges),
    atoms: built.atoms,
    bonds: built.bonds,
    summary: {
      vi: 'Hai phân tử cyclopenta-1,3-diene độc lập (2 vòng phẳng 5 cạnh, 4 nối đôi liên hợp). Một vòng đóng vai trò diene (C1=C9–C8=C7) và vòng kia đóng vai trò dienophile (C2=C6).',
      en: 'Two independent planar cyclopenta-1,3-diene rings (4 conjugated double bonds total): one acts as the 4π diene (C1=C9–C8=C7) and the other as the 2π dienophile (C2=C6).'
    },
    changeSummary: {
      vi: 'Các nối đôi tô màu chuẩn bị tham gia phản ứng Diels–Alder [4+2] tự phát tạo 2 liên kết σ mới C1–C2 và C6–C7.',
      en: 'Highlighted double bonds participate in spontaneous [4+2] Diels–Alder dimerization to form two new σ bonds (C1–C2 and C6–C7).'
    }
  };
}

function buildStageB(): PathwayStageSpec {
  const carbons: PathwayAtom[] = ENDO_DCPD.map((pos, idx) => ({
    id: `b_c${idx + 1}`,
    element: 'C',
    pos,
    carbonNum: idx + 1,
    highlighted: idx === 0 || idx === 1 || idx === 5 || idx === 6
  }));

  const formedSet = new Set([pairKey(0, 1), pairKey(5, 6)]);
  const orderChangedSet = new Set([pairKey(0, 8), pairKey(6, 7), pairKey(1, 5), pairKey(7, 8)]);

  const rawPairs: Array<[number, number, 1 | 2]> = [
    [0, 1, 1],
    [1, 2, 1],
    [2, 3, 2],
    [3, 4, 1],
    [4, 5, 1],
    [5, 6, 1],
    [6, 7, 1],
    [7, 8, 2],
    [8, 0, 1],
    [0, 9, 1],
    [9, 6, 1],
    [1, 5, 1]
  ];

  const ccBonds: PathwayBond[] = rawPairs.map(([a, b, order]) => {
    const key = pairKey(a, b);
    const highlight: PathwayBondHighlight = formedSet.has(key)
      ? 'formed'
      : orderChangedSet.has(key)
        ? 'order-changed'
        : 'normal';
    return { a, b, order, highlight };
  });

  const built = addIdealizedHydrogens(carbons, ccBonds, 'b');
  const ccEdges = ccBonds.map((b) => [b.a, b.b] as [number, number]);

  return {
    id: 'B',
    title: {
      vi: 'Giai đoạn B: endo-Dicyclopentadiene',
      en: 'Stage B: endo-Dicyclopentadiene'
    },
    iupacName: 'endo-tricyclo[5.2.1.0²,⁶]deca-3,8-diene',
    formula: 'C₁₀H₁₂',
    carbonCount: 10,
    hydrogenCount: built.hydrogenCount,
    ccEdgeCount: ccBonds.length,
    doubleBondCount: ccBonds.filter((b) => b.order === 2).length,
    cycleRank: computeCycleRank(10, ccEdges),
    atoms: built.atoms,
    bonds: built.bonds,
    summary: {
      vi: 'Sản phẩm nhị hợp Diels–Alder ưu tiên cấu hình endo (vòng cyclopentene gập xuống dưới khung norbornene, cùng phía cầu C8=C9 và đối diện cầu CH₂ C10).',
      en: 'Endo-selective Diels–Alder dimer: the fused cyclopentene ring tucks beneath the norbornene cage on the same side as C8=C9 and opposite the C10 methylene bridge.'
    },
    changeSummary: {
      vi: 'Màu xanh ngọc: 2 liên kết σ mới (C1–C2, C6–C7). Màu cam: dịch chuyển nối đôi C8=C9; nối đôi C3=C4 còn nguyên vẹn (số vòng độc lập tăng từ 2 → 3).',
      en: 'Teal: newly formed σ bonds (C1–C2, C6–C7). Amber: shifted C8=C9 π bond; C3=C4 survives unchanged (independent cycles increase from 2 → 3).'
    }
  };
}

function buildStageC(): PathwayStageSpec {
  const carbons: PathwayAtom[] = ENDO_THDCPD.map((pos, idx) => ({
    id: `c_c${idx + 1}`,
    element: 'C',
    pos,
    carbonNum: idx + 1,
    highlighted: idx === 2 || idx === 3 || idx === 7 || idx === 8
  }));

  const reducedSet = new Set([pairKey(2, 3), pairKey(7, 8)]);
  const rawPairs: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 8],
    [8, 0],
    [0, 9],
    [9, 6],
    [1, 5]
  ];

  const ccBonds: PathwayBond[] = rawPairs.map(([a, b]) => ({
    a,
    b,
    order: 1,
    highlight: reducedSet.has(pairKey(a, b)) ? 'order-changed' : 'normal'
  }));

  const newHCarbons = new Set<number>([2, 3, 7, 8]);
  const built = addIdealizedHydrogens(carbons, ccBonds, 'c', newHCarbons);
  const ccEdges = ccBonds.map((b) => [b.a, b.b] as [number, number]);

  return {
    id: 'C',
    title: {
      vi: 'Giai đoạn C: endo-Tetrahydrodicyclopentadiene',
      en: 'Stage C: endo-Tetrahydrodicyclopentadiene'
    },
    iupacName: 'endo-tricyclo[5.2.1.0²,⁶]decane',
    formula: 'C₁₀H₁₆',
    carbonCount: 10,
    hydrogenCount: built.hydrogenCount,
    ccEdgeCount: ccBonds.length,
    doubleBondCount: 0,
    cycleRank: computeCycleRank(10, ccEdges),
    atoms: built.atoms,
    bonds: built.bonds,
    summary: {
      vi: 'Khung ba vòng đã bão hòa hoàn toàn (C₁₀H₁₆, đồng phân cấu tạo của adamantan) nhưng vẫn còn sức căng góc và xoắn đáng kể trong cấu hình endo.',
      en: 'Fully saturated tricyclic C₁₀H₁₆ isomer of adamantane, still retaining substantial ring and torsional strain in its endo tricyclic skeleton.'
    },
    changeSummary: {
      vi: 'Hai nối đôi C3=C4 và C8=C9 bị hydro hoá hoàn toàn (+4 H trên C3, C4, C8, C9); khung liên kết C–C vẫn giữ nguyên 12 cạnh như B.',
      en: 'Both C3=C4 and C8=C9 double bonds are hydrogenated (+4 H across C3, C4, C8, C9) while preserving the exact 12-edge C–C connectivity of B.'
    }
  };
}

function buildStageD(): PathwayStageSpec {
  const graph = buildDiamondGraph();
  const cage = extractAdamantaneCage(graph);
  const scale = (4 * 1.54) / Math.sqrt(3);

  const indexMap = new Map<number, number>();
  const carbons: PathwayAtom[] = cage.carbonIndices.map((siteIdx, i) => {
    indexMap.set(siteIdx, i);
    const frac = graph.sites[siteIdx].frac;
    return {
      id: `ad_c${i + 1}`,
      element: 'C',
      pos: [(frac[0] - 0.5) * scale, (frac[1] - 0.5) * scale, (frac[2] - 0.5) * scale],
      highlighted: true
    };
  });

  const ccBonds: PathwayBond[] = cage.bonds.map(([i, j]) => ({
    a: indexMap.get(i)!,
    b: indexMap.get(j)!,
    order: 1,
    highlight: 'rearranged'
  }));

  const built = addIdealizedHydrogens(carbons, ccBonds, 'ad');
  const ccEdges = ccBonds.map((b) => [b.a, b.b] as [number, number]);

  return {
    id: 'D',
    title: {
      vi: 'Giai đoạn D: Adamantane (Lồng không sức căng)',
      en: 'Stage D: Adamantane (Strain-Free Cage)'
    },
    iupacName: 'tricyclo[3.3.1.1³,⁷]decane',
    formula: 'C₁₀H₁₆',
    carbonCount: 10,
    hydrogenCount: built.hydrogenCount,
    ccEdgeCount: ccBonds.length,
    doubleBondCount: 0,
    cycleRank: computeCycleRank(10, ccEdges),
    atoms: built.atoms,
    bonds: built.bonds,
    summary: {
      vi: 'Chuyển vị xúc tác acid Lewis (AlCl₃) đưa khung C₁₀H₁₆ căng của C về lồng adamantan đối xứng T_d gồm 4 vòng 6 cạnh dạng ghế hoàn hảo (góc 109.5°, độ dài C–C 1.54 Å), trùng khớp với khung C₁₀ trong mạng kim cương.',
      en: 'Lewis-acid catalyzed carbocation rearrangement (AlCl₃) collapses strained C into the Td-symmetric adamantane cage of four chair cyclohexane rings (109.5° angles, 1.54 Å bonds), matching the diamond lattice cage.'
    },
    changeSummary: {
      vi: 'Toàn bộ khung 10 C được đánh số mới (tô đỏ cam) vì chuyển vị carbocation nhiều bước không tương ứng 1-1 đơn giản theo một quỹ đạo nguyên tử duy nhất.',
      en: 'The entire ten-carbon cage receives fresh atom IDs (highlighted vermilion) because the multistep AlCl₃ carbocation rearrangement has no single continuous atom-mapping trajectory.'
    }
  };
}

export const ADAMANTANE_STAGES: readonly PathwayStageSpec[] = [
  buildStageA(),
  buildStageB(),
  buildStageC(),
  buildStageD()
];

export const ADAMANTANE_TRANSITIONS: readonly PathwayTransitionSpec[] = [
  {
    from: 'A',
    to: 'B',
    reagents: {
      vi: 'Neat (không dung môi)',
      en: 'Neat (solvent-free)'
    },
    conditions: {
      vi: 'Nhiệt độ phòng, tự phát (chọn lọc endo)',
      en: 'Room temperature, spontaneous (predominantly endo)'
    },
    reactionType: {
      vi: 'Nhị hợp Diels–Alder [4+2]',
      en: '[4+2] Diels–Alder dimerization'
    },
    note: {
      vi: 'Hai phân tử C₅H₆ tự kết hợp tạo khung ba vòng endo-dicyclopentadiene.',
      en: 'Two C₅H₆ rings spontaneously dimerize to endo-dicyclopentadiene.'
    }
  },
  {
    from: 'B',
    to: 'C',
    reagents: {
      vi: '2 H₂, Pd/C',
      en: '2 H₂, Pd/C'
    },
    conditions: {
      vi: 'n-hexane, 90 °C, 0.5 MPa H₂, 4 giờ',
      en: 'n-hexane, 90 °C, 0.5 MPa H₂, 4 h'
    },
    reactionType: {
      vi: 'Hydro hoá xúc tác hoàn toàn',
      en: 'Catalytic hydrogenation'
    },
    note: {
      vi: 'Khử cả hai nối đôi C3=C4 và C8=C9, giữ nguyên cấu hình endo.',
      en: 'Reduces both C3=C4 and C8=C9 double bonds while retaining endo stereochemistry.'
    }
  },
  {
    from: 'C',
    to: 'D',
    reagents: {
      vi: 'AlCl₃ (10% khối lượng)',
      en: 'AlCl₃ (10 wt%)'
    },
    conditions: {
      vi: 'Đun hồi lưu qua đêm (Schleyer, 1957)',
      en: 'Reflux overnight (Schleyer, 1957)'
    },
    reactionType: {
      vi: 'Chuyển vị khung nhiệt động lực học',
      en: 'Thermodynamic skeletal rearrangement'
    },
    note: {
      vi: 'Hỗn hợp cân bằng gồm cả exo-THDCPD; quy trình Schleyer 1957 phân lập được ~12–13% adamantan tinh khiết (không phải hiệu suất định lượng).',
      en: 'Produces a mixture including exo-tetrahydrodicyclopentadiene; Schleyer’s 1957 procedure isolated ~12–13% pure adamantane (not quantitative).'
    }
  }
];

export function getPathwayStage(step: PathwayStepId): PathwayStageSpec {
  return ADAMANTANE_STAGES.find((s) => s.id === step) ?? ADAMANTANE_STAGES[0];
}
