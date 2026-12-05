import type { Album } from '../../types';
import { LEGENDARY_BR } from './legendary';
import { EPIC_BR } from './epic';
import { RARE_BR } from './rare';
import { UNCOMMON_BR } from './uncommon';
import { COMMON_BR } from './common';

/**
 * Source of ranks: "Os 500 maiores álbuns brasileiros de todos os tempos" (Ricardo Alexandre et al.,
 * Jambô, 2022), the vote of 162 specialists run by the podcast Discoteca Básica.
 */
export const ALBUMS_BR: readonly Album[] = [...LEGENDARY_BR, ...EPIC_BR, ...RARE_BR, ...UNCOMMON_BR, ...COMMON_BR].sort(
  (a, b) => a.rank - b.rank,
);
