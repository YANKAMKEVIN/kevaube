import { describe, expect, it } from 'vitest';
import { findSpot } from '../src/core/bot';
import { Commands } from '../src/core/commands';
import { completeSite, isSite } from '../src/core/construction';
import { canRoad, missingMaterials, newBuilding, placeRoad, removeRoad, siteCost, siteWork } from '../src/core/placement';
import { TERRAIN } from '../src/core/state';
import { BUILDINGS, LIGHTHOUSE_STAGES, LIGHTHOUSE_WORK } from '../src/data/buildings';
import type { ResId } from '../src/data/resources';
import { world } from './helpers';

describe('chantiers', () => {
  it('un chantier posé attend tous ses matériaux', () => {
    const w = world();
    const spot = findSpot(w, 'woodcutter')!;
    const b = Commands.build(w, 'woodcutter', spot.x, spot.y)!;
    expect(b).not.toBeNull();
    expect(b.built).toBe(false);
    expect(isSite(b)).toBe(true);
    const cost = Object.entries(BUILDINGS.woodcutter.cost).filter(([, q]) => (q ?? 0) > 0);
    expect(missingMaterials(b)).toHaveLength(cost.length);
  });
  it('les livraisons réduisent le manque, jusqu’à zéro', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const b = Commands.build(w, 'hut', spot.x, spot.y)!;
    for (const [r, q] of missingMaterials(b)) b.delivered[r] = q - 1;
    expect(missingMaterials(b).every(([, q]) => q === 1)).toBe(true);
    for (const [r] of missingMaterials(b)) b.delivered[r] = (b.delivered[r] ?? 0) + 1;
    expect(missingMaterials(b)).toEqual([]);
  });
  it('un chantier achevé devient un bâtiment', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const b = Commands.build(w, 'hut', spot.x, spot.y)!;
    completeSite(w, b);
    expect(b.built).toBe(true);
    expect(isSite(b)).toBe(false);
    expect(b.progress).toBe(siteWork(b));
    expect(w.countBuilt('hut')).toBe(1);
  });
  it('la durée de chantier suit les données', () => {
    const w = world();
    const b = newBuilding(w, 'hut', 5, 5);
    expect(siteWork(b)).toBeGreaterThan(0);
    expect(siteWork(b)).toBe(BUILDINGS.hut.work * 1.5);
  });
  it('raser un bâtiment achevé rend la moitié de son coût', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const b = Commands.build(w, 'hut', spot.x, spot.y)!;
    completeSite(w, b);
    const before = { ...w.s.stock };
    expect(Commands.demolish(w, b.id)).toBe(true);
    for (const [r, q] of Object.entries(BUILDINGS.hut.cost) as [ResId, number][]) expect(w.s.stock[r] - before[r]).toBe(Math.floor(q / 2));
    expect(w.building(b.id)).toBeUndefined();
  });
  it('raser un chantier rend la moitié de ce qui a été livré', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const b = Commands.build(w, 'hut', spot.x, spot.y)!;
    b.delivered = { wood: 9 };
    const wood = w.s.stock.wood;
    Commands.demolish(w, b.id);
    expect(w.s.stock.wood - wood).toBe(4);
  });
  it('le campement ne se rase pas', () => {
    const w = world();
    const camp = w.s.buildings.find((b) => b.type === 'camp')!;
    expect(Commands.demolish(w, camp.id)).toBe(false);
    expect(w.building(camp.id)).toBeDefined();
  });
  it('un habitant logé ou employé est libéré quand son bâtiment est rasé', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    const b = Commands.build(w, 'hut', spot.x, spot.y)!;
    completeSite(w, b);
    const c = w.s.colonists[0]!;
    c.homeId = b.id;
    Commands.demolish(w, b.id);
    expect(c.homeId).toBe(0);
  });
  it('on ne bâtit pas deux fois au même endroit', () => {
    const w = world();
    const spot = findSpot(w, 'hut')!;
    expect(Commands.build(w, 'hut', spot.x, spot.y)).not.toBeNull();
    expect(Commands.canBuild(w, 'hut', spot.x, spot.y).ok).toBe(false);
    expect(Commands.build(w, 'hut', spot.x, spot.y)).toBeNull();
  });
  it('hors de la carte, c’est refusé avec une raison', () => {
    const w = world();
    const chk = Commands.canBuild(w, 'hut', -3, -3);
    expect(chk.ok).toBe(false);
    expect(chk.reason).toBeTruthy();
  });
  it('une technique manquante bloque le bâtiment', () => {
    const w = world();
    const locked = (Object.keys(BUILDINGS) as (keyof typeof BUILDINGS)[]).find((t) => BUILDINGS[t].tech);
    expect(locked).toBeDefined();
    expect(Commands.canBuild(w, locked!, 10, 10).reason).toMatch(/Technique requise/);
  });
  it('le nombre de travailleurs est borné par le bâtiment', () => {
    const w = world();
    const spot = findSpot(w, 'woodcutter')!;
    const b = Commands.build(w, 'woodcutter', spot.x, spot.y)!;
    Commands.setWorkers(w, b.id, 99);
    expect(b.want).toBe(BUILDINGS.woodcutter.maxWorkers);
    Commands.setWorkers(w, b.id, -5);
    expect(b.want).toBe(0);
  });
  it('prioriser un chantier, puis annuler', () => {
    const w = world();
    Commands.prioritize(w, 7);
    expect(w.s.priority).toBe(7);
    Commands.prioritize(w, 7);
    expect(w.s.priority).toBe(0);
  });
});

describe('Grand Phare', () => {
  it('se bâtit en trois étapes au coût croissant', () => {
    const w = world();
    const b = newBuilding(w, 'lighthouse', 10, 10);
    expect(LIGHTHOUSE_STAGES).toHaveLength(3);
    for (let stage = 0; stage < 3; stage++) {
      expect(b.stage).toBe(stage);
      expect(isSite(b)).toBe(true);
      expect(siteCost(b)).toEqual(LIGHTHOUSE_STAGES[stage]);
      expect(siteWork(b)).toBe(LIGHTHOUSE_WORK[stage]! * 1.5);
      completeSite(w, b);
    }
    expect(b.stage).toBe(3);
    expect(b.built).toBe(true);
    expect(isSite(b)).toBe(false);
    expect(missingMaterials(b)).toEqual([]);
  });
});

describe('chemins', () => {
  it('se posent sur l’herbe, pas deux fois, et s’effacent', () => {
    const w = world();
    let at: { x: number; y: number } | null = null;
    for (let y = 2; y < w.h - 2 && !at; y++) for (let x = 2; x < w.w - 2 && !at; x++) if (canRoad(w, x, y) && w.s.terrain[w.idx(x, y)] === TERRAIN.grass) at = { x, y };
    expect(at).not.toBeNull();
    const { x, y } = at!;
    expect(placeRoad(w, x, y)).toBe(true);
    expect(w.s.road[w.idx(x, y)]).toBe(1);
    expect(placeRoad(w, x, y)).toBe(false);
    expect(removeRoad(w, x, y)).toBe(true);
    expect(removeRoad(w, x, y)).toBe(false);
  });
  it('jamais sur l’eau ni hors carte', () => {
    const w = world();
    const water = w.s.terrain.findIndex((t) => t === TERRAIN.water);
    expect(water).toBeGreaterThanOrEqual(0);
    expect(canRoad(w, water % w.w, Math.floor(water / w.w))).toBe(false);
    expect(placeRoad(w, -1, 0)).toBe(false);
    expect(removeRoad(w, w.w, w.h)).toBe(false);
  });
  it('un chemin rend du bois s’il traverse un grand arbre', () => {
    const w = world();
    const i = w.s.trees.findIndex((t, k) => t >= 60 && !w.occ[k] && w.s.terrain[k] !== TERRAIN.water);
    expect(i).toBeGreaterThanOrEqual(0);
    const wood = w.s.stock.wood;
    expect(placeRoad(w, i % w.w, Math.floor(i / w.w))).toBe(true);
    expect(w.s.trees[i]).toBe(0);
    expect(w.s.stock.wood).toBeGreaterThanOrEqual(wood);
  });
});
