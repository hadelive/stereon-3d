import { Locale } from '../i18n';
import { Vec3 } from './types';

export interface VseprSolved {
  sn: number;
  x: number;
  e: number;
  formula: string;
  hybrid: string;
  electronGeo: Record<Locale, string>;
  molecularGeo: Record<Locale, string>;
  /** Exact angle in degrees between bondDirs[0] and bondDirs[1] */
  angleDeg: number;
  angleText: string;
  polar: boolean;
  bondDirs: Vec3[];
  loneDirs: Vec3[];
  dipoleDir?: Vec3;
}

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

export function angleBetweenVec3(a: Vec3, b: Vec3): number {
  const ua = norm(a);
  const ub = norm(b);
  const dot = Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2]));
  return (Math.acos(dot) * 180) / Math.PI;
}

/**
 * Checks whether a (bonding domains X, lone pairs E) pair is a chemically supported
 * VSEPR configuration with at least 2 bonding domains (so bond angles are well-defined)
 * and steric number SN = X + E in [2..6].
 */
export function isValidVseprConfig(x: number, e: number): boolean {
  const sn = x + e;
  if (x < 2 || e < 0 || sn < 2 || sn > 6) return false;
  if (sn === 2) return e === 0;
  if (sn === 3) return e <= 1;
  if (sn === 4) return e <= 2;
  if (sn === 5) return e <= 3;
  if (sn === 6) return e <= 2;
  return false;
}

/**
 * Computes physically consistent VSEPR bond/lone-pair directions for all supported
 * AXmEn geometries (SN = 2..6, X >= 2).
 *
 * Invariant:
 * - bondDirs.length === x
 * - loneDirs.length === e
 * - bondDirs[0] and bondDirs[1] ALWAYS form an adjacent (minimal-angle) bond pair
 * - angleDeg matches angleBetweenVec3(bondDirs[0], bondDirs[1]) to < 0.05°
 */
export function solveVsepr(rawX: number, rawE: number): VseprSolved {
  // Clamp defensively to valid VSEPR domain space
  const x = Math.max(2, Math.min(6, Math.round(rawX)));
  const maxE = x === 2 ? 3 : x === 3 ? 2 : x === 4 ? 2 : x === 5 ? 1 : 0;
  const e = Math.max(0, Math.min(maxE, 6 - x, Math.round(rawE)));
  const sn = x + e;
  const sub = (n: number) => (n <= 1 ? '' : String(n).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]));
  const formula = `AX${sub(x)}${e > 0 ? `E${sub(e)}` : ''}`;

  const finalize = (
    spec: Omit<VseprSolved, 'sn' | 'x' | 'e' | 'formula' | 'angleDeg' | 'angleText'> & {
      extraAngleNote?: string;
    }
  ): VseprSolved => {
    const measured = angleBetweenVec3(spec.bondDirs[0], spec.bondDirs[1]);
    const rounded = Math.round(measured * 10) / 10;
    return {
      sn,
      x,
      e,
      formula,
      hybrid: spec.hybrid,
      electronGeo: spec.electronGeo,
      molecularGeo: spec.molecularGeo,
      angleDeg: rounded,
      angleText: spec.extraAngleNote ? `${rounded.toFixed(1)}° / ${spec.extraAngleNote}` : `${rounded.toFixed(1)}°`,
      polar: spec.polar,
      bondDirs: spec.bondDirs,
      loneDirs: spec.loneDirs,
      dipoleDir: spec.dipoleDir
    };
  };

  if (sn === 2) {
    return finalize({
      hybrid: 'sp',
      electronGeo: { vi: 'Đường thẳng', en: 'Linear' },
      molecularGeo: { vi: 'Đường thẳng', en: 'Linear' },
      polar: false,
      bondDirs: [[-1, 0, 0], [1, 0, 0]],
      loneDirs: []
    });
  }

  if (sn === 3) {
    if (e === 0) {
      return finalize({
        hybrid: 'sp²',
        electronGeo: { vi: 'Tam giác phẳng', en: 'Trigonal planar' },
        molecularGeo: { vi: 'Tam giác phẳng', en: 'Trigonal planar' },
        polar: false,
        bondDirs: [
          [0, 1, 0],
          [Math.sin(degToRad(120)), Math.cos(degToRad(120)), 0],
          [-Math.sin(degToRad(120)), Math.cos(degToRad(120)), 0]
        ],
        loneDirs: []
      });
    }
    // AX2E (118.0° bent)
    const half = degToRad(118 / 2);
    return finalize({
      hybrid: 'sp²',
      electronGeo: { vi: 'Tam giác phẳng', en: 'Trigonal planar' },
      molecularGeo: { vi: 'Góc (Chữ V)', en: 'Bent' },
      polar: true,
      bondDirs: [
        norm([Math.sin(half), -Math.cos(half), 0]),
        norm([-Math.sin(half), -Math.cos(half), 0])
      ],
      loneDirs: [[0, 1, 0]],
      dipoleDir: [0, 1, 0]
    });
  }

  if (sn === 4) {
    if (e === 0) {
      // Exact tetrahedral: cos(109.4712°) = -1/3
      const s = Math.sqrt(8 / 9);
      return finalize({
        hybrid: 'sp³',
        electronGeo: { vi: 'Tứ diện đều', en: 'Tetrahedral' },
        molecularGeo: { vi: 'Tứ diện đều', en: 'Tetrahedral' },
        polar: false,
        bondDirs: [
          [0, 1, 0],
          norm([0, -1 / 3, s]),
          norm([s * Math.sin(degToRad(120)), -1 / 3, s * Math.cos(degToRad(120))]),
          norm([s * Math.sin(degToRad(240)), -1 / 3, s * Math.cos(degToRad(240))])
        ],
        loneDirs: []
      });
    }
    if (e === 1) {
      // AX3E (NH3): exact 107.0° between every pair of N-H bonds!
      // 1.5*cos^2(alpha) - 0.5 = cos(107°) => cos(alpha) = sqrt((cos(107°) + 0.5)/1.5)
      const cosA = Math.sqrt((Math.cos(degToRad(107.0)) + 0.5) / 1.5);
      const sinA = Math.sqrt(1 - cosA * cosA);
      return finalize({
        hybrid: 'sp³',
        electronGeo: { vi: 'Tứ diện', en: 'Tetrahedral' },
        molecularGeo: { vi: 'Tháp tam giác', en: 'Trigonal pyramidal' },
        polar: true,
        bondDirs: [
          norm([0, -cosA, sinA]),
          norm([sinA * Math.sin(degToRad(120)), -cosA, sinA * Math.cos(degToRad(120))]),
          norm([sinA * Math.sin(degToRad(240)), -cosA, sinA * Math.cos(degToRad(240))])
        ],
        loneDirs: [[0, 1, 0]],
        dipoleDir: [0, 1, 0]
      });
    }
    // AX2E2 (H2O): exact 104.5° bent
    const half = degToRad(104.5 / 2);
    return finalize({
      hybrid: 'sp³',
      electronGeo: { vi: 'Tứ diện', en: 'Tetrahedral' },
      molecularGeo: { vi: 'Góc (Chữ V)', en: 'Bent' },
      polar: true,
      bondDirs: [
        norm([Math.sin(half), -Math.cos(half), 0]),
        norm([-Math.sin(half), -Math.cos(half), 0])
      ],
      loneDirs: [norm([0, 0.56, 0.83]), norm([0, 0.56, -0.83])],
      dipoleDir: [0, 1, 0]
    });
  }

  if (sn === 5) {
    if (e === 0) {
      // AX5: adjacent axial-equatorial pair [0,1,0] & [1,0,0] = exact 90.0°
      return finalize({
        hybrid: 'sp³d*',
        electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        molecularGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        extraAngleNote: '120°',
        polar: false,
        bondDirs: [[0, 1, 0], [1, 0, 0], [0, -1, 0], [-0.5, 0, 0.866025], [-0.5, 0, -0.866025]],
        loneDirs: []
      });
    }
    if (e === 1) {
      // AX4E (SF4 seesaw): equatorial pair 101.6°, axial pair 173.1°
      const eqHalf = degToRad(101.6 / 2);
      const axTilt = degToRad(3.45);
      return finalize({
        hybrid: 'sp³d*',
        electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        molecularGeo: { vi: 'Bập bênh (Seesaw)', en: 'Seesaw' },
        extraAngleNote: '173.1°',
        polar: true,
        bondDirs: [
          norm([-Math.cos(eqHalf), 0, Math.sin(eqHalf)]),
          norm([-Math.cos(eqHalf), 0, -Math.sin(eqHalf)]),
          norm([-Math.sin(axTilt), Math.cos(axTilt), 0]),
          norm([-Math.sin(axTilt), -Math.cos(axTilt), 0])
        ],
        loneDirs: [[1, 0, 0]],
        dipoleDir: [-1, 0, 0]
      });
    }
    if (e === 2) {
      // AX3E2 (ClF3 T-shaped): adjacent axial-equatorial pair = exact 87.5°!
      const tilt = degToRad(2.5); // angle from +x toward +y is 90° - 2.5° = 87.5°
      return finalize({
        hybrid: 'sp³d*',
        electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
        molecularGeo: { vi: 'Chữ T', en: 'T-shaped' },
        polar: true,
        bondDirs: [
          [1, 0, 0],
          norm([Math.sin(tilt), Math.cos(tilt), 0]),
          norm([Math.sin(tilt), -Math.cos(tilt), 0])
        ],
        loneDirs: [norm([-0.5, 0, 0.866025]), norm([-0.5, 0, -0.866025])],
        dipoleDir: [1, 0, 0]
      });
    }
    // AX2E3 (XeF2 linear): exact 180.0°
    return finalize({
      hybrid: 'sp³d*',
      electronGeo: { vi: 'Lưỡng tháp tam giác', en: 'Trigonal bipyramidal' },
      molecularGeo: { vi: 'Đường thẳng', en: 'Linear' },
      polar: false,
      bondDirs: [[0, 1, 0], [0, -1, 0]],
      loneDirs: [[1, 0, 0], norm([-0.5, 0, 0.866025]), norm([-0.5, 0, -0.866025])]
    });
  }

  // SN = 6
  if (e === 0) {
    // AX6 (SF6): bondDirs[0] & bondDirs[1] are adjacent (cis, 90.0°)!
    return finalize({
      hybrid: 'sp³d²*',
      electronGeo: { vi: 'Bát diện đều', en: 'Octahedral' },
      molecularGeo: { vi: 'Bát diện đều', en: 'Octahedral' },
      polar: false,
      bondDirs: [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
      loneDirs: []
    });
  }
  if (e === 1) {
    // AX5E (BrF5 square pyramidal): axial-basal angle = exact 84.8°!
    const basalDip = degToRad(5.2); // angle from [0,-1,0] to [cos(5.2°), -sin(5.2°), 0] is 84.8°
    return finalize({
      hybrid: 'sp³d²*',
      electronGeo: { vi: 'Bát diện', en: 'Octahedral' },
      molecularGeo: { vi: 'Tháp vuông', en: 'Square pyramidal' },
      polar: true,
      bondDirs: [
        [0, -1, 0],
        norm([Math.cos(basalDip), -Math.sin(basalDip), 0]),
        norm([-Math.cos(basalDip), -Math.sin(basalDip), 0]),
        norm([0, -Math.sin(basalDip), Math.cos(basalDip)]),
        norm([0, -Math.sin(basalDip), -Math.cos(basalDip)])
      ],
      loneDirs: [[0, 1, 0]],
      dipoleDir: [0, 1, 0]
    });
  }
  // AX4E2 (XeF4 square planar): bondDirs[0] & bondDirs[1] are adjacent (cis, 90.0°)!
  return finalize({
    hybrid: 'sp³d²*',
    electronGeo: { vi: 'Bát diện', en: 'Octahedral' },
    molecularGeo: { vi: 'Vuông phẳng', en: 'Square planar' },
    polar: false,
    bondDirs: [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]],
    loneDirs: [[0, 1, 0], [0, -1, 0]]
  });
}
