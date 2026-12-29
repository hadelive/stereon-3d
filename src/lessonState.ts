import { REACTIONS, getReactionById } from './chemistry';
import {
  Sn2LeavingId,
  Sn2NucleophileId,
  Sn2Recipe,
  Sn2SubstrateId
} from './chemistry/reactions/sn2Composer';
import { isValidVseprConfig } from './chemistry/vsepr';
import { clamp } from './chemistry/math';
import type { Locale } from './i18n';
import type { CameraPreset } from './components/MoleculeViewer3D';

export type StudioMode = 'reactions' | 'vsepr' | 'crystals' | 'explore';
export type LessonId = 'chirality' | 'field' | 'pathway' | 'conformation' | null;

export type ConformationSampleUrlId = 'butane' | 'e2' | 'cyclohexane';
export type ConformationChallengeUrlId = 'none' | 'lowest' | 'highest' | 'e2' | 'chair';
export type ChairPresetUrlId = 'cyclohexane' | 'methyl' | 'cis12' | 'trans12';

export interface ConformationUrlState {
  sample: ConformationSampleUrlId;
  phi: number;
  challenge: ConformationChallengeUrlId;
  chairPreset?: ChairPresetUrlId;
  flip?: number;
}

export type CrystalId = 'nacl' | 'cscl' | 'diamond' | 'fcc' | 'bcc' | 'zns' | 'caf2' | 'hcp';
export type FccVoidMode = 'none' | 'oct' | 'tet' | 'both';
export type MillerPlaneId = 'none' | '100' | '110' | '111';

export type ChiralitySampleId =
  | 'tert-butylbenzene'
  | 'sec-butylbenzene'
  | 'butan-2-ol'
  | 'meso-dichlorobutane'
  | 'chiral-dichlorobutane'
  | 'allene-axial'
  | 'alkene-ez';
export type ChiralityConfig = 'R' | 'S';
export type MesoPose = 'anti' | 'eclipsed';

export type CftGeometryId = 'oh' | 'td' | 'd4h';
export type ComplexId =
  | 'fe-h2o-2'
  | 'fe-cn-4'
  | 'fe-f-3'
  | 'fe-cn-3'
  | 'cr-h2o-3'
  | 'cu-jt'
  | 'co-cl-4'
  | 'fe-cl-4'
  | 'ni-cn-4'
  | 'pt-cisplatin';
export type DOrbitalId = 'xy' | 'xz' | 'yz' | 'x2y2' | 'z2';

export type PathwayRouteId = 'schleyer' | 'prelog' | 'custom';
export type PathwayStepId = 'A' | 'B' | 'C' | 'D';

export type VseprMultiCenterId = 'single' | 'ethene' | 'ethyne' | 'benzene';

export interface ChiralityUrlState {
  sample: ChiralitySampleId;
  config: ChiralityConfig;
  pose: MesoPose;
  cip: boolean;
  center: 0 | 1;
}

export interface CrystalFieldUrlState {
  geometry: CftGeometryId;
  complex: ComplexId;
  orbital: DOrbitalId;
  elongation: number;
}

export interface LessonUrlState {
  mode: StudioMode;
  lesson: LessonId;
  lang: Locale;
  present: boolean;
  rxnId: string;
  sn2: Sn2Recipe;
  t: number;
  cam: CameraPreset;
  vdw: boolean;
  labels: boolean;
  rulers: boolean;
  orbitals: boolean;
  vsepr: {
    single: number;
    double: number;
    lone: number;
    hybrid: boolean;
    multiCenter: VseprMultiCenterId;
  };
  crystal: CrystalId;
  cage: boolean;
  voids: FccVoidMode;
  miller: MillerPlaneId;
  exploreCid: number | null;
  exploreBundled: string | null;
  chirality: ChiralityUrlState;
  field: CrystalFieldUrlState;
  pathwayRoute: PathwayRouteId;
  pathwayStep: PathwayStepId;
  conformation: ConformationUrlState;
}

function parseBoolParam(params: URLSearchParams, key: string, fallback: boolean): boolean {
  const val = params.get(key);
  if (val === '1' || val === 'true') return true;
  if (val === '0' || val === 'false') return false;
  return fallback;
}

function parseBoundedInt(raw: string | null, min: number, max: number, fallback: number): number {
  if (raw === null || !/^\d+$/.test(raw)) return fallback;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

const VALID_CRYSTALS: ReadonlySet<string> = new Set([
  'nacl',
  'cscl',
  'diamond',
  'fcc',
  'bcc',
  'zns',
  'caf2',
  'hcp'
]);

const VALID_CHIRALITY_SAMPLES: ReadonlySet<string> = new Set([
  'tert-butylbenzene',
  'sec-butylbenzene',
  'butan-2-ol',
  'meso-dichlorobutane',
  'chiral-dichlorobutane',
  'allene-axial',
  'alkene-ez'
]);

const VALID_COMPLEXES: ReadonlySet<string> = new Set([
  'fe-h2o-2',
  'fe-cn-4',
  'fe-f-3',
  'fe-cn-3',
  'cr-h2o-3',
  'cu-jt',
  'co-cl-4',
  'fe-cl-4',
  'ni-cn-4',
  'pt-cisplatin'
]);

function geometryForComplex(id: ComplexId): CftGeometryId {
  if (id === 'co-cl-4' || id === 'fe-cl-4') return 'td';
  if (id === 'ni-cn-4' || id === 'pt-cisplatin') return 'd4h';
  return 'oh';
}

const VALID_DORBITALS: ReadonlySet<string> = new Set(['xy', 'xz', 'yz', 'x2y2', 'z2']);

function parseLessonForMode(mode: StudioMode, rawLesson: string | null): LessonId {
  if (mode === 'explore' && rawLesson === 'chirality') return 'chirality';
  if (mode === 'vsepr' && rawLesson === 'field') return 'field';
  if (mode === 'reactions' && rawLesson === 'pathway') return 'pathway';
  if (mode === 'reactions' && rawLesson === 'conformation') return 'conformation';
  return null;
}

export function parseLessonStateFromSearch(search: string): LessonUrlState {
  const params = new URLSearchParams(search);
  const modeParam = params.get('mode');
  const mode: StudioMode =
    modeParam === 'vsepr' || modeParam === 'crystals' || modeParam === 'explore'
      ? modeParam
      : 'reactions';

  const lesson = parseLessonForMode(mode, params.get('lesson'));
  const lang: Locale = params.get('lang') === 'en' ? 'en' : 'vi';
  const present = params.get('view') === 'present';

  const rxnParam = params.get('rxn');
  const rxnId = rxnParam === 'irc' ? 'irc' : getReactionById(rxnParam ?? REACTIONS[0].id).id;

  const subP = params.get('sub');
  const lgP = params.get('lg');
  const nuP = params.get('nu');
  const substrate: Sn2SubstrateId =
    subP === 'methyl' || subP === 'ethyl' || subP === 'secbutyl' || subP === 'tbutyl'
      ? subP
      : 'secbutyl';
  const leaving: Sn2LeavingId = lgP === 'Cl' || lgP === 'Br' || lgP === 'I' ? lgP : 'Br';
  const nucleophile: Sn2NucleophileId =
    nuP === 'OH' || nuP === 'CN' || nuP === 'SH' || nuP === 'I' ? nuP : 'OH';

  const defaultT = rxnId === 'sn2-walden' ? 0 : 0.18;
  const rawT = params.get('t');
  const parsedT = rawT !== null ? Number(rawT) : Number.NaN;
  const t = Number.isFinite(parsedT) ? clamp(parsedT, 0, 1) : defaultT;

  const camP = params.get('cam');
  const cam: CameraPreset = camP === 'newman' || camP === 'orbital' ? camP : 'default';

  const defaultVdw = rxnId === 'sn2-walden' && substrate === 'tbutyl';
  const vdw = parseBoolParam(params, 'vdw', defaultVdw);
  const labels = parseBoolParam(params, 'labels', true);
  const rulers = parseBoolParam(params, 'rulers', true);
  const orbitals = parseBoolParam(params, 'orbitals', true);

  let single = parseBoundedInt(params.get('s'), 0, 6, 3);
  let double = parseBoundedInt(params.get('d'), 0, 6, 0);
  let lone = parseBoundedInt(params.get('e'), 0, 3, 1);
  if (!isValidVseprConfig(single + double, lone)) {
    single = 3;
    double = 0;
    lone = 1;
  }
  const sn = single + double + lone;
  const hybrid = sn <= 4 ? parseBoolParam(params, 'hybrid', false) : false;
  const mcRaw = params.get('mc');
  const multiCenter: VseprMultiCenterId =
    mcRaw === 'ethene' || mcRaw === 'ethyne' || mcRaw === 'benzene' ? mcRaw : 'single';

  const crystalP = params.get('crystal');
  const crystal: CrystalId =
    crystalP && VALID_CRYSTALS.has(crystalP) ? (crystalP as CrystalId) : 'nacl';
  const cage = crystal === 'diamond' && parseBoolParam(params, 'cage', false);
  const voidsP = params.get('voids');
  const voids: FccVoidMode =
    crystal === 'fcc' && (voidsP === 'oct' || voidsP === 'tet' || voidsP === 'both')
      ? voidsP
      : 'none';
  const millerP = params.get('miller');
  const miller: MillerPlaneId =
    crystal !== 'hcp' && (millerP === '100' || millerP === '110' || millerP === '111')
      ? millerP
      : 'none';

  const cidRaw = params.get('cid');
  const exploreCid =
    cidRaw && /^\d+$/.test(cidRaw) && Number(cidRaw) > 0 ? Number(cidRaw) : null;
  const molRaw = params.get('mol')?.trim() ?? '';
  const exploreBundled = molRaw.length > 0 && molRaw.length <= 40 ? molRaw : null;

  // v1.1 / v2.0 Chirality state
  const sampleRaw = params.get('sample');
  const sample: ChiralitySampleId =
    sampleRaw && VALID_CHIRALITY_SAMPLES.has(sampleRaw)
      ? (sampleRaw as ChiralitySampleId)
      : 'sec-butylbenzene';
  const configRaw = params.get('config');
  const supportsConfig =
    sample === 'sec-butylbenzene' ||
    sample === 'butan-2-ol' ||
    sample === 'chiral-dichlorobutane' ||
    sample === 'allene-axial' ||
    sample === 'alkene-ez';
  const config: ChiralityConfig =
    supportsConfig && (configRaw === 'R' || configRaw === 'S')
      ? configRaw
      : sample === 'butan-2-ol'
        ? 'S'
        : 'R';
  const poseRaw = params.get('pose');
  const pose: MesoPose =
    sample === 'meso-dichlorobutane' && poseRaw === 'eclipsed' ? 'eclipsed' : 'anti';
  const supportsCip =
    sample === 'sec-butylbenzene' ||
    sample === 'butan-2-ol' ||
    sample === 'meso-dichlorobutane' ||
    sample === 'chiral-dichlorobutane';
  const cip = supportsCip && parseBoolParam(params, 'cip', false);
  const center: 0 | 1 =
    (sample === 'meso-dichlorobutane' || sample === 'chiral-dichlorobutane') &&
    cip &&
    params.get('center') === '1'
      ? 1
      : 0;

  // v1.2 / v2.0 CFT state (Oh / Td / D4h)
  const complexRaw = params.get('complex');
  const geoRaw = params.get('geo');
  let complex: ComplexId =
    complexRaw && VALID_COMPLEXES.has(complexRaw) ? (complexRaw as ComplexId) : 'fe-h2o-2';
  if (!complexRaw && (geoRaw === 'td' || geoRaw === 'd4h')) {
    complex = geoRaw === 'td' ? 'co-cl-4' : 'ni-cn-4';
  }
  const geometry: CftGeometryId = geometryForComplex(complex);
  const orbRaw = params.get('orb');
  const orbital: DOrbitalId =
    orbRaw && VALID_DORBITALS.has(orbRaw) ? (orbRaw as DOrbitalId) : 'z2';
  const elongRaw = params.get('elongation');
  const parsedElong = elongRaw !== null ? Number(elongRaw) : Number.NaN;
  const elongation =
    complex === 'cu-jt'
      ? Number.isFinite(parsedElong)
        ? clamp(parsedElong, 0, 0.3)
        : 0.18
      : 0;

  // v1.3 / v2.0 Pathway state
  const routeRaw = params.get('route');
  const pathwayRoute: PathwayRouteId =
    routeRaw === 'prelog' || routeRaw === 'custom' ? routeRaw : 'schleyer';
  const stepRaw = params.get('step');
  const pathwayStep: PathwayStepId =
    stepRaw === 'A' || stepRaw === 'B' || stepRaw === 'C' || stepRaw === 'D' ? stepRaw : 'A';

  // v3.0 / v3.1 Conformation, Newman & Cyclohexane Chair Flip state
  const chRaw = params.get('challenge');
  const confChallenge: ConformationChallengeUrlId =
    chRaw === 'lowest' || chRaw === 'highest' || chRaw === 'chair'
      ? chRaw
      : chRaw === 'e2' || chRaw === 'anti'
        ? 'e2'
        : 'none';
  const rawConfSample = params.get('sample');
  let confSample: ConformationSampleUrlId =
    rawConfSample === 'e2'
      ? 'e2'
      : rawConfSample === 'cyclohexane'
        ? 'cyclohexane'
        : 'butane';
  if (confChallenge === 'lowest' || confChallenge === 'highest') {
    confSample = 'butane';
  } else if (confChallenge === 'e2') {
    confSample = 'e2';
  } else if (confChallenge === 'chair') {
    confSample = 'cyclohexane';
  }
  const phiRaw = params.get('phi');
  const parsedPhi = phiRaw !== null ? Number(phiRaw) : Number.NaN;
  const defaultFreePhi = confSample === 'e2' ? 90 : 60;
  const normalizedPhi = Number.isFinite(parsedPhi)
    ? (((parsedPhi % 360) + 360) % 360)
    : defaultFreePhi;
  // Challenge links always open at their unsolved starting angle, ignoring any incoming phi!
  const confPhi =
    confChallenge === 'lowest'
      ? 25
      : confChallenge === 'highest'
        ? 135
        : confChallenge === 'e2'
          ? 90
          : normalizedPhi;

  const chairSubRaw = params.get('sub');
  const chairPreset: ChairPresetUrlId =
    confChallenge === 'chair'
      ? 'trans12'
      : chairSubRaw === 'cyclohexane' ||
          chairSubRaw === 'methyl' ||
          chairSubRaw === 'cis12' ||
          chairSubRaw === 'trans12'
        ? chairSubRaw
        : 'methyl';
  const rawFlip = params.get('s');
  const parsedFlip = rawFlip !== null ? Number(rawFlip) : Number.NaN;
  const confFlip =
    confChallenge === 'chair'
      ? 0
      : Number.isFinite(parsedFlip)
        ? clamp(parsedFlip, 0, 1)
        : 0;

  return {
    mode,
    lesson,
    lang,
    present,
    rxnId,
    sn2: { substrate, leaving, nucleophile },
    t,
    cam,
    vdw,
    labels,
    rulers,
    orbitals,
    vsepr: { single, double, lone, hybrid, multiCenter },
    crystal,
    cage,
    voids,
    miller,
    exploreCid,
    exploreBundled,
    chirality: { sample, config, pose, cip, center },
    field: { geometry, complex, orbital, elongation },
    pathwayRoute,
    pathwayStep,
    conformation: {
      sample: confSample,
      phi: confPhi,
      challenge: confChallenge,
      chairPreset,
      flip: confFlip
    }
  };
}

export function serializeLessonStateToSearch(state: LessonUrlState): string {
  const params = new URLSearchParams();
  params.set('mode', state.mode);
  params.set('lang', state.lang);

  const validLesson = parseLessonForMode(state.mode, state.lesson);

  if (state.mode === 'reactions') {
    if (validLesson === 'pathway') {
      params.set('lesson', 'pathway');
      if (state.pathwayRoute !== 'schleyer') {
        params.set('route', state.pathwayRoute);
      }
      if (state.pathwayRoute !== 'custom') {
        params.set('step', state.pathwayStep);
      }
    } else if (validLesson === 'conformation') {
      params.set('lesson', 'conformation');
      const effSample: ConformationSampleUrlId =
        state.conformation.challenge === 'e2'
          ? 'e2'
          : state.conformation.challenge === 'chair'
            ? 'cyclohexane'
            : state.conformation.challenge === 'lowest' || state.conformation.challenge === 'highest'
              ? 'butane'
              : state.conformation.sample;
      params.set('sample', effSample);
      if (state.conformation.challenge !== 'none') {
        // Challenge URLs intentionally omit phi / s so shared links always open unsolved!
        params.set('challenge', state.conformation.challenge);
      } else if (effSample === 'cyclohexane') {
        params.set('sub', state.conformation.chairPreset ?? 'methyl');
        params.set('s', clamp(state.conformation.flip ?? 0, 0, 1).toFixed(2));
      } else {
        const cleanPhi = Math.round(((state.conformation.phi % 360) + 360) % 360) % 360;
        params.set('phi', String(cleanPhi));
      }
    } else {
      params.set('rxn', state.rxnId);
      if (state.rxnId === 'sn2-walden') {
        params.set('sub', state.sn2.substrate);
        params.set('lg', state.sn2.leaving);
        params.set('nu', state.sn2.nucleophile);
      }
      params.set('t', clamp(state.t, 0, 1).toFixed(3));
      if (state.cam !== 'default') params.set('cam', state.cam);
      params.set('vdw', state.vdw ? '1' : '0');
      params.set('labels', state.labels ? '1' : '0');
      params.set('rulers', state.rulers ? '1' : '0');
      params.set('orbitals', state.orbitals ? '1' : '0');
    }
  } else if (state.mode === 'vsepr') {
    if (validLesson === 'field') {
      params.set('lesson', 'field');
      if (state.field.geometry !== 'oh') {
        params.set('geo', state.field.geometry);
      }
      params.set('complex', state.field.complex);
      params.set('orb', state.field.orbital);
      if (state.field.complex === 'cu-jt') {
        params.set('elongation', clamp(state.field.elongation, 0, 0.3).toFixed(2));
      }
    } else {
      if (state.vsepr.multiCenter !== 'single') {
        params.set('mc', state.vsepr.multiCenter);
      } else {
        params.set('s', String(state.vsepr.single));
        params.set('d', String(state.vsepr.double));
        params.set('e', String(state.vsepr.lone));
        const sn = state.vsepr.single + state.vsepr.double + state.vsepr.lone;
        if (sn <= 4 && state.vsepr.hybrid) {
          params.set('hybrid', '1');
        }
      }
    }
  } else if (state.mode === 'crystals') {
    params.set('crystal', state.crystal);
    if (state.crystal === 'diamond' && state.cage) {
      params.set('cage', '1');
    }
    if (state.crystal === 'fcc' && state.voids !== 'none') {
      params.set('voids', state.voids);
    }
    if (state.crystal !== 'hcp' && state.miller !== 'none') {
      params.set('miller', state.miller);
    }
  } else if (state.mode === 'explore') {
    if (validLesson === 'chirality') {
      params.set('lesson', 'chirality');
      params.set('sample', state.chirality.sample);
      const hasConfig =
        state.chirality.sample === 'sec-butylbenzene' ||
        state.chirality.sample === 'butan-2-ol' ||
        state.chirality.sample === 'chiral-dichlorobutane' ||
        state.chirality.sample === 'allene-axial' ||
        state.chirality.sample === 'alkene-ez';
      if (hasConfig) {
        params.set('config', state.chirality.config);
      }
      if (state.chirality.sample === 'meso-dichlorobutane') {
        params.set('pose', state.chirality.pose);
      }
      const hasCip =
        state.chirality.sample === 'sec-butylbenzene' ||
        state.chirality.sample === 'butan-2-ol' ||
        state.chirality.sample === 'meso-dichlorobutane' ||
        state.chirality.sample === 'chiral-dichlorobutane';
      if (hasCip && state.chirality.cip) {
        params.set('cip', '1');
        if (
          (state.chirality.sample === 'meso-dichlorobutane' ||
            state.chirality.sample === 'chiral-dichlorobutane') &&
          state.chirality.center === 1
        ) {
          params.set('center', '1');
        }
      }
    } else if (state.exploreCid !== null) {
      params.set('cid', String(state.exploreCid));
    } else if (state.exploreBundled) {
      params.set('mol', state.exploreBundled);
    }
  }

  if (state.present) {
    params.set('view', 'present');
  }

  return `?${params.toString()}`;
}
