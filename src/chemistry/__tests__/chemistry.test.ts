import { describe, expect, it, vi } from 'vitest';
import { REACTIONS } from '../index';
import {
  buildSn2Mechanism,
  getSn2LocalizedCopy,
  Sn2LeavingId,
  Sn2NucleophileId,
  Sn2SubstrateId
} from '../reactions/sn2Composer';
import {
  buildDragAxis,
  DragSession,
  finishDrag,
  moveDrag,
  progressAtPointer,
  ReactionDragState
} from '../../components/reactionDrag';
import { dielsAlderEndo } from '../reactions/dielsAlderEndo';
import { carbonylBurgiDunitz } from '../reactions/carbonylBurgiDunitz';
import { aldolZimmermanTraxler } from '../reactions/aldolZimmermanTraxler';
import { ptSquarePlanar } from '../reactions/ptSquarePlanar';
import { e2Antiperiplanar } from '../reactions/e2Antiperiplanar';
import { parseMultiFrameXyzTrajectory, SAMPLE_HCN_HNC_XYZ } from '../ircTrajectory';
import {
  BUILTIN_ETHANOL,
  detectMultiFrameXyz,
  fetchMoleculeFromPubChem,
  getElementStyle,
  LookupError,
  looksLikeSmiles,
  parseSdfV2000,
  parseXyz
} from '../parsers';
import { ELEMENT_STYLES, isValidElementSymbol, normalizeElementSymbol } from '../elements';
import { buildDiamondGraph, extractAdamantaneCage } from '../diamond';
import {
  buildChiralFixture,
  cipSignedDeterminant,
  evaluateMirrorSuperposition,
  reflectPositions
} from '../chirality';
import {
  analyzeParsedMoleculeChirality,
  detectArbitraryStereocenters,
  evaluateBoundedMirrorSuperposition
} from '../arbitraryChirality';
import {
  buildDOrbitalMeshData,
  complexDonorPositions,
  D_ORBITALS,
  deriveCftMetrics,
  OCTAHEDRAL_COMPLEXES,
  octahedralDonorPositions,
  SPECTROCHEMICAL_SERIES
} from '../crystalField';
import {
  describeHybridOverlay,
  evaluateHybridAmplitude,
  idealHybridAxes,
  MULTI_CENTER_MODELS
} from '../hybridOrbitals';
import {
  BCC_BASIS,
  bccPackingEfficiency,
  buildBccCell,
  buildCaF2Cell,
  buildHcpHexPrism,
  buildZnSCell,
  CAF2_BASIS,
  caf2PackingEfficiency,
  computeHcpPeriodicCN,
  computePeriodicCoordination,
  computeWeightedCountBySpecies,
  cubicMillerPlaneVertices,
  fccOctahedralVoidMarkers,
  fccTetrahedralVoidMarkers,
  fractionalSiteWeight,
  hcpPackingEfficiency,
  ZNS_BASIS,
  znsPackingEfficiency
} from '../crystalLattices';
import {
  ADAMANTANE_STAGES,
  ADAMANTANE_TRANSITIONS,
  computeCycleRank,
  computeElementFormulaDelta,
  parseCustomSchemeInput,
  PRELOG_STAGES,
  verifyEndoOrientation
} from '../adamantanePathway';
import { getQuestionsByTopic, SELF_CHECK_QUESTIONS } from '../selfChecks';
import {
  buildButaneConformation,
  buildE2Conformation,
  butaneQualitativeEnergy,
  evaluateButaneChallenge,
  projectNewmanSpokes,
  wrapSigned180
} from '../conformations';
import {
  finishTorsionDrag,
  moveTorsionDrag,
  startTorsionDrag
} from '../../components/torsionDrag';
import {
  buildCyclohexaneConformation,
  cyclohexaneQualitativeEnergy,
  evaluateChairFlipChallenge,
  evaluateCyclohexaneRing
} from '../cyclohexane';
import { signedDihedralDeg } from '../math';
import { BUNDLED_MOLECULES, findBundledMolecule } from '../bundledMolecules';
import { buildCacheKey } from '../moleculeCache';
import { parseLessonStateFromSearch, serializeLessonStateToSearch } from '../../lessonState';
import { ENGLISH_REACTION_DETAILS } from '../../i18n/reactionDetails';
import { angleBetweenVec3, isValidVseprConfig, solveVsepr } from '../vsepr';
import { angleDeg, cipHandedness, dihedralDeg, distance3 } from '../math';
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

      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        for (const atom of rxn.atoms) {
          const p = atom.pos(t);
          expect(Number.isFinite(p[0])).toBe(true);
          expect(Number.isFinite(p[1])).toBe(true);
          expect(Number.isFinite(p[2])).toBe(true);
        }
      }

      expect(rxn.stages[1].t).toBeCloseTo(rxn.energy.tsT, 5);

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

  it('all 48 SN2 combinations have smooth trajectories, exact ethyl angles, no nucleophile-H clash, C≡N order 3, and blocked t-Bu', () => {
    const subs: Sn2SubstrateId[] = ['methyl', 'ethyl', 'secbutyl', 'tbutyl'];
    const lgs: Sn2LeavingId[] = ['Cl', 'Br', 'I'];
    const nus: Sn2NucleophileId[] = ['OH', 'CN', 'SH', 'I'];

    for (const substrate of subs) {
      for (const leaving of lgs) {
        for (const nucleophile of nus) {
          const rxn = buildSn2Mechanism({ substrate, leaving, nucleophile });

          for (const atom of rxn.atoms) {
            let prev = atom.pos(0);
            for (let i = 1; i <= 200; i++) {
              const cur = atom.pos(i / 200);
              expect(distance3(prev, cur)).toBeLessThan(0.12);
              prev = cur;
            }
          }

          if (nucleophile === 'CN') {
            const cnBond = rxn.bonds.find((b) => b.id === 'b_nu_tail');
            expect(cnBond?.order(0)).toBe(3);
            expect(cnBond?.order(1)).toBe(3);
          }

          if (substrate === 'tbutyl') {
            expect(rxn.energy.blocked).toBe(true);
            expect(rxn.bonds.find((b) => b.kind === 'forming')).toBeUndefined();
            expect(rxn.bonds.find((b) => b.kind === 'breaking')).toBeUndefined();
            const intactLgBond = rxn.bonds.find((b) => b.from === 'c_star' && b.to === 'lg');
            expect(intactLgBond?.kind).toBe('covalent');
            const initialLgLen = distance3(getPos(rxn, 'c_star', 0), getPos(rxn, 'lg', 0));
            let minNuDist = Infinity;
            let minNuT = -1;
            for (let i = 0; i <= 200; i++) {
              const s = i / 200;
              expect(intactLgBond?.order(s)).toBe(1);
              expect(distance3(getPos(rxn, 'c_star', s), getPos(rxn, 'lg', s))).toBeCloseTo(initialLgLen, 6);
              const dNu = distance3(getPos(rxn, 'nu_atom', s), getPos(rxn, 'c_star', s));
              expect(dNu).toBeGreaterThan(2.8);
              if (dNu < minNuDist) {
                minNuDist = dNu;
                minNuT = s;
              }
            }
            expect(minNuT).toBeCloseTo(0.5, 3);
            expect(distance3(getPos(rxn, 'nu_atom', 0), getPos(rxn, 'nu_atom', 1))).toBeCloseTo(0, 6);
            expect(Number.isFinite(rxn.energy.curve(0))).toBe(true);
            expect(Number.isFinite(rxn.energy.curve(0.5))).toBe(true);
            expect(Number.isFinite(rxn.energy.curve(1))).toBe(true);
            expect(Number.isFinite(rxn.energy.curve(1.0001))).toBe(true);
          }

          if (substrate === 'secbutyl') {
            // Check tetrahedral ethyl angles and no severe nonbonded clash between nu_atom and spectator H
            for (let i = 0; i <= 100; i++) {
              const s = i / 100;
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

              const nuP = getPos(rxn, 'nu_atom', s);
              for (const hid of ['arm2_h0', 'arm2_h1', 'arm2_c2_h0', 'arm2_c2_h1', 'arm2_c2_h2']) {
                expect(distance3(nuP, getPos(rxn, hid, s))).toBeGreaterThan(1.75);
              }
            }
          }
        }
      }
    }
  });

  it('Diels-Alder keeps all C-H bonds at 1.09 Å, realistic 1.55 Å sigma bonds, and tetrahedral product H-C-H angles', () => {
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

    // Product tetrahedral H-C-H angles (eliminating previous 63.3° defect!)
    const angC1 = angleDeg(getPos(dielsAlderEndo, 'h1o', 1), getPos(dielsAlderEndo, 'c1', 1), getPos(dielsAlderEndo, 'h1i', 1));
    const angC4 = angleDeg(getPos(dielsAlderEndo, 'h4o', 1), getPos(dielsAlderEndo, 'c4', 1), getPos(dielsAlderEndo, 'h4i', 1));
    const angC5 = angleDeg(getPos(dielsAlderEndo, 'h5a', 1), getPos(dielsAlderEndo, 'c5', 1), getPos(dielsAlderEndo, 'h5b', 1));
    const angC6 = angleDeg(getPos(dielsAlderEndo, 'h6', 1), getPos(dielsAlderEndo, 'c6', 1), getPos(dielsAlderEndo, 'c7', 1));
    for (const a of [angC1, angC4, angC5, angC6]) {
      expect(a).toBeGreaterThan(105);
      expect(a).toBeLessThan(114);
    }
  });

  it('Carbonyl Bürgi-Dunitz maintains exact (3S) tetrahedral Cα, 90° Cl dihedral, 107°–109.5° BD angle, and exact (2S,3S) syn product', () => {
    const nu = carbonylBurgiDunitz.atoms.find((a) => a.id === 'c_nu');
    expect(nu?.element).toBe('C');
    expect(carbonylBurgiDunitz.equation).toContain('(2S,3S)');

    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const c1 = getPos(carbonylBurgiDunitz, 'c1', t);
      const o1 = getPos(carbonylBurgiDunitz, 'o1', t);
      const c2 = getPos(carbonylBurgiDunitz, 'c2', t);
      const cl = getPos(carbonylBurgiDunitz, 'cl', t);
      const h2 = getPos(carbonylBurgiDunitz, 'h2', t);
      const me = getPos(carbonylBurgiDunitz, 'me', t);
      const cNu = getPos(carbonylBurgiDunitz, 'c_nu', t);

      const bd = angleDeg(cNu, c1, o1);
      expect(bd).toBeGreaterThanOrEqual(106.8);
      expect(bd).toBeLessThanOrEqual(109.7);

      const clDih = dihedralDeg(cl, c2, c1, o1);
      expect(clDih).toBeCloseTo(90.0, 1);

      // Exact tetrahedral Cα geometry (fixes previous 81.9° H2-Cα-CH3 defect!)
      expect(angleDeg(h2, c2, me)).toBeCloseTo(109.5, 0);
      expect(angleDeg(cl, c2, h2)).toBeCloseTo(109.5, 0);
      expect(angleDeg(cl, c2, me)).toBeCloseTo(109.5, 0);

      // Existing C3 (Cα) CIP priority: Cl > C1(O) > CH3 > H2 -> exact (S)
      expect(cipHandedness(c2, cl, c1, me, h2)).toBe('S');
    }

    // Newly forged C2 (c1) CIP priority at product t=1: O- > Cα(Cl) > CH3(nu) > H1 -> exact (S) -> (2S,3S)!
    const c1End = getPos(carbonylBurgiDunitz, 'c1', 1);
    expect(
      cipHandedness(
        c1End,
        getPos(carbonylBurgiDunitz, 'o1', 1),
        getPos(carbonylBurgiDunitz, 'c2', 1),
        getPos(carbonylBurgiDunitz, 'c_nu', 1),
        getPos(carbonylBurgiDunitz, 'h1', 1)
      )
    ).toBe('S');
  });

  it('Aldol Zimmerman-Traxler shortens enolate C=O, lengthens aldehyde C-O, and keeps spectator C-C at 1.52 Å', () => {
    const enCO_0 = distance3(getPos(aldolZimmermanTraxler, 'c_en1', 0), getPos(aldolZimmermanTraxler, 'o_en', 0));
    const enCO_1 = distance3(getPos(aldolZimmermanTraxler, 'c_en1', 1), getPos(aldolZimmermanTraxler, 'o_en', 1));
    expect(enCO_1).toBeLessThan(enCO_0 - 0.1);
    expect(enCO_1).toBeCloseTo(1.22, 1);

    const aldCO_0 = distance3(getPos(aldolZimmermanTraxler, 'c_ald', 0), getPos(aldolZimmermanTraxler, 'o_ald', 0));
    const aldCO_1 = distance3(getPos(aldolZimmermanTraxler, 'c_ald', 1), getPos(aldolZimmermanTraxler, 'o_ald', 1));
    expect(aldCO_1).toBeGreaterThan(aldCO_0 + 0.15);

    // Spectator C-C bonds stay exact 1.52 Å across [0,1] (eliminating 1.261 Å initial Cα-CH3 defect!)
    for (let i = 0; i <= 50; i++) {
      const t = i / 50;
      expect(distance3(getPos(aldolZimmermanTraxler, 'c_en2', t), getPos(aldolZimmermanTraxler, 'me_en', t))).toBeCloseTo(1.52, 2);
      expect(distance3(getPos(aldolZimmermanTraxler, 'c_ald', t), getPos(aldolZimmermanTraxler, 'me_ald', t))).toBeCloseTo(1.52, 2);
    }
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

  it('E2 keeps 180° anti-periplanar dihedral, shortens C2-C3 1.54 -> 1.34 Å, and forms 104.5° H2O product', () => {
    const dih0 = dihedralDeg(
      getPos(e2Antiperiplanar, 'h_beta', 0),
      getPos(e2Antiperiplanar, 'c3', 0),
      getPos(e2Antiperiplanar, 'c2', 0),
      getPos(e2Antiperiplanar, 'br', 0)
    );
    expect(dih0).toBeCloseTo(180, 1);
    expect(distance3(getPos(e2Antiperiplanar, 'c2', 0), getPos(e2Antiperiplanar, 'c3', 0))).toBeCloseTo(1.54, 2);
    expect(distance3(getPos(e2Antiperiplanar, 'c2', 1), getPos(e2Antiperiplanar, 'c3', 1))).toBeCloseTo(1.34, 2);

    const hoh = angleDeg(
      getPos(e2Antiperiplanar, 'h_base', 1),
      getPos(e2Antiperiplanar, 'o_base', 1),
      getPos(e2Antiperiplanar, 'h_beta', 1)
    );
    expect(hoh).toBeCloseTo(104.5, 0);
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

    expect(solveVsepr(3, 1).angleDeg).toBeCloseTo(107.0, 1);
    expect(solveVsepr(6, 0).angleDeg).toBeCloseTo(90.0, 1);
    expect(solveVsepr(4, 2).angleDeg).toBeCloseTo(90.0, 1);
    expect(solveVsepr(3, 2).angleDeg).toBeCloseTo(87.5, 1);
  });
});

describe('IRC multi-frame XYZ & Molecule Explorer parser integrity', () => {
  it('never invents energies for missing comments, partial comments, or bare integer frame numbers', () => {
    const noEnergyXyz = `2\nframe 1\nH 0 0 0\nH 0.74 0 0\n2\nframe 2\nH 0 0 0\nH 1.50 0 0\n`;
    expect(parseMultiFrameXyzTrajectory(noEnergyXyz, 'H2').energy.hasData).toBe(false);

    const partialEnergyXyz = `2\nEnergy = -1.17\nH 0 0 0\nH 0.74 0 0\n2\nmissing\nH 0 0 0\nH 1.50 0 0\n`;
    expect(parseMultiFrameXyzTrajectory(partialEnergyXyz, 'H2 partial').energy.hasData).toBe(false);

    const bareFrameNums = `2\n0\nH 0 0 0\nH 0.74 0 0\n2\n1\nH 0 0 0\nH 1.10 0 0\n2\n2\nH 0 0 0\nH 1.50 0 0\n`;
    expect(parseMultiFrameXyzTrajectory(bareFrameNums, 'Frames').energy.hasData).toBe(false);
  });

  it('converts per-frame mixed units accurately, handles ORCA E lines, and avoids false TS on monotonic ramps', () => {
    const mixedUnits = [
      '2', '0 kJ/mol', 'H 0 0 0', 'H 0.74 0 0',
      '2', '1 eV', 'H 0 0 0', 'H 1.10 0 0',
      '2', '0 kJ/mol', 'H 0 0 0', 'H 1.50 0 0'
    ].join('\n');
    const rxnMixed = parseMultiFrameXyzTrajectory(mixedUnits, 'Mixed');
    expect(rxnMixed.energy.hasData).toBe(true);
    expect(rxnMixed.energy.ea).toBeCloseTo(96.5, 0);

    const monotonic = [
      '2', '0 kJ/mol', 'H 0 0 0', 'H 0.74 0 0',
      '2', '1 kJ/mol', 'H 0 0 0', 'H 1.10 0 0',
      '2', '2 kJ/mol', 'H 0 0 0', 'H 1.50 0 0'
    ].join('\n');
    const rxnMono = parseMultiFrameXyzTrajectory(monotonic, 'Mono');
    expect(rxnMono.energy.hasInteriorPeak).toBe(false);
    expect(rxnMono.stages[1].hybridization).not.toContain('ΔE');

    const orcaXyz = [
      '2', 'Coordinates from ORCA-job E -7.400000 Eh', 'Pt 0 0 0', 'Fe 2.1 0 0',
      '2', 'Coordinates from ORCA-job E -7.390000 Eh', 'Pt 0 0 0', 'Fe 2.4 0 0',
      '2', 'Coordinates from ORCA-job E -7.410000 Eh', 'Pt 0 0 0', 'Fe 2.9 0 0'
    ].join('\n');
    const rxn = parseMultiFrameXyzTrajectory(orcaXyz, 'ORCA');
    expect(rxn.energy.hasData).toBe(true);
    expect(rxn.energy.ea).toBeCloseTo(26.3, 0);
    expect(rxn.energy.deltaH).toBeCloseTo(-26.3, 0);
    expect(rxn.atoms[0].element).toBe('Pt');
    expect(rxn.atoms[1].element).toBe('Fe');

    const auXyz = [
      '2', 'Energy = -7.400000 a.u.', 'Pt 0 0 0', 'Fe 2.1 0 0',
      '2', 'Energy = -7.390000 a.u.', 'Pt 0 0 0', 'Fe 2.4 0 0',
      '2', 'Energy = -7.410000 a.u.', 'Pt 0 0 0', 'Fe 2.9 0 0'
    ].join('\n');
    const rxnAu = parseMultiFrameXyzTrajectory(auXyz, 'AU');
    expect(rxnAu.energy.hasData).toBe(true);
    expect(rxnAu.energy.ea).toBeCloseTo(26.3, 0);

    // Unitless decimals and unitless ORCA lines MUST NOT fabricate kJ/mol
    const unitlessDecimals = [
      '2', '0.0', 'H 0 0 0', 'H 0.74 0 0',
      '2', '1.0', 'H 0 0 0', 'H 1.10 0 0',
      '2', '2.0', 'H 0 0 0', 'H 1.50 0 0'
    ].join('\n');
    expect(parseMultiFrameXyzTrajectory(unitlessDecimals, 'Decimals').energy.hasData).toBe(false);

    const unitlessOrca = [
      '2', 'Coordinates from ORCA-job E -7.400000', 'Pt 0 0 0', 'Fe 2.1 0 0',
      '2', 'Coordinates from ORCA-job E -7.390000', 'Pt 0 0 0', 'Fe 2.4 0 0'
    ].join('\n');
    expect(parseMultiFrameXyzTrajectory(unitlessOrca, 'ORCA-unitless').energy.hasData).toBe(false);
    expect(detectMultiFrameXyz(unitlessOrca)).toBe(true);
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

  it('rejects malformed XYZ coordinates, blank V2000 coords, invalid bond orders/indices, and detects unmarked planar MOL as 2D', () => {
    const badCoord = `2\nc\nC 0 0 0\nH bad 0 0\n2\nc\nC 0 0 0\nH 1 0 0\n`;
    expect(() => parseMultiFrameXyzTrajectory(badCoord, 'Bad')).toThrow();

    const waterBlankComment = `3\n\nO 0.000 0.000 0.000\nH 0.757 0.586 0.000\nH -0.757 0.586 0.000\n`;
    const water = parseXyz(waterBlankComment, 'Water');
    expect(water.atoms.length).toBe(3);
    expect(water.formula).toBe('H₂O');

    const blankCoordSdf = `Blank\n  Test          3D\n\n  1  0  0  0  0  0  0  0  0  0999 V2000\n          0.0000    0.0000     C   0  0  0  0  0  0\nM  END\n`;
    expect(() => parseSdfV2000(blankCoordSdf, 'Blank', 'file')).toThrow();

    const badBondOrderSdf = `BadOrd\n  Test          3D\n\n  2  1  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0\n    1.5000    0.0000    0.0000 C   0  0  0  0  0  0\n  1  2  9  0  0  0  0\nM  END\n`;
    expect(() => parseSdfV2000(badBondOrderSdf, 'BadOrd', 'file')).toThrow();

    const unmarkedPlanarLocal = `Planar\n  LocalTool\n\n  4  3  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0\n    1.0000    0.0000    0.0000 C   0  0  0  0  0  0\n    2.0000    0.0000    0.0000 C   0  0  0  0  0  0\n    3.0000    0.0000    0.0000 O   0  0  0  0  0  0\n  1  2  1  0  0  0  0\n  2  3  1  0  0  0  0\n  3  4  1  0  0  0  0\nM  END\n`;
    expect(parseSdfV2000(unmarkedPlanarLocal, 'Planar', 'file').dimension).toBe(2);
    expect(BUILTIN_ETHANOL.dimension).toBe(3);

    expect(looksLikeSmiles('CCO')).toBe(true);
    expect(looksLikeSmiles('Aspirin')).toBe(false);
    expect(getElementStyle('Xe').atomicNumber).toBe(54);
  });

  it('SN2 direct-drag state machine projects arbitrary camera axes, enforces end-on fallback, resists steric clash, and handles lifecycle cleanly', () => {
    // Horizontal, vertical, diagonal, and reversed orientations
    const horiz = buildDragAxis({ nu: [100, 200], center: [240, 200], nuStart: [100, 200], nuEnd: [210, 200] }, false);
    expect(horiz).not.toBeNull();
    expect(horiz!.axis[0]).toBeCloseTo(1, 5);
    expect(horiz!.axis[1]).toBeCloseTo(0, 5);
    expect(horiz!.travelPx).toBeCloseTo(110, 5);

    const vertical = buildDragAxis({ nu: [200, 300], center: [200, 180], nuStart: [200, 300], nuEnd: [200, 220] }, false);
    expect(vertical?.axis[0]).toBeCloseTo(0, 5);
    expect(vertical?.axis[1]).toBeCloseTo(-1, 5);
    expect(vertical?.travelPx).toBeCloseTo(80, 5);

    const reversed = buildDragAxis({ nu: [300, 200], center: [160, 200], nuStart: [300, 200], nuEnd: [260, 200] }, true);
    expect(reversed?.axis[0]).toBeCloseTo(-1, 5);
    expect(reversed?.travelPx).toBe(80); // Touch minimum travel = 80px

    const diagonal = buildDragAxis({ nu: [100, 100], center: [160, 180], nuStart: [100, 100], nuEnd: [130, 140] }, false);
    expect(diagonal?.axis[0]).toBeCloseTo(0.6, 5);
    expect(diagonal?.axis[1]).toBeCloseTo(0.8, 5);
    expect(diagonal?.travelPx).toBe(64); // Mouse minimum travel = 64px

    // End-on (Newman-like) fallback & non-finite rejection
    expect(buildDragAxis({ nu: [200, 200], center: [206, 202], nuStart: [200, 200], nuEnd: [204, 201] })).toBeNull();
    expect(buildDragAxis({ nu: [100, 200], center: [200, 200], nuStart: [100, 200], nuEnd: [110, 200] })).toBeNull();
    expect(buildDragAxis({ nu: [Number.NaN, 0], center: [100, 0], nuStart: [0, 0], nuEnd: [80, 0] })).toBeNull();

    // Ordinary SN2 lifecycle: tap -> inspect, drag -> snap near tsT -> commit, cancel -> restore
    const session: DragSession = {
      pointerId: 1,
      reactionId: 'sn2-walden-secbutyl-Br-OH',
      start: [100, 200],
      axis: [1, 0],
      startT: 0,
      limit: 1,
      tsT: 0.5,
      travelPx: 100,
      thresholdPx: 5,
      blocked: false
    };
    const armed: ReactionDragState = { phase: 'armed', session };
    expect(moveDrag(armed, [103, 200]).phase).toBe('armed'); // Below 5px threshold
    expect(finishDrag(armed, false)).toEqual({ kind: 'inspect' });

    const nearTs = moveDrag(armed, [149, 200]); // 0.49 snaps to 0.5
    expect(nearTs.phase).toBe('dragging');
    if (nearTs.phase === 'dragging') {
      expect(nearTs.t).toBe(0.5);
    }
    // Perpendicular motion produces zero progress change
    expect(progressAtPointer(session, [100, 350])).toBe(0);
    // Clamping to [0, 1]
    expect(progressAtPointer(session, [999, 200])).toBe(1);
    expect(progressAtPointer(session, [-999, 200])).toBe(0);
    expect(finishDrag(nearTs, false)).toEqual({ kind: 'commit', t: 0.5, previousT: 0 });
    expect(finishDrag(nearTs, true)).toEqual({ kind: 'cancel', restoreT: 0 });

    // Blocked SN2 resistance curve: slope decreases toward contact & contact release triggers recoil
    const blockedSession: DragSession = {
      ...session,
      reactionId: 'sn2-walden-tbutyl-Br-OH',
      limit: 0.5,
      blocked: true,
      thresholdPx: 8
    };
    const t25 = progressAtPointer(blockedSession, [125, 200]);
    const t50 = progressAtPointer(blockedSession, [150, 200]);
    const t75 = progressAtPointer(blockedSession, [175, 200]);
    const t100 = progressAtPointer(blockedSession, [200, 200]);
    expect(t25 - 0).toBeGreaterThan(t50 - t25);
    expect(t50 - t25).toBeGreaterThan(t75 - t50);
    expect(t75 - t50).toBeGreaterThan(t100 - t75);
    expect(t100).toBeCloseTo(0.5, 6);

    const partial = moveDrag({ phase: 'armed', session: blockedSession }, [130, 200]);
    expect(finishDrag(partial, false)?.kind).toBe('commit');
    const atContact = moveDrag({ phase: 'armed', session: blockedSession }, [200, 200]);
    expect(finishDrag(atContact, false)).toEqual({ kind: 'recoil', from: 0.5, previousT: 0 });
  });

  it('SN2 dynamic VI/EN localization adapts to every recipe with zero hardcoded HO⁻/C–Br leaks', () => {
    const subs: Sn2SubstrateId[] = ['methyl', 'ethyl', 'secbutyl', 'tbutyl'];
    const lgs: Sn2LeavingId[] = ['Cl', 'Br', 'I'];
    const nus: Sn2NucleophileId[] = ['OH', 'CN', 'SH', 'I'];

    for (const substrate of subs) {
      for (const leaving of lgs) {
        for (const nucleophile of nus) {
          for (const loc of ['vi', 'en'] as const) {
            const copy = getSn2LocalizedCopy({ substrate, leaving, nucleophile }, loc);
            expect(copy.equation).toBeTruthy();
            expect(copy.stageNames.length).toBe(3);
            expect(copy.energyLabels?.reactantLabel).toBeTruthy();
            if (nucleophile === 'CN' && leaving === 'Cl') {
              expect(copy.summary).toContain('CN⁻');
              expect(copy.summary).toContain('C–Cl');
              expect(copy.summary).not.toContain('HO⁻');
              expect(copy.summary).not.toContain('C–Br');
            }
          }
        }
      }
    }

    for (const rxn of REACTIONS) {
      if (rxn.id === 'sn2-walden') continue;
      const en = ENGLISH_REACTION_DETAILS[rxn.id];
      expect(en).toBeDefined();
      expect(en.stageDetails?.length).toBe(rxn.stages.length);
      for (const orb of rxn.orbitals) {
        expect(en.orbitalDescriptions?.[orb.id]).toBeTruthy();
      }
    }
  });

  it('unified element registry preserves all 43 calibrated elements, supports Ti/Cr/Co/Ni, avoids fabricating uncalibrated radii, and rejects unknown symbols', () => {
    expect(Object.keys(ELEMENT_STYLES).length).toBe(43);
    expect(getElementStyle('Ti').atomicNumber).toBe(22);
    expect(getElementStyle('Cr').atomicNumber).toBe(24);
    expect(getElementStyle('Co').atomicNumber).toBe(27);
    expect(getElementStyle('Ni').atomicNumber).toBe(28);

    const uranium = getElementStyle('U');
    expect(uranium.atomicNumber).toBe(92);
    expect(uranium.vdwRadius).toBeNull();
    expect(uranium.covalentRadius).toBeNull();

    expect(isValidElementSymbol('Ti')).toBe(true);
    expect(isValidElementSymbol('Xx')).toBe(false);
    expect(() => normalizeElementSymbol('Xx')).toThrow();
  });

  it('extracts the exact C10 adamantane carbon cage (10 vertices, 12 edges, 4 CH + 6 CH2 = 16 H, 109.471°) from the Diamond unit cell', () => {
    const graph = buildDiamondGraph();
    expect(graph.sites.length).toBe(18);
    const cage = extractAdamantaneCage(graph);
    expect(cage.carbonIndices.length).toBe(10);
    expect(cage.bonds.length).toBe(12);
    expect(cage.degreeThreeCount).toBe(4);
    expect(cage.degreeTwoCount).toBe(6);
    expect(cage.hydrogenCount).toBe(16);

    const adj = new Map<number, number[]>();
    for (const idx of cage.carbonIndices) adj.set(idx, []);
    for (const [i, j] of cage.bonds) {
      adj.get(i)!.push(j);
      adj.get(j)!.push(i);
    }
    for (const [center, nbs] of adj.entries()) {
      for (let a = 0; a < nbs.length; a++) {
        for (let b = a + 1; b < nbs.length; b++) {
          const deg = angleDeg(
            graph.sites[nbs[a]].frac,
            graph.sites[center].frac,
            graph.sites[nbs[b]].frac
          );
          expect(deg).toBeCloseTo(109.471, 2);
        }
      }
    }
  });

  it('bundles offline 3D molecules (including exact C10H16 Adamantane) and preserves SMILES case in cache keys', () => {
    expect(BUNDLED_MOLECULES.length).toBeGreaterThanOrEqual(8);
    const adam = findBundledMolecule('adamantane');
    expect(adam).not.toBeNull();
    expect(adam!.formula).toBe('C₁₀H₁₆');
    expect(adam!.atoms.length).toBe(26);
    expect(adam!.bonds.length).toBe(28);
    expect(findBundledMolecule('CCO', 'smiles')?.name).toBe('Ethanol');
    expect(findBundledMolecule('c1ccccc1', 'smiles')?.name).toBe('Benzene');
    expect(findBundledMolecule('C1CCCCC1', 'smiles')?.name).toBe('Cyclohexane');
    expect(findBundledMolecule('C1CCCCC1', 'auto')?.formula).toBe('C₆H₁₂');
    expect(findBundledMolecule('cco', 'smiles')).toBeNull();
    expect(buildCacheKey('c1ccccc1', 'smiles')).not.toBe(buildCacheKey('C1CCCCC1', 'smiles'));
  });

  it('classifies PubChem 503/429/404/400/malformed responses honestly and uses POST for URL-unsafe SMILES', async () => {
    const origFetch = globalThis.fetch;
    try {
      const mock503 = vi.fn(async () => new Response('Unavailable', { status: 503 }));
      globalThis.fetch = mock503 as unknown as typeof fetch;
      await expect(fetchMoleculeFromPubChem('Caffeine', 'auto')).rejects.toMatchObject({
        name: 'LookupError',
        code: 'service-unavailable'
      });
      expect(mock503).toHaveBeenCalledTimes(1);

      globalThis.fetch = vi.fn(async () => new Response('Busy', { status: 429 })) as unknown as typeof fetch;
      await expect(fetchMoleculeFromPubChem('Caffeine', 'name')).rejects.toMatchObject({
        code: 'rate-limited'
      });

      globalThis.fetch = vi.fn(async () => new Response('Missing', { status: 404 })) as unknown as typeof fetch;
      await expect(fetchMoleculeFromPubChem('NoSuchMoleculeXYZ', 'name')).rejects.toMatchObject({
        code: 'not-found'
      });

      globalThis.fetch = vi.fn(async () => new Response('Bad Request', { status: 400 })) as unknown as typeof fetch;
      await expect(fetchMoleculeFromPubChem('bad', 'smiles')).rejects.toMatchObject({
        code: 'invalid-query'
      });

      globalThis.fetch = vi.fn(async () => new Response('not an sdf', { status: 200 })) as unknown as typeof fetch;
      await expect(fetchMoleculeFromPubChem('702', 'cid')).rejects.toBeInstanceOf(LookupError);
      await expect(fetchMoleculeFromPubChem('702', 'cid')).rejects.toMatchObject({
        code: 'invalid-response'
      });

      // Partial-success PubChem (structure 200 + metadata 503) MUST preserve CID!
      const co2Sdf = `280\n  PubChem         3D\n\n  3  2  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0\n    1.1600    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0\n   -1.1600    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0\n  1  2  2  0  0  0  0\n  1  3  2  0  0  0  0\nM  END\n`;
      globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
        const u = String(url);
        if (u.includes('/property/')) return new Response('Unavailable', { status: 503 });
        return new Response(co2Sdf, { status: 200 });
      }) as unknown as typeof fetch;
      const co2ByCid = await fetchMoleculeFromPubChem('280', 'cid');
      expect(co2ByCid.cid).toBe(280);
      expect(co2ByCid.formula).toBe('CO₂');
      const co2ByName = await fetchMoleculeFromPubChem('carbon dioxide', 'name');
      expect(co2ByName.cid).toBe(280);

      const mockPost = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response('Unavailable', { status: 503 }));
      globalThis.fetch = mockPost as unknown as typeof fetch;
      await expect(fetchMoleculeFromPubChem('C#N', 'smiles')).rejects.toMatchObject({
        code: 'service-unavailable'
      });
      expect(mockPost.mock.calls[0]?.[1]?.method).toBe('POST');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('round-trips teacher lesson links accurately across reactions, VSEPR, crystals, and explorer', () => {
    const rxnSearch = serializeLessonStateToSearch({
      mode: 'reactions',
      lesson: null,
      lang: 'vi',
      present: true,
      rxnId: 'sn2-walden',
      sn2: { substrate: 'secbutyl', leaving: 'Br', nucleophile: 'OH' },
      t: 0.5,
      cam: 'orbital',
      vdw: false,
      labels: true,
      rulers: true,
      orbitals: true,
      vsepr: { single: 3, double: 0, lone: 1, hybrid: false, multiCenter: 'single' },
      crystal: 'nacl',
      cage: false,
      voids: 'none',
      miller: 'none',
      exploreCid: null,
      exploreBundled: null,
      chirality: { sample: 'sec-butylbenzene', config: 'R', pose: 'anti', cip: false, center: 0 },
      field: { geometry: 'oh', complex: 'fe-h2o-2', orbital: 'z2', elongation: 0 },
      pathwayRoute: 'schleyer',
      pathwayStep: 'A',
      conformation: { sample: 'butane', phi: 60, challenge: 'none' }
    });
    const parsedRxn = parseLessonStateFromSearch(rxnSearch);
    expect(parsedRxn.mode).toBe('reactions');
    expect(parsedRxn.lesson).toBeNull();
    expect(parsedRxn.present).toBe(true);
    expect(parsedRxn.t).toBeCloseTo(0.5, 3);
    expect(parsedRxn.cam).toBe('orbital');
    expect(parsedRxn.vdw).toBe(false);

    const crystalSearch = serializeLessonStateToSearch({
      ...parsedRxn,
      mode: 'crystals',
      crystal: 'diamond',
      cage: true,
      present: false
    });
    const parsedCrystal = parseLessonStateFromSearch(crystalSearch);
    expect(parsedCrystal.mode).toBe('crystals');
    expect(parsedCrystal.crystal).toBe('diamond');
    expect(parsedCrystal.cage).toBe(true);

    const invalidVsepr = parseLessonStateFromSearch('?mode=vsepr&s=3&d=0&e=3');
    expect(invalidVsepr.vsepr).toEqual({
      single: 3,
      double: 0,
      lone: 1,
      hybrid: false,
      multiCenter: 'single'
    });
  });
});

describe('v1.1–v1.3 Olympiad Scientific & Engineering Invariants', () => {
  it('v1.1 Chirality: exact proper-rotation mirror superposition (det R = +1) for E, G, butan-2-ol, and both meso poses', () => {
    const eFix = buildChiralFixture('tert-butylbenzene');
    const eRes = evaluateMirrorSuperposition(eFix.atoms, eFix.bonds);
    expect(eRes.superimposable).toBe(true);
    expect(eRes.rmsd).toBeLessThan(1e-6);
    expect(Math.abs(eRes.det - 1)).toBeLessThan(1e-8);
    expect(eRes.orthogonalityError).toBeLessThan(1e-8);

    const gR = buildChiralFixture('sec-butylbenzene', { config: 'R' });
    const gS = buildChiralFixture('sec-butylbenzene', { config: 'S' });
    const gRes = evaluateMirrorSuperposition(gR.atoms, gR.bonds);
    expect(gRes.superimposable).toBe(false);
    expect(gRes.rmsd).toBeGreaterThan(0.5);
    expect(Math.abs(gRes.det - 1)).toBeLessThan(1e-8);
    expect(gR.cipCenters[0].handedness).toBe('R');
    expect(gS.cipCenters[0].handedness).toBe('S');
    expect(gR.cipCenters[0].signedDet).toBeLessThan(0);
    expect(gS.cipCenters[0].signedDet).toBeGreaterThan(0);

    // Verify CIP reverses under reflection and stays invariant under proper rigid rotation
    const gReflected = reflectPositions(gR.atoms.map((a) => a.pos), [1, 0, 0]);
    const [p1, p2, p3, p4] = gR.cipCenters[0].priorityIndices;
    const reflectedDet = cipSignedDeterminant(
      gReflected[p1],
      gReflected[p2],
      gReflected[p3],
      gReflected[p4]
    );
    expect(reflectedDet * gR.cipCenters[0].signedDet).toBeLessThan(0);

    // Shuffle atom indices & apply a proper rigid rotation to verify invariance against input order
    const angle = 0.73;
    const rotY = (v: [number, number, number]): [number, number, number] => [
      v[0] * Math.cos(angle) + v[2] * Math.sin(angle),
      v[1],
      -v[0] * Math.sin(angle) + v[2] * Math.cos(angle)
    ];
    const perm = eFix.atoms.map((_, i) => eFix.atoms.length - 1 - i);
    const invPerm = new Map<number, number>();
    perm.forEach((oldIdx, newIdx) => invPerm.set(oldIdx, newIdx));
    const shuffledAtoms = perm.map((oldIdx, newIdx) => ({
      ...eFix.atoms[oldIdx],
      id: `shuf_${newIdx}`,
      pos: rotY(eFix.atoms[oldIdx].pos)
    }));
    const shuffledBonds = eFix.bonds.map((b) => ({
      ...b,
      a: invPerm.get(b.a)!,
      b: invPerm.get(b.b)!
    }));
    const shufRes = evaluateMirrorSuperposition(shuffledAtoms, shuffledBonds);
    expect(shufRes.superimposable).toBe(true);
    expect(shufRes.rmsd).toBeLessThan(1e-6);

    // SN2 Walden product (S)-butan-2-ol vs reflected (R) enantiomer attribution
    const butS = buildChiralFixture('butan-2-ol', { config: 'S' });
    const butR = buildChiralFixture('butan-2-ol', { config: 'R' });
    expect(butS.cipCenters[0].handedness).toBe('S');
    expect(butR.cipCenters[0].handedness).toBe('R');
    expect(butS.title.en).toContain('SN2 Walden Product');
    expect(butR.title.en).toContain('Reflected Enantiomer');
    const butRes = evaluateMirrorSuperposition(butS.atoms, butS.bonds);
    expect(butRes.superimposable).toBe(false);
    expect(butRes.rmsd).toBeGreaterThan(0.5);

    // Meso-(2R,3S)-2,3-dichlorobutane: exact bond lengths, angles, centered origin, and superposition < 1e-6 Å
    for (const pose of ['anti', 'eclipsed'] as const) {
      const meso = buildChiralFixture('meso-dichlorobutane', { pose });
      expect(meso.cipCenters.map((c) => c.handedness)).toEqual(['R', 'S']);
      expect(distance3(meso.atoms[0].pos, meso.atoms[1].pos)).toBeCloseTo(1.54, 3);
      expect(distance3(meso.atoms[0].pos, meso.atoms[2].pos)).toBeCloseTo(1.77, 3);
      expect(distance3(meso.atoms[0].pos, meso.atoms[3].pos)).toBeCloseTo(1.535, 3);
      expect(distance3(meso.atoms[0].pos, meso.atoms[4].pos)).toBeCloseTo(1.09, 3);
      expect(distance3(meso.atoms[1].pos, meso.atoms[5].pos)).toBeCloseTo(1.77, 3);
      expect(angleDeg(meso.atoms[2].pos, meso.atoms[0].pos, meso.atoms[1].pos)).toBeCloseTo(109.47, 1);
      expect(angleDeg(meso.atoms[3].pos, meso.atoms[0].pos, meso.atoms[4].pos)).toBeCloseTo(109.47, 1);

      const mRes = evaluateMirrorSuperposition(meso.atoms, meso.bonds);
      expect(Math.hypot(...mRes.originalCentroid)).toBeLessThan(1e-9);
      expect(mRes.superimposable).toBe(true);
      expect(mRes.rmsd).toBeLessThan(1e-6);
      expect(Math.abs(mRes.det - 1)).toBeLessThan(1e-8);
    }
  });

  it('v1.2 Octahedral CFT: real l=2 spherical harmonic orthonormality, nodal cones, and all 6 complex metrics', () => {
    // Numerical orthonormality check by midpoint spherical quadrature (theta x phi)
    const nTheta = 96;
    const nPhi = 192;
    const dTheta = Math.PI / nTheta;
    const dPhi = (2 * Math.PI) / nPhi;
    for (let i = 0; i < D_ORBITALS.length; i++) {
      for (let j = i; j < D_ORBITALS.length; j++) {
        let integral = 0;
        for (let ti = 0; ti < nTheta; ti++) {
          const theta = (ti + 0.5) * dTheta;
          const sinT = Math.sin(theta);
          const cosT = Math.cos(theta);
          for (let pi = 0; pi < nPhi; pi++) {
            const phi = (pi + 0.5) * dPhi;
            const x = sinT * Math.cos(phi);
            const y = sinT * Math.sin(phi);
            const z = cosT;
            integral +=
              D_ORBITALS[i].evaluate(x, y, z) *
              D_ORBITALS[j].evaluate(x, y, z) *
              sinT *
              dTheta *
              dPhi;
          }
        }
        expect(integral).toBeCloseTo(i === j ? 1 : 0, 3);
      }
    }

    // d_z2 nodal cones at z = +-1/sqrt(3) and equatorial radial amplitude = 1/2 polar maximum
    const dz2 = D_ORBITALS[4].evaluate;
    const nodeZ = 1 / Math.sqrt(3);
    expect(Math.abs(dz2(Math.sqrt(2 / 3), 0, nodeZ))).toBeLessThan(1e-12);
    expect(Math.abs(dz2(1, 0, 0) / dz2(0, 0, 1))).toBeCloseTo(0.5, 10);
    expect(dz2(0, 0, 1) * dz2(1, 0, 0)).toBeLessThan(0);

    // Phase-split mesh produces both positive and negative triangles for all 5 orbitals
    for (const orb of D_ORBITALS) {
      const mesh = buildDOrbitalMeshData(orb.id, 1.95, 24, 48);
      expect(mesh.positiveIndices.length).toBeGreaterThan(0);
      expect(mesh.negativeIndices.length).toBeGreaterThan(0);
    }

    // Verify all 10 curated complexes (Oh, Td, D4h)
    const expected: Record<string, { d: number; cfse: number; unit: 'Δₒ' | 'Δₜ' | null; n: number; mu: number }> = {
      'fe-h2o-2': { d: 6, cfse: -0.4, unit: 'Δₒ', n: 4, mu: Math.sqrt(24) },
      'fe-cn-4': { d: 6, cfse: -2.4, unit: 'Δₒ', n: 0, mu: 0 },
      'fe-f-3': { d: 5, cfse: 0.0, unit: 'Δₒ', n: 5, mu: Math.sqrt(35) },
      'fe-cn-3': { d: 5, cfse: -2.0, unit: 'Δₒ', n: 1, mu: Math.sqrt(3) },
      'cr-h2o-3': { d: 3, cfse: -1.2, unit: 'Δₒ', n: 3, mu: Math.sqrt(15) },
      'cu-jt': { d: 9, cfse: -0.6, unit: 'Δₒ', n: 1, mu: Math.sqrt(3) },
      'co-cl-4': { d: 7, cfse: -1.2, unit: 'Δₜ', n: 3, mu: Math.sqrt(15) },
      'fe-cl-4': { d: 5, cfse: 0.0, unit: 'Δₜ', n: 5, mu: Math.sqrt(35) },
      'ni-cn-4': { d: 8, cfse: 0.0, unit: null, n: 0, mu: 0 },
      'pt-cisplatin': { d: 8, cfse: 0.0, unit: null, n: 0, mu: 0 }
    };
    for (const c of OCTAHEDRAL_COMPLEXES) {
      const m = deriveCftMetrics(c.occupancy, c.geometry);
      const exp = expected[c.id];
      expect(m.totalD).toBe(exp.d);
      expect(m.cfseUnit).toBe(exp.unit);
      expect(m.cfseDeltaO).toBeCloseTo(exp.cfse, 8);
      expect(m.unpairedCount).toBe(exp.n);
      expect(m.spinOnlyMuBM).toBeCloseTo(exp.mu, 6);
    }
    expect(complexDonorPositions('td').length).toBe(4);
    expect(complexDonorPositions('d4h').length).toBe(4);
    expect(SPECTROCHEMICAL_SERIES.length).toBe(7);

    // Axial elongation affects ONLY ±z donors
    const jtDonors = octahedralDonorPositions(2.55, 0.2);
    const eqDonors = jtDonors.filter((d) => !d.isAxial);
    const axDonors = jtDonors.filter((d) => d.isAxial);
    expect(eqDonors.every((d) => Math.hypot(...d.pos) === 2.55)).toBe(true);
    expect(axDonors.every((d) => Math.abs(Math.hypot(...d.pos) - 2.55 * 1.2) < 1e-8)).toBe(true);
  });

  it('v1.2 VSEPR hybridization: ideal axis dot products -1/m, CO2 orthogonal pi, SO2 delocalized pi, SN 5-6 excluded', () => {
    for (const m of [1, 2, 3] as const) {
      const axes = idealHybridAxes(m);
      expect(axes.length).toBe(m + 1);
      for (let i = 0; i < axes.length; i++) {
        for (let j = i + 1; j < axes.length; j++) {
          const dot =
            axes[i][0] * axes[j][0] + axes[i][1] * axes[j][1] + axes[i][2] * axes[j][2];
          expect(dot).toBeCloseTo(-1 / m, 8);
        }
      }
      const fwd = evaluateHybridAmplitude(m, [0, 1, 0], [0, 1, 0]);
      const back = evaluateHybridAmplitude(m, [0, 1, 0], [0, -1, 0]);
      expect(fwd).toBeGreaterThan(0);
      expect(back).toBeLessThan(0);
      expect(fwd).toBeGreaterThan(Math.abs(back));
    }

    const co2 = describeHybridOverlay(0, 2, 0);
    expect(co2.supported).toBe(true);
    expect(co2.piKind).toBe('co2-orthogonal');
    expect(co2.piAxes.length).toBe(2);
    const piDot =
      co2.piAxes[0][0] * co2.piAxes[1][0] +
      co2.piAxes[0][1] * co2.piAxes[1][1] +
      co2.piAxes[0][2] * co2.piAxes[1][2];
    expect(piDot).toBeCloseTo(0, 8);

    const so2 = describeHybridOverlay(0, 2, 1);
    expect(so2.supported).toBe(true);
    expect(so2.piKind).toBe('so2-delocalized-pi');
    expect(so2.isDistortedSchematic).toBe(true);

    expect(describeHybridOverlay(5, 0, 0).supported).toBe(false);
    expect(describeHybridOverlay(6, 0, 0).supported).toBe(false);
  });

  it('v1.2 CrystalStudio enrichments: BCC, ZnS, CaF2 weighted Z, periodic CN, edges, packing, and FCC void counts', () => {
    const bcc = buildBccCell();
    expect(bcc.atoms.length).toBe(9);
    expect(bcc.bonds.length).toBe(8);
    expect(computeWeightedCountBySpecies(bcc.atoms)).toEqual({ Fe: 2 });
    expect(computePeriodicCoordination(BCC_BASIS, Math.sqrt(3) / 2, false)).toEqual({ Fe: 8 });
    expect(bccPackingEfficiency()).toBeCloseTo(0.68017476, 6);

    const zns = buildZnSCell();
    expect(zns.atoms.length).toBe(18);
    expect(zns.bonds.length).toBe(16);
    expect(computeWeightedCountBySpecies(zns.atoms)).toEqual({ 'S²⁻': 4, 'Zn²⁺': 4 });
    expect(computePeriodicCoordination(ZNS_BASIS, Math.sqrt(3) / 4, true)).toEqual({
      'S²⁻': 4,
      'Zn²⁺': 4
    });
    expect(znsPackingEfficiency()).toBeCloseTo(0.74889, 4);

    const caf2 = buildCaF2Cell();
    expect(caf2.atoms.length).toBe(22);
    expect(caf2.bonds.length).toBe(32);
    expect(computeWeightedCountBySpecies(caf2.atoms)).toEqual({ 'Ca²⁺': 4, 'F⁻': 8 });
    expect(computePeriodicCoordination(CAF2_BASIS, Math.sqrt(3) / 4, true)).toEqual({
      'Ca²⁺': 8,
      'F⁻': 4
    });
    expect(caf2PackingEfficiency()).toBeCloseTo(0.6263, 4);

    // FCC interstitial voids: 13 oct markers -> weighted 4; 8 tet markers -> weighted 8
    const oct = fccOctahedralVoidMarkers();
    const tet = fccTetrahedralVoidMarkers();
    expect(oct.length).toBe(13);
    expect(tet.length).toBe(8);
    const octWeighted = oct.reduce((acc, s) => acc + fractionalSiteWeight(s.pos), 0);
    const tetWeighted = tet.reduce((acc, s) => acc + fractionalSiteWeight(s.pos), 0);
    expect(octWeighted).toBeCloseTo(4, 8);
    expect(tetWeighted).toBeCloseTo(8, 8);
  });

  it('v1.3 Adamantane 3D Pathway: exact formulas, valences, cycle ranks, and endo stereochemistry for A->B->C->D', () => {
    const expected = [
      { id: 'A', c: 10, h: 12, cc: 10, dbl: 4, cycles: 2 },
      { id: 'B', c: 10, h: 12, cc: 12, dbl: 2, cycles: 3 },
      { id: 'C', c: 10, h: 16, cc: 12, dbl: 0, cycles: 3 },
      { id: 'D', c: 10, h: 16, cc: 12, dbl: 0, cycles: 3 }
    ];

    ADAMANTANE_STAGES.forEach((stage, idx) => {
      const exp = expected[idx];
      expect(stage.id).toBe(exp.id);
      expect(stage.carbonCount).toBe(exp.c);
      expect(stage.hydrogenCount).toBe(exp.h);
      expect(stage.ccEdgeCount).toBe(exp.cc);
      expect(stage.doubleBondCount).toBe(exp.dbl);
      expect(stage.cycleRank).toBe(exp.cycles);

      const valences = new Array<number>(stage.atoms.length).fill(0);
      for (const b of stage.bonds) {
        valences[b.a] += b.order;
        valences[b.b] += b.order;
      }
      stage.atoms.forEach((a, i) => {
        expect(valences[i]).toBe(a.element === 'C' ? 4 : 1);
      });

      const ccEdges = stage.bonds
        .filter((b) => stage.atoms[b.a].element === 'C' && stage.atoms[b.b].element === 'C')
        .map((b) => [b.a, b.b] as [number, number]);
      expect(computeCycleRank(10, ccEdges)).toBe(exp.cycles);
    });

    const bCarbons = ADAMANTANE_STAGES[1].atoms.slice(0, 10).map((a) => a.pos);
    const cCarbons = ADAMANTANE_STAGES[2].atoms.slice(0, 10).map((a) => a.pos);
    expect(verifyEndoOrientation(bCarbons)).toBe(true);
    expect(verifyEndoOrientation(cCarbons)).toBe(true);

    // Stage A nonbonded intermolecular separation between the two cyclopentadiene rings must be physically realistic (>= 2.0 Å)
    const stageA = ADAMANTANE_STAGES[0];
    const parent = Array.from({ length: stageA.atoms.length }, (_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    for (const b of stageA.bonds) {
      const ra = find(b.a);
      const rb = find(b.b);
      if (ra !== rb) parent[ra] = rb;
    }
    let minIntermolDist = Infinity;
    for (let i = 0; i < stageA.atoms.length; i++) {
      for (let j = i + 1; j < stageA.atoms.length; j++) {
        if (find(i) !== find(j)) {
          minIntermolDist = Math.min(minIntermolDist, distance3(stageA.atoms[i].pos, stageA.atoms[j].pos));
        }
      }
    }
    expect(minIntermolDist).toBeGreaterThanOrEqual(2.0);

    // English pathway transition reagents & conditions must contain zero Vietnamese diacritics
    for (const tr of ADAMANTANE_TRANSITIONS) {
      expect(/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(tr.reagents.en)).toBe(false);
      expect(/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(tr.conditions.en)).toBe(false);
    }
  });

  it('v1.1–v1.3 URL contract: validates lesson ownership, ignores irrelevant params, and round-trips cleanly', () => {
    expect(parseLessonStateFromSearch('?mode=reactions&lesson=chirality').lesson).toBeNull();
    expect(parseLessonStateFromSearch('?mode=crystals&lesson=field').lesson).toBeNull();
    expect(parseLessonStateFromSearch('?mode=explore&lesson=unknown').lesson).toBeNull();

    const chir = parseLessonStateFromSearch(
      '?mode=explore&lesson=chirality&sample=meso-dichlorobutane&pose=eclipsed&config=R&cip=1&center=1&lang=en'
    );
    expect(chir.lesson).toBe('chirality');
    expect(chir.chirality).toEqual({
      sample: 'meso-dichlorobutane',
      config: 'R',
      pose: 'eclipsed',
      cip: true,
      center: 1
    });
    const chirUrl = serializeLessonStateToSearch(chir);
    expect(chirUrl).toContain('lesson=chirality');
    expect(chirUrl).toContain('pose=eclipsed');
    expect(chirUrl).toContain('center=1');
    expect(chirUrl).not.toContain('config=');

    const field = parseLessonStateFromSearch(
      '?mode=vsepr&lesson=field&complex=fe-cn-4&orb=x2y2&elongation=0.25'
    );
    expect(field.lesson).toBe('field');
    expect(field.field.elongation).toBe(0);
    expect(serializeLessonStateToSearch(field)).not.toContain('elongation=');

    const cuJt = parseLessonStateFromSearch(
      '?mode=vsepr&lesson=field&complex=cu-jt&orb=z2&elongation=0.22'
    );
    expect(serializeLessonStateToSearch(cuJt)).toContain('elongation=0.22');

    const fccVoids = parseLessonStateFromSearch('?mode=crystals&crystal=fcc&voids=both');
    expect(fccVoids.voids).toBe('both');
    expect(serializeLessonStateToSearch(fccVoids)).toContain('voids=both');
    expect(parseLessonStateFromSearch('?mode=crystals&crystal=bcc&voids=both').voids).toBe('none');

    const path = parseLessonStateFromSearch('?mode=reactions&lesson=pathway&step=C&view=present');
    expect(path.lesson).toBe('pathway');
    expect(path.pathwayStep).toBe('C');
    expect(path.present).toBe(true);
    expect(serializeLessonStateToSearch(path)).toContain('lesson=pathway&step=C');
  });

  it('v2.0 Expansions: arbitrary CIP, diastereomer/allene/E-Z, multi-center hybrids, HCP+Miller, Prelog-Seiwerth, custom pathway, and self-checks', () => {
    // 1. Arbitrary CIP on Ethanol (0 centers) and sec-butylbenzene (exact R vs S detected automatically!)
    const ethReport = analyzeParsedMoleculeChirality(BUILTIN_ETHANOL);
    expect(ethReport.centers.length).toBe(0);
    expect(ethReport.mirrorCheck?.superimposable).toBe(true);

    const gR = buildChiralFixture('sec-butylbenzene', { config: 'R' });
    const gS = buildChiralFixture('sec-butylbenzene', { config: 'S' });
    const detR = detectArbitraryStereocenters(gR.atoms, gR.bonds);
    const detS = detectArbitraryStereocenters(gS.atoms, gS.bonds);
    expect(detR.map((c) => c.status)).toEqual(['R']);
    expect(detS.map((c) => c.status)).toEqual(['S']);

    const cappedCheck = evaluateBoundedMirrorSuperposition(gR.atoms, gR.bonds, 4096);
    expect(cappedCheck.exact).toBe(true);
    expect(cappedCheck.superimposable).toBe(false);
    expect(Math.abs(cappedCheck.det - 1)).toBeLessThan(1e-8);

    // Regression: IUPAC multiple-bond phantom duplicates — -CH2CHO MUST outrank -CH2CH2OH!
    // Stereocenter C0 bonded to: Cl (1), -CH2CHO (2), -CH2CH2OH (3), H (4)
    const aldAtoms = [
      { id: 'c0', element: 'C', pos: [0, 0, 0] as [number, number, number] },
      { id: 'cl', element: 'Cl', pos: [0, 1.77, 0] as [number, number, number] },
      { id: 'c_ald1', element: 'C', pos: [1.45, -0.5, 0] as [number, number, number] },
      { id: 'c_alc1', element: 'C', pos: [-0.72, -0.5, 1.25] as [number, number, number] },
      { id: 'h0', element: 'H', pos: [-0.52, -0.36, -0.9] as [number, number, number] },
      { id: 'c_ald2', element: 'C', pos: [2.5, 0.5, 0] as [number, number, number] },
      { id: 'o_ald', element: 'O', pos: [3.6, 0.2, 0] as [number, number, number] },
      { id: 'h_ald', element: 'H', pos: [2.4, 1.5, 0] as [number, number, number] },
      { id: 'c_alc2', element: 'C', pos: [-1.8, 0.4, 1.8] as [number, number, number] },
      { id: 'o_alc', element: 'O', pos: [-2.8, 0.1, 2.5] as [number, number, number] },
      { id: 'h_alc', element: 'H', pos: [-3.4, 0.7, 2.8] as [number, number, number] }
    ];
    const aldBonds = [
      { a: 0, b: 1, order: 1 as const },
      { a: 0, b: 2, order: 1 as const },
      { a: 0, b: 3, order: 1 as const },
      { a: 0, b: 4, order: 1 as const },
      { a: 2, b: 5, order: 1 as const },
      { a: 5, b: 6, order: 2 as const },
      { a: 5, b: 7, order: 1 as const },
      { a: 3, b: 8, order: 1 as const },
      { a: 8, b: 9, order: 1 as const },
      { a: 9, b: 10, order: 1 as const }
    ];
    const aldDet = detectArbitraryStereocenters(aldAtoms, aldBonds);
    expect(aldDet.length).toBe(1);
    expect(aldDet[0].cipSpec?.priorityIndices).toEqual([1, 2, 3, 4]); // Cl > CH2CHO > CH2CH2OH > H

    // Regression: 20-carbon alternating-numbered symmetric ring must never stall mirror check (< 100 ms)
    const ring20Atoms = Array.from({ length: 20 }, (_, i) => {
      const k = (i * 7) % 20;
      const ang = (k * 2 * Math.PI) / 20;
      return {
        id: `r_${i}`,
        element: 'C',
        pos: [3 * Math.cos(ang), 3 * Math.sin(ang), 0] as [number, number, number]
      };
    });
    const inv20 = new Map<number, number>();
    for (let i = 0; i < 20; i++) inv20.set((i * 7) % 20, i);
    const ring20Bonds = Array.from({ length: 20 }, (_, k) => ({
      a: inv20.get(k)!,
      b: inv20.get((k + 1) % 20)!,
      order: 1 as const
    }));
    const t0 = performance.now();
    const r20Res = evaluateBoundedMirrorSuperposition(ring20Atoms, ring20Bonds, 4096);
    expect(performance.now() - t0).toBeLessThan(100);
    expect(r20Res.superimposable).toBe(true);

    // 2. Curated stereochemistry expansions: (2R,3R) diastereomer, axial allene, E/Z alkene
    const c2Chiral = buildChiralFixture('chiral-dichlorobutane', { config: 'R' });
    expect(c2Chiral.cipCenters.map((c) => c.handedness)).toEqual(['R', 'R']);
    const c2Res = evaluateMirrorSuperposition(c2Chiral.atoms, c2Chiral.bonds);
    expect(c2Res.superimposable).toBe(false);
    expect(c2Res.rmsd).toBeGreaterThan(0.5);

    const allene = buildChiralFixture('allene-axial', { config: 'R' });
    expect(allene.cipCenters.length).toBe(0);
    const alleneRes = evaluateMirrorSuperposition(allene.atoms, allene.bonds);
    expect(alleneRes.superimposable).toBe(false);
    expect(alleneRes.rmsd).toBeGreaterThan(0.5);

    for (const cfg of ['R', 'S'] as const) {
      const ez = buildChiralFixture('alkene-ez', { config: cfg });
      const ezRes = evaluateMirrorSuperposition(ez.atoms, ez.bonds);
      expect(ezRes.superimposable).toBe(true);
      expect(ezRes.rmsd).toBeLessThan(1e-6);
    }

    // 3. Multi-center hybrids (C2H4, C2H2, C6H6)
    expect(MULTI_CENTER_MODELS.ethene.atoms.length).toBe(6);
    expect(MULTI_CENTER_MODELS.ethyne.atoms.length).toBe(4);
    expect(MULTI_CENTER_MODELS.benzene.atoms.length).toBe(12);
    expect(MULTI_CENTER_MODELS.benzene.delocalizedRingRadius).toBeCloseTo(1.395, 3);

    // 4. Ideal HCP (CN = 12, 74.05%, 17 hex-prism sites, exact A-B nearest neighbor = 1.0000 a) & Cubic Miller planes
    const hcp = buildHcpHexPrism();
    expect(hcp.atoms.length).toBe(17);
    const aAtoms = hcp.atoms.filter((a) => a.layer === 'A');
    const bAtoms = hcp.atoms.filter((a) => a.layer === 'B');
    for (const b of bAtoms) {
      let minD = Infinity;
      for (const a of aAtoms) {
        minD = Math.min(minD, distance3(a.pos, b.pos));
      }
      expect(minD).toBeCloseTo(1.0, 5);
    }
    expect(computeHcpPeriodicCN()).toBe(12);
    expect(hcpPackingEfficiency()).toBeCloseTo(0.74048, 4);
    expect(cubicMillerPlaneVertices('100').length).toBe(4);
    expect(cubicMillerPlaneVertices('110').length).toBe(4);
    expect(cubicMillerPlaneVertices('111').length).toBe(3);

    // 5. Prelog-Seiwerth final 3 stages exact valences & Custom Scheme Parser + Formula Delta
    expect(PRELOG_STAGES.map((s) => s.formula)).toEqual(['C₁₂H₁₆O₄', 'C₁₀H₁₄Br₂', 'C₁₀H₁₆']);
    for (const st of PRELOG_STAGES) {
      const vals = new Array<number>(st.atoms.length).fill(0);
      for (const b of st.bonds) {
        vals[b.a] += b.order;
        vals[b.b] += b.order;
      }
      st.atoms.forEach((a, i) => {
        const expV = a.element === 'C' ? 4 : a.element === 'O' ? 2 : 1;
        expect(vals[i]).toBe(expV);
      });
    }

    const parsedScheme = parseCustomSchemeInput('benzene -[HNO3/H2SO4]-> nitrobenzene -[Fe/HCl]-> aniline');
    expect(parsedScheme).toEqual([
      { query: 'benzene', reagentToNext: 'HNO3/H2SO4' },
      { query: 'nitrobenzene', reagentToNext: 'Fe/HCl' },
      { query: 'aniline' }
    ]);
    expect(
      computeElementFormulaDelta(
        ['C', 'C', 'C', 'C', 'C', 'C', 'H', 'H', 'H', 'H', 'H', 'H'],
        ['C', 'C', 'C', 'C', 'C', 'C', 'H', 'H', 'H', 'H', 'H', 'N', 'O', 'O']
      )
    ).toBe('−1 H, +2 O, +1 N');

    // 6. Self-check questions integrity, context filtering for all 6 reactions, & zero EN diacritic leaks
    expect(SELF_CHECK_QUESTIONS.length).toBe(12);
    for (const rxn of REACTIONS) {
      const matched = getQuestionsByTopic('reactions', rxn.id);
      expect(matched.length).toBe(1);
      expect(matched[0].reactionIds).toContain(rxn.id);
    }
    for (const q of SELF_CHECK_QUESTIONS) {
      expect(q.options.some((o) => o.id === q.correctId)).toBe(true);
      expect(/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(q.prompt.en)).toBe(false);
    }

    // 7. v2.0 URL round-trips
    const tdUrl = parseLessonStateFromSearch('?mode=vsepr&lesson=field&geo=td&complex=co-cl-4&orb=xy');
    expect(tdUrl.field.geometry).toBe('td');
    expect(serializeLessonStateToSearch(tdUrl)).toContain('geo=td&complex=co-cl-4');

    const hcpUrl = parseLessonStateFromSearch('?mode=crystals&crystal=hcp&miller=111');
    expect(hcpUrl.crystal).toBe('hcp');
    expect(hcpUrl.miller).toBe('none'); // Miller ignored on HCP

    const fccMiller = parseLessonStateFromSearch('?mode=crystals&crystal=fcc&miller=111');
    expect(fccMiller.miller).toBe('111');
    expect(serializeLessonStateToSearch(fccMiller)).toContain('miller=111');

    const mcBenz = parseLessonStateFromSearch('?mode=vsepr&mc=benzene');
    expect(mcBenz.vsepr.multiCenter).toBe('benzene');
    expect(serializeLessonStateToSearch(mcBenz)).toContain('mc=benzene');
  });

  it('v3.0 Conformation Lab: IUPAC signed dihedral, 0..359° rigid invariants, exact 6 extrema, 3D-matched Newman, E2 handoff, drag, and spoiler-free URLs', () => {
    // 1. Independent IUPAC Gold Book T06406 right-handed torsion convention (sighting down B -> C along -z)
    expect(signedDihedralDeg([0, 1, 0], [0, 0, 0], [0, 0, -1], [1, 0, -1])).toBeCloseTo(90, 6);
    expect(signedDihedralDeg([0, 1, 0], [0, 0, 0], [0, 0, -1], [-1, 0, -1])).toBeCloseTo(-90, 6);
    expect(signedDihedralDeg([0, 1, 0], [0, 0, 0], [0, 0, -1], [0, 1, -1])).toBeCloseTo(0, 6);
    expect(signedDihedralDeg([0, 1, 0], [0, 0, 0], [0, 0, -1], [0, -1, -1])).toBeCloseTo(180, 6);
    // Rejects degenerate collinear/zero-length axes
    expect(Number.isNaN(signedDihedralDeg([0, 0, 0], [0, 0, 0], [1, 0, 0], [1, 1, 0]))).toBe(true);
    expect(Number.isNaN(signedDihedralDeg([0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 1, 0]))).toBe(true);

    // 2. Butane full 0..359° sweep: rigid fragment distances invariant < 1e-6 Å, C2-C3 = 1.54 Å, exact IUPAC signed dihedral
    const but0 = buildButaneConformation(0);
    const butRefDist = new Map<string, number>();
    for (const b of but0.bonds) {
      const pa = but0.atoms.find((a) => a.id === b.from)!.pos;
      const pb = but0.atoms.find((a) => a.id === b.to)!.pos;
      butRefDist.set(b.id, distance3(pa, pb));
    }
    expect(butRefDist.get('b_c2c3')).toBeCloseTo(1.54, 6);

    for (let deg = 0; deg < 360; deg++) {
      const conf = buildButaneConformation(deg);
      const posMap = new Map(conf.atoms.map((a) => [a.id, a.pos]));
      for (const b of conf.bonds) {
        const d = distance3(posMap.get(b.from)!, posMap.get(b.to)!);
        expect(Math.abs(d - butRefDist.get(b.id)!)).toBeLessThan(1e-6);
      }
      const expectedSigned = wrapSigned180(deg);
      const diff = Math.abs(conf.signedPhi - expectedSigned);
      expect(Math.min(diff, 360 - diff)).toBeLessThan(1e-4);
    }

    // Independent Newman screen-space check: butane +60° -> me2 at -90° (12 o'clock), me3 at -30° (2 o'clock, +60° CW)
    const but60Newman = projectNewmanSpokes('butane', buildButaneConformation(60).atoms);
    expect(but60Newman.front.find((s) => s.id === 'me2')!.angleDeg).toBeCloseTo(-90, 4);
    expect(but60Newman.rear.find((s) => s.id === 'me3')!.angleDeg).toBeCloseTo(-30, 4);

    // 3. Butane qualitative energy: periodic continuity, symmetry, ordering, and exact 6 extrema at 0/60/120/180/240/300°
    expect(butaneQualitativeEnergy(0)).toBeCloseTo(butaneQualitativeEnergy(360), 9);
    for (let deg = 1; deg < 180; deg++) {
      expect(butaneQualitativeEnergy(deg)).toBeCloseTo(butaneQualitativeEnergy(360 - deg), 9);
    }
    expect(butaneQualitativeEnergy(180)).toBeLessThan(butaneQualitativeEnergy(60));
    expect(butaneQualitativeEnergy(60)).toBeLessThan(butaneQualitativeEnergy(120));
    expect(butaneQualitativeEnergy(120)).toBeLessThan(butaneQualitativeEnergy(0));

    const minAngles: number[] = [];
    const maxAngles: number[] = [];
    for (let deg = 0; deg < 360; deg++) {
      const prev = butaneQualitativeEnergy((deg + 359) % 360);
      const cur = butaneQualitativeEnergy(deg);
      const next = butaneQualitativeEnergy((deg + 1) % 360);
      if (cur <= prev && cur < next) minAngles.push(deg);
      if (cur >= prev && cur > next) maxAngles.push(deg);
    }
    expect(minAngles).toEqual([60, 180, 300]);
    expect(maxAngles).toEqual([0, 120, 240]);

    expect(evaluateButaneChallenge('lowest', 172)).toBe(true);
    expect(evaluateButaneChallenge('lowest', 188)).toBe(true);
    expect(evaluateButaneChallenge('lowest', 171)).toBe(false);
    expect(evaluateButaneChallenge('highest', 8)).toBe(true);
    expect(evaluateButaneChallenge('highest', 352)).toBe(true);
    expect(evaluateButaneChallenge('highest', 9)).toBe(false);

    // 4. E2 0..359° sweep: rigid invariants, preserved C2 stereochemistry, exact zero-jump 180° handoff, Newman 180° methyls!
    const e2Can = buildE2Conformation(180);
    const e2Newman = projectNewmanSpokes('e2', e2Can.atoms);
    const me2Ang = e2Newman.front.find((s) => s.id === 'me2')!.angleDeg;
    const me3Ang = e2Newman.rear.find((s) => s.id === 'me3')!.angleDeg;
    const meSep = Math.abs(((me3Ang - me2Ang + 540) % 360) - 180);
    expect(meSep).toBeCloseTo(180, 1); // me2 and me3 are exact 180° anti in solved E2 Newman projection!
    expect(e2Newman.front.find((s) => s.id === 'br')!.angleDeg).toBeCloseTo(90, 4);
    expect(e2Newman.rear.find((s) => s.id === 'h_beta')!.angleDeg).toBeCloseTo(-90, 4);

    const e2RefDist = new Map<string, number>();
    for (const b of e2Can.bonds) {
      const pa = e2Can.atoms.find((a) => a.id === b.from)!.pos;
      const pb = e2Can.atoms.find((a) => a.id === b.to)!.pos;
      e2RefDist.set(b.id, distance3(pa, pb));
    }
    // Exact zero-jump handoff to canonical e2Antiperiplanar t=0
    for (const a of e2Can.atoms) {
      const orig = e2Antiperiplanar.atoms.find((x) => x.id === a.id)!.pos(0);
      expect(distance3(a.pos, orig)).toBeLessThan(1e-12);
    }

    const canPosMap = new Map(e2Can.atoms.map((a) => [a.id, a.pos]));
    const refC2Hand = cipHandedness(
      canPosMap.get('c2')!,
      canPosMap.get('br')!,
      canPosMap.get('c3')!,
      canPosMap.get('me2')!,
      canPosMap.get('h2')!
    );

    let sawAltH = false;
    for (let deg = 0; deg < 360; deg++) {
      const c = buildE2Conformation(deg);
      const pm = new Map(c.atoms.map((a) => [a.id, a.pos]));
      for (const b of c.bonds) {
        expect(Math.abs(distance3(pm.get(b.from)!, pm.get(b.to)!) - e2RefDist.get(b.id)!)).toBeLessThan(1e-6);
      }
      expect(
        cipHandedness(pm.get('c2')!, pm.get('br')!, pm.get('c3')!, pm.get('me2')!, pm.get('h2')!)
      ).toBe(refC2Hand);
      if (c.alignment.altHAntiAligned) sawAltH = true;
    }
    expect(sawAltH).toBe(true);
    expect(buildE2Conformation(180).alignment.alignedForE).toBe(true);
    expect(buildE2Conformation(172).alignment.alignedForE).toBe(true);
    expect(buildE2Conformation(188).alignment.alignedForE).toBe(true);
    expect(buildE2Conformation(171).alignment.alignedForE).toBe(false);
    expect(buildE2Conformation(189).alignment.alignedForE).toBe(false);
    expect(buildE2Conformation(0).alignment.alignedForE).toBe(false);
    expect(buildE2Conformation(0).alignment.synAligned).toBe(true);

    // 5. Angular drag state machine: continuous wraparound across +-PI seam, 60° detents, cancel & Undo
    let drag = startTorsionDrag(350, 100, 100, 180, 100, 1);
    drag = moveTorsionDrag(drag, 175, 130, false); // clockwise across 360->0 wrap
    expect(drag.currentPhi).toBeLessThan(30);
    const committed = finishTorsionDrag(drag, false);
    expect(committed.kind).toBe('commit');
    if (committed.kind === 'commit') {
      expect(committed.previousPhi).toBe(350);
    }
    const cancelled = finishTorsionDrag(drag, true);
    expect(cancelled).toEqual({ kind: 'cancel', restorePhi: 350 });

    // 6. URL contract: free round-trip vs spoiler-free challenge URLs (neutral challenge=e2 + legacy anti alias)
    const freeState = parseLessonStateFromSearch('?mode=reactions&lesson=conformation&sample=butane&phi=60&lang=vi');
    expect(freeState.lesson).toBe('conformation');
    expect(freeState.conformation).toMatchObject({ sample: 'butane', phi: 60, challenge: 'none' });
    expect(serializeLessonStateToSearch(freeState)).toContain('lesson=conformation&sample=butane&phi=60');

    // Challenge URL MUST ignore incoming phi=180 and omit phi on serialization!
    const chState = parseLessonStateFromSearch('?mode=reactions&lesson=conformation&sample=butane&challenge=lowest&phi=180&lang=vi');
    expect(chState.conformation).toMatchObject({ sample: 'butane', phi: 25, challenge: 'lowest' });
    const chUrl = serializeLessonStateToSearch(chState);
    expect(chUrl).toContain('lesson=conformation&sample=butane&challenge=lowest');
    expect(chUrl).not.toContain('phi=');

    const e2Ch = parseLessonStateFromSearch('?mode=reactions&lesson=conformation&sample=e2&challenge=e2&phi=180&lang=en');
    expect(e2Ch.conformation).toMatchObject({ sample: 'e2', phi: 90, challenge: 'e2' });
    expect(serializeLessonStateToSearch(e2Ch)).toContain('challenge=e2');
    expect(serializeLessonStateToSearch(e2Ch)).not.toContain('phi=');

    const legacyAnti = parseLessonStateFromSearch('?mode=reactions&lesson=conformation&sample=e2&challenge=anti&lang=vi');
    expect(legacyAnti.conformation.challenge).toBe('e2');
  });

  it('v3.1 Cyclohexane Chair Flip: exact 1.54 Å ring bonds, realistic angles, preserved UP/DOWN & cis/trans stereochemistry, and 1,3-diaxial steric clash relief', () => {
    // 1. Sweep s in [0, 1] at 101 points: all 6 ring C-C bonds stay 1.540 ± 0.002 Å, angles in [105°, 122°], smooth motion
    let prevRing: Vec3[] | null = null;
    for (let i = 0; i <= 100; i++) {
      const s = i / 100;
      const ring = evaluateCyclohexaneRing(s);
      expect(ring.length).toBe(6);
      for (let k = 0; k < 6; k++) {
        const bondLen = distance3(ring[k], ring[(k + 1) % 6]);
        expect(Math.abs(bondLen - 1.54)).toBeLessThan(0.002);
        const intAng = angleDeg(ring[(k + 5) % 6], ring[k], ring[(k + 1) % 6]);
        expect(intAng).toBeGreaterThan(105);
        expect(intAng).toBeLessThan(122);
        if (i === 0 || i === 100) {
          expect(intAng).toBeCloseTo(109.47, 1);
        }
        if (prevRing) {
          expect(distance3(ring[k], prevRing[k])).toBeLessThan(0.14);
        }
      }
      prevRing = ring;
    }

    // 2. Methylcyclohexane: Chair 1 axial (1,3-diaxial clash) -> Chair 2 equatorial (clash relieved)
    const meC1 = buildCyclohexaneConformation('methyl', 0);
    const meC2 = buildCyclohexaneConformation('methyl', 1);
    expect(meC1.substituentStatuses[0].orientation).toBe('axial');
    expect(meC2.substituentStatuses[0].orientation).toBe('equatorial');
    expect(meC1.diaxialClashes.every((c) => c.isClashing)).toBe(true);
    expect(meC2.diaxialClashes.every((c) => !c.isClashing)).toBe(true);
    expect(meC1.energy).toBeGreaterThan(meC2.energy);

    // 3. cis-1,2-dimethylcyclohexane: (ax, eq) <-> (eq, ax) equal chair energy
    const cis1 = buildCyclohexaneConformation('cis12', 0);
    const cis2 = buildCyclohexaneConformation('cis12', 1);
    expect(cis1.substituentStatuses.map((x) => x.orientation)).toEqual(['axial', 'equatorial']);
    expect(cis2.substituentStatuses.map((x) => x.orientation)).toEqual(['equatorial', 'axial']);
    expect(cis1.energy).toBeCloseTo(cis2.energy, 6);

    // 4. trans-1,2-dimethylcyclohexane: diaxial (ax, ax) -> diequatorial (eq, eq), stereocenters NEVER invert!
    const trans1 = buildCyclohexaneConformation('trans12', 0);
    const trans2 = buildCyclohexaneConformation('trans12', 1);
    expect(trans1.substituentStatuses.map((x) => x.orientation)).toEqual(['axial', 'axial']);
    expect(trans2.substituentStatuses.map((x) => x.orientation)).toEqual(['equatorial', 'equatorial']);
    expect(trans1.energy).toBeGreaterThan(trans2.energy);

    // Verify exact tetrahedral exocyclic H-C-Me / C1 stereocenter preservation across the entire flip!
    const getPosMap = (conf: ReturnType<typeof buildCyclohexaneConformation>) =>
      new Map(conf.atoms.map((a) => [a.id, a.pos]));
    const pm0 = getPosMap(trans1);
    const refC1Hand = cipHandedness(
      pm0.get('c1')!,
      pm0.get('c2')!,
      pm0.get('c6')!,
      pm0.get('me_c1_up')!,
      pm0.get('h_c1_down')!
    );
    const refC2Hand = cipHandedness(
      pm0.get('c2')!,
      pm0.get('c1')!,
      pm0.get('c3')!,
      pm0.get('me_c2_down')!,
      pm0.get('h_c2_up')!
    );
    for (let i = 0; i <= 20; i++) {
      const pm = getPosMap(buildCyclohexaneConformation('trans12', i / 20));
      expect(
        angleDeg(pm.get('me_c1_up')!, pm.get('c1')!, pm.get('h_c1_down')!)
      ).toBeCloseTo(109.47, 1);
      expect(
        cipHandedness(pm.get('c1')!, pm.get('c2')!, pm.get('c6')!, pm.get('me_c1_up')!, pm.get('h_c1_down')!)
      ).toBe(refC1Hand);
      expect(
        cipHandedness(pm.get('c2')!, pm.get('c1')!, pm.get('c3')!, pm.get('me_c2_down')!, pm.get('h_c2_up')!)
      ).toBe(refC2Hand);
    }

    // 5. Qualitative energy landmarks: Half-Chair > Boat > Twist-Boat > Chair
    expect(cyclohexaneQualitativeEnergy('cyclohexane', 0.22)).toBeGreaterThan(
      cyclohexaneQualitativeEnergy('cyclohexane', 0.5)
    );
    expect(cyclohexaneQualitativeEnergy('cyclohexane', 0.5)).toBeGreaterThan(
      cyclohexaneQualitativeEnergy('cyclohexane', 0.4)
    );
    expect(cyclohexaneQualitativeEnergy('cyclohexane', 0.4)).toBeGreaterThan(
      cyclohexaneQualitativeEnergy('cyclohexane', 0)
    );
    expect(evaluateChairFlipChallenge(0.95)).toBe(true);
    expect(evaluateChairFlipChallenge(0.5)).toBe(false);

    // 5b. Exact staggered Chair 1/Chair 2 methyl torsions (180°, ±60°) + nonbonded H···H steric sanity + Boat flagpole detection
    for (const sVal of [0, 1]) {
      const mc = buildCyclohexaneConformation('methyl', sVal);
      const mp = getPosMap(mc);
      const torsions = [1, 2, 3]
        .map((i) =>
          Math.abs(
            signedDihedralDeg(mp.get(`me_c1_up_h${i}`)!, mp.get('me_c1_up')!, mp.get('c1')!, mp.get('h_c1_down')!)
          )
        )
        .sort((a, b) => a - b);
      expect(torsions[0]).toBeCloseTo(60, 0);
      expect(torsions[1]).toBeCloseTo(60, 0);
      expect(torsions[2]).toBeCloseTo(180, 0);
    }

    // Nonbonded H···H clearance across entire flip on methyl, cis12, trans12 (no 1.06 Å unphysical overlap!)
    for (const preset of ['methyl', 'cis12', 'trans12'] as const) {
      for (let i = 0; i <= 50; i++) {
        const conf = buildCyclohexaneConformation(preset, i / 50);
        const bondSet = new Set<string>();
        for (const b of conf.bonds) {
          bondSet.add(`${b.from}|${b.to}`);
          bondSet.add(`${b.to}|${b.from}`);
        }
        const hydrogens = conf.atoms.filter((a) => a.element === 'H');
        for (let a = 0; a < hydrogens.length; a++) {
          for (let b = a + 1; b < hydrogens.length; b++) {
            const ha = hydrogens[a];
            const hb = hydrogens[b];
            // Skip geminal H's sharing the same carbon (1.78 Å)
            const sameParent =
              ha.id.slice(0, ha.id.lastIndexOf('_')) === hb.id.slice(0, hb.id.lastIndexOf('_'));
            if (sameParent) continue;
            const d = distance3(ha.pos, hb.pos);
            expect(d).toBeGreaterThan(1.42);
          }
        }
      }
    }

    // Boat (s=0.50) methylcyclohexane honestly reports flagpole clash rather than claiming clear!
    const meBoat = buildCyclohexaneConformation('methyl', 0.5);
    expect(meBoat.diaxialClashes.some((c) => c.kind === 'flagpole' && c.isClashing)).toBe(true);

    // 6. Cyclohexane URL contract: free round-trip vs spoiler-free challenge=chair (ignores s=1)
    const chFree = parseLessonStateFromSearch('?mode=reactions&lesson=conformation&sample=cyclohexane&sub=cis12&s=0.50&lang=vi');
    expect(chFree.conformation.sample).toBe('cyclohexane');
    expect(chFree.conformation.chairPreset).toBe('cis12');
    expect(chFree.conformation.flip).toBeCloseTo(0.5, 4);
    expect(serializeLessonStateToSearch(chFree)).toContain('sample=cyclohexane&sub=cis12&s=0.50');

    const chChallenge = parseLessonStateFromSearch('?mode=reactions&lesson=conformation&sample=cyclohexane&challenge=chair&s=1&lang=vi');
    expect(chChallenge.conformation.challenge).toBe('chair');
    expect(chChallenge.conformation.chairPreset).toBe('trans12');
    expect(chChallenge.conformation.flip).toBe(0);
    const chChallengeUrl = serializeLessonStateToSearch(chChallenge);
    expect(chChallengeUrl).toContain('sample=cyclohexane&challenge=chair');
    expect(chChallengeUrl).not.toContain('&s=');
  });
});
