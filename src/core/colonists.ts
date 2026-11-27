import { NAMES_F, NAMES_M, TRAIT_IDS } from '../data/names';
import { ADULT_AGE, TICKS_PER_DAY } from './constants';
import type { Rng } from './rng';
import type { Colonist, Sex } from './state';
import type { World } from './world';

export function makeColonist(
  w: World,
  opts: { x: number; y: number; age?: number; sex?: Sex; parents?: [number, number]; rng?: Rng },
): Colonist {
  const rng = opts.rng ?? w.rng;
  const sex: Sex = opts.sex ?? (rng.chance(0.5) ? 'f' : 'm');
  const taken = new Set(w.s.colonists.map((c) => c.name));
  const pool = sex === 'f' ? NAMES_F : NAMES_M;
  let name = rng.pick(pool);
  for (let k = 0; k < 8 && taken.has(name); k++) name = rng.pick(pool);
  if (taken.has(name)) name = `${name} ${['le Jeune', 'Second', 'de la Combe', 'du Pré'][rng.int(0, 4)]}`;
  const traits: string[] = [];
  const t1 = rng.pick(TRAIT_IDS);
  traits.push(t1);
  if (rng.chance(0.35)) {
    const t2 = rng.pick(TRAIT_IDS);
    if (t2 !== t1 && !(t1 === 'joyeux' && t2 === 'sombre') && !(t1 === 'sombre' && t2 === 'joyeux') && !(t1 === 'robuste' && t2 === 'frileux') && !(t1 === 'frileux' && t2 === 'robuste')) traits.push(t2);
  }
  return {
    id: w.newId(),
    name,
    sex,
    age: opts.age ?? rng.range(18, 34),
    x: opts.x,
    y: opts.y,
    path: [],
    plan: [],
    stepT: 0,
    carry: [],
    needs: { food: rng.range(70, 95), rest: rng.range(70, 100), warmth: 100, health: 100, mood: 60 },
    diet: [],
    memories: [],
    sick: 0,
    tool: 0,
    coat: 0,
    homeId: 0,
    workId: 0,
    partnerId: 0,
    parents: opts.parents ?? [0, 0],
    gloom: 0,
    born: w.s.tick,
    traits,
  };
}

export function isAdult(c: Colonist): boolean {
  return c.age >= ADULT_AGE;
}

export function hasTrait(c: Colonist, t: string): boolean {
  return c.traits.includes(t);
}

export function addMemory(w: World, c: Colonist, id: string, label: string, mood: number, days: number): void {
  const until = w.s.tick + days * TICKS_PER_DAY;
  const ex = c.memories.find((m) => m.id === id);
  if (ex) {
    ex.until = Math.max(ex.until, until);
    ex.mood = mood;
    return;
  }
  c.memories.push({ id, label, mood, until });
  if (c.memories.length > 8) c.memories.shift();
}

/** Métier affiché selon le lieu de travail. */
export function jobLabel(w: World, c: Colonist): string {
  if (!isAdult(c)) return 'Enfant';
  if (c.sick > 0) return 'Malade';
  const b = c.workId ? w.building(c.workId) : undefined;
  if (!b) return 'Bâtisseur';
  return JOB_TITLES[b.type] ?? 'Ouvrier';
}

const JOB_TITLES: Record<string, string> = {
  woodcutter: 'Bûcheron',
  forester: 'Forestier',
  gatherer: 'Cueilleur',
  hunter: 'Chasseur',
  fishery: 'Pêcheur',
  field: 'Paysan',
  quarry: 'Tailleur de pierre',
  mine: 'Mineur',
  chopper: 'Fendeur',
  bakery: 'Boulanger',
  smokehouse: 'Fumeur',
  forge: 'Forgeron',
  tailor: 'Tailleur',
  school: 'Érudit',
  infirmary: 'Guérisseur',
  tavern: 'Tavernier',
  watchtower: 'Guetteur',
};
