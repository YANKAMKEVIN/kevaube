import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/core/constants';
import { serialize } from '../src/core/save';
import { DEMO, DEMO_DAYS, DemoVillage, isDemoWorld } from '../src/game/title';

/** Horloge factice : chaque lecture avance de `step` ms. */
function fakeClock(step: number): () => number {
  let t = 0;
  return () => (t += step);
}

describe('village de démonstration de l’écran titre', () => {
  it('s’affiche tout de suite sur le campement de départ, sans jour d’avance', () => {
    const d = new DemoVillage();
    const fresh = new DemoVillage();
    expect(d.world.s.tick).toBe(fresh.world.s.tick);
    expect(d.world.s.tick).toBeLessThan(TICKS_PER_DAY);
    expect(d.ready).toBe(false);
    expect(d.remaining).toBe(TICKS_PER_DAY * DEMO_DAYS);
    expect(isDemoWorld(d.world)).toBe(true);
    expect(d.world.s.seed).toBe(DEMO.seed);
  });

  it('chaque tranche respecte le budget de temps et le reste est joué aux images suivantes', () => {
    const d = new DemoVillage();
    const t0 = d.world.s.tick;
    // L'horloge avance de 4 ms à chaque lecture : un budget de 6 ms laisse passer deux blocs au plus.
    d.warm(6, fakeClock(4));
    const after1 = d.world.s.tick - t0;
    expect(after1).toBeGreaterThan(0);
    expect(after1).toBeLessThanOrEqual(240);
    expect(d.ready).toBe(false);
    let frames = 1;
    while (!d.warm(6, fakeClock(4))) frames++;
    expect(frames).toBeGreaterThan(100);
    expect(d.world.s.tick - t0).toBe(TICKS_PER_DAY * DEMO_DAYS);
    expect(d.remaining).toBe(0);
    // Une fois prête, la démo ne rejoue rien d'avance.
    d.warm(6, fakeClock(4));
    expect(d.world.s.tick - t0).toBe(TICKS_PER_DAY * DEMO_DAYS);
  });

  it('étaler la mise en route donne exactement le même village que tout jouer d’un coup', () => {
    const chunked = new DemoVillage();
    while (!chunked.warm(1, fakeClock(1)));
    const once = new DemoVillage();
    expect(once.warm(Number.POSITIVE_INFINITY)).toBe(true);
    expect(serialize(chunked.world, 0)).toBe(serialize(once.world, 0));
    // Après 30 jours, le bot a déjà bâti quelques maisons.
    expect(once.world.s.buildings.filter((b) => b.built).length).toBeGreaterThan(3);
  });

  it('chaque démo a son propre bot (une deuxième visite au titre bâtit aussi)', () => {
    const first = new DemoVillage();
    first.warm(Number.POSITIVE_INFINITY);
    const second = new DemoVillage();
    expect(second.bot).not.toBe(first.bot);
    second.warm(Number.POSITIVE_INFINITY);
    expect(second.world.s.buildings.length).toBe(first.world.s.buildings.length);
  });
});
