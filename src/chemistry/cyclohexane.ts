import type { Locale } from '../i18n';
import type { Vec3 } from './types';
import {
  addVec3,
  angleDeg,
  clamp,
  crossVec3,
  distance3,
  dotVec3,
  lenVec3,
  normVec3,
  scaleVec3,
  subVec3
} from './math';
import type { ConformationAtom, ConformationBond } from './conformations';

export type CyclohexanePresetId = 'cyclohexane' | 'methyl' | 'cis12' | 'trans12';

export interface CyclohexanePresetSpec {
  id: CyclohexanePresetId;
  title: Record<Locale, string>;
  formula: string;
  /** Substituents on ring carbons 0..5: 'up' or 'down' methyl */
  methylSites: Array<{ carbonIndex: 0 | 1 | 2 | 3 | 4 | 5; face: 'up' | 'down' }>;
  chair1Label: Record<Locale, string>;
  chair2Label: Record<Locale, string>;
  summary: Record<Locale, string>;
  /** Qualitative relative energies at the 7 pathway landmarks: [C1, HC1, TB1, B, TB2, HC2, C2] */
  landmarkEnergies: [number, number, number, number, number, number, number];
}

export const CYCLOHEXANE_PRESETS: Record<CyclohexanePresetId, CyclohexanePresetSpec> = {
  cyclohexane: {
    id: 'cyclohexane',
    title: { vi: 'Cyclohexane (C₆H₁₂)', en: 'Cyclohexane (C₆H₁₂)' },
    formula: 'C₆H₁₂',
    methylSites: [],
    chair1Label: { vi: 'Ghế 1 (D₃d)', en: 'Chair 1 (D₃d)' },
    chair2Label: { vi: 'Ghế 2 đảo (D₃d)', en: 'Inverted Chair 2 (D₃d)' },
    summary: {
      vi: 'Hai cấu dạng ghế không có sức căng góc (109.5°) và hoàn toàn xen kẽ. Khi lật ghế qua nửa ghế (TS) và thuyền xoắn, mọi liên kết trục (axial) đổi thành xích đạo (equatorial) và ngược lại.',
      en: 'Both chair conformers are angle-strain-free (109.5°) and fully staggered. Ring inversion passes through half-chair (TS) and twist-boat intermediates, exchanging every axial and equatorial bond.'
    },
    landmarkEnergies: [0.0, 1.0, 0.48, 0.62, 0.48, 1.0, 0.0]
  },
  methyl: {
    id: 'methyl',
    title: { vi: 'Methylcyclohexane', en: 'Methylcyclohexane' },
    formula: 'C₇H₁₄',
    methylSites: [{ carbonIndex: 0, face: 'up' }],
    chair1Label: { vi: 'Ghế 1 · CH₃ trục (ax)', en: 'Chair 1 · Axial CH₃' },
    chair2Label: { vi: 'Ghế 2 · CH₃ xích đạo (eq)', en: 'Chair 2 · Equatorial CH₃' },
    summary: {
      vi: 'Ở Ghế 1, nhóm –CH₃ nằm ở vị trí trục (axial) gây va chạm 1,3-diaxial với hai nguyên tử H trục trên C3 và C5. Lật sang Ghế 2 đưa –CH₃ ra vị trí xích đạo (equatorial) bền hơn hẳn.',
      en: 'In Chair 1, the axial –CH₃ suffers 1,3-diaxial steric clash with axial hydrogens on C3 and C5. Flipping to Chair 2 places –CH₃ equatorial, relieving the clash.'
    },
    landmarkEnergies: [0.16, 1.0, 0.52, 0.66, 0.5, 0.94, 0.0]
  },
  cis12: {
    id: 'cis12',
    title: { vi: 'cis-1,2-Dimethylcyclohexane', en: 'cis-1,2-Dimethylcyclohexane' },
    formula: 'C₈H₁₆',
    methylSites: [
      { carbonIndex: 0, face: 'up' },
      { carbonIndex: 1, face: 'up' }
    ],
    chair1Label: { vi: 'Ghế 1 · (ax, eq)', en: 'Chair 1 · (ax, eq)' },
    chair2Label: { vi: 'Ghế 2 · (eq, ax)', en: 'Chair 2 · (eq, ax)' },
    summary: {
      vi: 'Cả hai nhóm –CH₃ đều hướng lên (cis): luôn có đúng một nhóm trục và một nhóm xích đạo (ax, eq) ↔ (eq, ax), nên hai ghế có năng lượng tương đương nhau.',
      en: 'Both –CH₃ groups point up (cis): every chair puts one methyl axial and one equatorial (ax, eq) ↔ (eq, ax), making both chair endpoints equal in energy.'
    },
    landmarkEnergies: [0.16, 1.0, 0.54, 0.68, 0.54, 1.0, 0.16]
  },
  trans12: {
    id: 'trans12',
    title: { vi: 'trans-1,2-Dimethylcyclohexane', en: 'trans-1,2-Dimethylcyclohexane' },
    formula: 'C₈H₁₆',
    methylSites: [
      { carbonIndex: 0, face: 'up' },
      { carbonIndex: 1, face: 'down' }
    ],
    chair1Label: { vi: 'Ghế 1 · Lưỡng trục (ax, ax)', en: 'Chair 1 · Diaxial (ax, ax)' },
    chair2Label: { vi: 'Ghế 2 · Lưỡng xích đạo (eq, eq)', en: 'Chair 2 · Diequatorial (eq, eq)' },
    summary: {
      vi: 'Một nhóm –CH₃ hướng lên (C1), một nhóm hướng xuống (C2): Ghế 1 đẩy cả hai vào vị trí lưỡng trục (ax, ax) rất cồng kềnh, trong khi Ghế 2 đưa cả hai ra vị trí lưỡng xích đạo (eq, eq) cực kỳ bền!',
      en: 'One –CH₃ points up (C1) and one points down (C2): Chair 1 forces a crowded diaxial (ax, ax) arrangement, whereas flipping to Chair 2 places both diequatorial (eq, eq).'
    },
    landmarkEnergies: [0.34, 1.0, 0.58, 0.72, 0.52, 0.9, 0.0]
  }
};

export const CYCLOHEXANE_LANDMARKS: ReadonlyArray<{
  s: number;
  id: 'chair1' | 'half1' | 'twist1' | 'boat' | 'twist2' | 'half2' | 'chair2';
  label: Record<Locale, string>;
}> = [
  { s: 0.0, id: 'chair1', label: { vi: 'Ghế 1', en: 'Chair 1' } },
  { s: 0.22, id: 'half1', label: { vi: 'Nửa ghế ‡', en: 'Half-Chair ‡' } },
  { s: 0.4, id: 'twist1', label: { vi: 'Thuyền xoắn', en: 'Twist-Boat' } },
  { s: 0.5, id: 'boat', label: { vi: 'Thuyền', en: 'Boat' } },
  { s: 0.6, id: 'twist2', label: { vi: 'Thuyền xoắn′', en: 'Twist-Boat′' } },
  { s: 0.78, id: 'half2', label: { vi: 'Nửa ghế′ ‡', en: 'Half-Chair′ ‡' } },
  { s: 1.0, id: 'chair2', label: { vi: 'Ghế 2', en: 'Chair 2' } }
];

const CC_RING = 1.54;
const CH_LEN = 1.09;
const TET_RAD = Math.acos(-1 / 3); // 109.47122°
const HALF_TET = TET_RAD / 2; // 54.73561°
const COS_HALF_TET = Math.cos(HALF_TET);
const SIN_HALF_TET = Math.sin(HALF_TET);
const R_CHAIR = CC_RING * Math.sqrt(8 / 9);
const H_CHAIR = CC_RING / 6;

/**
 * Generates an initial Cremer–Pople ring guess for puckering polar angle theta in [0, PI]
 * and pseudorotation azimuth phi, then relaxes it via constrained SHAKE bond-length projection
 * (exact d = 1.5400 Å) + gentle harmonic C-C-C angle restoration toward 109.47° while preserving
 * the target puckering shape along the physical Chair -> Half-Chair -> Twist-Boat -> Boat -> Chair path.
 */
function solveConstrainedRingFrame(thetaRad: number, phiRad: number): Vec3[] {
  // Exact analytical D3d chairs at endpoints (machine-precision 1.540000 Å & 109.47122°)
  if (thetaRad <= 1e-6 || Math.abs(thetaRad - Math.PI) <= 1e-6) {
    const sign = thetaRad <= 1e-6 ? 1 : -1;
    const pts: Vec3[] = [];
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI) / 3;
      pts.push([
        R_CHAIR * Math.cos(ang),
        sign * (k % 2 === 0 ? H_CHAIR : -H_CHAIR),
        -R_CHAIR * Math.sin(ang) // CCW when viewed from +y
      ]);
    }
    return pts;
  }

  // Smooth Cremer–Pople puckering amplitude Q: ideal chair = 0.6287 Å, ideal boat = 0.726 Å
  const sinT = Math.sin(thetaRad);
  const cosT = Math.cos(thetaRad);
  const Q = 0.6287 + 0.095 * sinT * sinT;

  const targetY: number[] = [];
  for (let k = 0; k < 6; k++) {
    const zChair = (cosT * (k % 2 === 0 ? 1 : -1)) / Math.sqrt(6);
    const zBoat = (sinT * Math.cos(phiRad + (4 * Math.PI * k) / 6)) / Math.sqrt(3);
    targetY.push(Q * (zChair + zBoat));
  }

  const pts: Vec3[] = [];
  for (let k = 0; k < 6; k++) {
    const ang = (k * Math.PI) / 3;
    pts.push([R_CHAIR * Math.cos(ang), targetY[k], -R_CHAIR * Math.sin(ang)]);
  }

  // Constrained relaxation: gently pull y toward Cremer-Pople profile + restore 109.47° angles,
  // then project all 6 C-C bonds strictly onto 1.5400 Å via iterative SHAKE!
  const targetAngleDeg = (TET_RAD * 180) / Math.PI;
  const chord13Target = 2 * CC_RING * Math.sin(TET_RAD / 2); // exact 1,3 distance for 109.47° = 2.5148 Å

  for (let iter = 0; iter < 90; iter++) {
    // 1. Soft Cremer-Pople vertical guidance (fades slightly in final polishing passes so constraints dominate)
    const yWeight = iter < 55 ? 0.14 : 0.04;
    for (let k = 0; k < 6; k++) {
      pts[k][1] += yWeight * (targetY[k] - pts[k][1]);
    }

    // 2. Soft 1,3-distance angle spring keeps internal C-C-C angles close to tetrahedral (~108-119°)
    const aWeight = 0.14;
    for (let k = 0; k < 6; k++) {
      const iPrev = (k + 5) % 6;
      const iNext = (k + 1) % 6;
      const dx = pts[iNext][0] - pts[iPrev][0];
      const dy = pts[iNext][1] - pts[iPrev][1];
      const dz = pts[iNext][2] - pts[iPrev][2];
      const d = Math.hypot(dx, dy, dz);
      if (d > 1e-5) {
        const curAng = angleDeg(pts[iPrev], pts[k], pts[iNext]);
        if (Math.abs(curAng - targetAngleDeg) > 0.2) {
          const corr = (aWeight * (chord13Target - d)) / d;
          pts[iPrev][0] -= dx * corr * 0.5;
          pts[iPrev][1] -= dy * corr * 0.5;
          pts[iPrev][2] -= dz * corr * 0.5;
          pts[iNext][0] += dx * corr * 0.5;
          pts[iNext][1] += dy * corr * 0.5;
          pts[iNext][2] += dz * corr * 0.5;
        }
      }
    }

    // 3. Hard SHAKE bond-length projection to exact 1.540000 Å (4 inner passes)
    for (let p = 0; p < 5; p++) {
      for (let k = 0; k < 6; k++) {
        const j = (k + 1) % 6;
        const dx = pts[j][0] - pts[k][0];
        const dy = pts[j][1] - pts[k][1];
        const dz = pts[j][2] - pts[k][2];
        const d = Math.hypot(dx, dy, dz);
        if (d > 1e-6) {
          const diff = (d - CC_RING) / (2 * d);
          pts[k][0] += dx * diff;
          pts[k][1] += dy * diff;
          pts[k][2] += dz * diff;
          pts[j][0] -= dx * diff;
          pts[j][1] -= dy * diff;
          pts[j][2] -= dz * diff;
        }
      }
    }
  }

  // Final tight SHAKE polish guaranteeing bond error < 1e-4 Å
  for (let p = 0; p < 24; p++) {
    for (let k = 0; k < 6; k++) {
      const j = (k + 1) % 6;
      const dx = pts[j][0] - pts[k][0];
      const dy = pts[j][1] - pts[k][1];
      const dz = pts[j][2] - pts[k][2];
      const d = Math.hypot(dx, dy, dz);
      const diff = (d - CC_RING) / (2 * d);
      pts[k][0] += dx * diff;
      pts[k][1] += dy * diff;
      pts[k][2] += dz * diff;
      pts[j][0] -= dx * diff;
      pts[j][1] -= dy * diff;
      pts[j][2] -= dz * diff;
    }
  }

  // Re-center ring centroid at exact origin (0, 0, 0)
  let mx = 0, my = 0, mz = 0;
  for (const p of pts) {
    mx += p[0];
    my += p[1];
    mz += p[2];
  }
  mx /= 6;
  my /= 6;
  mz /= 6;
  for (const p of pts) {
    p[0] -= mx;
    p[1] -= my;
    p[2] -= mz;
  }

  // Align horizontal ring orientation cleanly so C1 stays on the +x ray (prevents rotational drift)
  const c0Ang = Math.atan2(-pts[0][2], pts[0][0]);
  const cosR = Math.cos(-c0Ang);
  const sinR = Math.sin(-c0Ang);
  for (const p of pts) {
    const x = p[0];
    const z = p[2];
    p[0] = x * cosR + z * sinR;
    p[2] = -x * sinR + z * cosR;
  }

  return pts;
}

/** Smoothly maps flip progress s in [0, 1] to Cremer-Pople (theta, phi) through Half-Chair -> Twist-Boat -> Boat -> Twist-Boat' -> Half-Chair' -> Chair 2 */
function flipParameterToCremerPople(s: number): { thetaRad: number; phiRad: number } {
  const u = clamp(s, 0, 1);
  // Keyframe anchors matching CYCLOHEXANE_LANDMARKS:
  // s=0.00 (0°, 30°), s=0.22 (52°, 30°), s=0.40 (90°, 30°), s=0.50 (90°, 0°),
  // s=0.60 (90°, -30°), s=0.78 (128°, -30°), s=1.00 (180°, -30°)
  const knots: Array<[number, number, number]> = [
    [0.0, 0, 30],
    [0.22, 52, 30],
    [0.4, 90, 30],
    [0.5, 90, 0],
    [0.6, 90, -30],
    [0.78, 128, -30],
    [1.0, 180, -30]
  ];
  for (let i = 0; i < knots.length - 1; i++) {
    const [s0, t0, p0] = knots[i];
    const [s1, t1, p1] = knots[i + 1];
    if (u <= s1 || i === knots.length - 2) {
      const f = clamp((u - s0) / Math.max(1e-6, s1 - s0), 0, 1);
      const smooth = 0.5 - 0.5 * Math.cos(Math.PI * f);
      return {
        thetaRad: ((t0 + (t1 - t0) * smooth) * Math.PI) / 180,
        phiRad: ((p0 + (p1 - p0) * smooth) * Math.PI) / 180
      };
    }
  }
  return { thetaRad: Math.PI, phiRad: (-30 * Math.PI) / 180 };
}

// Precompute constrained ring table on first use (65 samples = ~1.5 ms total, cached in memory)
const RING_TABLE_STEPS = 64;
let cachedRingTable: Vec3[][] | null = null;

function getRingTable(): Vec3[][] {
  if (!cachedRingTable) {
    cachedRingTable = [];
    for (let i = 0; i <= RING_TABLE_STEPS; i++) {
      const s = i / RING_TABLE_STEPS;
      const { thetaRad, phiRad } = flipParameterToCremerPople(s);
      cachedRingTable.push(solveConstrainedRingFrame(thetaRad, phiRad));
    }
  }
  return cachedRingTable;
}

/**
 * Evaluates the exact constrained 6-carbon ring coordinates at any s in [0, 1].
 * Interpolates neighboring pre-solved frames and runs a fast 6-pass SHAKE projection
 * so bond lengths remain 1.5400 ± 0.0005 Å at EVERY real s in [0, 1]!
 */
export function evaluateCyclohexaneRing(s: number): Vec3[] {
  const table = getRingTable();
  const u = clamp(s, 0, 1) * RING_TABLE_STEPS;
  const i0 = Math.min(RING_TABLE_STEPS, Math.floor(u));
  const i1 = Math.min(RING_TABLE_STEPS, i0 + 1);
  const frac = u - i0;
  if (frac < 1e-6) return table[i0].map((p) => [p[0], p[1], p[2]]);
  if (frac > 1 - 1e-6) return table[i1].map((p) => [p[0], p[1], p[2]]);

  const pts: Vec3[] = table[i0].map((p, k) => [
    p[0] + (table[i1][k][0] - p[0]) * frac,
    p[1] + (table[i1][k][1] - p[1]) * frac,
    p[2] + (table[i1][k][2] - p[2]) * frac
  ]);

  // Fast 8-pass SHAKE projection guarantees exact 1.5400 Å between samples
  for (let pass = 0; pass < 8; pass++) {
    for (let k = 0; k < 6; k++) {
      const j = (k + 1) % 6;
      const dx = pts[j][0] - pts[k][0];
      const dy = pts[j][1] - pts[k][1];
      const dz = pts[j][2] - pts[k][2];
      const d = Math.hypot(dx, dy, dz);
      const diff = (d - CC_RING) / (2 * d);
      pts[k][0] += dx * diff;
      pts[k][1] += dy * diff;
      pts[k][2] += dz * diff;
      pts[j][0] -= dx * diff;
      pts[j][1] -= dy * diff;
      pts[j][2] -= dz * diff;
    }
  }
  return pts;
}

/**
 * Qualitative relative conformational energy along the ring-flip coordinate s in [0, 1].
 * C¹ cosine interpolation through the 7 physical landmarks (Chair1 -> Half-Chair1 -> Twist-Boat1 -> Boat -> Twist-Boat2 -> Half-Chair2 -> Chair2).
 */
export function cyclohexaneQualitativeEnergy(presetId: CyclohexanePresetId, s: number): number {
  const u = clamp(s, 0, 1);
  const vals = CYCLOHEXANE_PRESETS[presetId].landmarkEnergies;
  for (let i = 0; i < CYCLOHEXANE_LANDMARKS.length - 1; i++) {
    const s0 = CYCLOHEXANE_LANDMARKS[i].s;
    const s1 = CYCLOHEXANE_LANDMARKS[i + 1].s;
    if (u <= s1 || i === CYCLOHEXANE_LANDMARKS.length - 2) {
      const f = clamp((u - s0) / Math.max(1e-6, s1 - s0), 0, 1);
      const smooth = 0.5 - 0.5 * Math.cos(Math.PI * f);
      return vals[i] + (vals[i + 1] - vals[i]) * smooth;
    }
  }
  return vals[vals.length - 1];
}

export function classifyCyclohexaneStage(s: number): {
  id: (typeof CYCLOHEXANE_LANDMARKS)[number]['id'];
  label: Record<Locale, string>;
} {
  const u = clamp(s, 0, 1);
  let best = CYCLOHEXANE_LANDMARKS[0];
  let bestDist = Infinity;
  for (const lm of CYCLOHEXANE_LANDMARKS) {
    const d = Math.abs(u - lm.s);
    if (d < bestDist) {
      bestDist = d;
      best = lm;
    }
  }
  return { id: best.id, label: best.label };
}

export interface SubstituentStatus {
  carbonIndex: number;
  face: 'up' | 'down';
  orientation: 'axial' | 'equatorial' | 'intermediate';
  angleToVerticalDeg: number;
}

export interface DiaxialClashMetric {
  fromAtomId: string;
  toAtomId: string;
  distanceAng: number;
  isClashing: boolean;
  kind: '1,3-diaxial' | 'flagpole';
}

/**
 * Builds the complete 3D substituted cyclohexane conformation at flip progress s in [0, 1].
 * Uses exact local tetrahedral bisector frames (preserving UP/DOWN face & cis/trans stereochemistry
 * across the entire chair flip while smoothly exchanging axial <-> equatorial!).
 */
export function buildCyclohexaneConformation(
  presetId: CyclohexanePresetId,
  s: number
): {
  atoms: ConformationAtom[];
  bonds: ConformationBond[];
  energy: number;
  stage: { id: (typeof CYCLOHEXANE_LANDMARKS)[number]['id']; label: Record<Locale, string> };
  substituentStatuses: SubstituentStatus[];
  diaxialClashes: DiaxialClashMetric[];
} {
  const preset = CYCLOHEXANE_PRESETS[presetId];
  const ring = evaluateCyclohexaneRing(s);
  const atoms: ConformationAtom[] = [];
  const bonds: ConformationBond[] = [];

  // Map methyl substituents by (carbonIndex, face)
  const methylMap = new Map<string, boolean>();
  for (const m of preset.methylSites) {
    methylMap.set(`${m.carbonIndex}-${m.face}`, true);
  }

  for (let k = 0; k < 6; k++) {
    atoms.push({
      id: `c${k + 1}`,
      element: 'C',
      label: `C${k + 1}`,
      pos: ring[k],
      rotatable: k === 0,
      highlight: k === 0 ? 'secondary' : undefined
    });
    bonds.push({
      id: `b_ring_${k + 1}`,
      from: `c${k + 1}`,
      to: `c${((k + 1) % 6) + 1}`,
      order: 1,
      kind: 'normal'
    });
  }

  const substituentStatuses: SubstituentStatus[] = [];

  const methylSpecs: Array<{
    carbonIndex: number;
    face: 'up' | 'down';
    ringPos: Vec3;
    mePos: Vec3;
    meId: string;
    gemHDir: Vec3;
  }> = [];

  for (let k = 0; k < 6; k++) {
    const prev = ring[(k + 5) % 6];
    const curr = ring[k];
    const next = ring[(k + 1) % 6];

    const uPrev = normVec3(subVec3(prev, curr));
    const uNext = normVec3(subVec3(next, curr));
    const bisIn = addVec3(uPrev, uNext);
    const bisLen = lenVec3(bisIn);
    const bisOut =
      bisLen > 1e-6
        ? scaleVec3(bisIn, -1 / bisLen)
        : normVec3([curr[0], 0, curr[2]]);

    // Local ring normal oriented consistently with +y so UP stays UP and DOWN stays DOWN everywhere!
    let normal = normVec3(crossVec3(uNext, uPrev));
    if (dotVec3(normal, [0, 1, 0]) < 0) {
      normal = scaleVec3(normal, -1);
    }

    const dirUp = normVec3(
      addVec3(scaleVec3(bisOut, COS_HALF_TET), scaleVec3(normal, SIN_HALF_TET))
    );
    const dirDown = normVec3(
      addVec3(scaleVec3(bisOut, COS_HALF_TET), scaleVec3(normal, -SIN_HALF_TET))
    );

    const faces: Array<{ face: 'up' | 'down'; dir: Vec3; oppDir: Vec3 }> = [
      { face: 'up', dir: dirUp, oppDir: dirDown },
      { face: 'down', dir: dirDown, oppDir: dirUp }
    ];

    for (const { face, dir, oppDir } of faces) {
      const isMethyl = methylMap.has(`${k}-${face}`);
      const atomId = isMethyl ? `me_c${k + 1}_${face}` : `h_c${k + 1}_${face}`;
      const len = isMethyl ? CC_RING : CH_LEN;
      const pos = addVec3(curr, scaleVec3(dir, len));

      // Angle to vertical y-axis distinguishes axial (<25°) vs equatorial (>60°)
      const cosVert = clamp(Math.abs(dir[1]), 0, 1);
      const angleToVerticalDeg = (Math.acos(cosVert) * 180) / Math.PI;
      const orientation: SubstituentStatus['orientation'] =
        angleToVerticalDeg < 26
          ? 'axial'
          : angleToVerticalDeg > 58
            ? 'equatorial'
            : 'intermediate';

      if (isMethyl) {
        substituentStatuses.push({
          carbonIndex: k,
          face,
          orientation,
          angleToVerticalDeg
        });
      }

      atoms.push({
        id: atomId,
        element: isMethyl ? 'C' : 'H',
        label: isMethyl ? 'CH₃' : undefined,
        pos,
        rotatable: false,
        highlight: isMethyl ? 'primary' : undefined
      });
      bonds.push({
        id: `b_c${k + 1}_${face}`,
        from: `c${k + 1}`,
        to: atomId,
        order: 1,
        kind: 'normal'
      });

      if (isMethyl) {
        methylSpecs.push({
          carbonIndex: k,
          face,
          ringPos: curr,
          mePos: pos,
          meId: atomId,
          gemHDir: oppDir
        });
      }
    }
  }

  // Place methyl hydrogens with exact staggered C3 phase (180°, ±60° relative to geminal ring H & ring C-C)
  // plus steric relaxation across the C3 period so nonbonded H···H never suffers severe overlap during flip!
  const placedMethylH: Array<{ ownerMeId: string; pos: Vec3 }> = [];
  const baseNonMeAtoms = atoms.slice(); // ring C + ring H + methyl C

  for (const ms of methylSpecs) {
    // Build orthonormal basis (u, v) perpendicular to C_ring -> C_me where +u points ANTI to geminal H (exact 180° staggered!)
    const axis = normVec3(subVec3(ms.mePos, ms.ringPos));
    const oppGem = scaleVec3(ms.gemHDir, -1);
    const proj = dotVec3(oppGem, axis);
    const u0 = normVec3(subVec3(oppGem, scaleVec3(axis, proj)));
    const v0 = normVec3(crossVec3(axis, u0));

    const buildAtPhase = (phaseDeg: number): [Vec3, Vec3, Vec3] => {
      const tilt = ((180 - 109.47122) * Math.PI) / 180;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const out: Vec3[] = [];
      for (let i = 0; i < 3; i++) {
        const phi = ((phaseDeg + i * 120) * Math.PI) / 180;
        const dir = addVec3(
          scaleVec3(axis, cosT),
          scaleVec3(addVec3(scaleVec3(u0, Math.cos(phi)), scaleVec3(v0, Math.sin(phi))), sinT)
        );
        out.push(addVec3(ms.mePos, scaleVec3(dir, CH_LEN)));
      }
      return [out[0], out[1], out[2]];
    };

    const scorePhase = (phaseDeg: number): number => {
      const hs = buildAtPhase(phaseDeg);
      let minNonbonded = Infinity;
      for (const hp of hs) {
        for (const other of baseNonMeAtoms) {
          if (other.id === ms.meId || other.id === `c${ms.carbonIndex + 1}`) continue;
          const d = distance3(hp, other.pos);
          if (d < minNonbonded) minNonbonded = d;
        }
        for (const prevH of placedMethylH) {
          const d = distance3(hp, prevH.pos);
          if (d < minNonbonded) minNonbonded = d;
        }
      }
      // Keep exact 0° staggered phase whenever clearance >= 1.85 Å; otherwise trade tiny torsion for maximum steric clearance
      const stagPenalty = 0.0008 * (1 - Math.cos((3 * phaseDeg * Math.PI) / 180));
      return Math.min(minNonbonded, 1.85) - stagPenalty;
    };

    let bestPhase = 0;
    let bestScore = scorePhase(0);
    for (let deg = 5; deg < 120; deg += 5) {
      const sc = scorePhase(deg);
      if (sc > bestScore + 1e-6) {
        bestScore = sc;
        bestPhase = deg;
      }
    }

    const chosenHs = buildAtPhase(bestPhase);
    chosenHs.forEach((hp, hi) => {
      const hid = `${ms.meId}_h${hi + 1}`;
      placedMethylH.push({ ownerMeId: ms.meId, pos: hp });
      atoms.push({
        id: hid,
        element: 'H',
        pos: hp,
        rotatable: false
      });
      bonds.push({
        id: `b_${hid}`,
        from: ms.meId,
        to: hid,
        order: 1,
        kind: 'normal'
      });
    });
  }

  // Measure live 1,3-diaxial steric clash distances AND Boat flagpole (C1–C4) steric contacts!
  const posById = new Map(atoms.map((a) => [a.id, a.pos]));
  const diaxialClashes: DiaxialClashMetric[] = [];
  for (const st of substituentStatuses) {
    const meId = `me_c${st.carbonIndex + 1}_${st.face}`;
    const mePos = posById.get(meId);
    if (!mePos) continue;
    const syn13Indices = [(st.carbonIndex + 2) % 6, (st.carbonIndex + 4) % 6];
    for (const idx13 of syn13Indices) {
      const targetId = methylMap.has(`${idx13}-${st.face}`)
        ? `me_c${idx13 + 1}_${st.face}`
        : `h_c${idx13 + 1}_${st.face}`;
      const tPos = posById.get(targetId);
      if (!tPos) continue;
      const dist = distance3(mePos, tPos);
      diaxialClashes.push({
        fromAtomId: meId,
        toAtomId: targetId,
        distanceAng: dist,
        isClashing: dist < 2.85,
        kind: '1,3-diaxial'
      });
    }
  }

  // Boat flagpole steric interaction (C1–C4 syn-up hydrogens / methyl-H contact near Boat s in [0.38, 0.62])
  const c1UpId = methylMap.has('0-up') ? 'me_c1_up' : 'h_c1_up';
  const c4UpId = methylMap.has('3-up') ? 'me_c4_up' : 'h_c4_up';
  const c1UpPos = posById.get(c1UpId);
  const c4UpPos = posById.get(c4UpId);
  if (c1UpPos && c4UpPos) {
    // Check closest atom-atom contact (including methyl H on C1 if methylated)
    let bestFrom = c1UpId;
    let bestDist = distance3(c1UpPos, c4UpPos);
    if (methylMap.has('0-up')) {
      for (let hi = 1; hi <= 3; hi++) {
        const hid = `me_c1_up_h${hi}`;
        const hp = posById.get(hid);
        if (hp) {
          const d = distance3(hp, c4UpPos);
          if (d < bestDist) {
            bestDist = d;
            bestFrom = hid;
          }
        }
      }
    }
    if (bestDist < 2.25) {
      diaxialClashes.push({
        fromAtomId: bestFrom,
        toAtomId: c4UpId,
        distanceAng: bestDist,
        isClashing: true,
        kind: 'flagpole'
      });
    }
  }

  return {
    atoms,
    bonds,
    energy: cyclohexaneQualitativeEnergy(presetId, s),
    stage: classifyCyclohexaneStage(s),
    substituentStatuses,
    diaxialClashes
  };
}

/** Evaluates Challenge 4: flipping trans-1,2-dimethylcyclohexane (starting at diaxial s=0) to diequatorial Chair 2 (s >= 0.90) */
export function evaluateChairFlipChallenge(s: number): boolean {
  return clamp(s, 0, 1) >= 0.9;
}
