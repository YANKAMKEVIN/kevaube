import { describe, expect, it } from 'vitest';
import { Commands } from '../src/core/commands';
import { canTrade, EVENT_IDS, forceEvent, makeCaravan } from '../src/core/events';
import { chapterStatus, checkChapter } from '../src/core/objectives';
import { available, chooseResearch, checkResearch } from '../src/core/research';
import { newBuilding } from '../src/core/placement';
import { findSpot } from '../src/core/bot';
import { CHAPTERS } from '../src/data/chapters';
import { TECHS, TECH_IDS } from '../src/data/techs';
import { BUILDINGS, BUILDING_TYPES } from '../src/data/buildings';
import { runDays, world } from './helpers';

describe('stocks', () => {
  it("l'entrepôt limite les matériaux", () => {
    const w = world();
    const room = w.capacity('goods') - w.used('goods');
    expect(w.addStock('wood', room + 500)).toBeCloseTo(room);
    expect(w.addStock('stone', 10)).toBe(0);
  });
  it('les sous-produits ne peuvent pas saturer l’entrepôt', () => {
    const w = world();
    w.addStock('leather', 1000);
    expect(w.s.stock.leather).toBeLessThanOrEqual(w.capacity('goods') * 0.25 + 1e-9);
    expect(w.addStock('wood', 5)).toBe(5);
  });
  it('take retire tout ou rien', () => {
    const w = world();
    const wood = w.s.stock.wood;
    expect(w.take({ wood: wood + 1 })).toBe(false);
    expect(w.s.stock.wood).toBe(wood);
    expect(w.take({ wood: 5 })).toBe(true);
    expect(w.s.stock.wood).toBe(wood - 5);
  });
});

describe('savoir', () => {
  it('ne propose que les techniques dont les prérequis sont acquis', () => {
    const w = world();
    for (const id of available(w)) expect(TECHS[id].requires).toEqual([]);
  });
  it('une découverte se termine quand le savoir suffit', () => {
    const w = world();
    expect(chooseResearch(w, 'farming')).toBe(true);
    w.s.research.progress = TECHS.farming.cost;
    checkResearch(w);
    expect(w.s.research.done).toContain('farming');
    expect(w.s.research.current).toBeNull();
  });
  it('le savoir en réserve est versé dans le projet choisi', () => {
    const w = world();
    w.s.knowledgeBank = 12;
    chooseResearch(w, 'farming');
    expect(w.s.research.progress).toBe(12);
    expect(w.s.knowledgeBank).toBe(0);
  });
  it('l’arbre des techniques est cohérent', () => {
    for (const id of TECH_IDS) for (const r of TECHS[id].requires) expect(TECH_IDS).toContain(r);
    for (const t of BUILDING_TYPES) {
      const tech = BUILDINGS[t].tech;
      if (tech) expect(TECH_IDS).toContain(tech);
    }
  });
});

describe('chapitres', () => {
  it('il y en a douze, chacun avec des objectifs', () => {
    expect(CHAPTERS).toHaveLength(12);
    for (const c of CHAPTERS) expect(c.goals.length).toBeGreaterThan(0);
  });
  it('le premier chapitre se valide et verse sa récompense', () => {
    const w = world();
    expect(checkChapter(w)).toBe(false);
    for (const t of ['hut', 'hut', 'woodcutter', 'gatherer'] as const) {
      const spot = findSpot(w, t)!;
      w.addBuilding(newBuilding(w, t, spot.x, spot.y, true));
    }
    expect(chapterStatus(w).every((g) => g.done)).toBe(true);
    expect(checkChapter(w)).toBe(true);
    expect(w.s.chapter).toBe(1);
  });
});

describe('événements', () => {
  for (const id of EVENT_IDS) {
    it(`« ${id} » se déroule sans erreur et la partie continue`, () => {
      const w = world({ seed: 31 });
      runDays(w, 6);
      expect(forceEvent(w, id)).toBe(true);
      runDays(w, 2);
      for (const v of Object.values(w.s.stock)) expect(Number.isFinite(v)).toBe(true);
    });
  }
  it('un événement inconnu est refusé', () => {
    expect(forceEvent(world(), 'dragon')).toBe(false);
  });
  it('les caravanes échangent au juste prix', () => {
    const w = world();
    w.s.caravan = makeCaravan(w);
    expect(w.s.caravan.offers.length).toBeGreaterThan(0);
    const i = w.s.caravan.offers.findIndex((_, k) => canTrade(w, k));
    if (i < 0) return;
    const o = w.s.caravan.offers[i]!;
    const give = w.s.stock[o.give[0]];
    expect(Commands.trade(w, i)).toBe(true);
    expect(w.s.stock[o.give[0]]).toBe(give - o.give[1]);
    expect(o.left).toBe(2);
    expect(w.s.stats.trades).toBe(1);
  });
});

describe('commandes', () => {
  it('le nombre d’ouvriers est borné', () => {
    const w = world();
    const spot = findSpot(w, 'woodcutter')!;
    const b = newBuilding(w, 'woodcutter', spot.x, spot.y, true);
    w.addBuilding(b);
    Commands.setWorkers(w, b.id, 99);
    expect(b.want).toBe(BUILDINGS.woodcutter.maxWorkers);
    Commands.setWorkers(w, b.id, -3);
    expect(b.want).toBe(0);
  });
  it('les ouvriers rejoignent un atelier achevé', () => {
    const w = world();
    const spot = findSpot(w, 'woodcutter')!;
    const b = newBuilding(w, 'woodcutter', spot.x, spot.y, true);
    w.addBuilding(b);
    Commands.setWorkers(w, b.id, 2);
    expect(b.workers.length).toBe(2);
    runDays(w, 2);
    expect(w.s.colonists.some((c) => c.workId === b.id)).toBe(true);
  });
  it('un chantier prioritaire est bâti', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const b = Commands.build(w, 'hut', spot.x, spot.y)!;
    Commands.prioritize(w, b.id);
    runDays(w, 4);
    expect(b.built).toBe(true);
  });
});
