import { describe, expect, it } from 'vitest';
import { Commands } from '../src/core/commands';
import { blocksAccess, reachMap } from '../src/core/placement';
import { findSpot } from '../src/core/bot';
import { BUILDINGS } from '../src/data/buildings';
import { world } from './helpers';

describe('accès aux bâtiments', () => {
  it('le campement est atteignable', () => {
    const w = world();
    const camp = w.s.buildings[0]!;
    const e = w.entry(camp);
    expect(reachMap(w)[w.idx(e.x, e.y)]).toBe(1);
  });
  it("refuse un bâtiment posé devant l'entrée d'un autre", () => {
    const w = world();
    const camp = w.s.buildings[0]!;
    const e = w.entry(camp);
    // Une cabane juste sous l'entrée du feu bloque l'accès ou est refusée pour cette raison.
    const chk = Commands.canBuild(w, 'hut', e.x - 1, e.y);
    expect(chk.ok).toBe(false);
  });
  it('les emplacements choisis par le bot ne bloquent jamais un accès', () => {
    const w = world({ seed: 17 });
    for (const t of ['hut', 'hut', 'hut', 'woodcutter', 'gatherer', 'storehouse', 'hut', 'hut'] as const) {
      const spot = findSpot(w, t)!;
      expect(blocksAccess(w, t, spot.x, spot.y)).toBeNull();
      const b = Commands.build(w, t, spot.x, spot.y)!;
      b.built = true;
      w.updateArea(b.x, b.y, BUILDINGS[t].w, BUILDINGS[t].h);
    }
    const reach = reachMap(w);
    for (const b of w.s.buildings) {
      const e = w.entry(b);
      expect(reach[w.idx(e.x, e.y)]).toBe(1);
    }
  });
});
