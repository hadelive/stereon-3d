import type { Locale } from '../i18n';
import type { Vec3 } from './types';

export type HybridOrder = 1 | 2 | 3;

export type PiOverlayKind =
  | 'co2-orthogonal'
  | 'bf3-empty-p'
  | 'so2-delocalized-pi'
  | 'planar-pi'
  | 'none';

export interface HybridOverlaySpec {
  supported: boolean;
  m: HybridOrder | null;
  label: string;
  isDistortedSchematic: boolean;
  piKind: PiOverlayKind;
  idealAxes: Vec3[];
  piAxes: Vec3[];
  note: Record<Locale, string>;
}

/**
 * Normalized angular sp^m hybrid function pointing along unit axis `a`:
 * h_a(u) = (1 + sqrt(3m) * (a · u)) / sqrt(4 * pi * (m + 1)).
 * Positive forward lobe where a · u > -1/sqrt(3m); smaller negative rear lobe behind.
 */
export function evaluateHybridAmplitude(m: HybridOrder, axis: Vec3, u: Vec3): number {
  const aLen = Math.hypot(axis[0], axis[1], axis[2]) || 1;
  const uLen = Math.hypot(u[0], u[1], u[2]) || 1;
  const cosTheta =
    (axis[0] * u[0] + axis[1] * u[1] + axis[2] * u[2]) / (aLen * uLen);
  return (1 + Math.sqrt(3 * m) * cosTheta) / Math.sqrt(4 * Math.PI * (m + 1));
}

/**
 * Exact ideal orthonormal sp^m hybrid axes obeying a_i · a_j = -1/m for i !== j.
 */
export function idealHybridAxes(m: HybridOrder): Vec3[] {
  if (m === 1) {
    return [
      [-1, 0, 0],
      [1, 0, 0]
    ];
  }
  if (m === 2) {
    const s = Math.sqrt(3) / 2;
    return [
      [0, 1, 0],
      [s, -0.5, 0],
      [-s, -0.5, 0]
    ];
  }
  const s = Math.sqrt(8 / 9);
  const sin120 = Math.sqrt(3) / 2;
  return [
    [0, 1, 0],
    [0, -1 / 3, s],
    [s * sin120, -1 / 3, -0.5 * s],
    [-s * sin120, -1 / 3, -0.5 * s]
  ];
}

/**
 * Builds lathe radius/height profile along +Y for the positive forward lobe and
 * negative rear lobe of an sp^m hybrid orbital (exact polar curve r(alpha) = scale * |h_a(cos alpha)|).
 */
export function buildHybridLatheProfiles(
  m: HybridOrder,
  scale = 1.95,
  steps = 36
): {
  positive: Array<[number, number]>;
  negative: Array<[number, number]>;
} {
  const positive: Array<[number, number]> = [];
  const negative: Array<[number, number]> = [];
  const nodeCos = -1 / Math.sqrt(3 * m);
  const nodeAlpha = Math.acos(nodeCos);

  // Positive lobe: alpha in [0, nodeAlpha]
  for (let i = 0; i <= steps; i++) {
    const alpha = (i / steps) * nodeAlpha;
    const amp = Math.max(0, evaluateHybridAmplitude(m, [0, 1, 0], [Math.sin(alpha), Math.cos(alpha), 0]));
    const r = scale * amp;
    positive.push([Math.max(0.001, r * Math.sin(alpha)), r * Math.cos(alpha)]);
  }

  // Negative rear lobe: alpha in [nodeAlpha, pi]
  for (let i = 0; i <= steps; i++) {
    const alpha = nodeAlpha + (i / steps) * (Math.PI - nodeAlpha);
    const amp = Math.abs(
      Math.min(0, evaluateHybridAmplitude(m, [0, 1, 0], [Math.sin(alpha), Math.cos(alpha), 0]))
    );
    const r = scale * amp;
    negative.push([Math.max(0.001, r * Math.sin(alpha)), r * Math.cos(alpha)]);
  }

  return { positive, negative };
}

/**
 * Describes the chemically sound hybridization and pi-bond overlay for a VSEPR state.
 * SN 5 and SN 6 are explicitly excluded so the tool never teaches obligatory d-orbital hypervalence.
 */
export function describeHybridOverlay(
  single: number,
  double: number,
  lone: number
): HybridOverlaySpec {
  const sn = single + double + lone;
  if (sn < 2 || sn > 4) {
    return {
      supported: false,
      m: null,
      label: sn === 5 ? 'sp³d*' : 'sp³d²*',
      isDistortedSchematic: false,
      piKind: 'none',
      idealAxes: [],
      piAxes: [],
      note: {
        vi: 'Không phủ orbital lai hoá d cho SN = 5–6 vì liên kết siêu hoá trị nhóm chính chủ yếu theo mô hình 3 tâm – 4 electron (không cần lai hoá d bắt buộc).',
        en: 'Hybrid orbital overlay is intentionally omitted for SN 5–6 because main-group hypervalence is explained by 3-center 4-electron bonding rather than obligatory d-orbital hybridization.'
      }
    };
  }

  const m = (sn - 1) as HybridOrder;
  const idealAxes = idealHybridAxes(m);

  if (sn === 2) {
    const isCo2 = double === 2;
    return {
      supported: true,
      m: 1,
      label: 'sp',
      isDistortedSchematic: false,
      piKind: isCo2 ? 'co2-orthogonal' : 'none',
      idealAxes,
      piAxes: isCo2
        ? [
            [0, 1, 0],
            [0, 0, 1]
          ]
        : [],
      note: {
        vi: isCo2
          ? 'Lai hoá sp (góc 180°) tạo khung σ thẳng dọc trục x; hai orbital p_y và p_z vuông góc nhau tạo hai hệ liên kết π trực giao.'
          : 'Lai hoá sp tạo hai orbital lai hoá đối xứng 180° (tích vô hướng a₁ · a₂ = −1).',
        en: isCo2
          ? 'sp hybridization (180°) forms the linear x-axis σ frame while perpendicular p_y and p_z orbitals form two orthogonal π systems.'
          : 'sp hybridization places two symmetric hybrid orbitals at 180° (a₁ · a₂ = −1).'
      }
    };
  }

  if (sn === 3) {
    if (lone === 0 && double === 0) {
      return {
        supported: true,
        m: 2,
        label: 'sp²',
        isDistortedSchematic: false,
        piKind: 'bf3-empty-p',
        idealAxes,
        piAxes: [[0, 0, 1]],
        note: {
          vi: 'Lai hoá sp² phẳng (120°, aᵢ · aⱼ = −1/2) cùng 1 orbital p_z trống vuông góc mặt phẳng phân tử (mô hình cơ bản cho BF₃).',
          en: 'Planar sp² hybrids (120°, aᵢ · aⱼ = −1/2) leave an unhybridized empty p_z orbital perpendicular to the molecular plane (elementary BF₃ model).'
        }
      };
    }
    if (lone === 1) {
      return {
        supported: true,
        m: 2,
        label: 'sp²',
        isDistortedSchematic: true,
        piKind: double >= 1 ? 'so2-delocalized-pi' : 'none',
        idealAxes,
        piAxes: double >= 1 ? [[0, 0, 1]] : [],
        note: {
          vi:
            double >= 1
              ? 'Khung sp² minh hoạ cho phân tử góc (SO₂, ~118°): ba orbital p_z song song vuông góc mặt phẳng phân tử tạo một hệ π giải toả 3 tâm O–S–O (không phải hai hệ π vuông góc riêng lẻ).'
              : 'Khung sp² minh hoạ: góc liên kết bị nén nhẹ bởi cặp e tự do nên các thùy dọc trục biến dạng mang tính minh hoạ.',
          en:
            double >= 1
              ? 'Schematic sp² frame for bent SO₂ (~118°): aligned p_z orbitals perpendicular to the molecular plane form one delocalized 3-center O–S–O π framework rather than two orthogonal localized π bonds.'
              : 'Schematic sp² overlay: lone-pair compression slightly distorts bond axes from ideal 120° orthogonality.'
        }
      };
    }
    return {
      supported: true,
      m: 2,
      label: 'sp²',
      isDistortedSchematic: false,
      piKind: 'planar-pi',
      idealAxes,
      piAxes: [[0, 0, 1]],
      note: {
        vi: 'Lai hoá sp² phẳng (120°) kết hợp orbital p_z vuông góc mặt phẳng phân tử tạo liên kết π.',
        en: 'Planar sp² hybrids (120°) with a perpendicular p_z orbital for π overlap.'
      }
    };
  }

  // sn === 4 (sp3)
  return {
    supported: true,
    m: 3,
    label: 'sp³',
    isDistortedSchematic: lone > 0,
    piKind: 'none',
    idealAxes,
    piAxes: [],
    note: {
      vi:
        lone > 0
          ? 'Mô hình lai hoá sp³ minh hoạ: cặp e tự do nén góc liên kết xuống nhỏ hơn 109.5°, nên các thùy dọc trục phân tử thực tế mang tính minh hoạ.'
          : 'Bốn orbital lai hoá sp³ chuẩn hướng về 4 đỉnh tứ diện đều (109.47°, aᵢ · aⱼ = −1/3).',
      en:
        lone > 0
          ? 'Schematic sp³ model: lone-pair repulsion compresses bond angles below 109.5°, so equal-composition hybrids along distorted axes are schematic.'
          : 'Four ideal sp³ hybrids point to tetrahedral vertices (109.47°, aᵢ · aⱼ = −1/3).'
    }
  };
}
