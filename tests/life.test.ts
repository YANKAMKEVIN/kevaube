import { describe, expect, it } from 'vitest';
import { addMemory, isAdult, makeColonist } from '../src/core/colonists';
import { TICKS_PER_DAY } from '../src/core/constants';
import { shelterOf, tickNeeds } from '../src/core/needs';
import { newBuilding } from '../src/core/placement';
import { averageMood, assignHomes, dailyPopulation, housingCapacity, kill } from '../src/core/population';
import { findSpot } from '../src/core/bot';
import { world } from './helpers';

describe('besoins', () => {
  it('la faim et la fatigue montent avec le temps', () => {
    const w = world();
    const c = w.s.colonists[0]!;
    const f = c.needs.food;
    const r = c.needs.rest;
    for (let i = 0; i < 300; i++) tickNeeds(w, c, 15);
    expect(c.needs.food).toBeLessThan(f);
    expect(c.needs.rest).toBeLessThan(r);
  });
  it('le froid sans abri fait chuter la chaleur, puis la santé', () => {
    const w = world();
    const c = w.s.colonists[0]!;
    c.x = 3;
    c.y = 3;
    c.plan = [];
    expect(shelterOf(w, c)).toBe('out');
    let cause: string | null = null;
    for (let i = 0; i < TICKS_PER_DAY * 6 && !cause; i++) {
      c.needs.food = 100;
      cause = tickNeeds(w, c, -18);
    }
    expect(c.needs.warmth).toBeLessThan(10);
    expect(cause === null ? c.needs.health < 80 : /froid/.test(cause)).toBe(true);
  });
  it('un manteau protège du froid', () => {
    const w = world();
    const a = w.s.colonists[0]!;
    const b = w.s.colonists[1]!;
    for (const c of [a, b]) {
      c.x = 3;
      c.y = 3;
      c.needs.warmth = 100;
    }
    a.coat = 100;
    b.coat = 0;
    a.traits = [];
    b.traits = [];
    for (let i = 0; i < 400; i++) {
      tickNeeds(w, a, -10);
      tickNeeds(w, b!, -10);
    }
    expect(a.needs.warmth).toBeGreaterThan(b.needs.warmth);
  });
  it('les souvenirs pèsent sur l’humeur puis s’effacent', () => {
    const w = world();
    const c = w.s.colonists[0]!;
    addMemory(w, c, 'test', 'Test', -30, 1);
    expect(c.memories.some((m) => m.id === 'test')).toBe(true);
    w.s.tick += TICKS_PER_DAY * 2;
    dailyPopulation(w);
    expect(c.memories.some((m) => m.id === 'test')).toBe(false);
  });
});

describe('population', () => {
  it('les enfants deviennent adultes à 14 ans', () => {
    const w = world();
    const kid = makeColonist(w, { x: 30, y: 30, age: 13.99 });
    w.addColonist(kid);
    expect(isAdult(kid)).toBe(false);
    dailyPopulation(w);
    expect(isAdult(kid)).toBe(true);
  });
  it('les couples avec un foyer finissent par avoir des enfants', () => {
    const w = world({ seed: 4 });
    for (let k = 0; k < 4; k++) {
      const spot = findSpot(w, 'hut')!;
      const b = newBuilding(w, 'hut', spot.x, spot.y, true);
      w.addBuilding(b);
    }
    assignHomes(w);
    expect(housingCapacity(w)).toBeGreaterThanOrEqual(8);
    const before = w.s.colonists.length;
    for (let d = 0; d < 200 && w.s.colonists.length === before; d++) {
      for (const c of w.s.colonists) c.needs.mood = 80;
      dailyPopulation(w);
    }
    expect(w.s.colonists.length).toBeGreaterThan(before);
    expect(w.s.stats.births).toBeGreaterThan(0);
  });
  it('un décès endeuille le conjoint', () => {
    const w = world();
    const c = w.s.colonists.find((x) => x.partnerId)!;
    const partner = w.colonist(c.partnerId)!;
    kill(w, c, 'test');
    expect(partner.partnerId).toBe(0);
    expect(partner.memories.some((m) => m.mood < 0)).toBe(true);
    expect(w.s.stats.deaths).toBe(1);
  });
  it("l'humeur moyenne reste bornée", () => {
    const w = world();
    const m = averageMood(w);
    expect(m).toBeGreaterThanOrEqual(0);
    expect(m).toBeLessThanOrEqual(100);
  });
});
