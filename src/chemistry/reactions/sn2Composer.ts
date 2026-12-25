import { AtomSpec, BondSpec, ElementSymbol, ReactionMechanism, Vec3 } from '../types';
import { sn2Walden } from './sn2Walden';
import {
  addVec3,
  bezier3,
  lerp,
  methylHydrogens,
  reactionEnergyCurve,
  smootherstep,
  smoothstep
} from '../math';

export type Sn2SubstrateId = 'methyl' | 'ethyl' | 'secbutyl' | 'tbutyl';
export type Sn2LeavingId = 'Cl' | 'Br' | 'I';
export type Sn2NucleophileId = 'OH' | 'CN' | 'SH' | 'I';

export interface Sn2Recipe {
  substrate: Sn2SubstrateId;
  leaving: Sn2LeavingId;
  nucleophile: Sn2NucleophileId;
}

const LG_DATA: Record<Sn2LeavingId, { bondLen: number; tsLen: number; bde: number; eaShift: number }> = {
  Cl: { bondLen: 1.78, tsLen: 2.24, bde: 339, eaShift: 14 },
  Br: { bondLen: 1.94, tsLen: 2.42, bde: 285, eaShift: 0 },
  I: { bondLen: 2.14, tsLen: 2.64, bde: 218, eaShift: -10 }
};

const NU_DATA: Record<
  Sn2NucleophileId,
  { element: ElementSymbol; label: string; formula: string; productSuffix: string; bondLen: number; tsLen: number; bde: number; eaShift: number }
> = {
  OH: { element: 'O', label: 'O (Nu)', formula: 'HO⁻', productSuffix: 'OH', bondLen: 1.43, tsLen: 2.04, bde: 358, eaShift: 0 },
  CN: { element: 'C', label: 'C (CN⁻)', formula: 'CN⁻', productSuffix: 'CN', bondLen: 1.47, tsLen: 2.1, bde: 380, eaShift: -8 },
  SH: { element: 'S', label: 'S (HS⁻)', formula: 'HS⁻', productSuffix: 'SH', bondLen: 1.82, tsLen: 2.38, bde: 272, eaShift: -10 },
  I: { element: 'I', label: 'I (Nu)', formula: 'I⁻', productSuffix: 'I', bondLen: 2.14, tsLen: 2.64, bde: 218, eaShift: -6 }
};

const SUB_DATA: Record<
  Sn2SubstrateId,
  { name: string; eaShift: number; stereoNote: string }
> = {
  methyl: { name: 'CH₃', eaShift: -18, stereoNote: 'Không án ngữ lập thể (tốc độ nhanh nhất)' },
  ethyl: { name: 'CH₃CH₂', eaShift: -6, stereoNote: 'Cơ chất bậc 1 — tấn công phía sau rất thuận lợi' },
  secbutyl: { name: '(R)-2-butyl', eaShift: 0, stereoNote: 'Tâm bất đối nghịch đảo Walden (R) → (S) 100%' },
  tbutyl: { name: '(CH₃)₃C', eaShift: 95, stereoNote: 'Ba nhóm CH₃ bít kín hướng 180° — SN2 bị khóa lập thể' }
};

/**
 * Generalized 3D SN2 Reaction Composer:
 * Dynamically constructs 48 chemically distinct 3D reactions (4 substrates x 3 leaving groups x 4 nucleophiles)
 * with accurate covalent radii, bond-dissociation energetics, and frontier orbitals.
 */
export function buildSn2Mechanism(recipe: Sn2Recipe): ReactionMechanism {
  const lg = LG_DATA[recipe.leaving];
  const nu = NU_DATA[recipe.nucleophile];
  const sub = SUB_DATA[recipe.substrate];

  const cPos = (t: number): Vec3 => [lerp(0.08, -0.08, smootherstep(0, 1, t)), 0, 0];

  const umbrellaPos = (t: number, bondLen: number, phiDeg: number): Vec3 => {
    const c = cPos(t);
    const s = smootherstep(0, 1, t);
    const cosA = lerp(-0.3338, 0.3338, s);
    const r = Math.sqrt(Math.max(0.01, 1 - cosA * cosA)) * bondLen;
    const phi = (phiDeg * Math.PI) / 180;
    return [c[0] + cosA * bondLen, c[1] + r * Math.sin(phi), c[2] + r * Math.cos(phi)];
  };

  const nuPos = (t: number): Vec3 =>
    bezier3([-3.75, 0, 0], [-nu.tsLen, 0, 0], [-(nu.bondLen + 0.08), 0, 0], t);

  const lgPos = (t: number): Vec3 =>
    bezier3([lg.bondLen + 0.08, 0, 0], [lg.tsLen, 0, 0], [3.95, 0, 0], t);

  const atoms: AtomSpec[] = [
    {
      id: 'c_star',
      element: 'C',
      label: recipe.substrate === 'secbutyl' ? 'C*' : recipe.substrate === 'tbutyl' ? 'C (3°)' : 'C',
      role: 'center',
      pos: cPos,
      charge: (t) => (t > 0.25 && t < 0.75 ? 'δ+' : null)
    },
    {
      id: 'lg',
      element: recipe.leaving,
      label: `${recipe.leaving} (LG)`,
      role: 'leaving',
      pos: lgPos,
      charge: (t) => (t < 0.2 ? null : t < 0.78 ? 'δ−' : '−')
    },
    {
      id: 'nu_atom',
      element: nu.element,
      label: nu.label,
      role: 'nucleophile',
      pos: nuPos,
      charge: (t) => (t < 0.22 ? '−' : t < 0.78 ? 'δ−' : null)
    }
  ];

  const bonds: BondSpec[] = [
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

  // Nucleophile tail atom(s)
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
    // C≡N triple/strong multiple bond rendered as double/strong cylinder
    bonds.push({ id: 'b_nu_tail', from: 'nu_atom', to: 'nu_tail', order: () => 2 });
  }

  // Helper to attach H, Methyl, or Ethyl onto one of the 3 umbrella arms (phi = 90, 210, 330)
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
          pos: (t) => methylHydrogens(cPos(t), c1Pos(t), phiDeg * 0.25)[k]
        });
        bonds.push({ id: `b_${hid}`, from: armId, to: hid, order: () => 1 });
      }
    } else {
      const c2Pos = (t: number): Vec3 => {
        const base = c1Pos(t);
        const s = smootherstep(0, 1, t);
        return addVec3(base, [lerp(-0.42, 0.42, s), -1.36, -0.58]);
      };
      const c2Id = `${armId}_c2`;
      atoms.push({ id: c2Id, element: 'C', label: 'CH₃', role: 'spectator', pos: c2Pos });
      bonds.push({ id: `b_${c2Id}`, from: armId, to: c2Id, order: () => 1 });
      for (let k = 0; k < 2; k++) {
        const hid = `${armId}_h${k}`;
        atoms.push({
          id: hid,
          element: 'H',
          pos: (t) => methylHydrogens(cPos(t), c1Pos(t), 40)[k]
        });
        bonds.push({ id: `b_${hid}`, from: armId, to: hid, order: () => 1 });
      }
      for (let k = 0; k < 3; k++) {
        const hid = `${c2Id}_h${k}`;
        atoms.push({
          id: hid,
          element: 'H',
          pos: (t) => methylHydrogens(c1Pos(t), c2Pos(t), 0)[k]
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

  // Physically grounded kinetics (Ea) and thermodynamics (deltaH from BDE difference!)
  // For identity reaction (e.g., I- + R-I -> R-I + I-), deltaH is EXACTLY 0 kJ/mol!
  const isIdentity = recipe.nucleophile === 'I' && recipe.leaving === 'I';
  const rawDeltaH = isIdentity ? 0 : Math.round((lg.bde - nu.bde) * 0.62);
  const deltaH = Math.max(-95, Math.min(48, rawDeltaH));
  const ea = Math.max(46, Math.round(88 + sub.eaShift + lg.eaShift + nu.eaShift + Math.max(0, deltaH * 0.35)));
  const tsT = deltaH < -35 ? 0.45 : deltaH > 15 ? 0.56 : 0.5;

  const reactantName = `${sub.name}–${recipe.leaving}`;
  const productName =
    recipe.substrate === 'secbutyl'
      ? `(S)-2-butyl–${nu.productSuffix}`
      : `${sub.name}–${nu.productSuffix}`;

  const arrow = recipe.substrate === 'tbutyl' ? '↛' : '→';
  const equation = `${nu.formula} + ${reactantName} ${arrow} ${productName} + ${recipe.leaving}⁻`;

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
        description: `Cặp electron tự do trên ${nu.formula} tiến dọc trục 180° vào thùy sau của σ*(C–${recipe.leaving}).`,
        lobes: (t) => {
          const o = nuPos(t);
          const fade = 1 - smoothstep(0.55, 0.92, t);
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
        description: `Thùy lớn phía sau của σ*(C–${recipe.leaving}) xen phủ đồng pha với HOMO ${nu.formula}.`,
        lobes: (t) => {
          const c = cPos(t);
          const br = lgPos(t);
          const fade = 1 - smoothstep(0.62, 0.96, t);
          const tsFactor = Math.exp(-Math.pow((t - 0.5) / 0.26, 2));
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
              opacity: 0.34 * (1 - smoothstep(0.35, 0.72, t))
            }
          ];
        }
      }
    ],
    trajectoryGuides: [
      {
        from: nuPos,
        to: lgPos,
        opacity: (t) => 0.45 * (1 - smoothstep(0.75, 1, t))
      }
    ],
    readouts: [
      {
        id: 'r_nu',
        label: `d(${nu.element}···C)`,
        kind: 'distance',
        atomIds: ['nu_atom', 'c_star'],
        highlightNote: `Tạo liên kết mới → ${nu.bondLen.toFixed(2)} Å`,
        unit: 'Å'
      },
      {
        id: 'r_lg',
        label: `d(C···${recipe.leaving})`,
        kind: 'distance',
        atomIds: ['c_star', 'lg'],
        highlightNote: `Đứt liên kết từ ${lg.bondLen.toFixed(2)} Å`,
        unit: 'Å'
      },
      {
        id: 'r_ang',
        label: `∠${nu.element}–C–${recipe.leaving}`,
        kind: 'angle',
        atomIds: ['nu_atom', 'c_star', 'lg'],
        highlightNote: 'Tấn công phía sau 180°',
        unit: '°'
      }
    ],
    stages: [
      {
        t: 0,
        name: 'Chất đầu',
        shortName: 'Chất đầu',
        hybridization: `C trung tâm sp³ (109.5°) · ${sub.stereoNote}`,
        stereochemistry: `${nu.formula} + ${reactantName}`,
        explanation: `Tác nhân ${nu.formula} tiếp cận từ góc 180° đối diện liên kết C–${recipe.leaving}.`
      },
      {
        t: tsT,
        name: 'Trạng thái chuyển tiếp ‡',
        shortName: 'TS ‡',
        hybridization: `C trung tâm sp² phẳng · Ea = +${ea} kJ/mol`,
        stereochemistry: isIdentity
          ? 'Trạng thái chuyển tiếp đối xứng tuyệt đối (ΔH = 0 kJ/mol)'
          : `Liên kết ${nu.element}···C và C···${recipe.leaving} cùng tồn tại một phần`,
        explanation:
          recipe.substrate === 'tbutyl'
            ? 'Ba nhóm CH₃ va chạm mạnh với tác nhân đang tiến vào (bật Vỏ vdW để thấy rõ), làm hàng rào năng lượng tăng vọt lên +180 kJ/mol.'
            : `Năng lượng hoạt hoá phụ thuộc đồng thời vào độ cồng kềnh của ${sub.name}, lực nucleophile ${nu.formula} và khả năng xuất của ${recipe.leaving}⁻.`
      },
      {
        t: 1,
        name: 'Sản phẩm',
        shortName: 'Sản phẩm',
        hybridization: `C trung tâm sp³ nghịch đảo · ΔH = ${deltaH} kJ/mol`,
        stereochemistry: `${productName} + ${recipe.leaving}⁻`,
        explanation: `Quá trình lật dù hoàn tất, liên kết mới C–${nu.element} (${nu.bondLen} Å) hình thành bền vững.`
      }
    ],
    energy: {
      curve: reactionEnergyCurve(ea, deltaH, tsT),
      ea,
      deltaH,
      tsT,
      reactantLabel: `${nu.formula} + R${recipe.leaving}`,
      tsLabel: `[${nu.element}···C···${recipe.leaving}]‡`,
      productLabel: `R${nu.productSuffix} + ${recipe.leaving}⁻`
    }
  };
}
