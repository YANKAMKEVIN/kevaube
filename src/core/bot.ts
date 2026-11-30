import { BUILDINGS, type BuildingType } from '../data/buildings';
import { RESOURCES, type ResId } from '../data/resources';
import type { TechId } from '../data/techs';
import { isAdult } from './colonists';
import { isDry, productiveWoodcutters } from './bot-wood';
import { Commands } from './commands';
import { isSite } from './construction';
import { canTrade } from './events';
import { blocksAccess, canPlace, countNear, isUnlocked, reachMap } from './placement';
import { housingCapacity } from './population';
import { available } from './research';
import { BUSH, TERRAIN } from './state';
import type { World } from './world';

const TECH_ORDER: TechId[] = [
  'farming', 'masonry', 'wells', 'smoking', 'tailoring', 'baking', 'smithing', 'medicine', 'trade', 'rites',
  'brewing', 'calendar', 'archery', 'cropRotation', 'insulation', 'sharpTools', 'herbalism', 'astronomy',
];

/**
 * Joueur automatique : il utilise exactement les mêmes commandes que
 * l'interface. Sert au parcours complet automatisé (tests et navigateur).
 */
export class Bot {
  private lastThink = -1;
  placed: BuildingType[] = [];

  think(w: World): void {
    const s = w.s;
    if (s.tick - this.lastThink < 50) return;
    this.lastThink = s.tick;
    this.research(w);
    this.trade(w);
    this.staff(w);
    if (s.tick % 1200 < 50) this.cleanup(w);
    this.expand(w);
  }

  /** Annule les chantiers devenus inaccessibles (comme le ferait un joueur attentif). */
  private cleanup(w: World): void {
    const reach = reachMap(w);
    for (const b of [...w.s.buildings]) {
      if (b.built || BUILDINGS[b.type].walkable || b.type === 'lighthouse') continue;
      const e = w.entry(b);
      if (!reach[w.idx(e.x, e.y)]) Commands.demolish(w, b.id);
    }
    // Une cabane de bûcheron sans arbre mûr ni forestier voisin ne produira plus rien :
    // on la rase dès qu'une cabane productive a pris le relais (ses bûcherons y travailleront).
    if (productiveWoodcutters(w) < 1) return;
    for (const b of [...w.s.buildings]) {
      if (b.type === 'woodcutter' && b.built && isDry(w, b) && !nearType(w, 'forester', b.x, b.y, 7)) Commands.demolish(w, b.id);
    }
  }

  private research(w: World): void {
    if (w.s.research.current) return;
    const av = available(w);
    const next = TECH_ORDER.find((t) => av.includes(t));
    if (next) Commands.research(w, next);
  }

  private trade(w: World): void {
    const cv = w.s.caravan;
    if (!cv) return;
    const pop = w.s.colonists.length;
    cv.offers.forEach((o, i) => {
      const [give, q] = o.give;
      const keep = reserveOf(give, pop);
      for (let k = 0; k < 3 && canTrade(w, i) && w.s.stock[give] - q >= keep; k++) Commands.trade(w, i);
    });
  }

  private staff(w: World): void {
    const s = w.s;
    const pop = s.colonists.length;
    const food = w.foodTotal();
    const hungry = food < pop * 10;
    const season = w.cal().season;
    const sites = s.buildings.filter(isSite).length;
    // Chantiers en attente mais personne de libre pour bâtir : on rappelle forestiers et carriers
    // (sinon un petit village peut rester des centaines de jours sans bâtisseur).
    const noCrew = sites > 0 && s.colonists.filter((c) => isAdult(c) && c.workId === 0).length < 2;
    Commands.setBuilders(w, sites > 0 ? Math.max(2, Math.min(8, Math.round(pop / 5))) : 0);
    for (const b of s.buildings) {
      if (!b.built) continue;
      const d = BUILDINGS[b.type];
      if (!d.maxWorkers) continue;
      let want = d.maxWorkers;
      switch (b.type) {
        case 'chopper':
          want = s.stock.firewood < pop * (season >= 2 ? 9 : 5) ? d.maxWorkers : s.stock.firewood > pop * 14 ? 0 : 1;
          // Garder du bois pour bâtir, sauf si les bûches manquent : sans bûches, les maisons brûlent
          // des rondins 2,5 fois plus vite et le bois n'atteint jamais aucun seuil (spirale sans fin).
          if (s.stock.firewood >= pop * 2 && s.stock.wood < 40) want = 0;
          break;
        case 'school':
          want = hungry ? 1 : d.maxWorkers;
          break;
        case 'forge':
          want = s.stock.tools < pop * 1.2 ? d.maxWorkers : 1;
          break;
        case 'tailor':
          want = s.stock.clothes < pop ? d.maxWorkers : 0;
          break;
        case 'mine':
          want = s.stock.ore < 40 ? d.maxWorkers : 1;
          break;
        case 'forester':
          if (noCrew) want = 0;
          break;
        case 'quarry':
          if (noCrew && s.stock.stone >= 40) want = 0;
          else want = s.stock.stone < 150 ? d.maxWorkers : w.used('goods') > w.capacity('goods') * 0.85 ? 0 : 1;
          break;
        case 'woodcutter':
          // Forêt épuisée alentour : ses bûcherons iront dans une cabane qui a encore des arbres.
          if (isDry(w, b) && productiveWoodcutters(w) > 0) want = 0;
          else want = s.stock.wood < 220 ? d.maxWorkers : s.stock.wood > 400 && w.used('goods') > w.capacity('goods') * 0.8 ? 0 : 1;
          break;
        case 'tavern':
        case 'watchtower':
          want = hungry ? 0 : 1;
          break;
        case 'infirmary':
          want = s.colonists.some((c) => c.sick > 0) ? 2 : 1;
          break;
        case 'hunter':
          want = s.wildlife > 0.25 ? d.maxWorkers : 1;
          break;
      }
      if (b.want !== want) Commands.setWorkers(w, b.id, want);
    }
  }

  private target(w: World, t: BuildingType): number {
    const pop = w.s.colonists.length;
    const ch = w.s.chapter;
    const fields = w.s.buildings.filter((b) => b.type === 'field').length;
    switch (t) {
      case 'woodcutter': {
        const n = w.s.buildings.filter((b) => b.type === 'woodcutter').length;
        // Les cabanes dont la forêt est épuisée ne comptent pas : il faut en bâtir une ailleurs.
        const dry = w.s.buildings.filter((b) => b.type === 'woodcutter' && b.built && isDry(w, b)).length;
        // Au plus deux cabanes de relève : la forêt repousse autour des anciennes (forestiers).
        const base = 1 + +(pop > 18) + +(pop > 34) + Math.min(2, dry);
        return w.s.stock.wood < 60 && pop > 14 && w.s.buildings.every((b) => b.built || b.type !== 'woodcutter') ? Math.min(6 + Math.min(2, dry), Math.max(base, n + 1)) : base;
      }
      case 'gatherer':
        return 1 + +(pop > 14) + +(pop > 30);
      case 'fishery':
        return 1 + +(pop > 10) + +(pop > 22) + +(pop > 38);
      case 'chopper': {
        const n = w.s.buildings.filter((b) => b.type === 'chopper').length;
        const base = 1 + +(pop > 18) + +(pop > 34);
        return w.s.stock.firewood < pop * 6 && w.s.stock.wood > 40 && n < 5 && w.s.buildings.every((b) => b.built || b.type !== 'chopper') ? Math.max(base, n + 1) : base;
      }
      case 'forester':
        return pop >= 8 ? Math.min(8, w.s.buildings.filter((b) => b.type === 'woodcutter').length) : 0;
      case 'hunter':
        return +(pop >= 11) + +(pop > 28);
      case 'quarry':
        return +(pop >= 10 || ch >= 2 || w.s.stock.stone < 20) + +(pop > 26);
      case 'school':
        return +(pop >= 10 || ch >= 2) + +(pop > 30);
      case 'field':
        return Math.floor(pop / 6);
      case 'granary': {
        const n = w.s.buildings.filter((b) => b.type === 'granary').length;
        const full = w.used('food') > w.capacity('food') * 0.8;
        return Math.max(+(pop >= 14), full && n < pop / 8 ? n + 1 : n);
      }
      case 'storehouse': {
        const n = w.s.buildings.filter((b) => b.type === 'storehouse').length;
        const stores = w.s.buildings.filter((b) => BUILDINGS[b.type].storage?.goods);
        const far = w.s.buildings.some((b) => b.built && (b.type === 'woodcutter' || b.type === 'quarry' || b.type === 'mine') && stores.every((st) => Math.hypot(st.x - b.x, st.y - b.y) > 14));
        return w.used('goods') > w.capacity('goods') * 0.75 || far ? n + 1 : n;
      }
      case 'bakery':
        return +(fields >= 2) + +(pop > 36);
      case 'smokehouse':
        return +(pop >= 16);
      case 'well':
        return +(pop >= 14) + +(pop > 26) + +(pop > 40);
      case 'tailor':
        return +(pop >= 16);
      case 'mine':
      case 'forge':
        return 1;
      case 'infirmary':
      case 'tradepost':
        return 1;
      case 'tavern':
        return +(pop >= 22);
      case 'shrine':
        return +(pop >= 18);
      case 'watchtower':
        return 2;
      case 'lighthouse':
        return +(ch >= 9);
      default:
        return 0;
    }
  }

  private expand(w: World): void {
    const s = w.s;
    const pending = s.buildings.filter((b) => !b.built).length;
    if (pending >= 3) return;
    const pop = s.colonists.length;
    const kids = s.colonists.filter((c) => !isAdult(c)).length;
    const masonry = isUnlocked(w, 'stonehouse') && s.stock.stone >= 30;
    const houseType: BuildingType = masonry ? 'stonehouse' : 'hut';
    const pendingHousing = s.buildings.filter((b) => !b.built && BUILDINGS[b.type].housing).length;
    for (const t of ['woodcutter', 'gatherer', 'fishery'] as BuildingType[]) {
      if (s.buildings.some((b) => b.type === t)) continue;
      if (this.placeNear(w, t)) return;
    }
    if (housingCapacity(w) + pendingHousing * 5 < pop + 3 + Math.min(4, kids)) {
      if (this.placeNear(w, houseType)) return;
    }
    if (s.chapter >= 4 && masonry && w.countBuilt('stonehouse') < 8 && pendingHousing === 0 && s.stock.stone > 80) {
      if (this.placeNear(w, 'stonehouse')) return;
    }
    const order: BuildingType[] = [
      'woodcutter', 'gatherer', 'fishery', 'chopper', 'quarry', 'school', 'hunter', 'forester', 'field', 'granary',
      'storehouse', 'well', 'smokehouse', 'bakery', 'tailor', 'mine', 'forge', 'infirmary', 'tradepost', 'shrine',
      'tavern', 'watchtower', 'lighthouse',
    ];
    for (const t of order) {
      if (!isUnlocked(w, t)) continue;
      const have = s.buildings.filter((b) => b.type === t).length;
      if (have >= this.target(w, t)) continue;
      const cost = BUILDINGS[t].cost;
      if (t !== 'lighthouse' && !w.has(Object.entries(cost).map(([r, q]) => [r as ResId, Math.min(q ?? 0, 60)]))) continue;
      if (this.placeNear(w, t)) return;
    }
  }

  /** Cherche un emplacement adapté autour du campement. */
  placeNear(w: World, type: BuildingType): boolean {
    const spot = findSpot(w, type);
    if (!spot) return false;
    const b = Commands.build(w, type, spot.x, spot.y);
    if (b) this.placed.push(type);
    return !!b;
  }
}

function reserveOf(r: ResId, pop: number): number {
  if (RESOURCES[r].food > 0) return pop * 12;
  if (r === 'firewood') return pop * 8;
  if (r === 'wood' || r === 'stone') return 80;
  return 10;
}

export function findSpot(w: World, type: BuildingType): { x: number; y: number } | null {
  // Un grand village peut avoir rempli les abords du campement : le Grand Phare, indispensable
  // à la victoire, est alors cherché plus loin (et sans exiger une case libre tout autour).
  return spotWithin(w, type, 30, true) ?? (type === 'lighthouse' ? (spotWithin(w, type, 60, true) ?? spotWithin(w, type, 60, false)) : null);
}

function spotWithin(w: World, type: BuildingType, maxDist: number, ring: boolean): { x: number; y: number } | null {
  const d = BUILDINGS[type];
  const camp = w.s.buildings.find((b) => b.type === 'camp');
  const cx = camp ? camp.x : w.w >> 1;
  const cy = camp ? camp.y : w.h >> 1;
  const stores = w.s.buildings.filter((b) => BUILDINGS[b.type].storage);
  const producer = !!d.job && !d.housing && type !== 'field';
  const cands: { x: number; y: number; sc: number }[] = [];
  for (let y = 2; y < w.h - d.h - 2; y++) {
    for (let x = 2; x < w.w - d.w - 2; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > maxDist) continue;
      if (!canPlace(w, type, x, y).ok) continue;
      if (ring && !ringFree(w, x, y, d.w, d.h)) continue;
      // Les producteurs doivent rester près d'un dépôt : moins de marche pour chaque charge.
      let ds = dist;
      if (producer) for (const b of stores) ds = Math.min(ds, Math.hypot(x - b.x, y - b.y));
      const sc = score(w, type, x, y) - dist * (d.housing ? 1.6 : 0.5) - (producer ? Math.max(0, ds - 8) * 1.6 : 0);
      cands.push({ x, y, sc });
    }
  }
  cands.sort((a, b) => b.sc - a.sc);
  // Le meilleur emplacement peut être enclavé dans la roche : on garde le premier accessible.
  const reach = reachMap(w);
  let tries = 0;
  for (const c of cands) {
    const ex = c.x + (d.w >> 1);
    const ey = c.y + d.h;
    if (!(d.walkable ? reach[w.idx(c.x, c.y)] : reach[w.idx(ex, ey)])) continue;
    if (!blocksAccess(w, type, c.x, c.y)) return { x: c.x, y: c.y };
    if (++tries > 12) break;
  }
  return null;
}

function ringFree(w: World, x: number, y: number, bw: number, bh: number): boolean {
  for (let yy = y - 1; yy <= y + bh; yy++) {
    for (let xx = x - 1; xx <= x + bw; xx++) {
      if (!w.inB(xx, yy)) return false;
      if (w.occ[w.idx(xx, yy)]) return false;
    }
  }
  return true;
}

function score(w: World, type: BuildingType, x: number, y: number): number {
  const d = BUILDINGS[type];
  const mx = x + d.w / 2;
  const my = y + d.h / 2;
  const s = w.s;
  const r = d.radius ?? 8;
  const around = (pred: (i: number) => boolean, rad = r): number => {
    let n = 0;
    for (let yy = Math.floor(my - rad); yy <= my + rad; yy++) {
      for (let xx = Math.floor(mx - rad); xx <= mx + rad; xx++) {
        if (!w.inB(xx, yy)) continue;
        if ((xx - mx) ** 2 + (yy - my) ** 2 > rad * rad) continue;
        if (pred(w.idx(xx, yy))) n++;
      }
    }
    return n;
  };
  switch (type) {
    case 'woodcutter':
      return around((i) => s.trees[i]! >= 60) * 0.6;
    case 'forester': {
      // Au pied d'une cabane de bûcheron qui n'a pas encore de forestier : la forêt qu'elle abat repousse.
      let v = around((i) => s.trees[i]! > 0) * 0.2;
      for (const b of s.buildings) {
        if (b.type !== 'woodcutter' || nearType(w, 'forester', b.x, b.y, 7)) continue;
        v += Math.max(0, 30 - Math.hypot(b.x - mx, b.y - my) * 4);
      }
      return v;
    }
    case 'gatherer':
      return around((i) => s.bushType[i] !== BUSH.none) * 2;
    case 'hunter':
      return around((i) => s.trees[i]! > 30) * 0.3;
    case 'quarry':
      return countNear(w, mx, my, r, TERRAIN.rock) * 0.8;
    case 'mine':
      return countNear(w, mx, my, r, TERRAIN.ore) * 1.5;
    case 'field': {
      let f = 0;
      for (let yy = y; yy < y + d.h; yy++) for (let xx = x; xx < x + d.w; xx++) if (s.terrain[w.idx(xx, yy)] === TERRAIN.fertile) f++;
      return f * 2.5;
    }
    case 'fishery':
      return around((i) => s.terrain[i] === TERRAIN.water, 4) * 0.4;
    case 'watchtower':
      return -nearType(w, 'watchtower', mx, my) * 40 + Math.hypot(mx - w.w / 2, my - w.h / 2) * 0.5;
    case 'well':
      return -nearType(w, 'well', mx, my) * 30;
    case 'storehouse': {
      // Au plus près des producteurs éloignés des dépôts existants.
      let v = 0;
      for (const b of s.buildings) {
        if (!BUILDINGS[b.type].job || b.type === 'field') continue;
        const dd = Math.hypot(b.x - mx, b.y - my);
        if (dd < 10) v += 10 - dd;
      }
      return v - nearType(w, 'storehouse', mx, my) * 25 - nearType(w, 'camp', mx, my) * 25;
    }
    default:
      return 0;
  }
}

function nearType(w: World, type: BuildingType, x: number, y: number, r = 12): number {
  let n = 0;
  for (const b of w.s.buildings) if (b.type === type && Math.hypot(b.x - x, b.y - y) < r) n++;
  return n;
}
