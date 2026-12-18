import type { SelfTest } from './types';
import { TESTS as tests } from './tests';
import { TESTS as loops } from './loops';
import { TESTS as asthma } from './asthma';
import { TESTS as asthma2 } from './asthma2';
import { TESTS as copd } from './copd';
import { TESTS as copd2 } from './copd2';
import { TESTS as vent } from './vent';
import { TESTS as diff } from './diff';

export type { SelfTest };
/** Hand-worked numbers every formula must reproduce; run by scripts/check-content.ts before each build. */
export const SELF_TESTS: SelfTest[] = [...tests, ...loops, ...asthma, ...asthma2, ...copd, ...copd2, ...vent, ...diff];
