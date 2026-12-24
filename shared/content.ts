import type { Problem } from './types';
import { lldA } from './data/lldA';
import { lldB } from './data/lldB';
import { lldC } from './data/lldC';
import { hld } from './data/hld';
import { hldA2 } from './data/hldA2';
import { hldB2 } from './data/hldB2';
import { hldC2 } from './data/hldC2';
import { hldD2 } from './data/hldD2';
import { hldE2 } from './data/hldE2';

export const problems: Problem[] = [...lldA, ...lldB, ...lldC, ...hld, ...hldA2, ...hldB2, ...hldC2, ...hldD2, ...hldE2];
if (new Set(problems.map((p) => p.slug)).size !== problems.length) throw new Error('duplicate problem slug');
export const problemBySlug = new Map(problems.map((p) => [p.slug, p]));
