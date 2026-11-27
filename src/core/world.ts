import { BUILDINGS, type BuildingType } from '../data/buildings';
import { RESOURCES, RES_IDS, type ResCategory, type ResId, type ResMap } from '../data/resources';
import type { TechId } from '../data/techs';
import { baseTemperature, calendar, dailySwing, type CalendarInfo } from './calendar';
import { MAPS } from './mapgen';
import { PathFinder } from './path';
import { Rng } from './rng';
import { TERRAIN, type Building, type Colonist, type GameState, type LogEntry } from './state';

const DIFF_COLD = { douce: 2, rude: 0, implacable: -3 } as const;

/**
 * Enveloppe autour de l'état sérialisable : caches dérivés (occupation,
 * coûts de déplacement, réservations) et requêtes communes.
 */
/** Part maximale de la capacité qu'un sous-produit peut occuper. */
/** Rondins et bûches que le tas de bois du campement garde hors entrepôt. */
export const WOODPILE = 60;

export const BYPRODUCT_SHARE: Partial<Record<ResId, number>> = { leather: 0.25, herbs: 0.25, ore: 0.3, clothes: 0.3, tools: 0.3 };

export class World {
  readonly occ: Int32Array;
  readonly cost: Float32Array;
  readonly reserved: Int32Array;
  readonly pf: PathFinder;
  readonly rng: Rng;
  private bmap = new Map<number, Building>();
  private cmap = new Map<number, Colonist>();
  /** Événements émis pendant la tick (sons, effets visuels). */
  fx: { kind: string; x: number; y: number }[] = [];
  /** Production cumulée par type de bâtiment (statistiques, non sauvegardée). */
  produced: Record<string, number> = {};
  /** Cibles jugées inaccessibles récemment (tuile → tick d'expiration). */
  unreachable = new Map<number, number>();

  isUnreachable(i: number): boolean {
    const t = this.unreachable.get(i);
    if (t === undefined) return false;
    if (t < this.s.tick) {
      this.unreachable.delete(i);
      return false;
    }
    return true;
  }

  constructor(public s: GameState) {
    const n = s.w * s.h;
    this.occ = new Int32Array(n);
    this.cost = new Float32Array(n);
    this.reserved = new Int32Array(n);
    this.pf = new PathFinder(s.w, s.h, this.cost);
    this.rng = new Rng(1);
    this.rng.setState(s.rng);
    const u = s.unreach ?? [];
    for (let k = 0; k + 1 < u.length; k += 2) this.unreachable.set(u[k]!, u[k + 1]!);
    this.rebuild();
  }

  /** Recalcule tous les caches après chargement ou grosse modification. */
  rebuild(): void {
    this.bmap.clear();
    this.cmap.clear();
    this.occ.fill(0);
    for (const b of this.s.buildings) {
      this.bmap.set(b.id, b);
      this.stamp(b, b.id);
    }
    for (const c of this.s.colonists) this.cmap.set(c.id, c);
    for (let i = 0; i < this.cost.length; i++) this.updateCost(i);
    this.reserved.fill(0);
    for (const c of this.s.colonists) {
      for (const st of c.plan) {
        if (st.k === 'work' && (st.fx === 'chop' || st.fx === 'mine' || st.fx === 'gather' || st.fx === 'plant') && st.a !== undefined) {
          this.reserved[st.a] = c.id;
        }
      }
    }
  }

  get w(): number {
    return this.s.w;
  }
  get h(): number {
    return this.s.h;
  }

  idx(x: number, y: number): number {
    return y * this.s.w + x;
  }
  inB(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.s.w && y < this.s.h;
  }

  stamp(b: Building, value: number): void {
    const d = BUILDINGS[b.type];
    for (let y = b.y; y < b.y + d.h; y++) {
      for (let x = b.x; x < b.x + d.w; x++) {
        if (this.inB(x, y)) this.occ[this.idx(x, y)] = value;
      }
    }
  }

  updateCost(i: number): void {
    const s = this.s;
    const t = s.terrain[i];
    let c = 1;
    if (t === TERRAIN.water || t === TERRAIN.rock || t === TERRAIN.ore) c = 0;
    else if (t === TERRAIN.sand) c = 1.15;
    const bid = this.occ[i]!;
    if (c > 0 && bid) {
      const b = this.bmap.get(bid);
      c = b && BUILDINGS[b.type].walkable ? 1.1 : 0;
    }
    if (c > 0) {
      if (s.road[i]) c = 0.6;
      else if (s.trees[i]! > 40) c = 1.5;
      else if (s.trees[i]! > 0) c = 1.15;
    }
    this.cost[i] = c;
  }

  updateArea(x0: number, y0: number, w: number, h: number): void {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) if (this.inB(x, y)) this.updateCost(this.idx(x, y));
    }
  }

  building(id: number): Building | undefined {
    return this.bmap.get(id);
  }
  colonist(id: number): Colonist | undefined {
    return this.cmap.get(id);
  }

  addBuilding(b: Building): void {
    this.s.buildings.push(b);
    this.bmap.set(b.id, b);
    this.stamp(b, b.id);
    const d = BUILDINGS[b.type];
    this.updateArea(b.x, b.y, d.w, d.h);
  }

  removeBuilding(b: Building): void {
    this.s.buildings = this.s.buildings.filter((o) => o.id !== b.id);
    this.bmap.delete(b.id);
    this.stamp(b, 0);
    const d = BUILDINGS[b.type];
    this.updateArea(b.x, b.y, d.w, d.h);
  }

  addColonist(c: Colonist): void {
    this.s.colonists.push(c);
    this.cmap.set(c.id, c);
  }

  removeColonist(c: Colonist): void {
    this.s.colonists = this.s.colonists.filter((o) => o.id !== c.id);
    this.cmap.delete(c.id);
    for (let i = 0; i < this.reserved.length; i++) if (this.reserved[i] === c.id) this.reserved[i] = 0;
  }

  newId(): number {
    return this.s.nextId++;
  }

  cal(): CalendarInfo {
    return calendar(this.s.tick);
  }

  temperature(c: CalendarInfo = this.cal()): number {
    let t = baseTemperature(c.yearFrac) + dailySwing(c.dayFrac) + MAPS[this.s.mapId].cold + DIFF_COLD[this.s.difficulty];
    for (const e of this.s.events) {
      if (e.id === 'blizzard') t -= 12;
      if (e.id === 'heatwave') t += 8;
    }
    return t;
  }

  hasTech(id: TechId): boolean {
    return this.s.research.done.includes(id);
  }

  hasEvent(id: string): boolean {
    return this.s.events.some((e) => e.id === id);
  }

  /** Case d'accès devant un bâtiment (là où les habitants se rendent). */
  entry(b: Building): { x: number; y: number } {
    const d = BUILDINGS[b.type];
    if (d.walkable) return { x: b.x + (d.w >> 1), y: b.y + (d.h >> 1) };
    const cands: [number, number][] = [
      [b.x + (d.w >> 1), b.y + d.h],
      [b.x + d.w - 1, b.y + d.h],
      [b.x, b.y + d.h],
      [b.x + d.w, b.y + (d.h >> 1)],
      [b.x - 1, b.y + (d.h >> 1)],
      [b.x + (d.w >> 1), b.y - 1],
    ];
    for (const [x, y] of cands) {
      if (this.inB(x, y) && this.cost[this.idx(x, y)]! > 0) return { x, y };
    }
    return { x: b.x + (d.w >> 1), y: b.y + d.h };
  }

  center(b: Building): { x: number; y: number } {
    const d = BUILDINGS[b.type];
    return { x: b.x + d.w / 2, y: b.y + d.h / 2 };
  }

  builtOf(type: BuildingType): Building[] {
    return this.s.buildings.filter((b) => b.type === type && b.built);
  }

  countBuilt(type: BuildingType): number {
    let n = 0;
    for (const b of this.s.buildings) if (b.type === type && b.built) n++;
    return n;
  }

  /* ------------------------------ stocks ------------------------------ */

  capacity(cat: ResCategory): number {
    let cap = 0;
    for (const b of this.s.buildings) {
      if (!b.built) continue;
      const st = BUILDINGS[b.type].storage;
      if (st) cap += st[cat];
    }
    return cap;
  }

  used(cat: ResCategory): number {
    let u = 0;
    for (const id of RES_IDS) if (RESOURCES[id].category === cat) u += this.s.stock[id];
    return u;
  }

  /** Ajoute au stock dans la limite de la capacité ; renvoie la quantité ajoutée. */
  addStock(res: ResId, qty: number): number {
    const cat = RESOURCES[res].category;
    const cap = this.capacity(cat);
    let room = Math.max(0, cap - this.used(cat));
    // Les sous-produits (peaux, herbes, minerai…) ne peuvent pas étouffer l'entrepôt.
    if (BYPRODUCT_SHARE[res]) room = Math.min(room, Math.max(0, cap * BYPRODUCT_SHARE[res]! - this.s.stock[res]));
    // Le tas de bois du campement garde toujours une place pour les rondins et les bûches.
    if (res === 'wood' || res === 'firewood') room = Math.max(room, WOODPILE - this.s.stock[res]);
    const add = Math.min(room, qty);
    this.s.stock[res] += add;
    return add;
  }

  has(items: ResMap | [ResId, number][]): boolean {
    const list = Array.isArray(items) ? items : (Object.entries(items) as [ResId, number][]);
    return list.every(([r, q]) => this.s.stock[r] >= q - 1e-9);
  }

  take(items: ResMap | [ResId, number][]): boolean {
    const list = Array.isArray(items) ? items : (Object.entries(items) as [ResId, number][]);
    if (!this.has(list)) return false;
    for (const [r, q] of list) this.s.stock[r] = Math.max(0, this.s.stock[r] - q);
    return true;
  }

  foodTotal(): number {
    let f = 0;
    for (const id of RES_IDS) if (RESOURCES[id].food > 0) f += this.s.stock[id];
    return f;
  }

  /** Bâtiment de stockage le plus proche acceptant cette catégorie. */
  nearestStorage(x: number, y: number, cat: ResCategory): Building | null {
    let best: Building | null = null;
    let bd = Infinity;
    for (const b of this.s.buildings) {
      if (!b.built) continue;
      const st = BUILDINGS[b.type].storage;
      if (!st || st[cat] <= 0) continue;
      const c = this.center(b);
      const d = Math.abs(c.x - x) + Math.abs(c.y - y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  log(text: string, tone: LogEntry['tone'] = 'info'): void {
    this.s.log.push({ t: this.s.tick, text, tone });
    if (this.s.log.length > 120) this.s.log.splice(0, this.s.log.length - 120);
  }

  adults(): Colonist[] {
    return this.s.colonists.filter((c) => c.age >= 14);
  }

  syncRng(): void {
    this.s.rng = this.rng.getState();
    const u: number[] = [];
    for (const [i, t] of this.unreachable) if (t >= this.s.tick) u.push(i, t);
    this.s.unreach = u;
  }
}
