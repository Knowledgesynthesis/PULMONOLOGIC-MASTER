import type { Pillar, Topic } from './types';
import { DOMAINS } from './all';

export const PILLARS: Record<Pillar, { name: string; blurb: string; hue: number }> = {
  tests: { name: 'Lung function and gas exchange', blurb: 'Spirometry, PFT interpretation, volumes, DLCO, loops, ABGs', hue: 200 },
  asthma: { name: 'Asthma', blurb: 'Diagnosis, GINA treatment, severe asthma and biologics', hue: 225 },
  copd: { name: 'COPD', blurb: 'GOLD diagnosis and assessment, treatment, oxygen and rehab', hue: 150 },
  acute: { name: 'Acute care', blurb: 'Asthma attacks, COPD exacerbations, ventilating obstruction', hue: 0 },
  differential: { name: 'Differentials', blurb: 'Overlap, mimics, restriction, the wheezing child', hue: 280 },
};

export const PILLAR_ORDER: Pillar[] = ['tests', 'asthma', 'copd', 'acute', 'differential'];

/** Topics in teaching order: grouped by pillar, domain order within a pillar. */
export const TOPICS: Topic[] = PILLAR_ORDER.flatMap((p) => DOMAINS.flatMap((d) => d.topics).filter((t) => t.pillar === p));
export const TOPIC: Record<string, Topic> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));
