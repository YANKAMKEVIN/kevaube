import { describe, expect, it } from 'vitest';
import { MAPS, generateMap } from '../src/core/mapgen';
import { BUSH, TERRAIN, type MapId } from '../src/core/state';
import { world } from './helpers';

const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length === b.length && Array.from(a).every((v, i) => v === b[i]);
const IDS = Object.keys(MAPS) as MapId[];

describe('génération de carte', () => {
  for (const id of IDS) {
    for (const seed of [1, 42, 1234]) {
      it(`${id} / graine ${seed} : terrain varié et départ dégagé`, () => {
        const m = generateMap(seed, id);
        const count = (t: number): number => m.terrain.reduce((n, v) => n + (v === t ? 1 : 0), 0);
        expect(count(TERRAIN.water)).toBeGreaterThan(60);
        expect(count(TERRAIN.rock)).toBeGreaterThan(30);
        expect(count(TERRAIN.ore)).toBeGreaterThan(3);
        expect(m.trees.reduce((n, v) => n + (v > 0 ? 1 : 0), 0)).toBeGreaterThan(400);
        const { x, y } = m.start;
        for (let yy = y - 2; yy <= y + 3; yy++) for (let xx = x - 2; xx <= x + 3; xx++) {
          const i = yy * 72 + xx;
          expect(m.terrain[i]).not.toBe(TERRAIN.water);
          expect(m.terrain[i]).not.toBe(TERRAIN.rock);
        }
        let bushes = 0;
        for (let yy = y - 12; yy <= y + 12; yy++) for (let xx = x - 12; xx <= x + 12; xx++) if (m.bushType[yy * 72 + xx] !== BUSH.none) bushes++;
        expect(bushes).toBeGreaterThanOrEqual(4);
      });
    }
  }

  it('est déterministe', () => {
    const a = generateMap(77, 'lac');
    const b = generateMap(77, 'lac');
    expect(same(a.terrain, b.terrain)).toBe(true);
    expect(same(a.trees, b.trees)).toBe(true);
    expect(a.start).toEqual(b.start);
  });

  it('deux graines donnent deux vallées différentes', () => {
    const a = generateMap(1, 'val');
    const b = generateMap(2, 'val');
    expect(same(a.terrain, b.terrain)).toBe(false);
  });

  it('le campement est accessible et la rivière franchissable', () => {
    for (const id of IDS) {
      const w = world({ mapId: id, seed: 9 });
      const camp = w.s.buildings[0]!;
      const e = w.entry(camp);
      // On doit pouvoir atteindre au moins 60 % des cases sèches depuis le feu.
      const seen = new Uint8Array(w.w * w.h);
      const q = [w.idx(e.x, e.y)];
      seen[q[0]!] = 1;
      for (let k = 0; k < q.length; k++) {
        const i = q[k]!;
        const x = i % w.w;
        const y = (i / w.w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = w.idx(x + dx!, y + dy!);
          if (!w.inB(x + dx!, y + dy!) || seen[j] || !(w.cost[j]! > 0)) continue;
          seen[j] = 1;
          q.push(j);
        }
      }
      const dry = w.s.terrain.reduce((n, t) => n + (t === TERRAIN.grass || t === TERRAIN.fertile || t === TERRAIN.sand ? 1 : 0), 0);
      expect(q.length / dry).toBeGreaterThan(0.6);
    }
  });
});
