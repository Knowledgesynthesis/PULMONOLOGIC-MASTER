import type { ReactElement } from 'react';
import { TOOLS_TESTS } from './Tests';
import { TOOLS_LOOPS } from './Loops';
import { TOOLS_ASTHMA } from './Asthma';
import { TOOLS_ASTHMA2 } from './Asthma2';
import { TOOLS_COPD } from './Copd';
import { TOOLS_COPD2 } from './Copd2';
import { TOOLS_VENT } from './Vent';
import { TOOLS_DIFF } from './Diff';

/** Every interactive tool, by the key topics use. */
export const TOOLS: Record<string, () => ReactElement> = {
  ...TOOLS_TESTS, ...TOOLS_LOOPS, ...TOOLS_ASTHMA, ...TOOLS_ASTHMA2, ...TOOLS_COPD, ...TOOLS_COPD2, ...TOOLS_VENT, ...TOOLS_DIFF,
};
