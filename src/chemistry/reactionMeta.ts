import type { ReactionMechanism } from './types';
import { sn2Walden } from './reactions/sn2Walden';

export interface ReactionMeta {
  id: string;
  index: string;
  code: string;
}

export const DEFAULT_REACTION_ID = 'sn2-walden';

export const REACTION_META: readonly ReactionMeta[] = [
  { id: 'sn2-walden', index: '01', code: 'SN2' },
  { id: 'e2-antiperiplanar', index: '02', code: 'E2' },
  { id: 'diels-alder-endo', index: '03', code: 'DA' },
  { id: 'carbonyl-burgi-dunitz', index: '04', code: 'BD' },
  { id: 'aldol-zimmerman-traxler', index: '05', code: 'ALDOL' },
  { id: 'pt-square-planar', index: '06', code: 'PT' }
];

const VALID_IDS = new Set(REACTION_META.map((r) => r.id));

export function isValidReactionId(id: string | null | undefined): id is string {
  return Boolean(id && VALID_IDS.has(id));
}

export function resolveReactionId(id: string | null | undefined): string {
  return isValidReactionId(id) ? id : DEFAULT_REACTION_ID;
}

const loadedCache = new Map<string, ReactionMechanism>([['sn2-walden', sn2Walden]]);

export function getLoadedReaction(id: string): ReactionMechanism | null {
  return loadedCache.get(id) ?? null;
}

/**
 * Loads non-default reaction mechanisms on demand so the initial SN2 entry bundle
 * excludes five unused mechanism implementations.
 */
export async function loadReactionById(id: string): Promise<ReactionMechanism> {
  const safeId = resolveReactionId(id);
  const cached = loadedCache.get(safeId);
  if (cached) return cached;

  let loaded: ReactionMechanism;
  switch (safeId) {
    case 'e2-antiperiplanar':
      loaded = (await import('./reactions/e2Antiperiplanar')).e2Antiperiplanar;
      break;
    case 'diels-alder-endo':
      loaded = (await import('./reactions/dielsAlderEndo')).dielsAlderEndo;
      break;
    case 'carbonyl-burgi-dunitz':
      loaded = (await import('./reactions/carbonylBurgiDunitz')).carbonylBurgiDunitz;
      break;
    case 'aldol-zimmerman-traxler':
      loaded = (await import('./reactions/aldolZimmermanTraxler')).aldolZimmermanTraxler;
      break;
    case 'pt-square-planar':
      loaded = (await import('./reactions/ptSquarePlanar')).ptSquarePlanar;
      break;
    default:
      loaded = sn2Walden;
      break;
  }
  loadedCache.set(safeId, loaded);
  return loaded;
}
