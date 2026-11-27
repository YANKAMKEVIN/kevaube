import { BUILDINGS, type BuildingType } from '../data/buildings';
import type { TechId } from '../data/techs';
import { trade } from './events';
import { assignWorkers } from './jobs';
import { blocksAccess, canPlace, demolish, place, placeRoad, removeRoad, type PlaceCheck } from './placement';
import { chooseResearch } from './research';
import type { Building } from './state';
import type { World } from './world';

/** Actions du joueur (partagées par l'interface et le bot). */
export const Commands = {
  build(w: World, type: BuildingType, x: number, y: number): Building | null {
    if (blocksAccess(w, type, x, y)) return null;
    const b = place(w, type, x, y);
    if (b) w.log(`Chantier lancé : ${BUILDINGS[type].label}.`);
    return b;
  },
  canBuild(w: World, type: BuildingType, x: number, y: number): PlaceCheck {
    const chk = canPlace(w, type, x, y);
    if (!chk.ok) return chk;
    const blocked = blocksAccess(w, type, x, y);
    return blocked ? { ok: false, reason: blocked } : chk;
  },
  demolish(w: World, id: number): boolean {
    const b = w.building(id);
    if (!b || b.type === 'camp') return false;
    demolish(w, b);
    return true;
  },
  setWorkers(w: World, id: number, n: number): void {
    const b = w.building(id);
    if (!b) return;
    b.want = Math.max(0, Math.min(BUILDINGS[b.type].maxWorkers, Math.round(n)));
    assignWorkers(w);
  },
  research(w: World, id: TechId): boolean {
    return chooseResearch(w, id);
  },
  trade(w: World, i: number): boolean {
    return trade(w, i);
  },
  road(w: World, x: number, y: number): boolean {
    return placeRoad(w, x, y);
  },
  unroad(w: World, x: number, y: number): boolean {
    return removeRoad(w, x, y);
  },
  prioritize(w: World, id: number): void {
    w.s.priority = w.s.priority === id ? 0 : id;
  },
  setBuilders(w: World, n: number): void {
    w.s.reserveBuilders = Math.max(0, Math.min(20, Math.round(n)));
    assignWorkers(w);
  },
};
