import { describe, expect, it } from 'vitest';
import { Bot } from '../src/core/bot';
import { calendar, formatDate } from '../src/core/calendar';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from '../src/core/constants';
import { serialize } from '../src/core/save';
import { isLost, stepMany } from '../src/core/sim';
import { runDays, world } from './helpers';

describe('nouvelle partie', () => {
  it('huit fondateurs, un feu, des vivres', () => {
    const w = world();
    expect(w.s.colonists).toHaveLength(8);
    expect(w.s.buildings.map((b) => b.type)).toEqual(['camp']);
    expect(w.foodTotal()).toBeGreaterThan(100);
    expect(w.s.colonists.filter((c) => c.partnerId).length).toBe(4);
    expect(isLost(w)).toBe(false);
  });
  it('les difficultés changent les réserves', () => {
    const a = world({ difficulty: 'douce' });
    const b = world({ difficulty: 'implacable' });
    expect(a.foodTotal()).toBeGreaterThan(b.foodTotal());
    expect(a.s.stock.wood).toBeGreaterThan(b.s.stock.wood);
  });
});

describe('calendrier', () => {
  it('compte saisons et années', () => {
    expect(formatDate(calendar(0))).toBe('Printemps, jour 1 — An 1');
    const c = calendar(TICKS_PER_DAY * DAYS_PER_YEAR);
    expect(c.year).toBe(2);
    expect(c.season).toBe(0);
    expect(calendar(TICKS_PER_DAY * 36).season).toBe(3);
  });
  it("l'hiver est plus froid que l'été", () => {
    const w = world();
    const summer = w.temperature(calendar(TICKS_PER_DAY * 18 + 600));
    const winter = w.temperature(calendar(TICKS_PER_DAY * 42 + 600));
    expect(summer - winter).toBeGreaterThan(12);
  });
});

describe('simulation', () => {
  it('est déterministe (même graine, mêmes commandes → même monde)', () => {
    const a = world({ seed: 5 });
    const b = world({ seed: 5 });
    runDays(a, 12, new Bot());
    runDays(b, 12, new Bot());
    expect(serialize(a, 0)).toBe(serialize(b, 0));
  });

  it('sans aucune action, les colons survivent au premier printemps', () => {
    const w = world();
    stepMany(w, TICKS_PER_DAY * 10);
    expect(w.s.colonists.length).toBe(8);
    for (const c of w.s.colonists) {
      expect(c.needs.health).toBeGreaterThan(50);
      expect(Number.isFinite(c.x) && Number.isFinite(c.y)).toBe(true);
    }
  });

  it('les colons dorment la nuit et travaillent le jour', () => {
    const w = world();
    runDays(w, 3, new Bot());
    stepMany(w, TICKS_PER_DAY - (w.s.tick % TICKS_PER_DAY) + 50 * 2); // 2 h du matin
    const sleeping = w.s.colonists.filter((c) => c.plan[0]?.k === 'work' && c.plan[0].fx === 'sleep').length;
    expect(sleeping / w.s.colonists.length).toBeGreaterThan(0.6);
  });

  it('le bot bâtit les premiers abris et le bûcheron', () => {
    const w = world();
    const bot = new Bot();
    runDays(w, 12, bot);
    const built = w.s.buildings.filter((b) => b.built).map((b) => b.type);
    expect(built).toContain('woodcutter');
    expect(built.filter((t) => t === 'hut').length).toBeGreaterThanOrEqual(2);
    expect(w.s.chapter).toBeGreaterThanOrEqual(1);
  });

  it('aucune valeur ne devient NaN sur une longue période', () => {
    const w = world({ seed: 8, mapId: 'lac' });
    runDays(w, 60, new Bot());
    for (const v of Object.values(w.s.stock)) expect(Number.isFinite(v) && v >= 0).toBe(true);
    for (const c of w.s.colonists) for (const v of Object.values(c.needs)) expect(v).toBeGreaterThanOrEqual(0);
  });
});
