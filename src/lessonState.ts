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
export type LessonId = 'chirality' | 'field' | 'pathway' | null;

export type CrystalId = 'nacl' | 'cscl' | 'diamond' | 'fcc' | 'bcc' | 'zns' | 'caf2';
export type FccVoidMode = 'none' | 'oct' | 'tet' | 'both';

export type ChiralitySampleId =
  | 'tert-butylbenzene'
  | 'sec-butylbenzene'
  | 'butan-2-ol'
  | 'meso-dichlorobutane';
export type ChiralityConfig = 'R' | 'S';
export type MesoPose = 'anti' | 'eclipsed';

export type ComplexId =
  | 'fe-h2o-2'
  | 'fe-cn-4'
  | 'fe-f-3'
  | 'fe-cn-3'
  | 'cr-h2o-3'
  | 'cu-jt';
export type DOrbitalId = 'xy' | 'xz' | 'yz' | 'x2y2' | 'z2';

export type PathwayStepId = 'A' | 'B' | 'C' | 'D';

export interface ChiralityUrlState {
  sample: ChiralitySampleId;
  config: ChiralityConfig;
  pose: MesoPose;
  cip: boolean;
  center: 0 | 1;
}

export interface CrystalFieldUrlState {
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
  vsepr: { single: number; double: number; lone: number; hybrid: boolean };
  crystal: CrystalId;
  cage: boolean;
  voids: FccVoidMode;
  exploreCid: number | null;
  exploreBundled: string | null;
  chirality: ChiralityUrlState;
  field: CrystalFieldUrlState;
  pathwayStep: PathwayStepId;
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
  'caf2'
]);

const VALID_CHIRALITY_SAMPLES: ReadonlySet<string> = new Set([
  'tert-butylbenzene',
  'sec-butylbenzene',
  'butan-2-ol',
  'meso-dichlorobutane'
]);

const VALID_COMPLEXES: ReadonlySet<string> = new Set([
  'fe-h2o-2',
  'fe-cn-4',
  'fe-f-3',
  'fe-cn-3',
  'cr-h2o-3',
  'cu-jt'
]);

const VALID_DORBITALS: ReadonlySet<string> = new Set(['xy', 'xz', 'yz', 'x2y2', 'z2']);

function parseLessonForMode(mode: StudioMode, rawLesson: string | null): LessonId {
  if (mode === 'explore' && rawLesson === 'chirality') return 'chirality';
  if (mode === 'vsepr' && rawLesson === 'field') return 'field';
  if (mode === 'reactions' && rawLesson === 'pathway') return 'pathway';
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

  const crystalP = params.get('crystal');
  const crystal: CrystalId =
    crystalP && VALID_CRYSTALS.has(crystalP) ? (crystalP as CrystalId) : 'nacl';
  const cage = crystal === 'diamond' && parseBoolParam(params, 'cage', false);
  const voidsP = params.get('voids');
  const voids: FccVoidMode =
    crystal === 'fcc' && (voidsP === 'oct' || voidsP === 'tet' || voidsP === 'both')
      ? voidsP
      : 'none';

  const cidRaw = params.get('cid');
  const exploreCid =
    cidRaw && /^\d+$/.test(cidRaw) && Number(cidRaw) > 0 ? Number(cidRaw) : null;
  const molRaw = params.get('mol')?.trim() ?? '';
  const exploreBundled = molRaw.length > 0 && molRaw.length <= 40 ? molRaw : null;

  // v1.1 Chirality state
  const sampleRaw = params.get('sample');
  const sample: ChiralitySampleId =
    sampleRaw && VALID_CHIRALITY_SAMPLES.has(sampleRaw)
      ? (sampleRaw as ChiralitySampleId)
      : 'sec-butylbenzene';
  const configRaw = params.get('config');
  const config: ChiralityConfig =
    (sample === 'sec-butylbenzene' || sample === 'butan-2-ol') &&
    (configRaw === 'R' || configRaw === 'S')
      ? configRaw
      : sample === 'butan-2-ol'
        ? 'S'
        : 'R';
  const poseRaw = params.get('pose');
  const pose: MesoPose =
    sample === 'meso-dichlorobutane' && poseRaw === 'eclipsed' ? 'eclipsed' : 'anti';
  const cip = sample !== 'tert-butylbenzene' && parseBoolParam(params, 'cip', false);
  const center: 0 | 1 =
    sample === 'meso-dichlorobutane' && cip && params.get('center') === '1' ? 1 : 0;

  // v1.2 Octahedral CFT state
  const complexRaw = params.get('complex');
  const complex: ComplexId =
    complexRaw && VALID_COMPLEXES.has(complexRaw) ? (complexRaw as ComplexId) : 'fe-h2o-2';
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

  // v1.3 Pathway state
  const stepRaw = params.get('step');
  const pathwayStep: PathwayStepId =
    stepRaw === 'A' || stepRaw === 'B' || stepRaw === 'C' || stepRaw === 'D' ? stepRaw : 'A';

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
    vsepr: { single, double, lone, hybrid },
    crystal,
    cage,
    voids,
    exploreCid,
    exploreBundled,
    chirality: { sample, config, pose, cip, center },
    field: { complex, orbital, elongation },
    pathwayStep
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
      params.set('step', state.pathwayStep);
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
      params.set('complex', state.field.complex);
      params.set('orb', state.field.orbital);
      if (state.field.complex === 'cu-jt') {
        params.set('elongation', clamp(state.field.elongation, 0, 0.3).toFixed(2));
      }
    } else {
      params.set('s', String(state.vsepr.single));
      params.set('d', String(state.vsepr.double));
      params.set('e', String(state.vsepr.lone));
      const sn = state.vsepr.single + state.vsepr.double + state.vsepr.lone;
      if (sn <= 4 && state.vsepr.hybrid) {
        params.set('hybrid', '1');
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
  } else if (state.mode === 'explore') {
    if (validLesson === 'chirality') {
      params.set('lesson', 'chirality');
      params.set('sample', state.chirality.sample);
      if (
        state.chirality.sample === 'sec-butylbenzene' ||
        state.chirality.sample === 'butan-2-ol'
      ) {
        params.set('config', state.chirality.config);
      }
      if (state.chirality.sample === 'meso-dichlorobutane') {
        params.set('pose', state.chirality.pose);
      }
      if (state.chirality.sample !== 'tert-butylbenzene' && state.chirality.cip) {
        params.set('cip', '1');
        if (state.chirality.sample === 'meso-dichlorobutane' && state.chirality.center === 1) {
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
