import { BUILDINGS } from '../data/buildings';
import { TICKS_PER_DAY } from './constants';
import { MAPS } from './mapgen';
import { BUSH, TERRAIN } from './state';
import type { World } from './world';

/** Croissance quotidienne de la nature : arbres, buissons, poissons, gibier, cultures. */
export function dailyNature(w: World): void {
  const s = w.s;
  const cal = w.cal();
  const season = cal.season;
  const n = s.w * s.h;
  const temp = w.temperature({ ...cal, dayFrac: 0.5, hour: 12 });
  for (let i = 0; i < n; i++) {
    const t = s.trees[i]!;
    if (t > 0 && t < 100 && season !== 3) {
      s.trees[i] = Math.min(100, t + 3);
      if (t <= 40 && s.trees[i]! > 40) w.updateCost(i);
    }
    const bt = s.bushType[i]!;
    if (bt !== BUSH.none) {
      if (bt === BUSH.berries && season !== 3 && w.rng.chance(0.7)) s.bushAmt[i] = Math.min(8, s.bushAmt[i]! + 1);
      if (bt === BUSH.herbs && season !== 3 && w.rng.chance(0.3)) s.bushAmt[i] = Math.min(5, s.bushAmt[i]! + 1);
      if (bt === BUSH.berries && season === 3) s.bushAmt[i] = 0;
    }
  }
  // Semis naturel : la forêt gagne lentement du terrain.
  for (let k = 0; k < 40; k++) {
    const i = w.rng.int(0, n);
    if (s.trees[i]! < 80) continue;
    const x = (i % s.w) + w.rng.int(-1, 2);
    const y = ((i / s.w) | 0) + w.rng.int(-1, 2);
    if (!w.inB(x, y)) continue;
    const j = w.idx(x, y);
    const tj = s.terrain[j];
    if ((tj === TERRAIN.grass || tj === TERRAIN.fertile) && !s.trees[j] && !w.occ[j] && !s.road[j] && !s.bushType[j]) {
      if (w.rng.chance(0.15)) {
        s.trees[j] = 2;
        w.updateCost(j);
      }
    }
  }
  const fishMul = MAPS[s.mapId].fish;
  for (const b of s.buildings) {
    if (b.type === 'fishery') b.pool = Math.min(100, b.pool + 30 * fishMul);
    if (b.field) {
      for (const cell of b.field) {
        if (cell.s === 1) {
          if (season === 3 || temp < 0) {
            if (season === 3) cell.s = 0;
            continue;
          }
          cell.g += (w.hasEvent('drought') ? 0.5 : 1) / 14;
          // Tolérance : 14 × (1/14) vaut 0,9999… en flottant, ce qui coûtait un jour de pousse.
          if (cell.g >= 1 - 1e-9) cell.s = 2;
        } else if (cell.s === 2 && season === 3 && cal.dayOfSeason > 3) {
          cell.s = 0;
          cell.g = 0;
        }
      }
    }
  }
  s.wildlife = Math.min(1, s.wildlife + 0.02);
  if (season === 3 && temp < 2) s.snow = Math.min(1, s.snow + 0.25);
  else s.snow = Math.max(0, s.snow - (temp > 6 ? 0.34 : 0.1));
}

/** Chauffage horaire des maisons et du feu de camp. */
export function hourlyHeating(w: World): void {
  const s = w.s;
  const cal = w.cal();
  const temp = w.temperature(cal);
  const cold = temp < 12;
  const factor = w.hasTech('insulation') ? 0.7 : 1;
  for (const b of s.buildings) {
    if (!b.built) continue;
    const d = BUILDINGS[b.type];
    if (d.housing) {
      if (!cold) {
        b.heated = true;
        continue;
      }
      if (b.residents.length === 0) {
        b.heated = false;
        continue;
      }
      const need = ((d.heating ?? 1) * factor) / 24;
      if (s.stock.firewood >= need) {
        s.stock.firewood -= need;
        b.heated = true;
      } else if (s.stock.wood >= need * 2.5) {
        // Faute de bûches, on brûle des rondins (bien moins efficace).
        s.stock.wood -= need * 2.5;
        b.heated = true;
      } else b.heated = false;
    } else if (b.type === 'camp' && cold) {
      s.stock.wood = Math.max(0, s.stock.wood - 1.2 / 24);
    }
  }
}

/** Feux : propagation ou extinction près d'un puits. */
export function tickFires(w: World): void {
  const s = w.s;
  for (const b of [...s.buildings]) {
    if (b.fire <= 0) continue;
    b.fire += 8;
    const c = w.center(b);
    const well = s.buildings.some((o) => o.type === 'well' && o.built && Math.hypot(o.x - c.x, o.y - c.y) <= (BUILDINGS.well.radius ?? 9));
    if (well && b.fire > 320) {
      b.fire = 0;
      w.log(`L'incendie de ${BUILDINGS[b.type].label.toLowerCase()} est maîtrisé grâce au puits.`, 'good');
      continue;
    }
    // Sans puits, une chaîne de seaux finit parfois par venir à bout des flammes.
    if (!well && b.fire > 400 && b.fire % 200 < 8 && w.rng.chance(0.3)) {
      b.fire = 0;
      w.log(`La chaîne de seaux a sauvé ${BUILDINGS[b.type].label.toLowerCase()}. Un puits aurait été plus rapide.`, 'info');
      continue;
    }
    if (b.fire % 296 < 8) {
      for (const o of s.buildings) {
        if (o === b || o.fire > 0 || o.type === 'camp' || o.type === 'well' || o.type === 'field' || o.type === 'lighthouse') continue;
        if (Math.abs(o.x - b.x) <= 3 && Math.abs(o.y - b.y) <= 3 && w.rng.chance(0.12)) o.fire = 1;
      }
    }
    if (b.fire > TICKS_PER_DAY) {
      w.log(`${BUILDINGS[b.type].label} a brûlé jusqu'aux fondations.`, 'bad');
      for (const col of s.colonists) {
        if (col.homeId === b.id) col.homeId = 0;
        if (col.workId === b.id) col.workId = 0;
      }
      w.removeBuilding(b);
      w.fx.push({ kind: 'burnt', x: c.x, y: c.y });
    }
  }
}
