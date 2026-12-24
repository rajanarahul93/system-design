import type { Problem } from './types';
import { lldA } from './data/lldA';
import { lldB } from './data/lldB';
import { hld } from './data/hld';

export const problems: Problem[] = [...lldA, ...lldB, ...hld];
export const problemBySlug = new Map(problems.map((p) => [p.slug, p]));
