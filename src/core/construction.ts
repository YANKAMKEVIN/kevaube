import { BUILDINGS } from '../data/buildings';
import { RESOURCES, type ResId } from '../data/resources';
import { missingMaterials, siteWork } from './placement';
import type { Building, Colonist, Step } from './state';
import type { World } from './world';

export function isSite(b: Building): boolean {
  return !b.built || (b.type === 'lighthouse' && b.stage < 3);
}

export function completeSite(w: World, b: Building): void {
  const d = BUILDINGS[b.type];
  if (b.type === 'lighthouse') {
    b.stage++;
    b.built = true;
    b.progress = 0;
    b.delivered = {};
    w.log(b.stage >= 3 ? 'Le Grand Phare de l’Aube est achevé ! Sa flamme brille sur tout le Val.' : `Le Grand Phare franchit l'étape ${b.stage} sur 3.`, 'story');
    w.fx.push({ kind: 'complete', x: b.x + 1, y: b.y + 1 });
    return;
  }
  b.built = true;
  b.progress = siteWork(b);
  b.delivered = {};
  w.updateArea(b.x, b.y, d.w, d.h);
  w.log(`${d.label} : construction terminée.`, 'good');
  w.fx.push({ kind: 'complete', x: b.x + d.w / 2, y: b.y + d.h / 2 });
}

/** Matériaux déjà en route vers chaque chantier (pour éviter les doublons). */
export function inTransit(w: World): Map<number, Partial<Record<ResId, number>>> {
  const m = new Map<number, Partial<Record<ResId, number>>>();
  for (const c of w.s.colonists) {
    const del = c.plan.find((s): s is Extract<Step, { k: 'deliver' }> => s.k === 'deliver');
    if (!del) continue;
    const e = m.get(del.b) ?? {};
    for (const s of c.plan) if (s.k === 'take') for (const [r, q] of s.items) e[r] = (e[r] ?? 0) + q;
    for (const [r, q] of c.carry) e[r] = (e[r] ?? 0) + q;
    m.set(del.b, e);
  }
  return m;
}

/** Plan d'un bâtisseur : livrer des matériaux ou travailler sur un chantier. */
export function planBuild(w: World, c: Colonist): Step[] | null {
  const sites = w.s.buildings.filter(isSite);
  if (sites.length === 0) return null;
  sites.sort((a, b) => priority(w, a) - priority(w, b) || dist(w, c, a) - dist(w, c, b));
  const transit = inTransit(w);
  const builders = new Map<number, number>();
  for (const o of w.s.colonists) {
    const st = o.plan.find((s) => s.k === 'work' && s.fx === 'build');
    if (st && st.k === 'work' && st.a !== undefined) builders.set(st.a, (builders.get(st.a) ?? 0) + 1);
  }
  for (const b of sites) {
    const missing = missingMaterials(b);
    const pending = transit.get(b.id) ?? {};
    const e = w.entry(b);
    for (const [r, q] of missing) {
      const left = q - (pending[r] ?? 0);
      if (left <= 0) continue;
      const avail = Math.floor(w.s.stock[r]);
      if (avail <= 0) continue;
      const qty = Math.min(left, avail, 12);
      const store = w.nearestStorage(c.x, c.y, RESOURCES[r].category);
      if (!store) continue;
      const se = w.entry(store);
      return [
        { k: 'go', x: se.x, y: se.y },
        { k: 'take', items: [[r, qty]] },
        { k: 'go', x: e.x, y: e.y },
        { k: 'deliver', b: b.id },
      ];
    }
    if (missing.length === 0) {
      const cap = b.type === 'lighthouse' ? 10 : b.type === 'field' ? 2 : 4;
      if ((builders.get(b.id) ?? 0) >= cap) continue;
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 240, fx: 'build', a: b.id },
      ];
    }
  }
  return null;
}

const PRIORITY_TYPES = new Set(['hut', 'stonehouse', 'camp', 'chopper', 'woodcutter', 'gatherer', 'fishery']);

function priority(w: World, b: Building): number {
  // Les chantiers déjà entamés passent avant, puis l'essentiel (abris, vivres).
  let p = b.progress > 0 ? 0 : 2;
  if (PRIORITY_TYPES.has(b.type)) p -= 1;
  if (w.s.priority === b.id) p -= 10;
  return p;
}

function dist(w: World, c: Colonist, b: Building): number {
  const e = w.center(b);
  return Math.abs(e.x - c.x) + Math.abs(e.y - c.y);
}
