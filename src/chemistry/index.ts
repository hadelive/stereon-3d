import { ReactionMechanism } from './types';
import { sn2Walden } from './reactions/sn2Walden';
import { e2Antiperiplanar } from './reactions/e2Antiperiplanar';
import { dielsAlderEndo } from './reactions/dielsAlderEndo';
import { carbonylBurgiDunitz } from './reactions/carbonylBurgiDunitz';
import { aldolZimmermanTraxler } from './reactions/aldolZimmermanTraxler';
import { ptSquarePlanar } from './reactions/ptSquarePlanar';

export const REACTIONS: ReactionMechanism[] = [
  sn2Walden,
  e2Antiperiplanar,
  dielsAlderEndo,
  carbonylBurgiDunitz,
  aldolZimmermanTraxler,
  ptSquarePlanar
];

export function getReactionById(id: string): ReactionMechanism {
  return REACTIONS.find((r) => r.id === id) ?? REACTIONS[0];
}
