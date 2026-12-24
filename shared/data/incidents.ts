import type { Incident } from '../types';
import { incidentsA } from './incidentsA';
import { incidentsB } from './incidentsB';

const ORDER = { Easy: 0, Medium: 1, Hard: 2 };
export const incidents: Incident[] = [...incidentsA, ...incidentsB].sort((a, b) => ORDER[a.difficulty] - ORDER[b.difficulty]);
export const incidentBySlug = new Map(incidents.map((i) => [i.slug, i]));
