import { RESOURCES } from '../data/resources';
import { isNight, ticksUntilHour } from './calendar';
import { isAdult } from './colonists';
import { SLEEP_HOUR, WAKE_HOUR } from './constants';
import { nearestTile, planWork, resourceLoop } from './jobs';
import { COLD_THRESHOLD } from './needs';
import { carrying } from './steps';
import { inTransit, isSite, planBuild } from './construction';
import { missingMaterials } from './placement';
import type { Building, Colonist, Step } from './state';
import type { World } from './world';

/** Choisit la prochaine activité d'un habitant dont le plan est vide. */
export function decide(w: World, c: Colonist): Step[] {
  const s = w.s;
  const cal = w.cal();
  const n = c.needs;

  if (carrying(c) > 0) {
    const res = c.carry[0]![0];
    const store = w.nearestStorage(c.x, c.y, RESOURCES[res].category) ?? w.nearestStorage(c.x, c.y, 'goods');
    if (store) {
      const e = w.entry(store);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'deposit' },
      ];
    }
    c.carry = [];
  }

  if (n.food < 18 && w.foodTotal() >= 1) {
    const store = w.nearestStorage(c.x, c.y, 'food');
    if (store) {
      const e = w.entry(store);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 30, fx: 'eat' },
      ];
    }
  }

  const threat = nearestWolf(w, c);
  if (threat < 6) return shelter(w, c, 150);

  if (n.food < 32 && w.foodTotal() >= 1) {
    const store = w.nearestStorage(c.x, c.y, 'food');
    if (store) {
      const e = w.entry(store);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 30, fx: 'eat' },
      ];
    }
  }

  if (c.sick > 0) {
    const inf = s.buildings.find((b) => b.type === 'infirmary' && b.built && b.workers.length > 0);
    const place = inf ?? home(w, c) ?? camp(w);
    if (place) {
      const e = w.entry(place);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 400, fx: 'patient', a: place.id },
      ];
    }
  }

  const night = isNight(cal.hour) || cal.hour >= SLEEP_HOUR - 1.5;
  if (night || n.rest < 12) {
    const place = home(w, c) ?? camp(w);
    if (place) {
      const e = w.entry(place);
      const t = night ? ticksUntilHour(s.tick, WAKE_HOUR) : 300;
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t, fx: 'sleep', a: place.id },
      ];
    }
  }

  if (n.warmth < 35 && w.temperature(cal) < COLD_THRESHOLD) return shelter(w, c, 150);

  if (!isAdult(c)) return play(w, c);

  const h = cal.hour;
  if (h >= 18 && n.mood < 75) {
    const tav = s.buildings.find((b) => b.type === 'tavern' && b.built && b.served > s.tick);
    if (tav && w.rng.chance(0.5)) {
      const e = w.entry(tav);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 150, fx: 'leisure', a: tav.id },
      ];
    }
  }

  if (c.workId) {
    const b = w.building(c.workId);
    if (b && b.built) {
      const p = planWork(w, c, b);
      if (p) return p;
    } else c.workId = 0;
  }

  const build = planBuild(w, c);
  if (build) return build;
  // Sans bûcheron, les bras libres ramassent eux-mêmes du bois : jamais de blocage.
  const cp = camp(w);
  const site = siteNeedingWood(w);
  if (cp && (s.stock.wood < 40 || site)) {
    const i = nearestTile(w, cp, 34, (k) => s.trees[k]! >= 60 && !w.occ[k]);
    if (i >= 0) {
      const steps = resourceLoop(w, c, cp, i, 'chop', 120, 'wood', false);
      if (site) {
        // Le bois coupé part directement au chantier : utile quand les entrepôts débordent.
        const e = w.entry(site);
        return [steps[0]!, steps[1]!, { k: 'go', x: e.x, y: e.y }, { k: 'deliver', b: site.id }];
      }
      return steps;
    }
  }
  return wander(w, c);
}

function home(w: World, c: Colonist): Building | undefined {
  const b = c.homeId ? w.building(c.homeId) : undefined;
  return b && b.built ? b : undefined;
}

function camp(w: World): Building | undefined {
  return w.s.buildings.find((b) => b.type === 'camp');
}

function shelter(w: World, c: Colonist, t: number): Step[] {
  const h = home(w, c);
  const place = h && (h.heated || !camp(w)) ? h : (camp(w) ?? h);
  if (!place) return wander(w, c);
  const e = w.entry(place);
  return [
    { k: 'go', x: e.x, y: e.y },
    { k: 'work', t, fx: 'warm', a: place.id },
  ];
}

function play(w: World, c: Colonist): Step[] {
  const base = home(w, c) ?? camp(w);
  if (!base) return wander(w, c);
  const e = w.entry(base);
  for (let k = 0; k < 6; k++) {
    const x = e.x + w.rng.int(-4, 5);
    const y = e.y + w.rng.int(-3, 4);
    if (w.inB(x, y) && w.cost[w.idx(x, y)]! > 0) {
      return [
        { k: 'go', x, y },
        { k: 'work', t: w.rng.int(60, 150), fx: 'idle' },
      ];
    }
  }
  return [{ k: 'work', t: 60, fx: 'idle' }];
}

function wander(w: World, c: Colonist): Step[] {
  const base = camp(w);
  const cx = base ? w.entry(base).x : Math.round(c.x);
  const cy = base ? w.entry(base).y : Math.round(c.y);
  for (let k = 0; k < 6; k++) {
    const x = cx + w.rng.int(-5, 6);
    const y = cy + w.rng.int(-4, 5);
    if (w.inB(x, y) && w.cost[w.idx(x, y)]! > 0) {
      return [
        { k: 'go', x, y },
        { k: 'work', t: w.rng.int(80, 170), fx: 'idle' },
      ];
    }
  }
  return [{ k: 'work', t: 60, fx: 'idle' }];
}

export function nearestWolf(w: World, c: Colonist): number {
  let best = Infinity;
  for (const wo of w.s.wolves) {
    const d = Math.hypot(wo.x - c.x, wo.y - c.y);
    if (d < best) best = d;
  }
  return best;
}

/** Chantier qui attend du bois alors que le stock n'en a plus. */
function siteNeedingWood(w: World): Building | null {
  if (w.s.stock.wood >= 4) return null;
  const transit = inTransit(w);
  for (const b of w.s.buildings) {
    if (!isSite(b)) continue;
    const need = missingMaterials(b).find(([r]) => r === 'wood');
    if (!need) continue;
    if (need[1] - (transit.get(b.id)?.wood ?? 0) > 0) return b;
  }
  return null;
}
