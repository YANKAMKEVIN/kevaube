import { BUILDINGS } from '../data/buildings';
import { RESOURCES, type ResId } from '../data/resources';
import { TICKS_PER_DAY } from './constants';
import { hasTrait } from './colonists';
import { clamp } from './needs';
import { BUSH, TERRAIN, type Colonist, type Step } from './state';
import type { World } from './world';

// Effets d'une tâche terminée (couper, miner, récolter, soigner…) et repas.
// Séparé de steps.ts, qui déroule les plans (marche, travail, dépôts).

export function addCarry(c: Colonist, res: ResId, q: number): void {
  if (q <= 0) return;
  const e = c.carry.find(([r]) => r === res);
  if (e) e[1] += q;
  else c.carry.push([res, q]);
}

/** Applique l'effet d'une tâche achevée. Renvoie false si la cible n'est plus valable. */
export function applyEffect(w: World, c: Colonist, st: Extract<Step, { k: 'work' }>): boolean {
  const s = w.s;
  const a = st.a ?? -1;
  switch (st.fx) {
    case 'chop': {
      if (w.reserved[a] === c.id) w.reserved[a] = 0;
      const v = s.trees[a] ?? 0;
      if (v < 50) return false;
      s.trees[a] = 0;
      w.updateCost(a);
      addCarry(c, 'wood', v >= 90 ? 4 : 3);
      w.fx.push({ kind: 'tree', x: a % w.w, y: (a / w.w) | 0 });
      return true;
    }
    case 'plant': {
      if (w.reserved[a] === c.id) w.reserved[a] = 0;
      if (s.trees[a] === 0 && !w.occ[a] && !s.road[a]) {
        s.trees[a] = 4;
        w.updateCost(a);
      }
      return true;
    }
    case 'mine': {
      if (w.reserved[a] === c.id) w.reserved[a] = 0;
      const t = s.terrain[a];
      if (t !== TERRAIN.rock && t !== TERRAIN.ore) return false;
      const isOre = t === TERRAIN.ore;
      const q = Math.min(s.rock[a]!, isOre ? 3 : 4);
      s.rock[a] = s.rock[a]! - q;
      addCarry(c, isOre ? 'ore' : 'stone', q);
      if (s.rock[a]! <= 0) {
        s.terrain[a] = TERRAIN.grass;
        w.updateCost(a);
      }
      w.fx.push({ kind: 'rock', x: a % w.w, y: (a / w.w) | 0 });
      return true;
    }
    case 'gather': {
      if (w.reserved[a] === c.id) w.reserved[a] = 0;
      const amt = s.bushAmt[a] ?? 0;
      if (amt <= 0) return false;
      const q = Math.min(amt, 6);
      s.bushAmt[a] = amt - q;
      if (s.bushType[a] === BUSH.herbs) addCarry(c, 'herbs', w.hasTech('herbalism') ? q * 2 : q);
      else addCarry(c, 'berries', q + 1);
      return true;
    }
    case 'fish': {
      const b = w.building(a);
      if (!b) return false;
      const q = Math.max(1, Math.round((b.pool / 100) * 5 + 1));
      b.pool = Math.max(0, b.pool - 3);
      addCarry(c, 'fish', q);
      return true;
    }
    case 'hunt': {
      const ok = w.rng.chance(0.5 + s.wildlife * 0.5);
      if (ok) {
        addCarry(c, 'game', 5);
        addCarry(c, 'leather', 2);
        s.wildlife = Math.max(0, s.wildlife - 0.01);
      }
      return true;
    }
    case 'convert': {
      const b = w.building(a);
      const r = b ? BUILDINGS[b.type].recipe : undefined;
      if (!b || !r) return false;
      c.carry = [];
      for (const [res, q] of Object.entries(r.output) as [ResId, number][]) addCarry(c, res, q);
      if (b.type === 'forge') s.stats.toolsMade += r.output.tools ?? 0;
      return true;
    }
    case 'sow': {
      const b = w.building(a);
      const cell = b?.field?.[st.b ?? -1];
      if (!cell) return false;
      if (cell.s === 0) {
        cell.s = 1;
        cell.g = 0;
      }
      return true;
    }
    case 'harvest': {
      const b = w.building(a);
      const cell = b?.field?.[st.b ?? -1];
      if (!b || !cell || cell.s !== 2) return true;
      const d = BUILDINGS[b.type];
      const cx = b.x + ((st.b ?? 0) % d.w);
      const cy = b.y + Math.floor((st.b ?? 0) / d.w);
      const fertile = s.terrain[w.idx(cx, cy)] === TERRAIN.fertile;
      let q = fertile ? 24 : 16;
      if (w.hasTech('cropRotation')) q = Math.round(q * 1.4);
      cell.s = 0;
      cell.g = 0;
      addCarry(c, 'grain', q);
      s.stats.grainHarvested += q;
      return true;
    }
    case 'study': {
      let k = 2.2;
      if (hasTrait(c, 'erudit')) k *= 1.3;
      if (w.hasTech('calendar')) k *= 1.25;
      addKnowledge(w, k);
      return true;
    }
    case 'heal': {
      const patient = s.colonists.find((p) => p.sick > 0 && p.plan[0]?.k === 'work' && p.plan[0].fx === 'patient' && p.plan[0].a === a);
      if (patient && w.take([['herbs', 1]])) {
        patient.sick = 0;
        patient.needs.health = Math.max(patient.needs.health, 60);
        s.stats.healed++;
        w.log(`${patient.name} ${patient.sex === 'f' ? 'est guérie' : 'est guéri'} grâce à l'infirmerie.`, 'good');
      }
      return true;
    }
    case 'serve': {
      const b = w.building(a);
      if (b) b.served = s.tick + TICKS_PER_DAY / 2;
      return true;
    }
    case 'eat':
      eat(w, c);
      return true;
    default:
      return true;
  }
}

/** Mange jusqu'à satiété (trois portions au plus), en variant les plats. */
export function eat(w: World, c: Colonist): boolean {
  let ate = false;
  for (let k = 0; k < 3 && c.needs.food < 78; k++) {
    const foods = (['bread', 'smoked', 'game', 'fish', 'berries', 'grain'] as ResId[]).filter((f) => w.s.stock[f] >= 1);
    if (foods.length === 0) break;
    foods.sort((x, y) => {
      const rx = c.diet.lastIndexOf(x);
      const ry = c.diet.lastIndexOf(y);
      if (rx !== ry) return rx - ry;
      return RESOURCES[y].food - RESOURCES[x].food;
    });
    const f = foods[0]!;
    w.s.stock[f] -= 1;
    c.needs.food = clamp(c.needs.food + RESOURCES[f].food * 1.5);
    c.diet.push(f);
    if (c.diet.length > 6) c.diet.shift();
    ate = true;
  }
  return ate;
}

export function addKnowledge(w: World, k: number): void {
  const r = w.s.research;
  if (!r.current) {
    w.s.knowledgeBank += k;
    return;
  }
  r.progress += k;
}
