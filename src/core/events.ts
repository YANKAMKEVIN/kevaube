import { BUILDINGS } from '../data/buildings';
import { RESOURCES, type ResId } from '../data/resources';
import { addMemory, isAdult, makeColonist } from './colonists';
import { DAYS_PER_YEAR, TICKS_PER_DAY } from './constants';
import { averageMood, housingCapacity } from './population';
import type { Caravan, TradeOffer } from './state';
import { spawnWolves } from './wolves';
import type { World } from './world';

const DIFF_FREQ = { douce: 0.6, rude: 1, implacable: 1.5 } as const;

interface EventDef {
  id: string;
  /** Poids relatif (0 = impossible maintenant). */
  weight: (w: World) => number;
  run: (w: World) => void;
}

function startEvent(w: World, id: string, days: number, data?: number): void {
  w.s.events.push({ id, until: w.s.tick + days * TICKS_PER_DAY, data });
}

const EVENTS: EventDef[] = [
  {
    id: 'migrants',
    weight: (w) => {
      const free = housingCapacity(w) - w.s.colonists.length;
      if (w.s.colonists.length < 5 || averageMood(w) < 45 || w.foodTotal() < w.s.colonists.length * 12) return 0;
      return free >= 2 ? 1.6 : 0.3;
    },
    run: (w) => {
      const n = w.rng.int(2, 5);
      const camp = w.s.buildings.find((b) => b.type === 'camp');
      const e = camp ? w.entry(camp) : { x: w.w >> 1, y: w.h >> 1 };
      for (let k = 0; k < n; k++) {
        const c = makeColonist(w, { x: e.x, y: e.y, age: w.rng.range(16, 40) });
        c.needs.food = 50;
        w.addColonist(c);
      }
      w.s.stats.arrivals += n;
      w.log(`${n} voyageurs épuisés demandent asile. Le Val les accueille.`, 'good');
      w.fx.push({ kind: 'arrival', x: e.x, y: e.y });
    },
  },
  {
    id: 'wolves',
    weight: (w) => {
      const c = w.cal();
      if (c.day < 20) return 0;
      return c.season >= 2 ? 2.2 : 0.7;
    },
    run: (w) => {
      const c = w.cal();
      const n = 2 + Math.min(4, Math.floor(c.year / 2)) + (w.s.difficulty === 'implacable' ? 1 : 0);
      spawnWolves(w, n);
      w.log(`Une meute de ${n} loups rôde aux lisières. Rentrez les enfants !`, 'bad');
    },
  },
  {
    id: 'blizzard',
    weight: (w) => (w.cal().season === 3 && !w.hasEvent('blizzard') ? 2.5 : 0),
    run: (w) => {
      startEvent(w, 'blizzard', 2);
      w.log('Un blizzard s’abat sur le Val : le froid devient mortel dehors.', 'bad');
    },
  },
  {
    id: 'drought',
    weight: (w) => (w.cal().season === 1 && !w.hasEvent('drought') && w.s.buildings.some((b) => b.type === 'field') ? 1.2 : 0),
    run: (w) => {
      startEvent(w, 'drought', 4);
      w.log('Sécheresse : les épis jaunissent, la récolte poussera deux fois moins vite.', 'bad');
    },
  },
  {
    id: 'heatwave',
    weight: (w) => (w.cal().season === 1 && !w.hasEvent('heatwave') ? 0.6 : 0),
    run: (w) => {
      startEvent(w, 'heatwave', 2);
      w.log('Canicule : on travaille torse nu et on dort à la belle étoile.', 'info');
    },
  },
  {
    id: 'epidemic',
    weight: (w) => {
      if (w.s.colonists.length < 14 || w.cal().day < 30) return 0;
      const wells = w.countBuilt('well');
      return Math.max(0.2, 1.6 - wells * 0.35);
    },
    run: (w) => {
      const wells = w.countBuilt('well');
      const n = Math.max(1, Math.round(w.rng.range(2, 5) - wells * 0.6));
      const pool = w.s.colonists.filter((c) => c.sick === 0);
      for (let k = 0; k < n && pool.length; k++) {
        const c = pool.splice(w.rng.int(0, pool.length), 1)[0]!;
        c.sick = TICKS_PER_DAY * w.rng.range(3, 6);
      }
      w.log(`La fièvre des marais frappe ${n} habitant${n > 1 ? 's' : ''}.`, 'bad');
    },
  },
  {
    id: 'fire',
    weight: (w) => {
      const n = w.s.buildings.filter((b) => b.built && b.type !== 'camp' && b.type !== 'field' && b.type !== 'well').length;
      if (n < 8 || w.cal().year < 2) return 0;
      return w.cal().season === 3 ? 0.7 : 0.25;
    },
    run: (w) => {
      const cands = w.s.buildings.filter((b) => b.built && b.type !== 'camp' && b.type !== 'field' && b.type !== 'well' && b.type !== 'lighthouse');
      if (!cands.length) return;
      const b = w.rng.pick(cands);
      b.fire = 1;
      w.log(`Le feu prend dans ${BUILDINGS[b.type].label.toLowerCase()} !`, 'bad');
    },
  },
  {
    id: 'rats',
    weight: (w) => (w.foodTotal() > 120 ? 1 : 0),
    run: (w) => {
      const granary = w.countBuilt('granary') > 0;
      const loss = granary ? 0.04 : 0.15;
      for (const id of ['berries', 'fish', 'game', 'grain', 'bread'] as ResId[]) w.s.stock[id] = Math.floor(w.s.stock[id] * (1 - loss));
      w.log(granary ? 'Des rats ont grignoté un peu du grenier.' : 'Les rats ont dévoré une part des vivres ! Un grenier les tiendrait à distance.', 'bad');
    },
  },
  {
    id: 'bounty',
    weight: (w) => (w.cal().season <= 1 ? 1.2 : 0),
    run: (w) => {
      const s = w.s;
      for (let i = 0; i < s.bushAmt.length; i++) if (s.bushType[i]) s.bushAmt[i] = 6;
      s.wildlife = Math.min(1, s.wildlife + 0.3);
      w.log('Année de profusion : les buissons ploient sous les baies et le gibier abonde.', 'good');
    },
  },
  {
    id: 'aurora',
    weight: (w) => (w.cal().season === 3 ? 1 : 0),
    run: (w) => {
      startEvent(w, 'aurora', 1);
      for (const c of w.s.colonists) addMemory(w, c, 'aurora', 'A vu l’aurore boréale', 8, 4);
      w.log('Une aurore boréale danse au-dessus du Val. Personne ne dort, tout le monde sourit.', 'good');
    },
  },
  {
    id: 'festival',
    weight: (w) => (w.cal().season === 2 && w.s.colonists.length >= 12 && !w.hasEvent('festival') ? 1 : 0),
    run: (w) => {
      startEvent(w, 'festival', 2);
      for (const c of w.s.colonists) addMemory(w, c, 'festival', 'Fête des moissons', 10, 5);
      w.log('Fête des moissons ! Chants, danses et travail plus léger pendant deux jours.', 'good');
    },
  },
  {
    id: 'peddler',
    weight: (w) => (w.s.stock.tools < 8 && w.cal().day > 10 ? 1.4 : 0.2),
    run: (w) => {
      const n = w.rng.int(3, 7);
      w.addStock('tools', n);
      w.log(`Un colporteur bossu laisse ${n} outils contre une nuit au chaud.`, 'good');
    },
  },
  {
    id: 'storm',
    weight: (w) => (w.cal().season === 2 ? 1 : 0.3),
    run: (w) => {
      let felled = 0;
      for (let k = 0; k < 120; k++) {
        const i = w.rng.int(0, w.s.trees.length);
        if (w.s.trees[i]! > 70) {
          w.s.trees[i] = 0;
          w.updateCost(i);
          felled++;
        }
      }
      w.addStock('wood', felled);
      w.log(`Une tempête couche ${felled} arbres ; on récupère le bois tombé.`, 'info');
    },
  },
];

/** Tirage quotidien des événements. */
export function dailyEvents(w: World): void {
  const s = w.s;
  s.events = s.events.filter((e) => e.until > s.tick);
  const cal = w.cal();
  // Le premier hiver est toujours rude, mais pas de calamités avant le jour 8.
  if (cal.day < 8) return;
  const p = 0.22 * DIFF_FREQ[s.difficulty] * Math.min(1.6, 0.7 + cal.year * 0.12);
  if (w.rng.chance(p)) {
    const cands = EVENTS.map((e) => ({ e, wt: e.weight(w) })).filter((x) => x.wt > 0);
    const total = cands.reduce((a, x) => a + x.wt, 0);
    let r = w.rng.range(0, total);
    for (const x of cands) {
      r -= x.wt;
      if (r <= 0) {
        x.e.run(w);
        break;
      }
    }
  }
  // Grand froid garanti au cœur de chaque hiver (annoncé avec le Calendrier).
  if (cal.season === 3 && cal.dayOfSeason === 6 && !w.hasEvent('blizzard')) {
    startEvent(w, 'blizzard', cal.year === 1 ? 1 : 2);
    w.log('Le grand froid de mi-hiver arrive : bûches et manteaux seront précieux.', 'bad');
  }
  if (w.hasTech('calendar') && cal.season === 3 && cal.dayOfSeason === 4) {
    w.log('Le Calendrier annonce le grand froid dans deux jours.', 'info');
  }
  dailyCaravan(w);
}

function dailyCaravan(w: World): void {
  const s = w.s;
  const post = s.buildings.find((b) => b.type === 'tradepost' && b.built);
  if (s.caravan && s.tick >= s.caravan.leave) {
    w.log(`La caravane ${s.caravan.name} reprend la route.`, 'info');
    s.caravan = null;
  }
  if (!post || s.caravan) return;
  if (s.nextCaravan === 0) s.nextCaravan = s.tick + TICKS_PER_DAY * 3;
  if (s.tick < s.nextCaravan || w.cal().season === 3) return;
  s.caravan = makeCaravan(w);
  s.nextCaravan = s.tick + TICKS_PER_DAY * w.rng.int(10, 16);
  w.log(`La caravane ${s.caravan.name} fait halte au comptoir pour ${CARAVAN_DAYS} jours.`, 'story');
}

const CARAVAN_DAYS = 4;
const CARAVAN_NAMES = ['des Sels', 'des Laines du Nord', 'des Forgerons de Brume', 'des Épices d’Ambre', 'du Vieux Sage', 'des Colporteurs Verts'];
const WANTED: ResId[] = ['wood', 'stone', 'firewood', 'berries', 'fish', 'game', 'bread', 'smoked', 'grain', 'herbs', 'leather', 'clothes', 'tools', 'ore'];

export function makeCaravan(w: World): Caravan {
  const offers: TradeOffer[] = [];
  const used = new Set<ResId>();
  for (let k = 0; k < 5; k++) {
    const get = w.rng.pick(['tools', 'clothes', 'ore', 'smoked', 'bread', 'herbs', 'leather', 'stone', 'grain'] as ResId[]);
    let give = w.rng.pick(WANTED);
    if (give === get || used.has(get)) continue;
    if (RESOURCES[give].value > 4) give = 'wood';
    used.add(get);
    const qGet = Math.max(2, Math.round(30 / RESOURCES[get].value / 2));
    const qGive = Math.max(2, Math.round((qGet * RESOURCES[get].value * 1.15) / RESOURCES[give].value));
    offers.push({ give: [give, qGive], get: [get, qGet], left: 3 });
  }
  const year = w.cal().year;
  return {
    name: w.rng.pick(CARAVAN_NAMES),
    arrive: w.s.tick,
    leave: w.s.tick + TICKS_PER_DAY * CARAVAN_DAYS + (year > 3 ? TICKS_PER_DAY : 0),
    offers,
  };
}

export function canTrade(w: World, i: number): boolean {
  const o = w.s.caravan?.offers[i];
  if (!o || o.left <= 0) return false;
  return w.s.stock[o.give[0]] >= o.give[1];
}

export function trade(w: World, i: number): boolean {
  const o = w.s.caravan?.offers[i];
  if (!o || !canTrade(w, i)) return false;
  w.s.stock[o.give[0]] -= o.give[1];
  w.addStock(o.get[0], o.get[1]);
  o.left--;
  w.s.stats.trades++;
  w.fx.push({ kind: 'trade', x: 0, y: 0 });
  return true;
}

export const EVENT_IDS = EVENTS.map((e) => e.id);

export function forceEvent(w: World, id: string): boolean {
  const e = EVENTS.find((x) => x.id === id);
  if (!e) return false;
  e.run(w);
  return true;
}

export function yearsElapsed(w: World): number {
  return Math.floor(w.cal().day / DAYS_PER_YEAR);
}

export function adultsIdle(w: World): number {
  return w.s.colonists.filter((c) => isAdult(c) && c.workId === 0).length;
}
