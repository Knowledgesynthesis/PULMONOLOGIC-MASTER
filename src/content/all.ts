import type { Domain } from './types';
import { DOMAIN as tests } from './domains/tests';
import { DOMAIN as loops } from './domains/loops';
import { DOMAIN as asthma } from './domains/asthma';
import { DOMAIN as asthma2 } from './domains/asthma2';
import { DOMAIN as copd } from './domains/copd';
import { DOMAIN as copd2 } from './domains/copd2';
import { DOMAIN as vent } from './domains/vent';
import { DOMAIN as diff } from './domains/diff';

export const DOMAINS: Domain[] = [tests, loops, asthma, asthma2, copd, copd2, vent, diff];
export const ALL_SOURCES = DOMAINS.flatMap((d) => d.sources);
export const ALL_NOT_CONFIRMED = DOMAINS.flatMap((d) => d.notConfirmed);
