import { AtomSpec, BondSpec, ElementSymbol, ReactionMechanism, Vec3 } from '../types';
import { sn2Walden } from './sn2Walden';
import {
  bezier3,
  lerp,
  methylHydrogens,
  reactionEnergyCurve,
  smootherstep,
  smoothstep,
  subVec3,
  tetrahedralTriad
} from '../math';
import type { Locale, ReactionLocaleText } from '../../i18n';

export type Sn2SubstrateId = 'methyl' | 'ethyl' | 'secbutyl' | 'tbutyl';
export type Sn2LeavingId = 'Cl' | 'Br' | 'I';
export type Sn2NucleophileId = 'OH' | 'CN' | 'SH' | 'I';

export interface Sn2Recipe {
  substrate: Sn2SubstrateId;
  leaving: Sn2LeavingId;
  nucleophile: Sn2NucleophileId;
}

const LG_DATA: Record<Sn2LeavingId, { bondLen: number; tsLen: number; relEa: number; relStab: number }> = {
  Cl: { bondLen: 1.78, tsLen: 2.24, relEa: 14, relStab: 15 },
  Br: { bondLen: 1.94, tsLen: 2.42, relEa: 0, relStab: 0 },
  I: { bondLen: 2.14, tsLen: 2.64, relEa: -10, relStab: -18 }
};

const NU_DATA: Record<
  Sn2NucleophileId,
  { element: ElementSymbol; label: string; formula: string; productSuffix: string; bondLen: number; tsLen: number; relEa: number; relStab: number }
> = {
  OH: { element: 'O', label: 'O (Nu)', formula: 'HO⁻', productSuffix: 'OH', bondLen: 1.43, tsLen: 2.04, relEa: 0, relStab: -38 },
  CN: { element: 'C', label: 'C (CN⁻)', formula: 'CN⁻', productSuffix: 'CN', bondLen: 1.47, tsLen: 2.1, relEa: -8, relStab: -46 },
  SH: { element: 'S', label: 'S (HS⁻)', formula: 'HS⁻', productSuffix: 'SH', bondLen: 1.82, tsLen: 2.38, relEa: -10, relStab: -20 },
  I: { element: 'I', label: 'I (Nu)', formula: 'I⁻', productSuffix: 'I', bondLen: 2.14, tsLen: 2.64, relEa: -6, relStab: 18 }
};

const SUB_DATA: Record<
  Sn2SubstrateId,
  { name: string; relEa: number; stereoNote: string; stereoNoteEn: string; isChiral: boolean }
> = {
  methyl: {
    name: 'CH₃',
    relEa: -18,
    stereoNote: 'Không cản trở lập thể (tâm không bất đối)',
    stereoNoteEn: 'No steric hindrance (achiral carbon center)',
    isChiral: false
  },
  ethyl: {
    name: 'CH₃CH₂',
    relEa: -6,
    stereoNote: 'Cơ chất bậc 1 — tấn công phía sau thuận lợi (không bất đối)',
    stereoNoteEn: 'Primary substrate — accessible backside trajectory (achiral)',
    isChiral: false
  },
  secbutyl: {
    name: '(R)-2-butyl',
    relEa: 0,
    stereoNote: 'Tâm bất đối nghịch đảo không gian Walden',
    stereoNoteEn: 'Stereogenic center undergoing Walden inversion',
    isChiral: true
  },
  tbutyl: {
    name: '(CH₃)₃C',
    relEa: 95,
    stereoNote: 'Ba nhóm CH₃ bít kín hướng 180° — SN2 bị khóa lập thể',
    stereoNoteEn: 'Three methyl groups block the 180° corridor — SN2 is sterically blocked',
    isChiral: false
  }
};

/**
 * Generalized 3D SN2 Reaction Composer:
 * Dynamically constructs 48 chemically distinct 3D reactions (4 substrates x 3 leaving groups x 4 nucleophiles)
 * with consistent tetrahedral substituent geometry, true C≡N triple bonds, steric-blocking recoil for t-Bu,
 * and honest qualitative relative energetics.
 */
export function buildSn2Mechanism(recipe: Sn2Recipe): ReactionMechanism {
  const lg = LG_DATA[recipe.leaving];
  const nu = NU_DATA[recipe.nucleophile];
  const sub = SUB_DATA[recipe.substrate];
  const isBlocked = recipe.substrate === 'tbutyl';
  const tsT = 0.5;

  const cPos = (t: number): Vec3 => {
    if (isBlocked) {
      // Slight recoil twitch at steric encounter, never inverts
      const bump = Math.sin(smootherstep(0, 1, t) * Math.PI);
      return [0.08 + 0.04 * bump, 0, 0];
    }
    return [lerp(0.08, -0.08, smootherstep(0, 1, t)), 0, 0];
  };

  const umbrellaPos = (t: number, bondLen: number, phiDeg: number): Vec3 => {
    const c = cPos(t);
    const s = smootherstep(0, 1, t);
    const cosA = isBlocked
      ? -0.3338 + 0.04 * Math.sin(s * Math.PI)
      : lerp(-0.3338, 0.3338, s);
    const r = Math.sqrt(Math.max(0.01, 1 - cosA * cosA)) * bondLen;
    const phi = (phiDeg * Math.PI) / 180;
    return [c[0] + cosA * bondLen, c[1] + r * Math.sin(phi), c[2] + r * Math.cos(phi)];
  };

  const nuPos = (t: number): Vec3 =>
    isBlocked
      ? bezier3([-3.95, 0, 0], [-2.95, 0, 0], [-3.95, 0, 0], t, tsT)
      : bezier3([-3.75, 0, 0], [-nu.tsLen, 0, 0], [-(nu.bondLen + 0.08), 0, 0], t, tsT);

  const lgPos = (t: number): Vec3 => {
    if (isBlocked) {
      const c = cPos(t);
      return [c[0] + lg.bondLen, c[1], c[2]];
    }
    return bezier3([lg.bondLen + 0.08, 0, 0], [lg.tsLen, 0, 0], [3.95, 0, 0], t, tsT);
  };

  const atoms: AtomSpec[] = [
    {
      id: 'c_star',
      element: 'C',
      label: sub.isChiral ? 'C*' : isBlocked ? 'C (3°)' : 'C',
      role: 'center',
      pos: cPos,
      charge: (t) => (!isBlocked && t > 0.25 && t < 0.75 ? 'δ+' : null)
    },
    {
      id: 'lg',
      element: recipe.leaving,
      label: `${recipe.leaving} (LG)`,
      role: 'leaving',
      pos: lgPos,
      charge: (t) => (isBlocked ? null : t < 0.2 ? null : t < 0.78 ? 'δ−' : '−')
    },
    {
      id: 'nu_atom',
      element: nu.element,
      label: nu.label,
      role: 'nucleophile',
      pos: nuPos,
      charge: (t) => (isBlocked ? '−' : t < 0.22 ? '−' : t < 0.78 ? 'δ−' : null)
    }
  ];

  const bonds: BondSpec[] = isBlocked
    ? [
        {
          id: 'b_lg_intact',
          from: 'c_star',
          to: 'lg',
          kind: 'covalent',
          order: () => 1
        }
      ]
    : [
        {
          id: 'b_nu_form',
          from: 'nu_atom',
          to: 'c_star',
          kind: 'forming',
          order: (t) => smoothstep(0.12, 0.88, t)
        },
        {
          id: 'b_lg_break',
          from: 'c_star',
          to: 'lg',
          kind: 'breaking',
          order: (t) => 1 - smoothstep(0.12, 0.88, t)
        }
      ];

  if (recipe.nucleophile === 'OH' || recipe.nucleophile === 'SH') {
    const tailLen = recipe.nucleophile === 'OH' ? 0.96 : 1.34;
    atoms.push({
      id: 'nu_tail',
      element: 'H',
      pos: (t) => {
        const p = nuPos(t);
        return [p[0] - tailLen * 0.34, p[1] + tailLen * 0.94, p[2]];
      }
    });
    bonds.push({ id: 'b_nu_tail', from: 'nu_atom', to: 'nu_tail', order: () => 1 });
  } else if (recipe.nucleophile === 'CN') {
    atoms.push({
      id: 'nu_tail',
      element: 'N',
      label: 'N',
      pos: (t) => {
        const p = nuPos(t);
        return [p[0] - 1.16, p[1], p[2]];
      }
    });
    // True C≡N triple bond (bond order = 3)
    bonds.push({ id: 'b_nu_tail', from: 'nu_atom', to: 'nu_tail', order: () => 3 });
  }

  // Attach H, Methyl, or Ethyl onto one of the 3 umbrella arms using continuous local frames
  const addArm = (armId: string, kind: 'H' | 'Me' | 'Et', phiDeg: number) => {
    if (kind === 'H') {
      atoms.push({
        id: armId,
        element: 'H',
        label: 'H',
        role: 'hydrogen',
        pos: (t) => umbrellaPos(t, 1.09, phiDeg)
      });
      bonds.push({ id: `b_${armId}`, from: 'c_star', to: armId, order: () => 1 });
      return;
    }
    const c1Pos = (t: number): Vec3 => umbrellaPos(t, 1.53, phiDeg);
    atoms.push({
      id: armId,
      element: 'C',
      label: kind === 'Et' ? 'CH₂' : 'CH₃',
      role: 'spectator',
      pos: c1Pos
    });
    bonds.push({ id: `b_${armId}`, from: 'c_star', to: armId, order: () => 1 });

    if (kind === 'Me') {
      for (let k = 0; k < 3; k++) {
        const hid = `${armId}_h${k}`;
        atoms.push({
          id: hid,
          element: 'H',
          pos: (t) => methylHydrogens(cPos(t), c1Pos(t), phiDeg * 0.25, [1, 0, 0])[k]
        });
        bonds.push({ id: `b_${hid}`, from: armId, to: hid, order: () => 1 });
      }
    } else {
      // Exact tetrahedral ethyl (109.5° at CH2, d(C-C)=1.53 Å, d(C-H)=1.09 Å) oriented outward in yz (zero clash!)
      const c2Pos = (t: number): Vec3 =>
        tetrahedralTriad(cPos(t), c1Pos(t), 0, 1.53, [1, 0, 0], 109.5)[0];
      const c2Id = `${armId}_c2`;
      atoms.push({ id: c2Id, element: 'C', label: 'CH₃', role: 'spectator', pos: c2Pos });
      bonds.push({ id: `b_${c2Id}`, from: armId, to: c2Id, order: () => 1 });
      for (let k = 0; k < 2; k++) {
        const hid = `${armId}_h${k}`;
        atoms.push({
          id: hid,
          element: 'H',
          pos: (t) => tetrahedralTriad(cPos(t), c1Pos(t), 0, 1.09, [1, 0, 0], 109.5)[k + 1]
        });
        bonds.push({ id: `b_${hid}`, from: armId, to: hid, order: () => 1 });
      }
      for (let k = 0; k < 3; k++) {
        const hid = `${c2Id}_h${k}`;
        atoms.push({
          id: hid,
          element: 'H',
          pos: (t) => methylHydrogens(c1Pos(t), c2Pos(t), 60, subVec3(cPos(t), c1Pos(t)))[k]
        });
        bonds.push({ id: `b_${hid}`, from: c2Id, to: hid, order: () => 1 });
      }
    }
  };

  if (recipe.substrate === 'methyl') {
    addArm('arm1', 'H', 90);
    addArm('arm2', 'H', 210);
    addArm('arm3', 'H', 330);
  } else if (recipe.substrate === 'ethyl') {
    addArm('arm1', 'H', 90);
    addArm('arm2', 'Me', 210);
    addArm('arm3', 'H', 330);
  } else if (recipe.substrate === 'secbutyl') {
    addArm('arm1', 'H', 90);
    addArm('arm2', 'Et', 210);
    addArm('arm3', 'Me', 330);
  } else {
    addArm('arm1', 'Me', 90);
    addArm('arm2', 'Me', 210);
    addArm('arm3', 'Me', 330);
  }

  // Qualitative relative barrier/thermodynamics (not claimed as experimental kJ/mol)
  const isIdentity = recipe.nucleophile === 'I' && recipe.leaving === 'I';
  const relDeltaH = isBlocked ? 0 : isIdentity ? 0 : Math.max(-60, Math.min(30, nu.relStab - lg.relStab));
  const relEa = isBlocked
    ? 175
    : Math.max(45, 88 + sub.relEa + lg.relEa + nu.relEa);

  const reactantName = `${sub.name}–${recipe.leaving}`;
  const productName = sub.isChiral
    ? `2-butyl–${nu.productSuffix} (nghịch đảo)`
    : `${sub.name}–${nu.productSuffix}`;

  const equation = isBlocked
    ? `${nu.formula} + ${reactantName} ↛ (Khóa lập thể SN2)`
    : `${nu.formula} + ${reactantName} → ${productName} + ${recipe.leaving}⁻`;

  const blockedEnergyCurve = (t: number) => {
    const s = smootherstep(0, 1, t);
    return relEa * Math.pow(Math.max(0, Math.sin(s * Math.PI)), 1.4);
  };

  return {
    ...sn2Walden,
    id: `sn2-walden-${recipe.substrate}-${recipe.leaving}-${recipe.nucleophile}`,
    equation,
    atoms,
    bonds,
    orbitals: [
      {
        id: 'orb_homo_nu',
        kind: 'HOMO',
        label: `HOMO: n(${nu.formula})`,
        description: isBlocked
          ? `Cặp electron tự do trên ${nu.formula} hướng dọc trục 180° nhưng bị 3 nhóm CH₃ chắn lối, không thể xen phủ hiệu quả với σ*(C–${recipe.leaving}).`
          : `Cặp electron tự do trên ${nu.formula} tiến dọc trục 180° vào thùy sau của σ*(C–${recipe.leaving}).`,
        lobes: (t) => {
          const o = nuPos(t);
          const fade = isBlocked ? 0.9 : 1 - smoothstep(0.55, 0.92, t);
          return [
            {
              position: [o[0] + 0.14, o[1], o[2]],
              direction: [1, 0, 0],
              size: [0.52, 1.32],
              phase: 1,
              opacity: 0.42 * fade
            }
          ];
        }
      },
      {
        id: 'orb_lumo_sigma_star',
        kind: 'LUMO',
        label: `LUMO: σ*(C–${recipe.leaving})`,
        description: isBlocked
          ? `Thùy sau của σ*(C–${recipe.leaving}) bị bọc kín bởi vỏ Van der Waals của 3 nhóm CH₃ — không hình thành tương tác xen phủ hiệu quả.`
          : `Thùy lớn phía sau của σ*(C–${recipe.leaving}) xen phủ đồng pha với HOMO ${nu.formula}.`,
        lobes: (t) => {
          const c = cPos(t);
          const br = lgPos(t);
          const fade = isBlocked ? 0.9 : 1 - smoothstep(0.62, 0.96, t);
          const tsFactor = isBlocked ? 0.1 : Math.exp(-Math.pow((t - tsT) / 0.26, 2));
          return [
            {
              position: [c[0] - 0.06, c[1], c[2]],
              direction: [-1, 0, 0],
              size: [0.58, lerp(1.42, 1.58, tsFactor)],
              phase: 1,
              opacity: 0.44 * fade
            },
            {
              position: [c[0] + 0.06, c[1], c[2]],
              direction: [1, 0, 0],
              size: [lerp(0.32, 0.56, tsFactor), lerp(0.75, 1.5, tsFactor)],
              phase: -1,
              opacity: 0.4 * fade
            },
            {
              position: [br[0] + 0.1, br[1], br[2]],
              direction: [1, 0, 0],
              size: [0.46, 1.12],
              phase: 1,
              opacity: 0.34 * (isBlocked ? 1 : 1 - smoothstep(0.35, 0.72, t))
            }
          ];
        }
      }
    ],
    planeGuides: isBlocked
      ? []
      : [
          {
            label: 'Mặt phẳng xích đạo 5 phối trí (TS)',
            center: cPos,
            normal: () => [1, 0, 0],
            radius: 2.0,
            opacity: (t) => 0.22 * Math.exp(-Math.pow((t - tsT) / 0.2, 2))
          }
        ],
    trajectoryGuides: [
      {
        from: nuPos,
        to: lgPos,
        opacity: (t) => (isBlocked ? 0.42 : 0.45 * (1 - smoothstep(0.75, 1, t)))
      }
    ],
    readouts: [
      {
        id: 'r_nu',
        label: `d(${nu.element}···C)`,
        shortLabel: `${nu.element}···C`,
        kind: 'distance',
        atomIds: ['nu_atom', 'c_star'],
        highlightNote: isBlocked
          ? 'Bị đẩy lùi bởi vỏ vdW (không thể tiến gần tạo liên kết)'
          : `Tạo liên kết mới → ${nu.bondLen.toFixed(2)} Å`,
        unit: 'Å',
        showIn3D: true
      },
      {
        id: 'r_lg',
        label: `d(C···${recipe.leaving})`,
        shortLabel: `C···${recipe.leaving}`,
        kind: 'distance',
        atomIds: ['c_star', 'lg'],
        highlightNote: isBlocked
          ? `Liên kết C–${recipe.leaving} giữ nguyên (${lg.bondLen.toFixed(2)} Å)`
          : `Đứt liên kết từ ${lg.bondLen.toFixed(2)} Å`,
        unit: 'Å',
        showIn3D: true
      },
      {
        id: 'r_ang',
        label: `∠${nu.element}–C–${recipe.leaving}`,
        shortLabel: `∠${nu.element}–C–${recipe.leaving}`,
        kind: 'angle',
        atomIds: ['nu_atom', 'c_star', 'lg'],
        highlightNote: 'Trục tấn công phía sau 180°',
        unit: '°',
        showIn3D: true
      }
    ],
    stages: isBlocked
      ? [
          {
            t: 0,
            name: 'Chất đầu (bậc 3)',
            shortName: 'Chất đầu',
            hybridization: `C (3°) tứ diện · ${sub.stereoNote}`,
            stereochemistry: `${nu.formula} + ${reactantName}`,
            explanation: `Tác nhân ${nu.formula} hướng dọc trục 180° về phía sau liên kết C–${recipe.leaving}, nhưng ba nhóm CH₃ che kín tâm carbon.`
          },
          {
            t: tsT,
            name: 'Va chạm lập thể (Khóa)',
            shortName: 'Cản trở vdW',
            hybridization: 'Án ngữ không gian cực mạnh — không thể tạo TS 5 phối trí',
            stereochemistry: 'Vỏ Van der Waals của 3 nhóm CH₃ chặn lối tiếp cận',
            explanation:
              'Bật Vỏ vdW để thấy 3 nhóm CH₃ tạo bức tường không gian ngăn cản hoàn toàn tấn công 180°. Tác nhân buộc phải bật ngược trở ra (trong thực tế hệ bậc 3 ưu tiên E2 hoặc SN1 tùy điều kiện).'
          },
          {
            t: 1,
            name: 'Bật ngược (Không phản ứng SN2)',
            shortName: 'Không phản ứng',
            hybridization: `C (3°) giữ nguyên cấu trúc tứ diện ban đầu`,
            stereochemistry: `${nu.formula} + ${reactantName} (không đổi)`,
            explanation: `Liên kết C–${recipe.leaving} không bị phá vỡ và không tạo sản phẩm SN2.`
          }
        ]
      : [
          {
            t: 0,
            name: 'Chất đầu',
            shortName: 'Chất đầu',
            hybridization: `C trung tâm tứ diện (109.5°) · ${sub.stereoNote}`,
            stereochemistry: `${nu.formula} + ${reactantName}`,
            explanation: `Tác nhân ${nu.formula} tiếp cận từ góc 180° đối diện liên kết C–${recipe.leaving}.`
          },
          {
            t: tsT,
            name: 'Trạng thái chuyển tiếp ‡',
            shortName: 'TS ‡',
            hybridization: 'C trung tâm 5 phối trí (3 nhóm xích đạo phẳng)',
            stereochemistry: isIdentity
              ? 'Trạng thái chuyển tiếp đối xứng tuyệt đối (ΔE = 0)'
              : `Liên kết ${nu.element}···C và C···${recipe.leaving} cùng tồn tại một phần`,
            explanation: `Độ cao hàng rào định tính phụ thuộc vào độ cồng kềnh của ${sub.name}, lực nucleophile ${nu.formula}, khả năng xuất của ${recipe.leaving}⁻ và dung môi.`
          },
          {
            t: 1,
            name: 'Sản phẩm',
            shortName: 'Sản phẩm',
            hybridization: 'C trung tâm tứ diện (109.5°)',
            stereochemistry: sub.isChiral
              ? `${productName} + ${recipe.leaving}⁻ (nghịch đảo không gian Walden)`
              : `${productName} + ${recipe.leaving}⁻`,
            explanation: `Quá trình lật dù hoàn tất, liên kết mới C–${nu.element} (${nu.bondLen} Å) hình thành bền vững.`
          }
        ],
    energy: {
      curve: isBlocked ? blockedEnergyCurve : reactionEnergyCurve(relEa, relDeltaH, tsT),
      ea: relEa,
      deltaH: relDeltaH,
      tsT,
      qualitative: true,
      blocked: isBlocked,
      reactantLabel: `${nu.formula} + R${recipe.leaving}`,
      tsLabel: isBlocked ? 'Va chạm lập thể' : `[${nu.element}···C···${recipe.leaving}]‡`,
      productLabel: isBlocked ? 'Bật ngược (↛)' : `R${nu.productSuffix} + ${recipe.leaving}⁻`
    },
    provenance: {
      origin: 'illustrated',
      labelVi: 'Mô hình minh hoạ định tính',
      labelEn: 'Qualitative illustrated model'
    }
  };
}

/**
 * Generates recipe-specific Vietnamese or English instructional copy without rebuilding the 3D scene.
 */
export function getSn2LocalizedCopy(recipe: Sn2Recipe, locale: Locale): ReactionLocaleText {
  const lg = LG_DATA[recipe.leaving];
  const nu = NU_DATA[recipe.nucleophile];
  const sub = SUB_DATA[recipe.substrate];
  const isBlocked = recipe.substrate === 'tbutyl';
  const isIdentity = recipe.nucleophile === 'I' && recipe.leaving === 'I';
  const reactantName = `${sub.name}–${recipe.leaving}`;

  if (locale === 'en') {
    const productName = sub.isChiral
      ? `2-butyl–${nu.productSuffix} (inverted)`
      : `${sub.name}–${nu.productSuffix}`;
    return {
      shortTitle: 'SN2',
      title: isBlocked
        ? 'SN2 Steric Blocking — Tertiary Substrate'
        : 'SN2 Substitution & Walden Inversion',
      category: 'Nucleophilic Substitution',
      equation: isBlocked
        ? `${nu.formula} + ${reactantName} ↛ (Sterically blocked)`
        : `${nu.formula} + ${reactantName} → ${productName} + ${recipe.leaving}⁻`,
      summary: isBlocked
        ? `Three methyl groups wall off the 180° backside corridor to σ*(C–${recipe.leaving}), preventing ${nu.formula} from reaching bonding distance.`
        : `${nu.formula} approaches 180° opposite the C–${recipe.leaving} bond into the σ*(C–${recipe.leaving}) antibonding lobe, inverting the three substituents through a planar transition state.`,
      keyInsight: isBlocked
        ? `Backside overlap with σ*(C–${recipe.leaving}) is physically inaccessible: the van der Waals shells of three methyl groups force ${nu.formula} to recoil without breaking C–${recipe.leaving}.`
        : `Backside attack is dictated by orbital symmetry: the large rear lobe of LUMO σ*(C–${recipe.leaving}) overlaps constructively with the ${nu.formula} lone pair without hitting a node.`,
      stageNames: isBlocked
        ? ['Reactants', 'Steric clash', 'Recoil']
        : ['Reactants', 'TS ‡', 'Products'],
      stageDetails: isBlocked
        ? [
            {
              hybridization: `Tetrahedral 3° C · ${sub.stereoNoteEn}`,
              stereochemistry: `${nu.formula} + ${reactantName}`,
              explanation: `${nu.formula} lines up 180° behind the C–${recipe.leaving} bond, but three methyl groups shield the central carbon.`
            },
            {
              hybridization: 'Severe steric obstruction — no 5-coordinate TS',
              stereochemistry: 'Three CH₃ van der Waals shells block approach',
              explanation: `Turn on vdW Shell to see how the three methyl groups seal the 180° corridor. ${nu.formula} cannot form a bond and recoils (tertiary substrates instead favor E2 or SN1 depending on conditions).`
            },
            {
              hybridization: 'Tetrahedral 3° C unchanged',
              stereochemistry: `${nu.formula} + ${reactantName} (no SN2 substitution)`,
              explanation: `The C–${recipe.leaving} bond remains intact at ${lg.bondLen.toFixed(2)} Å and no SN2 product forms.`
            }
          ]
        : [
            {
              hybridization: `Tetrahedral C (109.5°) · ${sub.stereoNoteEn}`,
              stereochemistry: `${nu.formula} + ${reactantName}`,
              explanation: `${nu.formula} approaches along the 180° axis directly opposite the C–${recipe.leaving} bond.`
            },
            {
              hybridization: '5-coordinate trigonal-bipyramidal TS (planar equatorial groups)',
              stereochemistry: isIdentity
                ? 'Symmetric identity transition state (ΔE = 0)'
                : `Partial ${nu.element}···C formation synchronized with C···${recipe.leaving} cleavage`,
              explanation: `The qualitative barrier depends on crowding on ${sub.name}, nucleophilicity of ${nu.formula}, leaving ability of ${recipe.leaving}⁻, and solvent.`
            },
            {
              hybridization: 'Tetrahedral C (109.5°)',
              stereochemistry: sub.isChiral
                ? `${productName} + ${recipe.leaving}⁻ (Walden inversion)`
                : `${productName} + ${recipe.leaving}⁻`,
              explanation: `Umbrella inversion completes with a stable C–${nu.element} bond (${nu.bondLen.toFixed(2)} Å) as ${recipe.leaving}⁻ departs.`
            }
          ],
      orbitalDescriptions: {
        orb_homo_nu: isBlocked
          ? `The ${nu.formula} lone pair aims along the 180° axis, but three methyl groups block effective overlap with σ*(C–${recipe.leaving}).`
          : `The lone pair on ${nu.formula} approaches along the 180° axis into the backside lobe of σ*(C–${recipe.leaving}).`,
        orb_lumo_sigma_star: isBlocked
          ? `The rear lobe of σ*(C–${recipe.leaving}) is enclosed by three methyl van der Waals shells, preventing productive overlap.`
          : `The large rear lobe of σ*(C–${recipe.leaving}) overlaps in phase with the ${nu.formula} HOMO.`
      },
      energyLabels: {
        reactantLabel: `${nu.formula} + R${recipe.leaving}`,
        tsLabel: isBlocked ? 'Steric clash' : `[${nu.element}···C···${recipe.leaving}]‡`,
        productLabel: isBlocked ? 'Recoil (↛)' : `R${nu.productSuffix} + ${recipe.leaving}⁻`
      },
      reference: {
        domain: 'Organic Mechanisms · Nucleophilic Substitution',
        principle: isBlocked
          ? 'Steric hindrance of 180° backside approach'
          : 'Concerted 180° backside attack (HOMO → σ*) & Walden inversion',
        bondTheoryNote: isBlocked
          ? `Tertiary substrates prevent ${nu.formula} from accessing the rear σ*(C–${recipe.leaving}) lobe; the C–${recipe.leaving} bond stays intact.`
          : `Bond formation (${nu.element}–C) and cleavage (C–${recipe.leaving}) occur in one concerted step through a planar equatorial transition state.`
      }
    };
  }

  const productNameVi = sub.isChiral
    ? `2-butyl–${nu.productSuffix} (nghịch đảo)`
    : `${sub.name}–${nu.productSuffix}`;

  return {
    shortTitle: 'SN2',
    title: isBlocked
      ? 'Khóa lập thể SN2 trên cơ chất bậc 3'
      : 'Thế nucleophile SN2 và nghịch đảo Walden',
    category: 'Thế nucleophile',
    equation: isBlocked
      ? `${nu.formula} + ${reactantName} ↛ (Khóa lập thể SN2)`
      : `${nu.formula} + ${reactantName} → ${productNameVi} + ${recipe.leaving}⁻`,
    summary: isBlocked
      ? `Ba nhóm CH₃ bít kín hành lang 180° hướng vào σ*(C–${recipe.leaving}), khiến ${nu.formula} bị cản trở lập thể và bật ngược trở ra.`
      : `Tác nhân nucleophile ${nu.formula} tấn công từ phía sau (180°) vào orbital phản liên kết σ*(C–${recipe.leaving}), đẩy 3 nhóm thế lật ngược qua trạng thái chuyển tiếp phẳng.`,
    keyInsight: isBlocked
      ? `Vỏ Van der Waals của 3 nhóm CH₃ che kín thùy sau của σ*(C–${recipe.leaving}), làm ${nu.formula} không thể tiếp cận đủ gần để tạo liên kết và giữ nguyên liên kết C–${recipe.leaving}.`
      : `Tấn công phía sau (backside attack) là bắt buộc vì thùy lớn của orbital LUMO σ*(C–${recipe.leaving}) nằm đối diện liên kết C–${recipe.leaving}, xen phủ đồng pha với HOMO ${nu.formula}.`,
    stageNames: isBlocked
      ? ['Chất đầu', 'Cản trở vdW', 'Bật ngược']
      : ['Chất đầu', 'TS ‡', 'Sản phẩm'],
    energyLabels: {
      reactantLabel: `${nu.formula} + R${recipe.leaving}`,
      tsLabel: isBlocked ? 'Va chạm lập thể' : `[${nu.element}···C···${recipe.leaving}]‡`,
      productLabel: isBlocked ? 'Bật ngược (↛)' : `R${nu.productSuffix} + ${recipe.leaving}⁻`
    }
  };
}
