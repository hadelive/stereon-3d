import { Vec3 } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/**
 * Maps reaction progress t in [0, 1] onto a normalized parameter s in [0, 1]
 * such that s(0) = 0, s(tsT) = 0.5, and s(1) = 1 smoothly.
 */
export function warpToTs(t: number, tsT = 0.5): number {
  const x = clamp(t, 0, 1);
  if (Math.abs(tsT - 0.5) < 1e-6) return x;
  if (x <= tsT) {
    return 0.5 * (x / Math.max(1e-6, tsT));
  }
  return 0.5 + 0.5 * ((x - tsT) / Math.max(1e-6, 1 - tsT));
}

/**
 * Quadratic Bezier interpolation through 3 keyframe 3D points (Reactant -> TS -> Product)
 * with smooth S-curve easing along t. When tsT is supplied, passes exactly through pMid at t = tsT.
 */
export function bezier3(p0: Vec3, pMid: Vec3, p1: Vec3, t: number, tsT = 0.5): Vec3 {
  const s = smootherstep(0, 1, warpToTs(t, tsT));
  const ctrl: Vec3 = [
    2 * pMid[0] - 0.5 * (p0[0] + p1[0]),
    2 * pMid[1] - 0.5 * (p0[1] + p1[1]),
    2 * pMid[2] - 0.5 * (p0[2] + p1[2])
  ];
  const u = 1 - s;
  return [
    u * u * p0[0] + 2 * u * s * ctrl[0] + s * s * p1[0],
    u * u * p0[1] + 2 * u * s * ctrl[1] + s * s * p1[1],
    u * u * p0[2] + 2 * u * s * ctrl[2] + s * s * p1[2]
  ];
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scaleVec3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}

export function lenVec3(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function normVec3(a: Vec3): Vec3 {
  const l = lenVec3(a);
  if (l < 1e-8) return [0, 1, 0];
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function distance3(a: Vec3, b: Vec3): number {
  return lenVec3(subVec3(a, b));
}

/** Angle A-B-C in degrees */
export function angleDeg(a: Vec3, b: Vec3, c: Vec3): number {
  const u = normVec3(subVec3(a, b));
  const v = normVec3(subVec3(c, b));
  const cos = clamp(dotVec3(u, v), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Unsigned dihedral angle A-B-C-D in degrees (0..180) */
export function dihedralDeg(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  const b1 = subVec3(b, a);
  const b2 = subVec3(c, b);
  const b3 = subVec3(d, c);
  const n1 = normVec3(crossVec3(b1, b2));
  const n2 = normVec3(crossVec3(b2, b3));
  const m1 = crossVec3(n1, normVec3(b2));
  const x = dotVec3(n1, n2);
  const y = dotVec3(m1, n2);
  return Math.abs((Math.atan2(y, x) * 180) / Math.PI);
}

/**
 * Exact IUPAC Gold Book (T06406) signed dihedral/torsion angle A-B-C-D in (-180, 180].
 * Sighting down B -> C (into the screen), clockwise rotation from B->A to C->D is positive.
 * Explicitly returns NaN when the central axis B-C or either perpendicular projection is degenerate.
 */
export function signedDihedralDeg(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  const b2 = subVec3(c, b);
  const b2Len = lenVec3(b2);
  if (b2Len < 1e-6) return Number.NaN;
  const b2Hat: Vec3 = [b2[0] / b2Len, b2[1] / b2Len, b2[2] / b2Len];

  const u = subVec3(a, b);
  const v = subVec3(d, c);
  const uDot = dotVec3(u, b2Hat);
  const vDot = dotVec3(v, b2Hat);
  const uPerp: Vec3 = [u[0] - uDot * b2Hat[0], u[1] - uDot * b2Hat[1], u[2] - uDot * b2Hat[2]];
  const vPerp: Vec3 = [v[0] - vDot * b2Hat[0], v[1] - vDot * b2Hat[1], v[2] - vDot * b2Hat[2]];

  const uLen = lenVec3(uPerp);
  const vLen = lenVec3(vPerp);
  if (uLen < 1e-6 || vLen < 1e-6) return Number.NaN;

  const uHat: Vec3 = [uPerp[0] / uLen, uPerp[1] / uLen, uPerp[2] / uLen];
  const vHat: Vec3 = [vPerp[0] / vLen, vPerp[1] / vLen, vPerp[2] / vLen];

  const x = dotVec3(uHat, vHat);
  const y = dotVec3(crossVec3(uHat, vHat), b2Hat);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  if (!Number.isFinite(deg)) return Number.NaN;
  return deg <= -180 + 1e-9 ? 180 : deg;
}

/**
 * Exact Rodrigues rigid-body rotation of `point` around a line through `origin`
 * along unit vector `axisUnit` by `angleRad` (right-hand rule, det R = +1).
 */
export function rotateAroundAxis(
  point: Vec3,
  origin: Vec3,
  axisUnit: Vec3,
  angleRad: number
): Vec3 {
  const px = point[0] - origin[0];
  const py = point[1] - origin[1];
  const pz = point[2] - origin[2];
  const [kx, ky, kz] = axisUnit;
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const dot = kx * px + ky * py + kz * pz;
  const cx = ky * pz - kz * py;
  const cy = kz * px - kx * pz;
  const cz = kx * py - ky * px;
  return [
    origin[0] + px * cosA + cx * sinA + kx * dot * (1 - cosA),
    origin[1] + py * cosA + cy * sinA + ky * dot * (1 - cosA),
    origin[2] + pz * cosA + cz * sinA + kz * dot * (1 - cosA)
  ];
}

/**
 * Exact Cahn-Ingold-Prelog (R/S) stereocenter handedness from 3D coordinates.
 * Pass the 4 substituent positions in strictly decreasing CIP priority order (p1 > p2 > p3 > p4).
 * Standard right-handed Cartesian basis:
 * Looking down center -> p4 (p4 away from viewer), clockwise 1->2->3 = 'R', counterclockwise = 'S'.
 */
export function cipHandedness(
  center: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  p4: Vec3
): 'R' | 'S' {
  const v1 = subVec3(p1, center);
  const v2 = subVec3(p2, center);
  const v3 = subVec3(p3, center);
  const v4 = subVec3(p4, center);
  const a = subVec3(v1, v4);
  const b = subVec3(v2, v4);
  const c = subVec3(v3, v4);
  const det = dotVec3(crossVec3(a, b), c);
  return det < 0 ? 'R' : 'S';
}

/**
 * Generates 3 tetrahedral substituent positions around `centerPos` bonded to `parentPos`
 * at exact tetrahedral angle (109.5 deg, default bond length 1.09 Å).
 * Uses a continuous explicit reference vector (`refVec`) so local frames never flip mid-trajectory.
 */
export function tetrahedralTriad(
  parentPos: Vec3,
  centerPos: Vec3,
  phaseDeg = 0,
  bondLen = 1.09,
  refVec?: Vec3,
  angleFromBackDeg = 109.5
): [Vec3, Vec3, Vec3] {
  const axis = normVec3(subVec3(centerPos, parentPos));
  let ref: Vec3;
  if (refVec && Math.abs(dotVec3(axis, normVec3(refVec))) < 0.96) {
    ref = normVec3(refVec);
  } else {
    // Continuous fallback away from axis
    ref = Math.abs(axis[0]) < 0.8 ? [1, 0, 0] : Math.abs(axis[1]) < 0.8 ? [0, 1, 0] : [0, 0, 1];
  }
  const u = normVec3(crossVec3(axis, ref));
  const v = normVec3(crossVec3(axis, u));
  const tilt = ((180 - angleFromBackDeg) * Math.PI) / 180;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const out: Vec3[] = [];
  for (let i = 0; i < 3; i++) {
    const phi = ((phaseDeg + i * 120) * Math.PI) / 180;
    const dir = addVec3(
      scaleVec3(axis, cosT),
      scaleVec3(addVec3(scaleVec3(u, Math.cos(phi)), scaleVec3(v, Math.sin(phi))), sinT)
    );
    out.push(addVec3(centerPos, scaleVec3(dir, bondLen)));
  }
  return [out[0], out[1], out[2]];
}

/**
 * Generates 3 methyl hydrogens attached to methyl carbon C_me connected to parent P,
 * keeping exact tetrahedral geometry (109.5 deg, C-H = 1.09 Å) with optional continuous refVec.
 */
export function methylHydrogens(
  parentPos: Vec3,
  mePos: Vec3,
  phaseDeg = 0,
  refVec?: Vec3
): [Vec3, Vec3, Vec3] {
  return tetrahedralTriad(parentPos, mePos, phaseDeg, 1.09, refVec, 109.5);
}

/**
 * Smooth single-barrier potential energy surface with exact landmarks:
 * E(0) = 0, exact unique global maximum E(tsT) = ea (with E'(tsT) = 0), E(1) = deltaH.
 */
export function reactionEnergyCurve(ea: number, deltaH: number, tsT = 0.5): (t: number) => number {
  const peakT = clamp(tsT, 0.15, 0.85);
  return (t: number) => {
    const s = clamp(t, 0, 1);
    if (s <= peakT) {
      const u = s / peakT;
      return ea * smoothstep(0, 1, u);
    }
    const u = (s - peakT) / (1 - peakT);
    return ea + (deltaH - ea) * smoothstep(0, 1, u);
  };
}
