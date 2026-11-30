import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { Bot, findSpot } from '../src/core/bot';
import { DRY_TREES, isDry, matureAround, productiveWoodcutters } from '../src/core/bot-wood';
import { newBuilding } from '../src/core/placement';
import type { Building } from '../src/core/state';
import type { World } from '../src/core/world';
import { world } from './helpers';

function built(w: World, type: 'woodcutter' | 'forester' | 'quarry', at?: { x: number; y: number }): Building {
  const spot = at ?? findSpot(w, type)!;
  const b = newBuilding(w, type, spot.x, spot.y, true);
  w.addBuilding(b);
  return b;
}

/** Abat tous les arbres dans le rayon de travail de la cabane (forêt épuisée). */
function clearForest(w: World, b: Building): void {
  const d = BUILDINGS[b.type];
  const r = (d.radius ?? 10) + 1;
  for (let y = b.y - r; y <= b.y + d.h + r; y++) {
    for (let x = b.x - r; x <= b.x + d.w + r; x++) if (w.inB(x, y)) w.s.trees[w.idx(x, y)] = 0;
  }
}

function dropSites(w: World): void {
  w.s.buildings = w.s.buildings.filter((b) => b.built);
}

/** Fait réfléchir le bot une fois (il ne réfléchit qu'une fois tous les 50 tics). */
function think(w: World, bot = new Bot()): Bot {
  bot.think(w);
  return bot;
}

describe('bot : forêt épuisée', () => {
  it('compte les arbres mûrs dans le rayon de la cabane', () => {
    const w = world();
    const b = built(w, 'woodcutter');
    expect(matureAround(w, b)).toBeGreaterThanOrEqual(DRY_TREES);
    expect(isDry(w, b)).toBe(false);
    clearForest(w, b);
    expect(matureAround(w, b)).toBe(0);
    expect(isDry(w, b)).toBe(true);
  });

  it('les jeunes arbres ne comptent pas : seuls les arbres abattables (≥ 75) comptent', () => {
    const w = world();
    const b = built(w, 'woodcutter');
    clearForest(w, b);
    const d = BUILDINGS.woodcutter;
    for (let k = 0; k < 10; k++) w.s.trees[w.idx(b.x + d.w + 2, b.y + k - 4)] = 40;
    expect(matureAround(w, b)).toBe(0);
    for (let k = 0; k < 10; k++) w.s.trees[w.idx(b.x + d.w + 2, b.y + k - 4)] = 80;
    expect(matureAround(w, b)).toBe(10);
  });

  it('une cabane épuisée ne compte pas comme productive', () => {
    const w = world();
    const a = built(w, 'woodcutter');
    expect(productiveWoodcutters(w)).toBe(1);
    clearForest(w, a);
    expect(productiveWoodcutters(w)).toBe(0);
  });

  it('le bot bâtit une nouvelle cabane quand la sienne est épuisée', () => {
    const w = world();
    w.s.stock.wood = 200;
    w.s.stock.stone = 100;
    dropSites(w); // le bot ne lance pas plus de 3 chantiers à la fois
    const a = built(w, 'woodcutter');
    clearForest(w, a);
    // Le bot pose d'abord ce qui manque (cueillette, pêche, maisons) : on achève ses chantiers au fur et à mesure.
    const bot = new Bot();
    for (let k = 0; k < 12 && !bot.placed.includes('woodcutter'); k++) {
      w.s.tick += 50;
      think(w, bot);
      for (const b of w.s.buildings) if (b.type !== 'woodcutter') b.built = true;
    }
    const woodcutters = w.s.buildings.filter((b) => b.type === 'woodcutter');
    expect(woodcutters.length).toBe(2);
    expect(bot.placed).toContain('woodcutter');
    const fresh = woodcutters.find((b) => b !== a)!;
    expect(isDry(w, fresh)).toBe(false);
  });

  it('les bûcherons quittent la cabane épuisée dès qu’une cabane productive existe', () => {
    const w = world();
    const a = built(w, 'woodcutter');
    clearForest(w, a);
    built(w, 'woodcutter', findSpot(w, 'woodcutter')!);
    expect(productiveWoodcutters(w)).toBeGreaterThan(0);
    think(w);
    expect(a.want).toBe(0);
  });

  it('sans autre cabane productive, la cabane épuisée garde ses bûcherons', () => {
    const w = world();
    const a = built(w, 'woodcutter');
    clearForest(w, a);
    w.s.stock.wood = 0; // pas de quoi bâtir une remplaçante
    think(w);
    expect(a.want).toBeGreaterThan(0);
  });

  it('une cabane épuisée sans forestier est rasée une fois remplacée', () => {
    const w = world();
    const a = built(w, 'woodcutter');
    clearForest(w, a);
    built(w, 'woodcutter', findSpot(w, 'woodcutter')!);
    w.s.tick = 1200 * 3; // le ménage du bot a lieu une fois par jour
    think(w);
    expect(w.building(a.id)).toBeUndefined();
  });

  it('une cabane épuisée avec un forestier voisin est gardée (la forêt repousse)', () => {
    const w = world();
    const a = built(w, 'woodcutter');
    clearForest(w, a);
    built(w, 'woodcutter', findSpot(w, 'woodcutter')!);
    built(w, 'forester', findSpot(w, 'forester')!);
    const fo = w.s.buildings.find((b) => b.type === 'forester')!;
    if (Math.hypot(fo.x - a.x, fo.y - a.y) >= 7) {
      // Le forestier s'est posé ailleurs : on le rapproche pour ce cas précis.
      fo.x = a.x + 3;
      fo.y = a.y;
    }
    w.s.tick = 1200 * 3;
    think(w);
    expect(w.building(a.id)).toBeDefined();
  });

  it('le forestier se pose au pied d’une cabane de bûcheron', () => {
    const w = world();
    const a = built(w, 'woodcutter');
    const spot = findSpot(w, 'forester')!;
    expect(Math.hypot(spot.x - a.x, spot.y - a.y)).toBeLessThan(8);
  });
});

describe('bot : bâtisseurs', () => {
  it('chantier en attente et personne de libre : forestiers et carriers sont rappelés', () => {
    const w = world();
    w.s.stock.stone = 200;
    const fo = built(w, 'forester');
    const qu = built(w, 'quarry');
    // Tout le monde a un emploi et un chantier attend.
    for (const c of w.s.colonists) c.workId = fo.id;
    const site = newBuilding(w, 'hut', findSpot(w, 'hut')!.x, findSpot(w, 'hut')!.y, false);
    w.addBuilding(site);
    think(w);
    expect(fo.want).toBe(0);
    expect(qu.want).toBe(0);
  });

  it('sans chantier, le forestier travaille normalement', () => {
    const w = world();
    const fo = built(w, 'forester');
    dropSites(w);
    think(w);
    expect(fo.want).toBe(BUILDINGS.forester.maxWorkers);
  });
});
