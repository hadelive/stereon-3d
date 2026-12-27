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
import type { CrystalId } from './components/CrystalStudio';

export type StudioMode = 'reactions' | 'vsepr' | 'crystals' | 'explore';

export interface LessonUrlState {
  mode: StudioMode;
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
  vsepr: { single: number; double: number; lone: number };
  crystal: CrystalId;
  cage: boolean;
  exploreCid: number | null;
  exploreBundled: string | null;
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

export function parseLessonStateFromSearch(search: string): LessonUrlState {
  const params = new URLSearchParams(search);
  const modeParam = params.get('mode');
  const mode: StudioMode =
    modeParam === 'vsepr' || modeParam === 'crystals' || modeParam === 'explore'
      ? modeParam
      : 'reactions';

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
  const cam: CameraPreset =
    camP === 'newman' || camP === 'orbital' ? camP : 'default';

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

  const crystalP = params.get('crystal');
  const crystal: CrystalId =
    crystalP === 'cscl' || crystalP === 'diamond' || crystalP === 'fcc' ? crystalP : 'nacl';
  const cage = crystal === 'diamond' && parseBoolParam(params, 'cage', false);

  const cidRaw = params.get('cid');
  const exploreCid =
    cidRaw && /^\d+$/.test(cidRaw) && Number(cidRaw) > 0 ? Number(cidRaw) : null;
  const molRaw = params.get('mol')?.trim() ?? '';
  const exploreBundled = molRaw.length > 0 && molRaw.length <= 40 ? molRaw : null;

  return {
    mode,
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
    vsepr: { single, double, lone },
    crystal,
    cage,
    exploreCid,
    exploreBundled
  };
}

export function serializeLessonStateToSearch(state: LessonUrlState): string {
  const params = new URLSearchParams();
  params.set('mode', state.mode);
  params.set('lang', state.lang);

  if (state.mode === 'reactions') {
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
  } else if (state.mode === 'vsepr') {
    params.set('s', String(state.vsepr.single));
    params.set('d', String(state.vsepr.double));
    params.set('e', String(state.vsepr.lone));
  } else if (state.mode === 'crystals') {
    params.set('crystal', state.crystal);
    if (state.crystal === 'diamond' && state.cage) {
      params.set('cage', '1');
    }
  } else if (state.mode === 'explore') {
    if (state.exploreCid !== null) {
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
