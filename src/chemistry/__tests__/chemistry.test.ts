import { describe, expect, it } from 'vitest';
import { REACTIONS } from '../index';
import {
  buildSn2Mechanism,
  Sn2LeavingId,
  Sn2NucleophileId,
  Sn2SubstrateId
} from '../reactions/sn2Composer';
import { dielsAlderEndo } from '../reactions/dielsAlderEndo';
import { carbonylBurgiDunitz } from '../reactions/carbonylBurgiDunitz';
import { aldolZimmermanTraxler } from '../reactions/aldolZimmermanTraxler';
import { ptSquarePlanar } from '../reactions/ptSquarePlanar';
import { e2Antiperiplanar } from '../reactions/e2Antiperiplanar';
import { parseMultiFrameXyzTrajectory, SAMPLE_HCN_HNC_XYZ } from '../ircTrajectory';
import {
  BUILTIN_ETHANOL,
  getElementStyle,
  looksLikeSmiles,
  parseSdfV2000,
  parseXyz
} from '../parsers';
import { angleBetweenVec3, isValidVseprConfig, solveVsepr } from '../vsepr';
import { angleDeg, dihedralDeg, distance3 } from '../math';
import { ReactionMechanism, Vec3 } from '../types';

function getPos(rxn: ReactionMechanism, atomId: string, t: number): Vec3 {
  const atom = rxn.atoms.find((a) => a.id === atomId);
  if (!atom) throw new Error(`Atom ${atomId} not found in ${rxn.id}`);
  return atom.pos(t);
}

describe('Core reaction numerical invariants', () => {
  it('all 6 built-in reactions have unique IDs, finite coordinates, synchronized TS, and exact energy peaks', () => {
    for (const rxn of REACTIONS) {
      const ids = new Set(rxn.atoms.map((a) => a.id));
      expect(ids.size).toBe(rxn.atoms.length);

      // Coordinates stay finite across [0, 1]
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        for (const atom of rxn.atoms) {
          const p = atom.pos(t);
          expect(Number.isFinite(p[0])).toBe(true);
          expect(Number.isFinite(p[1])).toBe(true);
          expect(Number.isFinite(p[2])).toBe(true);
        }
      }

      // Timeline landmark synchronization
      expect(rxn.stages[1].t).toBeCloseTo(rxn.energy.tsT, 5);

      // Actual curve maximum matches energy.tsT and energy.ea
      let bestT = 0;
      let bestE = -Infinity;
      for (let i = 0; i <= 1000; i++) {
        const s = i / 1000;
        const e = rxn.energy.curve(s);
        if (e > bestE) {
          bestE = e;
          bestT = s;
        }
      }
      expect(Math.abs(bestT - rxn.energy.tsT)).toBeLessThan(0.005);
      expect(bestE).toBeCloseTo(rxn.energy.ea, 1);
      expect(rxn.energy.curve(0)).toBeCloseTo(0, 3);
      expect(rxn.energy.curve(1)).toBeCloseTo(rxn.energy.deltaH, 3);
    }
  });

  it('all 48 SN2 combinations have smooth continuous trajectories, exact ethyl angles, C≡N triple bond, and blocked t-Bu', () => {
    const subs: Sn2SubstrateId[] = ['methyl', 'ethyl', 'secbutyl', 'tbutyl'];
    const lgs: Sn2LeavingId[] = ['Cl', 'Br', 'I'];
    const nus: Sn2NucleophileId[] = ['OH', 'CN', 'SH', 'I'];

    for (const substrate of subs) {
      for (const leaving of lgs) {
        for (const nucleophile of nus) {
          const rxn = buildSn2Mechanism({ substrate, leaving, nucleophile });

          // Check zero jumps/discontinuities for every atom across 200 steps (dt = 0.005)
          for (const atom of rxn.atoms) {
            let prev = atom.pos(0);
            for (let i = 1; i <= 200; i++) {
              const cur = atom.pos(i / 200);
              const stepDist = distance3(prev, cur);
              expect(stepDist).toBeLessThan(0.12);
              prev = cur;
            }
          }

          // Check CN- renders with true triple bond order = 3
          if (nucleophile === 'CN') {
            const cnBond = rxn.bonds.find((b) => b.id === 'b_nu_tail');
            expect(cnBond?.order(0)).toBe(3);
            expect(cnBond?.order(1)).toBe(3);
          }

          // Check t-Bu is truly sterically blocked (never forms bond, never breaks LG)
          if (substrate === 'tbutyl') {
            expect(rxn.energy.blocked).toBe(true);
            const formBond = rxn.bonds.find((b) => b.id === 'b_nu_form')!;
            const breakBond = rxn.bonds.find((b) => b.id === 'b_lg_break')!;
            for (const s of [0, 0.25, 0.5, 0.75, 1]) {
              expect(formBond.order(s)).toBe(0);
              expect(breakBond.order(s)).toBe(1);
              expect(distance3(getPos(rxn, 'nu_atom', s), getPos(rxn, 'c_star', s))).toBeGreaterThan(2.8);
            }
          }

          // Check sec-butyl ethyl tetrahedral angles (~109.5°) throughout
          if (substrate === 'secbutyl') {
            for (const s of [0, 0.272, 0.273, 0.5, 1]) {
              const cStar = getPos(rxn, 'c_star', s);
              const ch2 = getPos(rxn, 'arm2', s);
              const ch3 = getPos(rxn, 'arm2_c2', s);
              const h0 = getPos(rxn, 'arm2_h0', s);
              const h1 = getPos(rxn, 'arm2_h1', s);
              expect(angleDeg(cStar, ch2, ch3)).toBeCloseTo(109.5, 0);
              expect(angleDeg(cStar, ch2, h0)).toBeCloseTo(109.5, 0);
              expect(angleDeg(cStar, ch2, h1)).toBeCloseTo(109.5, 0);
              expect(distance3(ch2, ch3)).toBeCloseTo(1.53, 2);
              expect(distance3(ch2, h0)).toBeCloseTo(1.09, 2);
            }
          }
        }
      }
    }
  });

  it('Diels-Alder keeps all C-H bonds at 1.09 Å across [0,1] and forms realistic ~1.55 Å product sigma bonds', () => {
    const chBonds = dielsAlderEndo.bonds.filter((b) => {
      const a = dielsAlderEndo.atoms.find((x) => x.id === b.from)!;
      const c = dielsAlderEndo.atoms.find((x) => x.id === b.to)!;
      return (a.element === 'C' && c.element === 'H') || (a.element === 'H' && c.element === 'C');
    });
    expect(chBonds.length).toBe(10);

    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      for (const b of chBonds) {
        const d = distance3(getPos(dielsAlderEndo, b.from, t), getPos(dielsAlderEndo, b.to, t));
        expect(d).toBeGreaterThan(1.07);
        expect(d).toBeLessThan(1.11);
      }
    }

    const dC1C5 = distance3(getPos(dielsAlderEndo, 'c1', 1), getPos(dielsAlderEndo, 'c5', 1));
    const dC4C6 = distance3(getPos(dielsAlderEndo, 'c4', 1), getPos(dielsAlderEndo, 'c6', 1));
    expect(dC1C5).toBeGreaterThan(1.52);
    expect(dC1C5).toBeLessThan(1.57);
    expect(dC4C6).toBeCloseTo(dC1C5, 3);
  });

  it('Carbonyl Bürgi-Dunitz uses CH3- to forge a genuine stereocenter and maintains ~107°–109.5° angle', () => {
    const nu = carbonylBurgiDunitz.atoms.find((a) => a.id === 'c_nu');
    expect(nu?.element).toBe('C'); // CH3-, not H-!
    const cl = carbonylBurgiDunitz.atoms.find((a) => a.id === 'cl');
    expect(cl?.role).not.toBe('leaving');

    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const bd = angleDeg(
        getPos(carbonylBurgiDunitz, 'c_nu', t),
        getPos(carbonylBurgiDunitz, 'c1', t),
        getPos(carbonylBurgiDunitz, 'o1', t)
      );
      expect(bd).toBeGreaterThanOrEqual(106.8);
      expect(bd).toBeLessThanOrEqual(109.7);

      const clDih = dihedralDeg(
        getPos(carbonylBurgiDunitz, 'cl', t),
        getPos(carbonylBurgiDunitz, 'c2', t),
        getPos(carbonylBurgiDunitz, 'c1', t),
        getPos(carbonylBurgiDunitz, 'o1', t)
      );
      expect(clDih).toBeGreaterThan(80);
      expect(clDih).toBeLessThan(100);
    }
  });

  it('Aldol Zimmerman-Traxler shortens enolate C=O and lengthens aldehyde C-O consistently', () => {
    const enCO_0 = distance3(getPos(aldolZimmermanTraxler, 'c_en1', 0), getPos(aldolZimmermanTraxler, 'o_en', 0));
    const enCO_1 = distance3(getPos(aldolZimmermanTraxler, 'c_en1', 1), getPos(aldolZimmermanTraxler, 'o_en', 1));
    expect(enCO_1).toBeLessThan(enCO_0 - 0.1);
    expect(enCO_1).toBeCloseTo(1.22, 1);

    const aldCO_0 = distance3(getPos(aldolZimmermanTraxler, 'c_ald', 0), getPos(aldolZimmermanTraxler, 'o_ald', 0));
    const aldCO_1 = distance3(getPos(aldolZimmermanTraxler, 'c_ald', 1), getPos(aldolZimmermanTraxler, 'o_ald', 1));
    expect(aldCO_1).toBeGreaterThan(aldCO_0 + 0.15);
  });

  it('Pt(II) substitution starts from [PtCl3(NH3)]-, preserves NH3 geometry, and forms cis-[PtCl2(NH3)2]', () => {
    expect(ptSquarePlanar.atoms.some((a) => a.id === 'n_cis')).toBe(true);

    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const n = getPos(ptSquarePlanar, 'n_in', t);
      const h1 = getPos(ptSquarePlanar, 'nh1', t);
      const h2 = getPos(ptSquarePlanar, 'nh2', t);
      const h3 = getPos(ptSquarePlanar, 'nh3', t);
      expect(distance3(n, h1)).toBeCloseTo(1.01, 2);
      expect(distance3(n, h2)).toBeCloseTo(1.01, 2);
      expect(distance3(n, h3)).toBeCloseTo(1.01, 2);
      expect(angleDeg(h1, n, h2)).toBeCloseTo(107.0, 0);
    }

    const cisNN = angleDeg(
      getPos(ptSquarePlanar, 'n_in', 1),
      getPos(ptSquarePlanar, 'pt', 1),
      getPos(ptSquarePlanar, 'n_cis', 1)
    );
    expect(cisNN).toBeCloseTo(90.0, 1);
  });

  it('E2 keeps 180° anti-periplanar dihedral and shortens C2-C3 from 1.54 Å to 1.34 Å', () => {
    const dih0 = dihedralDeg(
      getPos(e2Antiperiplanar, 'h_beta', 0),
      getPos(e2Antiperiplanar, 'c3', 0),
      getPos(e2Antiperiplanar, 'c2', 0),
      getPos(e2Antiperiplanar, 'br', 0)
    );
    expect(dih0).toBeCloseTo(180, 1);
    expect(distance3(getPos(e2Antiperiplanar, 'c2', 0), getPos(e2Antiperiplanar, 'c3', 0))).toBeCloseTo(1.54, 2);
    expect(distance3(getPos(e2Antiperiplanar, 'c2', 1), getPos(e2Antiperiplanar, 'c3', 1))).toBeCloseTo(1.34, 2);
  });
});

describe('VSEPR geometry invariants', () => {
  it('blocks AX3E3 and guarantees bond/lone counts and live adjacent angle match across all valid configs', () => {
    expect(isValidVseprConfig(3, 3)).toBe(false);
    expect(isValidVseprConfig(1, 2)).toBe(false);

    for (let x = 2; x <= 6; x++) {
      for (let e = 0; e <= 4; e++) {
        if (!isValidVseprConfig(x, e)) continue;
        const solved = solveVsepr(x, e);
        expect(solved.bondDirs.length).toBe(x);
        expect(solved.loneDirs.length).toBe(e);
        const actualDeg = angleBetweenVec3(solved.bondDirs[0], solved.bondDirs[1]);
        expect(Math.abs(actualDeg - solved.angleDeg)).toBeLessThan(0.06);
      }
    }

    expect(solveVsepr(3, 1).angleDeg).toBeCloseTo(107.0, 1); // NH3
    expect(solveVsepr(6, 0).angleDeg).toBeCloseTo(90.0, 1); // SF6
    expect(solveVsepr(4, 2).angleDeg).toBeCloseTo(90.0, 1); // XeF4
    expect(solveVsepr(3, 2).angleDeg).toBeCloseTo(87.5, 1); // ClF3 (AX3E2)
  });
});

describe('IRC multi-frame XYZ & Molecule Explorer parser integrity', () => {
  it('never invents energies when XYZ comment lines omit energy or miss a single frame', () => {
    const noEnergyXyz = `2\nframe 1\nH 0 0 0\nH 0.74 0 0\n2\nframe 2\nH 0 0 0\nH 1.50 0 0\n`;
    const rxn = parseMultiFrameXyzTrajectory(noEnergyXyz, 'H2');
    expect(rxn.energy.hasData).toBe(false);
    expect(rxn.energy.ea).toBe(0);

    const partialEnergyXyz = `2\nEnergy = -1.17\nH 0 0 0\nH 0.74 0 0\n2\nmissing\nH 0 0 0\nH 1.50 0 0\n`;
    const rxn2 = parseMultiFrameXyzTrajectory(partialEnergyXyz, 'H2 partial');
    expect(rxn2.energy.hasData).toBe(false);
  });

  it('parses ORCA E lines in Hartrees, does not mis-scale small kJ/mol values, and preserves Pt/Fe/Na/B/Si', () => {
    const orcaXyz = [
      '2', 'Coordinates from ORCA-job E -7.400000', 'Pt 0 0 0', 'Fe 2.1 0 0',
      '2', 'Coordinates from ORCA-job E -7.390000', 'Pt 0 0 0', 'Fe 2.4 0 0',
      '2', 'Coordinates from ORCA-job E -7.410000', 'Pt 0 0 0', 'Fe 2.9 0 0'
    ].join('\n');
    const rxn = parseMultiFrameXyzTrajectory(orcaXyz, 'ORCA');
    expect(rxn.energy.hasData).toBe(true);
    expect(rxn.energy.ea).toBeCloseTo(26.3, 0);
    expect(rxn.energy.deltaH).toBeCloseTo(-26.3, 0);
    expect(rxn.atoms[0].element).toBe('Pt');
    expect(rxn.atoms[1].element).toBe('Fe');

    const smallKj = [
      '2', '0 kJ/mol', 'Na 0 0 0', 'Si 2.2 0 0',
      '2', '1 kJ/mol', 'Na 0 0 0', 'Si 2.5 0 0',
      '2', '0 kJ/mol', 'Na 0 0 0', 'Si 2.8 0 0'
    ].join('\n');
    const rxnKj = parseMultiFrameXyzTrajectory(smallKj, 'Small kJ');
    expect(rxnKj.energy.ea).toBe(1);
    expect(rxnKj.atoms[0].element).toBe('Na');
    expect(rxnKj.atoms[1].element).toBe('Si');
  });

  it('preserves exact narrow peaks in samplePoints and HCN triple bond', () => {
    const sample = parseMultiFrameXyzTrajectory(SAMPLE_HCN_HNC_XYZ, 'HCN');
    const cnBond = sample.bonds.find((b) => b.from === 'a0' && b.to === 'a1')!;
    expect(cnBond.order(0)).toBe(3);

    const frames: string[] = [];
    for (let i = 0; i < 161; i++) {
      const e = i === 81 ? 73 : 0;
      frames.push(`2\n${e} kJ/mol\nH 0 0 0\nH ${(0.74 + i * 0.005).toFixed(3)} 0 0`);
    }
    const spike = parseMultiFrameXyzTrajectory(frames.join('\n'), 'Spike');
    expect(spike.energy.samplePoints?.length).toBe(161);
    expect(spike.energy.samplePoints?.[81].e).toBe(73);
    expect(spike.energy.ea).toBe(73);
  });

  it('rejects malformed XYZ coordinates and mismatched frames', () => {
    const badCoord = `2\nc\nC 0 0 0\nH bad 0 0\n2\nc\nC 0 0 0\nH 1 0 0\n`;
    expect(() => parseMultiFrameXyzTrajectory(badCoord, 'Bad')).toThrow();

    const swappedEls = `2\nc\nC 0 0 0\nH 1 0 0\n2\nc\nH 0 0 0\nC 1 0 0\n`;
    expect(() => parseMultiFrameXyzTrajectory(swappedEls, 'Swapped')).toThrow();
  });

  it('preserves water XYZ with blank comment line, rejects truncated V2000, detects 2D SDF, and identifies CCO as SMILES', () => {
    const waterBlankComment = `3\n\nO 0.000 0.000 0.000\nH 0.757 0.586 0.000\nH -0.757 0.586 0.000\n`;
    const water = parseXyz(waterBlankComment, 'Water');
    expect(water.atoms.length).toBe(3);
    expect(water.formula).toBe('H₂O');

    const truncatedSdf = `Truncated\n  Test          3D\n\n  2  0  0  0  0  0  0  0  0  0999 V2000\n`;
    expect(() => parseSdfV2000(truncatedSdf, 'Trunc', 'file')).toThrow();

    const sdf2d = `Flat\n  PubChem       2D\n\n  2  1  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 Pt  0  0  0  0  0  0\n    1.0000    0.0000    0.0000 Cl  0  0  0  0  0  0\n  1  2  1  0  0  0  0\nM  END\n`;
    const parsed2d = parseSdfV2000(sdf2d, 'Flat', 'pubchem');
    expect(parsed2d.dimension).toBe(2);
    expect(BUILTIN_ETHANOL.dimension).toBe(3);

    expect(looksLikeSmiles('CCO')).toBe(true);
    expect(looksLikeSmiles('Aspirin')).toBe(false);
    expect(getElementStyle('Xe').atomicNumber).toBe(54);
  });
});
