import { BUILDINGS } from '../data/buildings';
import { hasTrait, isAdult } from './colonists';
import { TICKS_PER_DAY } from './constants';
import type { Colonist } from './state';
import type { World } from './world';

export const FOOD_DECAY = 70 / TICKS_PER_DAY;
export const REST_DECAY = 0.1;
export const COLD_THRESHOLD = 14;

/** Où se trouve l'habitant : au chaud chez lui, près d'un feu, ou dehors. */
export type Shelter = 'home' | 'fire' | 'out';

export function shelterOf(w: World, c: Colonist): Shelter {
  const st = c.plan[0];
  if (st && st.k === 'work' && (st.fx === 'sleep' || st.fx === 'warm' || st.fx === 'patient')) {
    const home = c.homeId ? w.building(c.homeId) : undefined;
    if (st.a && st.a === c.homeId && home && home.heated) return 'home';
    if (st.a && st.a !== c.homeId) {
      const b = w.building(st.a);
      if (b && (b.type === 'camp' || b.type === 'infirmary' || b.type === 'tavern')) return 'fire';
    }
  }
  if (st && st.k === 'work' && (st.fx === 'leisure' || st.fx === 'study' || st.fx === 'convert' || st.fx === 'heal' || st.fx === 'serve')) {
    return 'fire';
  }
  if (nearWarmth(w, c.x, c.y)) return 'fire';
  return 'out';
}

export function nearWarmth(w: World, x: number, y: number): boolean {
  for (const b of w.s.buildings) {
    const r = BUILDINGS[b.type].warmRadius;
    if (!r || !b.built) continue;
    if (b.type === 'camp' && w.s.stock.wood <= 0) continue;
    const c = w.center(b);
    if ((c.x - x - 0.5) ** 2 + (c.y - y - 0.5) ** 2 <= r * r) return true;
  }
  return false;
}

/** Évolution des besoins pendant une tick. Renvoie la cause de décès éventuelle. */
export function tickNeeds(w: World, c: Colonist, temp: number): string | null {
  const n = c.needs;
  const st = c.plan[0];
  const sleeping = st?.k === 'work' && st.fx === 'sleep';
  n.food -= FOOD_DECAY * (hasTrait(c, 'gourmand') ? 1.2 : 1) * (isAdult(c) ? 1 : 0.7);
  if (!sleeping) n.rest -= REST_DECAY * (c.age > 60 ? 1.15 : 1);

  const shelter = shelterOf(w, c);
  if (temp < COLD_THRESHOLD) {
    let loss = (COLD_THRESHOLD - temp) * 0.00275;
    if (hasTrait(c, 'robuste')) loss *= 0.7;
    if (hasTrait(c, 'frileux')) loss *= 1.35;
    if (c.coat > 0) {
      loss *= 0.5;
      c.coat = Math.max(0, c.coat - 0.000125);
    }
    if (shelter === 'home') n.warmth += 0.22;
    else if (shelter === 'fire') n.warmth += 0.15;
    else if (sleeping) n.warmth -= loss * 0.6;
    else n.warmth -= loss;
  } else {
    n.warmth += shelter === 'out' ? 0.04 : 0.15;
  }

  if (c.sick > 0) {
    c.sick--;
    n.health -= 0.011;
  }
  if (n.food <= 0) n.health -= 0.03;
  if (n.warmth <= 0) n.health -= 0.0375;
  if (n.food > 15 && n.warmth > 15 && c.sick <= 0) n.health += 0.006;

  n.food = clamp(n.food);
  n.rest = clamp(n.rest);
  n.warmth = clamp(n.warmth);
  n.health = clamp(n.health);
  if (n.health <= 0) {
    if (n.food <= 0) return 'la faim';
    if (n.warmth <= 0) return 'le froid';
    if (c.sick > 0) return 'la fièvre';
    return 'ses blessures';
  }
  return null;
}

export function clamp(v: number, lo = 0, hi = 100): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Vitesse de travail : outils, humeur, traits, âge. */
export function workRate(w: World, c: Colonist, craft = false): number {
  let r = c.tool > 0 ? 1 : 0.6;
  r *= 0.75 + c.needs.mood / 200;
  if (hasTrait(c, 'vaillant')) r *= 1.15;
  if (craft && hasTrait(c, 'habile')) r *= 1.25;
  if (c.age > 60) r *= 0.75;
  if (w.hasEvent('festival')) r *= 1.1;
  return r;
}

export function wearTool(w: World, c: Colonist): void {
  if (c.tool <= 0) return;
  c.tool = Math.max(0, c.tool - (w.hasTech('sharpTools') ? 0.00006 : 0.00012));
}

/** Humeur visée, calculée chaque jour. */
export function moodTarget(w: World, c: Colonist, colonyMood: number): number {
  let m = 46 + colonyMood;
  m += c.homeId ? 10 : -14;
  const home = c.homeId ? w.building(c.homeId) : undefined;
  if (home?.type === 'stonehouse') m += 4;
  const variety = new Set(c.diet).size;
  m += Math.min(12, Math.max(0, variety - 1) * 4);
  if (c.needs.warmth < 30) m -= 10;
  if (c.needs.food < 20) m -= 8;
  if (c.sick > 0 || c.needs.health < 40) m -= 8;
  if (hasTrait(c, 'joyeux')) m += 8;
  if (hasTrait(c, 'sombre')) m -= 8;
  for (const mem of c.memories) m += mem.mood;
  return clamp(m);
}

/** Bonus collectif apporté par les bâtiments du village. */
export function colonyMoodBonus(w: World): number {
  let bonus = 0;
  let stone = 0;
  for (const b of w.s.buildings) {
    if (!b.built) continue;
    if (b.type === 'stonehouse') stone++;
    else if (b.type === 'tavern') continue;
    else bonus += BUILDINGS[b.type].mood ?? 0;
  }
  if (w.s.buildings.some((b) => b.type === 'lighthouse' && b.stage > 0)) bonus += 4;
  return bonus + Math.min(6, stone);
}
