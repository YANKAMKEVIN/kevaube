import { BUILDINGS, LIGHTHOUSE_STAGES, LIGHTHOUSE_WORK, type BuildingType } from '../data/buildings';
import type { ResId, ResMap } from '../data/resources';
import { TECHS } from '../data/techs';
import { TERRAIN, type Building } from './state';
import type { World } from './world';

export interface PlaceCheck {
  ok: boolean;
  reason?: string;
}

export function isUnlocked(w: World, type: BuildingType): boolean {
  const t = BUILDINGS[type].tech;
  return !t || w.hasTech(t);
}

export function canPlace(w: World, type: BuildingType, x: number, y: number): PlaceCheck {
  const d = BUILDINGS[type];
  if (type === 'camp') return { ok: false, reason: 'Le campement existe déjà.' };
  if (!isUnlocked(w, type)) return { ok: false, reason: `Technique requise : ${TECHS[d.tech!].label}.` };
  if (d.unique && w.s.buildings.some((b) => b.type === type)) return { ok: false, reason: 'Un seul exemplaire possible.' };
  for (let yy = y; yy < y + d.h; yy++) {
    for (let xx = x; xx < x + d.w; xx++) {
      if (!w.inB(xx, yy) || xx === 0 || yy === 0 || xx === w.w - 1 || yy === w.h - 1) return { ok: false, reason: 'Hors de la vallée.' };
      const i = w.idx(xx, yy);
      const t = w.s.terrain[i];
      if (t === TERRAIN.water) return { ok: false, reason: "Impossible de bâtir sur l'eau." };
      if (t === TERRAIN.rock || t === TERRAIN.ore) return { ok: false, reason: 'La roche bloque le chantier.' };
      if (w.occ[i]) return { ok: false, reason: 'Emplacement déjà occupé.' };
    }
  }
  if (!d.walkable) {
    const ex = x + (d.w >> 1);
    const ey = y + d.h;
    if (!w.inB(ex, ey)) return { ok: false, reason: "Pas d'accès devant l'entrée." };
    const ei = w.idx(ex, ey);
    const et = w.s.terrain[ei];
    if (w.occ[ei] || et === TERRAIN.water || et === TERRAIN.rock || et === TERRAIN.ore) {
      return { ok: false, reason: "L'entrée (en bas) doit rester dégagée." };
    }
  }
  if (d.needsWater && !touches(w, x, y, d.w, d.h, (t) => t === TERRAIN.water)) {
    return { ok: false, reason: "Doit toucher l'eau." };
  }
  if (d.needsRock) {
    const kind = d.needsRock === 'ore' ? TERRAIN.ore : TERRAIN.rock;
    if (countNear(w, x + d.w / 2, y + d.h / 2, d.radius ?? 8, kind) < 3) {
      return { ok: false, reason: d.needsRock === 'ore' ? 'Aucune veine de fer à portée.' : 'Aucune roche à portée.' };
    }
  }
  return { ok: true };
}

/** Cases accessibles à pied depuis l'entrée du campement (parcours en largeur). */
export function reachMap(w: World): Uint8Array {
  const out = new Uint8Array(w.w * w.h);
  const camp = w.s.buildings.find((b) => b.type === 'camp');
  if (!camp) return out.fill(1);
  const e = w.entry(camp);
  const q = [w.idx(e.x, e.y)];
  out[q[0]!] = 1;
  for (let k = 0; k < q.length; k++) {
    const i = q[k]!;
    const x = i % w.w;
    const y = (i / w.w) | 0;
    for (let n = 0; n < 4; n++) {
      const nx = x + (n === 0 ? 1 : n === 1 ? -1 : 0);
      const ny = y + (n === 2 ? 1 : n === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w.w || ny >= w.h) continue;
      const j = ny * w.w + nx;
      if (out[j] || !(w.cost[j]! > 0)) continue;
      out[j] = 1;
      q.push(j);
    }
  }
  return out;
}

/**
 * Vérifie qu'un nouveau bâtiment n'enferme ni sa propre entrée ni celle d'un voisin.
 * Renvoie la raison du refus, ou null.
 */
export function blocksAccess(w: World, type: BuildingType, x: number, y: number): string | null {
  const d = BUILDINGS[type];
  if (d.walkable) return null;
  const before = reachMap(w);
  const saved: [number, number][] = [];
  for (let yy = y; yy < y + d.h; yy++) {
    for (let xx = x; xx < x + d.w; xx++) {
      const i = w.idx(xx, yy);
      saved.push([i, w.cost[i]!]);
      w.cost[i] = 0;
    }
  }
  const after = reachMap(w);
  // Même ordre que World.entry : la première case praticable sert d'entrée et doit être atteignable.
  const cands: [number, number][] = [
    [x + (d.w >> 1), y + d.h],
    [x + d.w - 1, y + d.h],
    [x, y + d.h],
    [x + d.w, y + (d.h >> 1)],
    [x - 1, y + (d.h >> 1)],
    [x + (d.w >> 1), y - 1],
  ];
  const first = cands.find(([a, b]) => w.inB(a, b) && w.cost[w.idx(a, b)]! > 0);
  const own = !!first && after[w.idx(first[0], first[1])] === 1;
  for (const [i, c] of saved) w.cost[i] = c;
  if (!own) return "L'entrée serait inaccessible depuis le village.";
  for (const b of w.s.buildings) {
    if (BUILDINGS[b.type].walkable) continue;
    const e = w.entry(b);
    const i = w.idx(e.x, e.y);
    if (before[i] && !after[i]) return `Cela bloquerait l'accès : ${BUILDINGS[b.type].label}.`;
  }
  return null;
}

function touches(w: World, x: number, y: number, bw: number, bh: number, pred: (t: number) => boolean): boolean {
  for (let yy = y - 1; yy <= y + bh; yy++) {
    for (let xx = x - 1; xx <= x + bw; xx++) {
      const inside = xx >= x && xx < x + bw && yy >= y && yy < y + bh;
      if (inside || !w.inB(xx, yy)) continue;
      if (pred(w.s.terrain[w.idx(xx, yy)]!)) return true;
    }
  }
  return false;
}

export function countNear(w: World, cx: number, cy: number, r: number, kind: number): number {
  let n = 0;
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (!w.inB(x, y)) continue;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r2) continue;
      if (w.s.terrain[w.idx(x, y)] === kind) n++;
    }
  }
  return n;
}

export function newBuilding(w: World, type: BuildingType, x: number, y: number, built = false): Building {
  const d = BUILDINGS[type];
  return {
    id: w.newId(),
    type,
    x,
    y,
    built,
    progress: built ? d.work : 0,
    delivered: {},
    want: d.maxWorkers,
    workers: [],
    residents: [],
    fire: 0,
    heated: false,
    pool: 70,
    field: type === 'field' ? Array.from({ length: d.w * d.h }, () => ({ s: 0, g: 0 })) : null,
    stage: 0,
    served: 0,
  };
}

/** Pose un chantier. Les arbres et buissons du terrain sont dégagés. */
export function place(w: World, type: BuildingType, x: number, y: number): Building | null {
  if (!canPlace(w, type, x, y).ok) return null;
  const d = BUILDINGS[type];
  let wood = 0;
  for (let yy = y; yy < y + d.h; yy++) {
    for (let xx = x; xx < x + d.w; xx++) {
      const i = w.idx(xx, yy);
      if (w.s.trees[i]! >= 60) wood += 2;
      w.s.trees[i] = 0;
      w.s.bushType[i] = 0;
      w.s.bushAmt[i] = 0;
      if (type !== 'field') w.s.road[i] = 0;
      w.reserved[i] = 0;
    }
  }
  if (wood) w.addStock('wood', wood);
  const b = newBuilding(w, type, x, y);
  w.addBuilding(b);
  return b;
}

export function demolish(w: World, b: Building): void {
  if (b.type === 'camp') return;
  const d = BUILDINGS[b.type];
  // Rend la moitié des matériaux livrés (ou du coût si achevé).
  const src = b.built ? d.cost : b.delivered;
  for (const [r, q] of Object.entries(src)) w.addStock(r as ResId, Math.floor((q ?? 0) / 2));
  for (const c of w.s.colonists) {
    if (c.homeId === b.id) c.homeId = 0;
    if (c.workId === b.id) c.workId = 0;
    if (c.plan.some((st) => ('b' in st && st.b === b.id) || (st.k === 'work' && st.a === b.id && (st.fx === 'build' || st.fx === 'convert')))) {
      c.plan = [];
      c.path = [];
    }
  }
  w.removeBuilding(b);
}

export function canRoad(w: World, x: number, y: number): boolean {
  if (!w.inB(x, y)) return false;
  const i = w.idx(x, y);
  const t = w.s.terrain[i];
  return !w.occ[i] && t !== TERRAIN.water && t !== TERRAIN.rock && t !== TERRAIN.ore && !w.s.road[i];
}

export function placeRoad(w: World, x: number, y: number): boolean {
  if (!canRoad(w, x, y)) return false;
  const i = w.idx(x, y);
  w.s.road[i] = 1;
  if (w.s.trees[i]! >= 60) w.addStock('wood', 2);
  w.s.trees[i] = 0;
  w.s.bushType[i] = 0;
  w.updateCost(i);
  return true;
}

export function removeRoad(w: World, x: number, y: number): boolean {
  if (!w.inB(x, y)) return false;
  const i = w.idx(x, y);
  if (!w.s.road[i]) return false;
  w.s.road[i] = 0;
  w.updateCost(i);
  return true;
}

/** Coût restant à livrer pour un chantier (ou l'étape en cours du Phare). */
export function siteCost(b: Building): ResMap {
  if (b.type === 'lighthouse') return LIGHTHOUSE_STAGES[b.stage] ?? {};
  return BUILDINGS[b.type].cost;
}

/** Les durées de chantier des données sont exprimées pour une journée de 600 ticks. */
export const BUILD_WORK_SCALE = 1.5;

export function siteWork(b: Building): number {
  if (b.type === 'lighthouse') return (LIGHTHOUSE_WORK[b.stage] ?? 1) * BUILD_WORK_SCALE;
  return BUILDINGS[b.type].work * BUILD_WORK_SCALE;
}

export function missingMaterials(b: Building): [ResId, number][] {
  const out: [ResId, number][] = [];
  for (const [r, q] of Object.entries(siteCost(b)) as [ResId, number][]) {
    const left = q - (b.delivered[r] ?? 0);
    if (left > 0) out.push([r, left]);
  }
  return out;
}
