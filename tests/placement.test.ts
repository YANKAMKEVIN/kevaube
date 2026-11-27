import { describe, expect, it } from 'vitest';
import { Commands } from '../src/core/commands';
import { canPlace, canRoad, siteCost, siteWork } from '../src/core/placement';
import { TERRAIN } from '../src/core/state';
import { BUILDINGS } from '../src/data/buildings';
import { findSpot } from '../src/core/bot';
import { world } from './helpers';

function findTile(w: ReturnType<typeof world>, t: number): { x: number; y: number } {
  for (let y = 2; y < w.h - 2; y++) for (let x = 2; x < w.w - 2; x++) if (w.s.terrain[w.idx(x, y)] === t) return { x, y };
  throw new Error('introuvable');
}

describe('placement', () => {
  it("refuse l'eau, la roche et les cases occupées", () => {
    const w = world();
    const water = findTile(w, TERRAIN.water);
    expect(canPlace(w, 'hut', water.x, water.y).ok).toBe(false);
    const rock = findTile(w, TERRAIN.rock);
    expect(canPlace(w, 'hut', rock.x, rock.y).reason).toMatch(/roche/i);
    const camp = w.s.buildings[0]!;
    expect(canPlace(w, 'hut', camp.x, camp.y).reason).toMatch(/occupé/);
  });

  it('bloque les bâtiments non découverts', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    expect(canPlace(w, 'stonehouse', spot.x, spot.y).ok).toBe(false);
    w.s.research.done.push('masonry');
    expect(canPlace(w, 'stonehouse', spot.x, spot.y).ok).toBe(true);
  });

  it('exige l’eau pour le pêcheur et la roche pour la carrière', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const far = canPlace(w, 'fishery', spot.x, spot.y);
    if (!far.ok) expect(far.reason).toMatch(/eau/);
    expect(findSpot(w, 'fishery')).not.toBeNull();
    expect(findSpot(w, 'quarry')).not.toBeNull();
  });

  it('pose un chantier, puis le rase en rendant la moitié du coût', () => {
    const w = world();
    const spot = findSpot(w, 'storehouse')!;
    const b = Commands.build(w, 'storehouse', spot.x, spot.y)!;
    expect(b).not.toBeNull();
    expect(b.built).toBe(false);
    expect(w.occ[w.idx(spot.x, spot.y)]).toBe(b.id);
    b.built = true;
    const wood = w.s.stock.wood;
    expect(Commands.demolish(w, b.id)).toBe(true);
    expect(w.s.stock.wood).toBe(wood + Math.floor(BUILDINGS.storehouse.cost.wood! / 2));
    expect(w.occ[w.idx(spot.x, spot.y)]).toBe(0);
  });

  it('ne rase jamais le feu du campement', () => {
    const w = world();
    expect(Commands.demolish(w, w.s.buildings[0]!.id)).toBe(false);
  });

  it('un seul Grand Phare', () => {
    const w = world();
    w.s.research.done.push('astronomy' as never);
    const spot = findSpot(w, 'lighthouse');
    if (!spot) return;
    w.s.research.done.push(...(Object.values(BUILDINGS).map((d) => d.tech).filter(Boolean) as never[]));
    Commands.build(w, 'lighthouse', spot.x, spot.y);
    const other = findSpot(w, 'hut')!;
    expect(canPlace(w, 'lighthouse', other.x, other.y).reason).toMatch(/seul/);
  });

  it('trace et efface les chemins, qui accélèrent la marche', () => {
    const w = world();
    const camp = w.s.buildings[0]!;
    const e = w.entry(camp);
    const x = e.x + 2;
    const y = e.y + 1;
    if (!canRoad(w, x, y)) return;
    const before = w.cost[w.idx(x, y)]!;
    expect(Commands.road(w, x, y)).toBe(true);
    expect(w.cost[w.idx(x, y)]!).toBeLessThan(before);
    expect(Commands.road(w, x, y)).toBe(false);
    expect(Commands.unroad(w, x, y)).toBe(true);
    expect(w.s.road[w.idx(x, y)]).toBe(0);
  });

  it('un chantier a un coût et une charge de travail', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const b = Commands.build(w, 'storehouse', spot.x, spot.y)!;
    expect(siteWork(b)).toBeGreaterThan(0);
    expect(siteCost(b)).toEqual(BUILDINGS.storehouse.cost);
  });
});
