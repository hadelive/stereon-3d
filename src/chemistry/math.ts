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
 * Quadratic Bezier interpolation through 3 keyframe 3D points (Reactant -> TS -> Product)
 * with smooth S-curve easing along t.
 */
export function bezier3(p0: Vec3, pMid: Vec3, p1: Vec3, t: number): Vec3 {
  const s = smootherstep(0, 1, t);
  // Choose control point so that at s = 0.5, the curve passes exactly through pMid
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
 * Generates 3 methyl hydrogens attached to methyl carbon C_me connected to parent P,
 * keeping exact tetrahedral geometry (109.5 deg, C-H = 1.09 Å).
 */
export function methylHydrogens(parentPos: Vec3, mePos: Vec3, phaseDeg = 0): [Vec3, Vec3, Vec3] {
  const axis = normVec3(subVec3(mePos, parentPos));
  const ref: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = normVec3(crossVec3(axis, ref));
  const v = normVec3(crossVec3(axis, u));
  const chLen = 1.09;
  const tilt = ((180 - 109.5) * Math.PI) / 180; // angle from C->Me axis forward
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const out: Vec3[] = [];
  for (let i = 0; i < 3; i++) {
    const phi = ((phaseDeg + i * 120) * Math.PI) / 180;
    const dir = addVec3(
      scaleVec3(axis, cosT),
      scaleVec3(addVec3(scaleVec3(u, Math.cos(phi)), scaleVec3(v, Math.sin(phi))), sinT)
    );
    out.push(addVec3(mePos, scaleVec3(dir, chLen)));
  }
  return [out[0], out[1], out[2]];
}

/**
 * Smooth single-barrier potential energy surface:
 * Starts at 0, peaks at Ea around t = tsT, ends at deltaH.
 */
export function reactionEnergyCurve(ea: number, deltaH: number, tsT = 0.5): (t: number) => number {
  return (t: number) => {
    const s = clamp(t, 0, 1);
    const baseline = deltaH * smootherstep(0, 1, s);
    // Gaussian barrier centered at tsT, adjusted so exact peak is ea
    const sigma = 0.2;
    const g = Math.exp(-Math.pow((s - tsT) / sigma, 2));
    // Subtract endpoint residuals so E(0)=0 and E(1)=deltaH
    const g0 = Math.exp(-Math.pow((0 - tsT) / sigma, 2));
    const g1 = Math.exp(-Math.pow((1 - tsT) / sigma, 2));
    const gNorm = Math.max(0, g - lerp(g0, g1, s));
    const baselineAtTs = deltaH * smootherstep(0, 1, tsT);
    const peakHeight = ea - baselineAtTs;
    return baseline + peakHeight * (gNorm / (1 - lerp(g0, g1, tsT)));
  };
}
