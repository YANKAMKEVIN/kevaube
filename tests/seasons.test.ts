import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/core/constants';
import { dailyNature } from '../src/core/nature';
import { newBuilding } from '../src/core/placement';
import { checkChapter } from '../src/core/objectives';
import { isLost, step } from '../src/core/sim';
import { BUSH } from '../src/core/state';
import { CHAPTERS } from '../src/data/chapters';
import { world } from './helpers';

const DAY_SUMMER = 14;
const DAY_WINTER = 40;

function at(day: number): ReturnType<typeof world> {
  const w = world();
  w.s.tick = day * TICKS_PER_DAY;
  w.s.lastDay = day;
  return w;
}

describe('saisons et cultures', () => {
  it('les champs poussent en été jusqu’à la récolte', () => {
    const w = at(DAY_SUMMER);
    const f = newBuilding(w, 'field', 10, 10, true);
    w.addBuilding(f);
    for (const cell of f.field!) {
      cell.s = 1;
      cell.g = 0;
    }
    for (let d = 0; d < 13; d++) dailyNature(w);
    expect(f.field!.every((c) => c.s === 1)).toBe(true);
    // Quatorze jours exactement (le cumul flottant 14 × 1/14 ne doit pas en coûter un quinzième).
    dailyNature(w);
    expect(f.field!.every((c) => c.s === 2)).toBe(true);
  });
  it('l’hiver tue les semis', () => {
    const w = at(DAY_WINTER);
    const f = newBuilding(w, 'field', 10, 10, true);
    w.addBuilding(f);
    for (const cell of f.field!) cell.s = 1;
    dailyNature(w);
    expect(f.field!.every((c) => c.s === 0)).toBe(true);
  });
  it('la sécheresse ralentit la pousse', () => {
    const a = at(DAY_SUMMER);
    const b = at(DAY_SUMMER);
    b.s.events.push({ id: 'drought', until: 1e9 });
    const fa = newBuilding(a, 'field', 10, 10, true);
    const fb = newBuilding(b, 'field', 10, 10, true);
    a.addBuilding(fa);
    b.addBuilding(fb);
    for (const c of [...fa.field!, ...fb.field!]) c.s = 1;
    for (let d = 0; d < 5; d++) {
      dailyNature(a);
      dailyNature(b);
    }
    expect(fb.field![0]!.g).toBeLessThan(fa.field![0]!.g);
  });
  it('la neige tombe en hiver et fond au printemps', () => {
    const w = at(DAY_WINTER);
    w.s.snow = 0;
    for (let d = 0; d < 4; d++) dailyNature(w);
    expect(w.s.snow).toBeGreaterThan(0.5);
    w.s.tick = DAY_SUMMER * TICKS_PER_DAY;
    for (let d = 0; d < 4; d++) dailyNature(w);
    expect(w.s.snow).toBe(0);
  });
  it('les baies disparaissent en hiver et les arbres cessent de pousser', () => {
    const w = at(DAY_WINTER);
    const berry = w.s.bushType.findIndex((t) => t === BUSH.berries);
    const tree = w.s.trees.findIndex((t) => t > 0 && t < 90);
    expect(berry).toBeGreaterThanOrEqual(0);
    expect(tree).toBeGreaterThanOrEqual(0);
    w.s.bushAmt[berry] = 5;
    const t0 = w.s.trees[tree]!;
    dailyNature(w);
    expect(w.s.bushAmt[berry]).toBe(0);
    expect(w.s.trees[tree]).toBe(t0);
  });
  it('au printemps, les arbres repoussent', () => {
    const w = at(2);
    const tree = w.s.trees.findIndex((t) => t > 0 && t < 90);
    const t0 = w.s.trees[tree]!;
    dailyNature(w);
    expect(w.s.trees[tree]).toBeGreaterThan(t0);
  });
  it('un hiver passé est compté au retour du printemps', () => {
    const w = world();
    // Veille du premier jour du printemps de l'an 2.
    w.s.tick = 48 * TICKS_PER_DAY - 1;
    w.s.lastDay = 47;
    const before = w.s.stats.winters;
    step(w);
    expect(w.s.stats.winters).toBe(before + 1);
  });
  it('le blizzard refroidit, la canicule réchauffe', () => {
    const w = at(DAY_SUMMER);
    const t = w.temperature();
    w.s.events.push({ id: 'blizzard', until: 1e9 });
    expect(w.temperature()).toBeCloseTo(t - 12);
    w.s.events = [{ id: 'heatwave', until: 1e9 }];
    expect(w.temperature()).toBeCloseTo(t + 8);
  });
});

describe('fin de partie', () => {
  it('achever le Grand Phare au dernier chapitre donne la victoire', () => {
    const w = world();
    w.s.chapter = CHAPTERS.length - 1;
    const b = newBuilding(w, 'lighthouse', 10, 10, true);
    b.stage = 3;
    w.addBuilding(b);
    expect(checkChapter(w)).toBe(true);
    expect(w.s.victory).toBe(true);
    expect(w.s.chapter).toBe(CHAPTERS.length);
    // Mode libre : plus aucun chapitre à valider.
    expect(checkChapter(w)).toBe(false);
  });
  it('un Phare inachevé ne suffit pas', () => {
    const w = world();
    w.s.chapter = CHAPTERS.length - 1;
    const b = newBuilding(w, 'lighthouse', 10, 10, true);
    b.stage = 2;
    w.addBuilding(b);
    expect(checkChapter(w)).toBe(false);
    expect(w.s.victory).toBe(false);
  });
  it('la défaite survient quand le dernier habitant meurt, et la simulation tient', () => {
    const w = world();
    expect(isLost(w)).toBe(false);
    w.s.colonists = [];
    expect(isLost(w)).toBe(true);
    for (let i = 0; i < TICKS_PER_DAY * 2; i++) step(w);
    expect(Number.isFinite(w.s.tick)).toBe(true);
  });
  it('la récompense d’un chapitre est versée au stock', () => {
    const w = world();
    const ch = CHAPTERS[CHAPTERS.length - 1]!;
    w.s.chapter = CHAPTERS.length - 1;
    const b = newBuilding(w, 'lighthouse', 10, 10, true);
    b.stage = 3;
    w.addBuilding(b);
    const before = { ...w.s.stock };
    checkChapter(w);
    for (const [r, q] of Object.entries(ch.reward)) if ((q ?? 0) > 0) expect(w.s.stock[r as keyof typeof before]).toBeGreaterThanOrEqual(before[r as keyof typeof before]);
  });
});
