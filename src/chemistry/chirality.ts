import type { Locale } from '../i18n';
import type { ChiralityConfig, ChiralitySampleId, MesoPose } from '../lessonState';
import {
  addVec3,
  cipHandedness,
  crossVec3,
  dotVec3,
  lenVec3,
  normVec3,
  scaleVec3,
  subVec3,
  tetrahedralTriad
} from './math';
import { buildSn2Mechanism } from './reactions/sn2Composer';
import type { Vec3 } from './types';

export interface ChiralAtom {
  id: string;
  element: string;
  pos: Vec3;
  label?: string;
}

export interface ChiralBond {
  a: number;
  b: number;
  order: 1 | 1.5 | 2 | 3;
}

export interface CipCenterSpec {
  centerIndex: number;
  /** Strictly decreasing CIP priority atom indices: [p1, p2, p3, p4] */
  priorityIndices: [number, number, number, number];
  priorityLabels: [string, string, string, string];
  handedness: 'R' | 'S';
  signedDet: number;
}

export interface ChiralMoleculeFixture {
  id: ChiralitySampleId;
  formula: string;
  title: Record<Locale, string>;
  badge: Record<Locale, string>;
  classification: 'achiral' | 'chiral' | 'meso';
  isSuperimposableExpected: boolean;
  config?: ChiralityConfig;
  pose?: MesoPose;
  atoms: ChiralAtom[];
  bonds: ChiralBond[];
  cipCenters: CipCenterSpec[];
  summary: Record<Locale, string>;
  olympiadNote: Record<Locale, string>;
  symmetryNote: Record<Locale, string>;
}

export type Mat3 = [
  [number, number, number],
  [number, number, number],
  [number, number, number]
];

export interface MirrorSuperpositionResult {
  rmsd: number;
  superimposable: boolean;
  /** Proper 3x3 rotation matrix R (det R = +1) mapping centered mirrored Q onto centered P: p_i ≈ R * q_{perm[i]} */
  rotation: Mat3;
  /** Unit quaternion [w, x, y, z] corresponding to `rotation` */
  quaternion: [number, number, number, number];
  det: number;
  orthogonalityError: number;
  /** permutation[i] is the index in the mirror molecule corresponding to original atom i */
  permutation: number[];
  correspondenceCount: number;
  originalCentroid: Vec3;
  mirrorCentroid: Vec3;
  /** Mirror coordinates after optimal proper rotation and centering onto originalCentroid */
  alignedMirrorPositions: Vec3[];
}

export const SUPERPOSITION_RMSD_THRESHOLD = 0.05;

export function computeCentroid(points: Vec3[]): Vec3 {
  if (points.length === 0) return [0, 0, 0];
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = points.length;
  return [x / n, y / n, z / n];
}

/**
 * Exact mirror reflection across plane through `origin` with unit normal `normal`:
 * q_i = p_i - 2 n [n · (p_i - origin)].
 */
export function reflectPositions(
  positions: Vec3[],
  normal: Vec3 = [1, 0, 0],
  origin?: Vec3
): Vec3[] {
  const n = normVec3(normal);
  const c = origin ?? computeCentroid(positions);
  return positions.map((p) => {
    const d = dotVec3(subVec3(p, c), n);
    return subVec3(p, scaleVec3(n, 2 * d));
  });
}

export function mat3Det(m: Mat3): number {
  return (
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  );
}

export function mat3OrthogonalityError(m: Mat3): number {
  let maxErr = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        sum += m[k][i] * m[k][j];
      }
      const target = i === j ? 1 : 0;
      maxErr = Math.max(maxErr, Math.abs(sum - target));
    }
  }
  return maxErr;
}

export function applyMat3(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]
  ];
}

function quatToMat3(q: [number, number, number, number]): Mat3 {
  const [w, x, y, z] = q;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  return [
    [1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy)],
    [2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx)],
    [2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy)]
  ];
}

/**
 * Exact 4x4 symmetric eigensolver (cyclic Jacobi) returning the eigenvector
 * corresponding to the largest eigenvalue.
 */
function largestEigenvector4x4(aIn: number[][]): [number, number, number, number] {
  const a = aIn.map((row) => row.slice());
  const v = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1]
  ];

  for (let sweep = 0; sweep < 32; sweep++) {
    let maxOff = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const val = Math.abs(a[i][j]);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-14) break;

    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t =
      tau >= 0
        ? 1 / (tau + Math.sqrt(1 + tau * tau))
        : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    a[p][p] = app - t * apq;
    a[q][q] = aqq + t * apq;
    a[p][q] = 0;
    a[q][p] = 0;

    for (let k = 0; k < 4; k++) {
      if (k !== p && k !== q) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[p][k] = a[k][p];
        a[k][q] = s * akp + c * akq;
        a[q][k] = a[k][q];
      }
      const vkp = v[k][p];
      const vkq = v[k][q];
      v[k][p] = c * vkp - s * vkq;
      v[k][q] = s * vkp + c * vkq;
    }
  }

  let bestCol = 0;
  let bestVal = a[0][0];
  for (let i = 1; i < 4; i++) {
    if (a[i][i] > bestVal) {
      bestVal = a[i][i];
      bestCol = i;
    }
  }
  const vec: [number, number, number, number] = [
    v[0][bestCol],
    v[1][bestCol],
    v[2][bestCol],
    v[3][bestCol]
  ];
  const norm = Math.hypot(vec[0], vec[1], vec[2], vec[3]) || 1;
  const sign = vec[0] < 0 ? -1 : 1;
  return [
    (sign * vec[0]) / norm,
    (sign * vec[1]) / norm,
    (sign * vec[2]) / norm,
    (sign * vec[3]) / norm
  ];
}

/**
 * Horn (1987) closed-form proper-rotation solver (guaranteed det R = +1, SO(3)).
 * Finds unit quaternion q and rotation matrix R minimizing sum_i ||R * q_i - p_i||^2
 * for centered point clouds `sourceQ` and `targetP`.
 */
export function fitProperRotation(
  sourceQ: Vec3[],
  targetP: Vec3[]
): { rotation: Mat3; quaternion: [number, number, number, number]; rmsd: number } {
  let sxx = 0;
  let sxy = 0;
  let sxz = 0;
  let syx = 0;
  let syy = 0;
  let syz = 0;
  let szx = 0;
  let szy = 0;
  let szz = 0;

  const n = targetP.length;
  for (let i = 0; i < n; i++) {
    const q = sourceQ[i];
    const p = targetP[i];
    sxx += q[0] * p[0];
    sxy += q[0] * p[1];
    sxz += q[0] * p[2];
    syx += q[1] * p[0];
    syy += q[1] * p[1];
    syz += q[1] * p[2];
    szx += q[2] * p[0];
    szy += q[2] * p[1];
    szz += q[2] * p[2];
  }

  // Davenport / Horn 4x4 symmetric matrix N
  const N = [
    [sxx + syy + szz, syz - szy, szx - sxz, sxy - syx],
    [syz - szy, sxx - syy - szz, sxy + syx, szx + sxz],
    [szx - sxz, sxy + syx, -sxx + syy - szz, syz + szy],
    [sxy - syx, szx + sxz, syz + szy, -sxx - syy + szz]
  ];

  const quaternion = largestEigenvector4x4(N);
  const rotation = quatToMat3(quaternion);

  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const rot = applyMat3(rotation, sourceQ[i]);
    const dx = rot[0] - targetP[i][0];
    const dy = rot[1] - targetP[i][1];
    const dz = rot[2] - targetP[i][2];
    sumSq += dx * dx + dy * dy + dz * dz;
  }

  return {
    rotation,
    quaternion,
    rmsd: n > 0 ? Math.sqrt(sumSq / n) : 0
  };
}

/**
 * Enumerates all graph automorphisms (element + degree + normalized bond-order preserving
 * bijections) on a molecular graph. Used to test mirror superposition without assuming
 * atom ID or input order correspondence.
 */
export function enumerateGraphAutomorphisms(
  atoms: ChiralAtom[],
  bonds: ChiralBond[]
): number[][] {
  const n = atoms.length;
  const adj: Array<Map<number, number>> = Array.from({ length: n }, () => new Map());
  for (const b of bonds) {
    adj[b.a].set(b.b, b.order);
    adj[b.b].set(b.a, b.order);
  }

  // 2-round Weisfeiler-Lehman style invariant signature for fast partition pruning
  let labels = atoms.map((a, idx) => {
    const deg = adj[idx].size;
    const nbrSig = Array.from(adj[idx].entries())
      .map(([j, ord]) => `${atoms[j].element}:${ord}`)
      .sort()
      .join(',');
    return `${a.element}|${deg}|${nbrSig}`;
  });
  for (let round = 0; round < 2; round++) {
    labels = labels.map((lbl, idx) => {
      const nbrs = Array.from(adj[idx].entries())
        .map(([j, ord]) => `${ord}->(${labels[j]})`)
        .sort()
        .join(';');
      return `${lbl}#${nbrs}`;
    });
  }

  const candidatesByNode: number[][] = Array.from({ length: n }, (_, i) => {
    const out: number[] = [];
    for (let j = 0; j < n; j++) {
      if (labels[i] === labels[j]) out.push(j);
    }
    return out;
  });

  // Order backtracking nodes: most constrained (fewest candidates) & highest degree first
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const diff = candidatesByNode[a].length - candidatesByNode[b].length;
    if (diff !== 0) return diff;
    return adj[b].size - adj[a].size;
  });

  const mapping = new Array<number>(n).fill(-1);
  const used = new Uint8Array(n);
  const results: number[][] = [];

  const backtrack = (depth: number) => {
    if (depth === n) {
      results.push(mapping.slice());
      return;
    }
    const u = order[depth];
    const uAdj = adj[u];
    const cands = candidatesByNode[u];

    for (let ci = 0; ci < cands.length; ci++) {
      const v = cands[ci];
      if (used[v]) continue;

      let ok = true;
      for (const [uNbr, bondOrd] of uAdj.entries()) {
        const mappedNbr = mapping[uNbr];
        if (mappedNbr !== -1) {
          if (adj[v].get(mappedNbr) !== bondOrd) {
            ok = false;
            break;
          }
        }
      }
      if (!ok) continue;

      mapping[u] = v;
      used[v] = 1;
      backtrack(depth + 1);
      mapping[u] = -1;
      used[v] = 0;
    }
  };

  backtrack(0);
  return results;
}

/**
 * Evaluates whether a molecule is superimposable onto its mirror image using ONLY proper
 * rigid rotations (det R = +1) across every valid graph correspondence.
 */
export function evaluateMirrorSuperposition(
  atoms: ChiralAtom[],
  bonds: ChiralBond[],
  mirrorNormal: Vec3 = [1, 0, 0]
): MirrorSuperpositionResult {
  const origPos = atoms.map((a) => a.pos);
  const originalCentroid = computeCentroid(origPos);
  const mirrorPos = reflectPositions(origPos, mirrorNormal, originalCentroid);
  const mirrorCentroid = computeCentroid(mirrorPos);

  const centeredP = origPos.map((p) => subVec3(p, originalCentroid));
  const centeredQ = mirrorPos.map((q) => subVec3(q, mirrorCentroid));

  const perms = enumerateGraphAutomorphisms(atoms, bonds);
  let bestRmsd = Infinity;
  let bestPerm = perms[0] ?? atoms.map((_, i) => i);
  let bestFit = fitProperRotation(centeredQ, centeredP);

  const permutedQ: Vec3[] = new Array(atoms.length);
  for (let pi = 0; pi < perms.length; pi++) {
    const perm = perms[pi];
    for (let i = 0; i < perm.length; i++) {
      permutedQ[i] = centeredQ[perm[i]];
    }
    const fit = fitProperRotation(permutedQ, centeredP);
    if (fit.rmsd < bestRmsd) {
      bestRmsd = fit.rmsd;
      bestPerm = perm;
      bestFit = fit;
    }
  }

  const alignedMirrorPositions = centeredQ.map((q) =>
    addVec3(applyMat3(bestFit.rotation, q), originalCentroid)
  );

  return {
    rmsd: bestFit.rmsd,
    superimposable: bestFit.rmsd <= SUPERPOSITION_RMSD_THRESHOLD,
    rotation: bestFit.rotation,
    quaternion: bestFit.quaternion,
    det: mat3Det(bestFit.rotation),
    orthogonalityError: mat3OrthogonalityError(bestFit.rotation),
    permutation: bestPerm,
    correspondenceCount: perms.length,
    originalCentroid,
    mirrorCentroid,
    alignedMirrorPositions
  };
}

/**
 * Signed CIP determinant matching math.ts cipHandedness:
 * chi = (p1 - p4) · [(p2 - p4) × (p3 - p4)]. chi < 0 => R, chi > 0 => S.
 */
export function cipSignedDeterminant(
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  p4: Vec3
): number {
  const a = subVec3(p1, p4);
  const b = subVec3(p2, p4);
  const c = subVec3(p3, p4);
  return dotVec3(a, crossVec3(b, c));
}

export function computeGuidedCipCamera(
  atoms: ChiralAtom[],
  cip: CipCenterSpec,
  distance = 7.4
): { position: Vec3; target: Vec3; up: Vec3 } {
  const center = atoms[cip.centerIndex].pos;
  const p1 = atoms[cip.priorityIndices[0]].pos;
  const p4 = atoms[cip.priorityIndices[3]].pos;
  const away = normVec3(subVec3(p4, center));
  const position = addVec3(center, scaleVec3(away, -distance));

  // Project priority 1 onto the plane perpendicular to `away` so priority 1 sits cleanly at top
  const v1 = subVec3(p1, center);
  const proj = subVec3(v1, scaleVec3(away, dotVec3(v1, away)));
  const up: Vec3 =
    lenVec3(proj) > 1e-4
      ? normVec3(proj)
      : Math.abs(away[1]) < 0.85
        ? [0, 1, 0]
        : [1, 0, 0];
  return { position, target: center, up };
}

function buildPhenylRing(
  ipsoPos: Vec3,
  axisTowardRing: Vec3,
  planeNormal: Vec3,
  prefix: string
): { atoms: ChiralAtom[]; bonds: ChiralBond[]; ipsoIndex: number } {
  const u = normVec3(axisTowardRing);
  const n = normVec3(planeNormal);
  const v = normVec3(crossVec3(n, u));
  const cc = 1.395;
  const ch = 1.085;
  const ringCenter = addVec3(ipsoPos, scaleVec3(u, cc));

  const atoms: ChiralAtom[] = [];
  const bonds: ChiralBond[] = [];

  // 6 ring carbons starting at ipso (angle 180 deg from u around ringCenter)
  for (let k = 0; k < 6; k++) {
    const ang = Math.PI + (k * Math.PI) / 3;
    const radial = addVec3(scaleVec3(u, Math.cos(ang)), scaleVec3(v, Math.sin(ang)));
    const pos = addVec3(ringCenter, scaleVec3(radial, cc));
    atoms.push({
      id: `${prefix}_c${k + 1}`,
      element: 'C',
      pos,
      label: k === 0 ? 'Ph' : undefined
    });
  }
  for (let k = 0; k < 6; k++) {
    bonds.push({ a: k, b: (k + 1) % 6, order: 1.5 });
  }
  // 5 aromatic hydrogens on C2..C6
  for (let k = 1; k < 6; k++) {
    const ang = Math.PI + (k * Math.PI) / 3;
    const radial = addVec3(scaleVec3(u, Math.cos(ang)), scaleVec3(v, Math.sin(ang)));
    const pos = addVec3(atoms[k].pos, scaleVec3(radial, ch));
    const hIdx = atoms.length;
    atoms.push({ id: `${prefix}_h${k + 1}`, element: 'H', pos });
    bonds.push({ a: k, b: hIdx, order: 1 });
  }

  return { atoms, bonds, ipsoIndex: 0 };
}

function buildTertButylbenzene(): ChiralMoleculeFixture {
  // Exact sigma_xy mirror plane (z -> -z) across all 24 atoms
  const cQuat: Vec3 = [1.05, 0, 0];
  const ipsoPos: Vec3 = [-0.48, 0, 0]; // C_quat - C_ipso = 1.53 Å
  const phenyl = buildPhenylRing(ipsoPos, [-1, 0, 0], [0, 0, 1], 'ph');

  const atoms: ChiralAtom[] = [...phenyl.atoms];
  const bonds: ChiralBond[] = [...phenyl.bonds];

  const cQuatIdx = atoms.length;
  atoms.push({ id: 'c_quat', element: 'C', pos: cQuat, label: 'C' });
  bonds.push({ a: phenyl.ipsoIndex, b: cQuatIdx, order: 1 });

  // Exact tetrahedral 3 methyl carbons around cQuat bonded to ipsoPos:
  // m0 lies in z = 0 plane; m1 and m2 are exact mirror reflections across z = 0
  const cc = 1.535;
  const tilt = ((180 - 109.47122) * Math.PI) / 180;
  const dx = cc * Math.cos(tilt);
  const dr = cc * Math.sin(tilt);

  const m0Pos: Vec3 = [cQuat[0] + dx, dr, 0];
  const m1Pos: Vec3 = [cQuat[0] + dx, -0.5 * dr, (Math.sqrt(3) / 2) * dr];
  const m2Pos: Vec3 = [cQuat[0] + dx, -0.5 * dr, -(Math.sqrt(3) / 2) * dr];

  const m0Idx = atoms.length;
  atoms.push({ id: 'c_me0', element: 'C', pos: m0Pos, label: 'CH₃' });
  bonds.push({ a: cQuatIdx, b: m0Idx, order: 1 });

  // m0 hydrogens symmetric across z = 0: one in z = 0 plane (away from phenyl), two at ±z
  const axis0 = normVec3(subVec3(m0Pos, cQuat));
  const inPlanePerp0 = normVec3([-axis0[1], axis0[0], 0]);
  const ch = 1.09;
  const hCos = Math.cos(tilt);
  const hSin = Math.sin(tilt);
  for (let k = 0; k < 3; k++) {
    const phi = (k * 2 * Math.PI) / 3;
    const dir = addVec3(
      scaleVec3(axis0, hCos),
      addVec3(
        scaleVec3(inPlanePerp0, hSin * Math.cos(phi)),
        [0, 0, hSin * Math.sin(phi)]
      )
    );
    const hIdx = atoms.length;
    atoms.push({ id: `h_me0_${k}`, element: 'H', pos: addVec3(m0Pos, scaleVec3(dir, ch)) });
    bonds.push({ a: m0Idx, b: hIdx, order: 1 });
  }

  // m1 and its 3 tetrahedral H's; m2 and its 3 H's generated as exact z -> -z reflection of m1
  const m1Idx = atoms.length;
  atoms.push({ id: 'c_me1', element: 'C', pos: m1Pos, label: 'CH₃' });
  bonds.push({ a: cQuatIdx, b: m1Idx, order: 1 });
  const m1Hs = tetrahedralTriad(cQuat, m1Pos, 30, ch, [1, 0, 0]);
  for (let k = 0; k < 3; k++) {
    const hIdx = atoms.length;
    atoms.push({ id: `h_me1_${k}`, element: 'H', pos: m1Hs[k] });
    bonds.push({ a: m1Idx, b: hIdx, order: 1 });
  }

  const m2Idx = atoms.length;
  atoms.push({ id: 'c_me2', element: 'C', pos: m2Pos, label: 'CH₃' });
  bonds.push({ a: cQuatIdx, b: m2Idx, order: 1 });
  for (let k = 0; k < 3; k++) {
    const hIdx = atoms.length;
    const src = m1Hs[k];
    atoms.push({ id: `h_me2_${k}`, element: 'H', pos: [src[0], src[1], -src[2]] });
    bonds.push({ a: m2Idx, b: hIdx, order: 1 });
  }

  // Center at origin
  const cent = computeCentroid(atoms.map((a) => a.pos));
  for (const a of atoms) a.pos = subVec3(a.pos, cent);

  return {
    id: 'tert-butylbenzene',
    formula: 'C₁₀H₁₄',
    title: {
      vi: 'Chất E: tert-Butylbenzene (Không quang hoạt)',
      en: 'Compound E: tert-Butylbenzene (Achiral)'
    },
    badge: { vi: 'Đề HSGQG 2016 (Chất E)', en: '2016 Olympiad (E)' },
    classification: 'achiral',
    isSuperimposableExpected: true,
    atoms,
    bonds,
    cipCenters: [],
    summary: {
      vi: 'Nguyên tử C bậc 4 gắn ba nhóm –CH₃ giống hệt nhau nên không có tâm bất đối. Mặt phẳng đối xứng σ đi qua vòng benzene và một nhóm methyl khiến ảnh gương chồng khít hoàn toàn bằng phép quay thực.',
      en: 'The quaternary carbon bears three identical methyl groups, so it is not a stereocenter. An internal mirror plane σ through the phenyl ring and one methyl makes the mirror image superimposable by pure rotation.'
    },
    olympiadNote: {
      vi: 'HSGQG 2016 (Câu I): Chất E không có H ở vị trí benzylic nên bền với KMnO₄/OH⁻ thông thường và không có đồng phân quang học.',
      en: '2016 Olympiad (Q.I): Compound E lacks a benzylic hydrogen, so it resists ordinary alkaline KMnO₄ oxidation and has no optical activity.'
    },
    symmetryNote: {
      vi: 'Có mặt phẳng đối xứng nội phân tử σ (và 3 nhóm thế trùng nhau) → không gán cấu hình R/S.',
      en: 'Possesses an internal symmetry plane σ (three identical substituents) — no R/S assignment applies.'
    }
  };
}

function buildSecButylbenzene(config: ChiralityConfig): ChiralMoleculeFixture {
  // Build chiral center at origin with exact tetrahedral substituents:
  // Ph (priority 1), Et (priority 2), Me (priority 3), H (priority 4)
  const center: Vec3 = [0, 0, 0];
  const dPh: Vec3 = [-1, 0, 0];
  const [etDirRaw, meDirRaw, hDirRaw] = tetrahedralTriad(
    [-1.53, 0, 0],
    center,
    24,
    1,
    [0, 1, 0]
  );

  const ipsoPos = addVec3(center, scaleVec3(dPh, 1.52));
  const etC1Pos = addVec3(center, scaleVec3(etDirRaw, 1.535));
  const meCPos = addVec3(center, scaleVec3(meDirRaw, 1.535));
  const hPos = addVec3(center, scaleVec3(hDirRaw, 1.09));

  const phenyl = buildPhenylRing(ipsoPos, dPh, [0, 0, 1], 'ph');
  const atoms: ChiralAtom[] = [...phenyl.atoms];
  const bonds: ChiralBond[] = [...phenyl.bonds];

  const cStarIdx = atoms.length;
  atoms.push({ id: 'c_star', element: 'C', pos: center, label: 'C*' });
  bonds.push({ a: phenyl.ipsoIndex, b: cStarIdx, order: 1 });

  // Priority 2: Ethyl (-CH2-CH3)
  const et1Idx = atoms.length;
  atoms.push({ id: 'c_et1', element: 'C', pos: etC1Pos, label: 'Et' });
  bonds.push({ a: cStarIdx, b: et1Idx, order: 1 });
  const [et2Dir, etH1Pos, etH2Pos] = tetrahedralTriad(center, etC1Pos, 180, 1.09, [0, 1, 0]);
  const etC2Pos = addVec3(etC1Pos, scaleVec3(normVec3(subVec3(et2Dir, etC1Pos)), 1.535));
  const et2Idx = atoms.length;
  atoms.push({ id: 'c_et2', element: 'C', pos: etC2Pos });
  bonds.push({ a: et1Idx, b: et2Idx, order: 1 });
  const etH1Idx = atoms.length;
  atoms.push({ id: 'h_et1_a', element: 'H', pos: etH1Pos });
  bonds.push({ a: et1Idx, b: etH1Idx, order: 1 });
  const etH2Idx = atoms.length;
  atoms.push({ id: 'h_et1_b', element: 'H', pos: etH2Pos });
  bonds.push({ a: et1Idx, b: etH2Idx, order: 1 });
  const et2Hs = tetrahedralTriad(etC1Pos, etC2Pos, 60, 1.09, [1, 0, 0]);
  et2Hs.forEach((p, k) => {
    const idx = atoms.length;
    atoms.push({ id: `h_et2_${k}`, element: 'H', pos: p });
    bonds.push({ a: et2Idx, b: idx, order: 1 });
  });

  // Priority 3: Methyl (-CH3)
  const meIdx = atoms.length;
  atoms.push({ id: 'c_me', element: 'C', pos: meCPos, label: 'CH₃' });
  bonds.push({ a: cStarIdx, b: meIdx, order: 1 });
  const meHs = tetrahedralTriad(center, meCPos, 45, 1.09, [1, 0, 0]);
  meHs.forEach((p, k) => {
    const idx = atoms.length;
    atoms.push({ id: `h_me_${k}`, element: 'H', pos: p });
    bonds.push({ a: meIdx, b: idx, order: 1 });
  });

  // Priority 4: Benzylic H
  const hIdx = atoms.length;
  atoms.push({ id: 'h_benz', element: 'H', pos: hPos, label: 'H' });
  bonds.push({ a: cStarIdx, b: hIdx, order: 1 });

  // Ensure exact requested R or S configuration via reflection if needed
  const currentHand = cipHandedness(
    atoms[cStarIdx].pos,
    atoms[phenyl.ipsoIndex].pos,
    atoms[et1Idx].pos,
    atoms[meIdx].pos,
    atoms[hIdx].pos
  );
  if (currentHand !== config) {
    const reflected = reflectPositions(atoms.map((a) => a.pos), [0, 0, 1], center);
    reflected.forEach((p, i) => {
      atoms[i].pos = p;
    });
  }

  const cent = computeCentroid(atoms.map((a) => a.pos));
  for (const a of atoms) a.pos = subVec3(a.pos, cent);

  const signedDet = cipSignedDeterminant(
    atoms[phenyl.ipsoIndex].pos,
    atoms[et1Idx].pos,
    atoms[meIdx].pos,
    atoms[hIdx].pos
  );
  const verifiedHand = cipHandedness(
    atoms[cStarIdx].pos,
    atoms[phenyl.ipsoIndex].pos,
    atoms[et1Idx].pos,
    atoms[meIdx].pos,
    atoms[hIdx].pos
  );

  return {
    id: 'sec-butylbenzene',
    formula: 'C₁₀H₁₄',
    title: {
      vi: `Chất G: (${verifiedHand})-sec-Butylbenzene (Quang hoạt)`,
      en: `Compound G: (${verifiedHand})-sec-Butylbenzene (Chiral)`
    },
    badge: { vi: 'Đề HSGQG 2016 (Chất G)', en: '2016 Olympiad (G)' },
    classification: 'chiral',
    isSuperimposableExpected: false,
    config: verifiedHand,
    atoms,
    bonds,
    cipCenters: [
      {
        centerIndex: cStarIdx,
        priorityIndices: [phenyl.ipsoIndex, et1Idx, meIdx, hIdx],
        priorityLabels: ['1: Ph', '2: Et', '3: Me', '4: H'],
        handedness: verifiedHand,
        signedDet
      }
    ],
    summary: {
      vi: 'Tâm bất đối C* liên kết với 4 nhóm khác nhau theo thứ tự ưu tiên CIP: Ph [C,C,C] > Et [C,H,H] > Me [H,H,H] > H. Dù xoay mọi góc quay thực (det R = +1), ảnh gương không thể chồng khít.',
      en: 'The stereocenter C* bonds to four distinct groups ordered by CIP priority: Ph [C,C,C] > Et [C,H,H] > Me [H,H,H] > H. No proper rotation (det R = +1) can superimpose its mirror image.'
    },
    olympiadNote: {
      vi: 'HSGQG 2016 (Câu I): Chất G có nguyên tử H ở vị trí benzylic nên bị oxi hoá mạnh bằng KMnO₄/OH⁻ thành muối benzoate; đối quang tinh khiết có tính quang hoạt (hỗn hợp racemic có góc quay cực bằng 0; ký hiệu R/S không dự đoán dấu (+)/(−)).',
      en: '2016 Olympiad (Q.I): Compound G has a benzylic hydrogen, so vigorous alkaline KMnO₄ oxidizes the side chain to benzoate; enantiopure G is optically active (racemic G has zero net rotation, and R/S does not predict the (+)/(−) optical sign).'
    },
    symmetryNote: {
      vi: 'Thứ tự CIP: 1 (Ph) > 2 (Et) > 3 (Me) > 4 (H). Nhìn dọc C* → H (nhóm 4 ra xa) để đọc chiều 1 → 2 → 3.',
      en: 'CIP order: 1 (Ph) > 2 (Et) > 3 (Me) > 4 (H). Sight down C* → H (priority 4 away) to read 1 → 2 → 3.'
    }
  };
}

function buildButan2Ol(config: ChiralityConfig): ChiralMoleculeFixture {
  // Reuse the exact SN2 Walden product at t = 1 (without leaving group Br)
  const mechanism = buildSn2Mechanism({
    substrate: 'secbutyl',
    leaving: 'Br',
    nucleophile: 'OH'
  });

  const keptAtoms = mechanism.atoms.filter((a) => a.id !== 'lg');
  const idToIdx = new Map<string, number>();
  const atoms: ChiralAtom[] = keptAtoms.map((a, idx) => {
    idToIdx.set(a.id, idx);
    const label =
      a.id === 'c_star'
        ? 'C*'
        : a.id === 'nu_atom'
          ? 'OH'
          : a.id === 'arm2'
            ? 'Et'
            : a.id === 'arm3'
              ? 'CH₃'
              : a.id === 'arm1'
                ? 'H'
                : undefined;
    return {
      id: a.id,
      element: a.element,
      pos: a.pos(1),
      label
    };
  });

  const bonds: ChiralBond[] = [];
  for (const b of mechanism.bonds) {
    if (b.from === 'lg' || b.to === 'lg') continue;
    const a = idToIdx.get(b.from);
    const bIdx = idToIdx.get(b.to);
    if (a === undefined || bIdx === undefined) continue;
    const ord = b.order(1);
    if (ord < 0.4) continue;
    bonds.push({ a, b: bIdx, order: ord >= 1.7 ? 2 : 1 });
  }

  const cStarIdx = idToIdx.get('c_star')!;
  const p1Idx = idToIdx.get('nu_atom')!;
  const p2Idx = idToIdx.get('arm2')!;
  const p3Idx = idToIdx.get('arm3')!;
  const p4Idx = idToIdx.get('arm1')!;

  const curHand = cipHandedness(
    atoms[cStarIdx].pos,
    atoms[p1Idx].pos,
    atoms[p2Idx].pos,
    atoms[p3Idx].pos,
    atoms[p4Idx].pos
  );
  if (curHand !== config) {
    const reflected = reflectPositions(atoms.map((a) => a.pos), [1, 0, 0]);
    reflected.forEach((p, i) => {
      atoms[i].pos = p;
    });
  }

  const cent = computeCentroid(atoms.map((a) => a.pos));
  for (const a of atoms) a.pos = subVec3(a.pos, cent);

  const verifiedHand = cipHandedness(
    atoms[cStarIdx].pos,
    atoms[p1Idx].pos,
    atoms[p2Idx].pos,
    atoms[p3Idx].pos,
    atoms[p4Idx].pos
  );
  const signedDet = cipSignedDeterminant(
    atoms[p1Idx].pos,
    atoms[p2Idx].pos,
    atoms[p3Idx].pos,
    atoms[p4Idx].pos
  );

  const isDirectSn2Product = verifiedHand === 'S';

  return {
    id: 'butan-2-ol',
    formula: 'C₄H₁₀O',
    title: {
      vi: isDirectSn2Product
        ? '(S)-Butan-2-ol (Sản phẩm SN2 Walden)'
        : '(R)-Butan-2-ol (Đối quang ảnh gương của sản phẩm SN2)',
      en: isDirectSn2Product
        ? '(S)-Butan-2-ol (SN2 Walden Product)'
        : '(R)-Butan-2-ol (Reflected Enantiomer of SN2 Product)'
    },
    badge: {
      vi: isDirectSn2Product ? 'Sản phẩm SN2 (t = 1)' : 'Đối quang SN2',
      en: isDirectSn2Product ? 'SN2 Product (t = 1)' : 'SN2 Enantiomer'
    },
    classification: 'chiral',
    isSuperimposableExpected: false,
    config: verifiedHand,
    atoms,
    bonds,
    cipCenters: [
      {
        centerIndex: cStarIdx,
        priorityIndices: [p1Idx, p2Idx, p3Idx, p4Idx],
        priorityLabels: ['1: OH', '2: Et', '3: Me', '4: H'],
        handedness: verifiedHand,
        signedDet
      }
    ],
    summary: {
      vi: isDirectSn2Product
        ? 'Trích trực tiếp từ trạng thái cuối (t = 1) của bài SN2 (R)-2-bromobutane + HO⁻ → (S)-butan-2-ol. Nghịch đảo Walden lật ngược cấu hình không gian từ chất đầu R sang sản phẩm S.'
        : 'Tạo ra bằng phép phản xạ gương từ sản phẩm SN2 (S)-butan-2-ol: đây là đối quang (R) không thể chồng khít với (S)-butan-2-ol bằng phép quay thực.',
      en: isDirectSn2Product
        ? 'Taken directly from the t = 1 endpoint of (R)-2-bromobutane + HO⁻ → (S)-butan-2-ol. Walden inversion flips the spatial configuration; here CIP priority order is preserved, so R becomes S.'
        : 'Generated by reflecting the (S)-butan-2-ol SN2 Walden product across a mirror plane: this (R) enantiomer cannot be superimposed onto the (S) product by any proper rotation.'
    },
    olympiadNote: {
      vi: 'Đảo cấu hình không gian luôn xảy ra ở SN2, nhưng ký hiệu R/S chỉ đảo khi thứ tự ưu tiên CIP của nhóm vào và nhóm xuất tương đương.',
      en: 'SN2 always inverts spatial configuration, while the R/S descriptor reverses whenever incoming and leaving groups occupy the same CIP priority rank.'
    },
    symmetryNote: {
      vi: 'Thứ tự CIP: 1 (–OH) > 2 (–CH₂CH₃) > 3 (–CH₃) > 4 (–H).',
      en: 'CIP order: 1 (–OH) > 2 (–CH₂CH₃) > 3 (–CH₃) > 4 (–H).'
    }
  };
}

function buildMesoDichlorobutane(pose: MesoPose): ChiralMoleculeFixture {
  // C2 at (0,0,-0.77), C3 at (0,0,+0.77) (exact C-C = 1.54 Å)
  const c2: Vec3 = [0, 0, -0.77];
  const c3: Vec3 = [0, 0, 0.77];

  // tetrahedralTriad returns absolute positions around c2; subtract c2 to extract exact unit directions!
  const [rawCl, rawMe, rawH] = tetrahedralTriad(c3, c2, 0, 1, [0, 1, 0]);
  const dCl = normVec3(subVec3(rawCl, c2));
  const dMe = normVec3(subVec3(rawMe, c2));
  const dH = normVec3(subVec3(rawH, c2));

  const cl2 = addVec3(c2, scaleVec3(dCl, 1.77));
  const me2 = addVec3(c2, scaleVec3(dMe, 1.535));
  const h2 = addVec3(c2, scaleVec3(dH, 1.09));

  // Verify C2 is R (Cl > C3 > Me > H); reflect across x = 0 if needed so C2 is strictly R
  const hand2 = cipHandedness(c2, cl2, c3, me2, h2);
  let cl2Pos = cl2;
  let me2Pos = me2;
  let h2Pos = h2;
  if (hand2 !== 'R') {
    cl2Pos = [-cl2[0], cl2[1], cl2[2]];
    me2Pos = [-me2[0], me2[1], me2[2]];
    h2Pos = [-h2[0], h2[1], h2[2]];
  }
  const me2Hs = tetrahedralTriad(c2, me2Pos, 60, 1.09, [0, 0, 1]);

  // Generate C3 half by exact symmetry operation (including all methyl H's):
  // anti: inversion center (x,y,z) -> (-x,-y,-z)
  // eclipsed: mirror plane z=0 (x,y,z) -> (x,y,-z)
  const mapPoint = (p: Vec3): Vec3 =>
    pose === 'anti' ? [-p[0], -p[1], -p[2]] : [p[0], p[1], -p[2]];

  const cl3Pos = mapPoint(cl2Pos);
  const me3Pos = mapPoint(me2Pos);
  const h3Pos = mapPoint(h2Pos);
  const me3Hs = me2Hs.map(mapPoint);

  const atoms: ChiralAtom[] = [
    { id: 'c2', element: 'C', pos: c2, label: 'C2 (R)' },
    { id: 'c3', element: 'C', pos: c3, label: 'C3 (S)' },
    { id: 'cl2', element: 'Cl', pos: cl2Pos, label: 'Cl' },
    { id: 'me2', element: 'C', pos: me2Pos, label: 'CH₃' },
    { id: 'h2', element: 'H', pos: h2Pos, label: 'H' },
    { id: 'cl3', element: 'Cl', pos: cl3Pos, label: 'Cl' },
    { id: 'me3', element: 'C', pos: me3Pos, label: 'CH₃' },
    { id: 'h3', element: 'H', pos: h3Pos, label: 'H' },
    ...me2Hs.map((p, k) => ({ id: `h_me2_${k}`, element: 'H', pos: p })),
    ...me3Hs.map((p, k) => ({ id: `h_me3_${k}`, element: 'H', pos: p }))
  ];

  // Center fixture at origin so rendering, CIP camera, and CIP badge projection share one exact frame
  const cent = computeCentroid(atoms.map((a) => a.pos));
  for (const a of atoms) a.pos = subVec3(a.pos, cent);

  const bonds: ChiralBond[] = [
    { a: 0, b: 1, order: 1 },
    { a: 0, b: 2, order: 1 },
    { a: 0, b: 3, order: 1 },
    { a: 0, b: 4, order: 1 },
    { a: 1, b: 5, order: 1 },
    { a: 1, b: 6, order: 1 },
    { a: 1, b: 7, order: 1 },
    { a: 3, b: 8, order: 1 },
    { a: 3, b: 9, order: 1 },
    { a: 3, b: 10, order: 1 },
    { a: 6, b: 11, order: 1 },
    { a: 6, b: 12, order: 1 },
    { a: 6, b: 13, order: 1 }
  ];

  const c2Hand = cipHandedness(atoms[0].pos, atoms[2].pos, atoms[1].pos, atoms[3].pos, atoms[4].pos);
  const c3Hand = cipHandedness(atoms[1].pos, atoms[5].pos, atoms[0].pos, atoms[6].pos, atoms[7].pos);

  return {
    id: 'meso-dichlorobutane',
    formula: 'C₄H₈Cl₂',
    title: {
      vi: 'meso-(2R,3S)-2,3-Dichlorobutane (Không quang hoạt)',
      en: 'meso-(2R,3S)-2,3-Dichlorobutane (Achiral Meso)'
    },
    badge: { vi: 'Đồng phân Meso', en: 'Meso Isomer' },
    classification: 'meso',
    isSuperimposableExpected: true,
    pose,
    atoms,
    bonds,
    cipCenters: [
      {
        centerIndex: 0,
        priorityIndices: [2, 1, 3, 4],
        priorityLabels: ['1: Cl', '2: CHClMe', '3: Me', '4: H'],
        handedness: c2Hand,
        signedDet: cipSignedDeterminant(atoms[2].pos, atoms[1].pos, atoms[3].pos, atoms[4].pos)
      },
      {
        centerIndex: 1,
        priorityIndices: [5, 0, 6, 7],
        priorityLabels: ['1: Cl', '2: CHClMe', '3: Me', '4: H'],
        handedness: c3Hand,
        signedDet: cipSignedDeterminant(atoms[5].pos, atoms[0].pos, atoms[6].pos, atoms[7].pos)
      }
    ],
    summary: {
      vi: 'Có tới 2 tâm bất đối (2R và 3S) nhưng cả phân tử vẫn không quang hoạt vì nửa (2R) là ảnh đối xứng của nửa (3S). Ảnh gương chồng khít hoàn toàn khi hoán đổi C2 ↔ C3 bằng phép quay thực.',
      en: 'Contains two stereocenters (2R and 3S) yet is achiral overall because the two halves are mirror images of each other. A pure proper rotation swaps C2 ↔ C3 and superimposes the mirror image exactly.'
    },
    olympiadNote: {
      vi: 'Cấu dạng bền nhất (anti) không có mặt phẳng gương σ mà có tâm đối xứng i tại trung điểm C2–C3; cấu dạng che khuất (eclipsed, năng lượng cao) làm lộ rõ mặt phẳng gương σ. Các góc xoay trung gian không có i hay σ nhưng phân tử vẫn là meso vì liên kết đơn C2–C3 xoay tự do.',
      en: 'The low-energy anti conformer has an inversion center i (not a mirror plane), whereas the high-energy eclipsed conformer reveals an internal mirror plane σ. Intermediate torsions lack both, yet the configurational isomer remains meso because C2–C3 rotates freely.'
    },
    symmetryNote: {
      vi:
        pose === 'anti'
          ? 'Cấu dạng anti (mặc định): các cặp Cl/Cl, H/H, CH₃/CH₃ lệch 180° — có tâm đối xứng i tại trung điểm C2–C3.'
          : 'Cấu dạng che khuất (eclipsed, minh hoạ): các cặp nhóm trùng phương chiếu — lộ rõ mặt phẳng gương σ vuông góc C2–C3.',
      en:
        pose === 'anti'
          ? 'Anti pose (default): Cl/Cl, H/H, and Me/Me pairs are 180° apart — exact inversion center i at C2–C3 midpoint.'
          : 'Eclipsed pose (high-energy teaching view): matching pairs eclipse — reveals the internal mirror plane σ perpendicular to C2–C3.'
    }
  };
}

function buildChiralDichlorobutane(config: ChiralityConfig): ChiralMoleculeFixture {
  // Exact C2-symmetric (2R,3R) or (2S,3S)-2,3-dichlorobutane (diastereomer of meso)
  const c2: Vec3 = [0, 0, -0.77];
  const c3: Vec3 = [0, 0, 0.77];
  const [rawCl, rawMe, rawH] = tetrahedralTriad(c3, c2, 30, 1, [0, 1, 0]);
  const dCl = normVec3(subVec3(rawCl, c2));
  const dMe = normVec3(subVec3(rawMe, c2));
  const dH = normVec3(subVec3(rawH, c2));

  let cl2Pos = addVec3(c2, scaleVec3(dCl, 1.77));
  let me2Pos = addVec3(c2, scaleVec3(dMe, 1.535));
  let h2Pos = addVec3(c2, scaleVec3(dH, 1.09));

  if (cipHandedness(c2, cl2Pos, c3, me2Pos, h2Pos) !== 'R') {
    cl2Pos = [-cl2Pos[0], cl2Pos[1], cl2Pos[2]];
    me2Pos = [-me2Pos[0], me2Pos[1], me2Pos[2]];
    h2Pos = [-h2Pos[0], h2Pos[1], h2Pos[2]];
  }
  const me2Hs = tetrahedralTriad(c2, me2Pos, 60, 1.09, [0, 0, 1]);

  // Proper C2 rotation by 180 deg around y-axis: (x, y, z) -> (-x, y, -z) preserves R at C3!
  const rotC2 = (p: Vec3): Vec3 => [-p[0], p[1], -p[2]];
  const atoms: ChiralAtom[] = [
    { id: 'c2', element: 'C', pos: c2, label: `C2 (${config})` },
    { id: 'c3', element: 'C', pos: c3, label: `C3 (${config})` },
    { id: 'cl2', element: 'Cl', pos: cl2Pos, label: 'Cl' },
    { id: 'me2', element: 'C', pos: me2Pos, label: 'CH₃' },
    { id: 'h2', element: 'H', pos: h2Pos, label: 'H' },
    { id: 'cl3', element: 'Cl', pos: rotC2(cl2Pos), label: 'Cl' },
    { id: 'me3', element: 'C', pos: rotC2(me2Pos), label: 'CH₃' },
    { id: 'h3', element: 'H', pos: rotC2(h2Pos), label: 'H' },
    ...me2Hs.map((p, k) => ({ id: `h_me2_${k}`, element: 'H', pos: p })),
    ...me2Hs.map((p, k) => ({ id: `h_me3_${k}`, element: 'H', pos: rotC2(p) }))
  ];

  if (config === 'S') {
    const refl = reflectPositions(atoms.map((a) => a.pos), [1, 0, 0], [0, 0, 0]);
    refl.forEach((p, i) => {
      atoms[i].pos = p;
    });
  }

  const cent = computeCentroid(atoms.map((a) => a.pos));
  for (const a of atoms) a.pos = subVec3(a.pos, cent);

  const bonds: ChiralBond[] = [
    { a: 0, b: 1, order: 1 },
    { a: 0, b: 2, order: 1 },
    { a: 0, b: 3, order: 1 },
    { a: 0, b: 4, order: 1 },
    { a: 1, b: 5, order: 1 },
    { a: 1, b: 6, order: 1 },
    { a: 1, b: 7, order: 1 },
    { a: 3, b: 8, order: 1 },
    { a: 3, b: 9, order: 1 },
    { a: 3, b: 10, order: 1 },
    { a: 6, b: 11, order: 1 },
    { a: 6, b: 12, order: 1 },
    { a: 6, b: 13, order: 1 }
  ];

  const c2Hand = cipHandedness(atoms[0].pos, atoms[2].pos, atoms[1].pos, atoms[3].pos, atoms[4].pos);
  const c3Hand = cipHandedness(atoms[1].pos, atoms[5].pos, atoms[0].pos, atoms[6].pos, atoms[7].pos);

  return {
    id: 'chiral-dichlorobutane',
    formula: 'C₄H₈Cl₂',
    title: {
      vi: `(${c2Hand === 'R' ? '2R,3R' : '2S,3S'})-2,3-Dichlorobutane (Đối lập Meso)`,
      en: `(${c2Hand === 'R' ? '2R,3R' : '2S,3S'})-2,3-Dichlorobutane (Chiral Diastereomer)`
    },
    badge: { vi: 'Diastereomer quang hoạt', en: 'Chiral Diastereomer' },
    classification: 'chiral',
    isSuperimposableExpected: false,
    config: c2Hand,
    atoms,
    bonds,
    cipCenters: [
      {
        centerIndex: 0,
        priorityIndices: [2, 1, 3, 4],
        priorityLabels: ['1: Cl', '2: CHClMe', '3: Me', '4: H'],
        handedness: c2Hand,
        signedDet: cipSignedDeterminant(atoms[2].pos, atoms[1].pos, atoms[3].pos, atoms[4].pos)
      },
      {
        centerIndex: 1,
        priorityIndices: [5, 0, 6, 7],
        priorityLabels: ['1: Cl', '2: CHClMe', '3: Me', '4: H'],
        handedness: c3Hand,
        signedDet: cipSignedDeterminant(atoms[5].pos, atoms[0].pos, atoms[6].pos, atoms[7].pos)
      }
    ],
    summary: {
      vi: 'Đồng phân không đối quang (diastereomer) của meso-(2R,3S). Dù có trục quay đối xứng C₂, cả hai tâm đều cùng cấu hình nên phân tử không có tâm i hay mặt phẳng gương σ và vẫn quang hoạt.',
      en: 'Chiral diastereomer of meso-(2R,3S). Even though it possesses a proper C₂ rotational axis, both centers share the same configuration, so it lacks any mirror plane or inversion center and remains chiral.'
    },
    olympiadNote: {
      vi: 'Quy tắc vàng lập thể: có trục đối xứng quay thực C₂ KHÔNG đủ để kết luận không quang hoạt — chỉ mặt phẳng gương σ, tâm i, hoặc trục phản xạ quay Sₙ mới triệt tiêu tính quang hoạt.',
      en: 'Key symmetry rule: a proper C₂ axis alone never makes a molecule achiral; only improper symmetry elements (σ, i, or Sₙ) guarantee achirality.'
    },
    symmetryNote: {
      vi: 'So sánh trực tiếp với Meso 2,3-Cl₂: hai tâm cùng cấu hình (2R,3R hoặc 2S,3S) không thể chồng khít lên ảnh gương.',
      en: 'Compare directly against Meso 2,3-Cl₂: matching stereocenters (2R,3R or 2S,3S) yield a non-superimposable mirror pair.'
    }
  };
}

function buildAxialAllene(config: ChiralityConfig): ChiralMoleculeFixture {
  // 1,3-Dichloropropa-1,2-diene (ClHC=C=CHCl): orthogonal terminal planes -> axial chirality (aR / aS)
  const cc = 1.31;
  const ccl = 1.72;
  const ch = 1.08;
  const sin60 = Math.sqrt(3) / 2;
  const cos60 = 0.5;

  const c1: Vec3 = [0, 0, -cc];
  const c2: Vec3 = [0, 0, 0];
  const c3: Vec3 = [0, 0, cc];

  // Front plane (xz) on C1, Rear plane (yz) orthogonal on C3
  const cl1: Vec3 = [ccl * sin60, 0, -cc - ccl * cos60];
  const h1: Vec3 = [-ch * sin60, 0, -cc - ch * cos60];
  const cl3: Vec3 = [0, ccl * sin60, cc + ccl * cos60];
  const h3: Vec3 = [0, -ch * sin60, cc + ch * cos60];

  const atoms: ChiralAtom[] = [
    { id: 'c1', element: 'C', pos: c1, label: 'C1' },
    { id: 'c2', element: 'C', pos: c2, label: 'C2 (sp)' },
    { id: 'c3', element: 'C', pos: c3, label: 'C3' },
    { id: 'cl1', element: 'Cl', pos: cl1, label: 'Cl' },
    { id: 'h1', element: 'H', pos: h1, label: 'H' },
    { id: 'cl3', element: 'Cl', pos: cl3, label: 'Cl' },
    { id: 'h3', element: 'H', pos: h3, label: 'H' }
  ];

  // Check axial handedness along C1 -> C3: priorities 1=Cl1, 2=H1 (front), 3=Cl3, 4=H3 (rear)
  const currentHand = cipSignedDeterminant(cl1, h1, cl3, h3) < 0 ? 'R' : 'S';
  if (currentHand !== config) {
    const refl = reflectPositions(atoms.map((a) => a.pos), [1, 0, 0], [0, 0, 0]);
    refl.forEach((p, i) => {
      atoms[i].pos = p;
    });
  }

  const cent = computeCentroid(atoms.map((a) => a.pos));
  for (const a of atoms) a.pos = subVec3(a.pos, cent);

  const bonds: ChiralBond[] = [
    { a: 0, b: 1, order: 2 },
    { a: 1, b: 2, order: 2 },
    { a: 0, b: 3, order: 1 },
    { a: 0, b: 4, order: 1 },
    { a: 2, b: 5, order: 1 },
    { a: 2, b: 6, order: 1 }
  ];

  const axialLabel = config === 'R' ? 'aR' : 'aS';

  return {
    id: 'allene-axial',
    formula: 'C₃H₂Cl₂',
    title: {
      vi: `(${axialLabel})-1,3-Dichloropropa-1,2-diene (Quang học trục Allene)`,
      en: `(${axialLabel})-1,3-Dichloropropa-1,2-diene (Axial Chirality)`
    },
    badge: { vi: 'Quang học trục (Allene)', en: 'Axial Chirality' },
    classification: 'chiral',
    isSuperimposableExpected: false,
    config,
    atoms,
    bonds,
    cipCenters: [],
    summary: {
      vi: 'Không hề có nguyên tử carbon bất đối sp³ nào, nhưng hai nối đôi liền kề C=C=C buộc hai mặt phẳng đầu mút (Cl–C1–H và Cl–C3–H) vuông góc 90° nhau → tạo trục bất đối và tính quang học (aR / aS).',
      en: 'Contains zero tetrahedral stereocenters, yet the cumulated C=C=C double bonds lock the two terminal planes (Cl–C1–H and Cl–C3–H) at 90° to one another, creating a chiral axis (aR / aS).'
    },
    olympiadNote: {
      vi: 'Kinh điển trong đề HSG Quốc gia & IChO: điều kiện để allene R¹R²C=C=CR³R⁴ quang hoạt là R¹ ≠ R² và R³ ≠ R⁴ (không cần R¹ khác R³).',
      en: 'Classic Olympiad stereochemistry: an allene R¹R²C=C=CR³R⁴ is chiral whenever R¹ ≠ R² and R³ ≠ R⁴ (R¹ and R³ may even be identical, as here with Cl).'
    },
    symmetryNote: {
      vi: `Cấu hình trục (${axialLabel}): nhìn dọc trục C1=C2=C3, hai nhóm đầu gần ưu tiên cao hơn hai nhóm đầu xa (1: Cl₁ > 2: H₁ > 3: Cl₃ > 4: H₃).`,
      en: `Axial descriptor (${axialLabel}): sighting along C1=C2=C3, near substituents outrank far substituents (1: Cl₁ > 2: H₁ > 3: Cl₃ > 4: H₃).`
    }
  };
}

function buildAlkeneEZ(config: ChiralityConfig): ChiralMoleculeFixture {
  // Planar (E) [config='R'] vs (Z) [config='S']-2-chlorobut-2-ene: exact sigma_xy plane (z=0) -> achiral!
  const isE = config === 'R';
  const ccDouble = 1.34;
  const ccl = 1.73;
  const cme = 1.50;
  const ch = 1.085;
  const sin60 = Math.sqrt(3) / 2;
  const cos60 = 0.5;

  const c2: Vec3 = [-ccDouble / 2, 0, 0];
  const c3: Vec3 = [ccDouble / 2, 0, 0];

  // On C2: Cl (+y), Me2 (-y). On C3: for (E), Me3 (-y) [opposite Cl], H (+y); for (Z), Me3 (+y) [same side as Cl], H (-y).
  const clPos: Vec3 = [c2[0] - ccl * cos60, ccl * sin60, 0];
  const me2Pos: Vec3 = [c2[0] - cme * cos60, -cme * sin60, 0];
  const me3Sign = isE ? -1 : 1;
  const me3Pos: Vec3 = [c3[0] + cme * cos60, me3Sign * cme * sin60, 0];
  const h3Pos: Vec3 = [c3[0] + ch * cos60, -me3Sign * ch * sin60, 0];

  // Build symmetric methyl H's (one in z = 0 plane, two symmetric at ±z) so exact sigma_xy mirror plane holds!
  const symmetricMethylHs = (parent: Vec3, me: Vec3): [Vec3, Vec3, Vec3] => {
    const axis = normVec3(subVec3(me, parent));
    const inPlanePerp = normVec3([-axis[1], axis[0], 0]);
    const tilt = ((180 - 109.47122) * Math.PI) / 180;
    const hCos = Math.cos(tilt);
    const hSin = Math.sin(tilt);
    const out: Vec3[] = [];
    for (let k = 0; k < 3; k++) {
      const phi = (k * 2 * Math.PI) / 3;
      const dir = addVec3(
        scaleVec3(axis, hCos),
        addVec3(scaleVec3(inPlanePerp, hSin * Math.cos(phi)), [0, 0, hSin * Math.sin(phi)])
      );
      out.push(addVec3(me, scaleVec3(dir, 1.09)));
    }
    return [out[0], out[1], out[2]];
  };

  const me2Hs = symmetricMethylHs(c2, me2Pos);
  const me3Hs = symmetricMethylHs(c3, me3Pos);

  const atoms: ChiralAtom[] = [
    { id: 'c2', element: 'C', pos: c2, label: 'C2' },
    { id: 'c3', element: 'C', pos: c3, label: 'C3' },
    { id: 'cl2', element: 'Cl', pos: clPos, label: 'Cl (1)' },
    { id: 'me2', element: 'C', pos: me2Pos, label: 'CH₃ (2)' },
    { id: 'me3', element: 'C', pos: me3Pos, label: 'CH₃ (1)' },
    { id: 'h3', element: 'H', pos: h3Pos, label: 'H (2)' },
    ...me2Hs.map((p, k) => ({ id: `h_me2_${k}`, element: 'H', pos: p })),
    ...me3Hs.map((p, k) => ({ id: `h_me3_${k}`, element: 'H', pos: p }))
  ];

  const cent = computeCentroid(atoms.map((a) => a.pos));
  for (const a of atoms) a.pos = subVec3(a.pos, cent);

  const bonds: ChiralBond[] = [
    { a: 0, b: 1, order: 2 },
    { a: 0, b: 2, order: 1 },
    { a: 0, b: 3, order: 1 },
    { a: 1, b: 4, order: 1 },
    { a: 1, b: 5, order: 1 },
    { a: 3, b: 6, order: 1 },
    { a: 3, b: 7, order: 1 },
    { a: 3, b: 8, order: 1 },
    { a: 4, b: 9, order: 1 },
    { a: 4, b: 10, order: 1 },
    { a: 4, b: 11, order: 1 }
  ];

  const ezTag = isE ? 'E' : 'Z';

  return {
    id: 'alkene-ez',
    formula: 'C₄H₇Cl',
    title: {
      vi: `(${ezTag})-2-Chlorobut-2-ene (Đồng phân hình học E/Z)`,
      en: `(${ezTag})-2-Chlorobut-2-ene (E/Z Geometric Isomer)`
    },
    badge: { vi: `Hình học (${ezTag})`, en: `Geometric (${ezTag})` },
    classification: 'achiral',
    isSuperimposableExpected: true,
    config,
    atoms,
    bonds,
    cipCenters: [],
    summary: {
      vi: isE
        ? 'Đồng phân (E): hai nhóm ưu tiên cao nhất ở hai đầu nối đôi (Cl trên C2 và CH₃ trên C3) nằm khác phía. Mặt phẳng chứa liên kết C=C chính là mặt phẳng gương nội phân tử σ → không quang hoạt (RMSD = 0.000 Å).'
        : 'Đồng phân (Z): hai nhóm ưu tiên cao nhất (Cl trên C2 và CH₃ trên C3) nằm cùng phía. Vì toàn bộ khung C=C phẳng nằm trên mặt phẳng đối xứng σ, phân tử chồng khít với ảnh gương (RMSD = 0.000 Å).',
      en: isE
        ? '(E) isomer: highest-priority groups at each double-bond carbon (Cl on C2, CH₃ on C3) lie on opposite sides. The alkene plane itself is an internal mirror plane σ, making it achiral (RMSD = 0.000 Å).'
        : '(Z) isomer: highest-priority groups (Cl on C2, CH₃ on C3) lie on the same side. Because the alkene plane is a symmetry mirror plane σ, it superimposes onto its mirror image (RMSD = 0.000 Å).'
    },
    olympiadNote: {
      vi: 'Cặp (E) và (Z) là đồng phân lập thể không phải đối quang (diastereomer), có nhiệt độ sôi và tính chất vật lý khác nhau, và cả hai đều không quang hoạt.',
      en: '(E) and (Z) isomers are diastereomers (not enantiomers): they have distinct physical properties and both are achiral.'
    },
    symmetryNote: {
      vi: 'Thứ tự ưu tiên CIP: trên C2 (Cl > CH₃), trên C3 (CH₃ > H).',
      en: 'CIP priorities: at C2 (Cl > CH₃), at C3 (CH₃ > H).'
    }
  };
}

export function buildChiralFixture(
  sample: ChiralitySampleId,
  options?: { config?: ChiralityConfig; pose?: MesoPose }
): ChiralMoleculeFixture {
  if (sample === 'tert-butylbenzene') return buildTertButylbenzene();
  if (sample === 'sec-butylbenzene') return buildSecButylbenzene(options?.config ?? 'R');
  if (sample === 'butan-2-ol') return buildButan2Ol(options?.config ?? 'S');
  if (sample === 'chiral-dichlorobutane') return buildChiralDichlorobutane(options?.config ?? 'R');
  if (sample === 'allene-axial') return buildAxialAllene(options?.config ?? 'R');
  if (sample === 'alkene-ez') return buildAlkeneEZ(options?.config ?? 'R');
  return buildMesoDichlorobutane(options?.pose ?? 'anti');
}

export const CHIRALITY_SAMPLE_LIST: Array<{
  id: ChiralitySampleId;
  shortVi: string;
  shortEn: string;
  tag: string;
}> = [
  { id: 'sec-butylbenzene', shortVi: 'G: sec-BuPh', shortEn: 'G: sec-BuPh', tag: 'G' },
  { id: 'tert-butylbenzene', shortVi: 'E: t-BuPh', shortEn: 'E: t-BuPh', tag: 'E' },
  { id: 'butan-2-ol', shortVi: 'Butan-2-ol', shortEn: 'Butan-2-ol', tag: 'SN2' },
  { id: 'meso-dichlorobutane', shortVi: 'Meso (2R,3S)', shortEn: 'Meso (2R,3S)', tag: 'Meso' },
  { id: 'chiral-dichlorobutane', shortVi: '(2R,3R) Cl₂', shortEn: '(2R,3R) Cl₂', tag: 'C2' },
  { id: 'allene-axial', shortVi: 'Allene (aR/aS)', shortEn: 'Allene (aR/aS)', tag: 'Axial' },
  { id: 'alkene-ez', shortVi: 'Alkene (E/Z)', shortEn: 'Alkene (E/Z)', tag: 'E/Z' }
];
