import { addCarry, applyEffect } from './effects';
import { WALK_SPEED } from './constants';
import { completeSite, isSite } from './construction';
import { hasTrait } from './colonists';
import { clamp, wearTool, workRate } from './needs';
import { siteCost, siteWork } from './placement';
import type { Colonist, Step } from './state';
import type { World } from './world';

/** Abandonne le plan courant et libère les réservations. */
export function dropPlan(w: World, c: Colonist): void {
  for (const st of c.plan) {
    if (st.k === 'work' && st.a !== undefined && w.reserved[st.a] === c.id) w.reserved[st.a] = 0;
  }
  c.plan = [];
  c.path = [];
  c.stepT = 0;
}

function nextStep(c: Colonist): void {
  c.plan.shift();
  c.path = [];
  c.stepT = 0;
}

export function carrying(c: Colonist): number {
  let n = 0;
  for (const [, q] of c.carry) n += q;
  return n;
}

/** Exécute une tick du plan. Renvoie false si le plan a échoué. */
export function runPlan(w: World, c: Colonist): boolean {
  const st = c.plan[0];
  if (!st) return true;
  switch (st.k) {
    case 'go':
      return walk(w, c, st);
    case 'work':
      return work(w, c, st);
    case 'take': {
      if (!w.take(st.items)) {
        dropPlan(w, c);
        return false;
      }
      for (const [r, q] of st.items) addCarry(c, r, q);
      nextStep(c);
      return true;
    }
    case 'deposit': {
      const src = c.workId ? (w.building(c.workId)?.type ?? 'libre') : 'libre';
      for (const [r, q] of c.carry) {
        w.addStock(r, q);
        const key = `${src}:${r}`;
        w.produced[key] = (w.produced[key] ?? 0) + q;
      }
      c.carry = [];
      equip(w, c);
      nextStep(c);
      return true;
    }
    case 'deliver': {
      const b = w.building(st.b);
      if (b && isSite(b)) {
        const cost = siteCost(b);
        for (const [r, q] of c.carry) {
          const need = (cost[r] ?? 0) - (b.delivered[r] ?? 0);
          const give = Math.max(0, Math.min(need, q));
          b.delivered[r] = (b.delivered[r] ?? 0) + give;
          if (q - give > 0) w.addStock(r, q - give);
        }
      } else {
        for (const [r, q] of c.carry) w.addStock(r, q);
      }
      c.carry = [];
      nextStep(c);
      return true;
    }
  }
}

/** Remplace outil et manteau usés au passage au dépôt. */
export function equip(w: World, c: Colonist): void {
  if (c.tool <= 0 && w.s.stock.tools >= 1 && c.age >= 14) {
    w.s.stock.tools -= 1;
    c.tool = 1;
  }
  if (c.coat <= 0 && w.s.stock.clothes >= 1) {
    w.s.stock.clothes -= 1;
    c.coat = 1;
  }
}

function walk(w: World, c: Colonist, st: Extract<Step, { k: 'go' }>): boolean {
  if (c.path.length === 0) {
    const sx = Math.round(c.x);
    const sy = Math.round(c.y);
    if ((sx === st.x && sy === st.y) || (st.adj && Math.abs(sx - st.x) <= 1 && Math.abs(sy - st.y) <= 1)) {
      if (Math.abs(c.x - sx) < 0.05 && Math.abs(c.y - sy) < 0.05) {
        nextStep(c);
        return true;
      }
      return moveToward(w, c, sx, sy);
    }
    const p = w.pf.find(sx, sy, st.x, st.y, st.adj ?? false);
    if (!p) {
      // Cible inaccessible : on la met de côté un moment et on souffle un peu.
      for (const o of c.plan) if (o.k === 'work' && o.a !== undefined && o.fx !== 'build' && o.fx !== 'convert') w.unreachable.set(o.a, w.s.tick + 6000);
      w.unreachable.set(st.y * w.w + st.x, w.s.tick + 6000);
      dropPlan(w, c);
      c.plan = [{ k: 'work', t: 40, fx: 'idle' }];
      return false;
    }
    if (p.length === 0) {
      nextStep(c);
      return true;
    }
    c.path = p;
  }
  const next = c.path[0]!;
  if (w.cost[next] === 0) {
    c.path = [];
    return true;
  }
  const tx = next % w.w;
  const ty = (next / w.w) | 0;
  if (moveToward(w, c, tx, ty)) {
    c.path.shift();
    if (c.path.length === 0) nextStep(c);
  }
  return true;
}

/** Avance vers une case ; renvoie true quand elle est atteinte. */
function moveToward(w: World, c: Colonist, tx: number, ty: number): boolean {
  const ci = w.idx(Math.round(c.x), Math.round(c.y));
  const cost = w.cost[ci] || 1;
  let sp = WALK_SPEED / cost;
  if (hasTrait(c, 'agile')) sp *= 1.15;
  if (c.age < 14) sp *= 0.85;
  if (c.age > 62) sp *= 0.8;
  if (c.needs.rest < 10) sp *= 0.8;
  if (w.s.snow > 0.5) sp *= 0.85;
  const dx = tx - c.x;
  const dy = ty - c.y;
  const d = Math.hypot(dx, dy);
  if (d <= sp) {
    c.x = tx;
    c.y = ty;
    return true;
  }
  c.x += (dx / d) * sp;
  c.y += (dy / d) * sp;
  return false;
}

const PRODUCTIVE = new Set(['chop', 'plant', 'mine', 'gather', 'fish', 'hunt', 'convert', 'build', 'sow', 'harvest', 'study', 'heal', 'serve']);

function work(w: World, c: Colonist, st: Extract<Step, { k: 'work' }>): boolean {
  const productive = PRODUCTIVE.has(st.fx);
  const rate = productive ? workRate(w, c, st.fx === 'convert') : 1;
  if (productive) wearTool(w, c);
  const n = c.needs;
  switch (st.fx) {
    case 'sleep':
      n.rest = clamp(n.rest + (st.a === c.homeId && c.homeId ? 0.25 : 0.16));
      break;
    case 'patient':
      n.rest = clamp(n.rest + 0.15);
      break;
    case 'leisure':
      n.mood = clamp(n.mood + 0.01);
      break;
    case 'build': {
      const b = st.a !== undefined ? w.building(st.a) : undefined;
      if (!b || !isSite(b)) {
        dropPlan(w, c);
        return false;
      }
      b.progress += rate;
      if (b.progress >= siteWork(b)) {
        completeSite(w, b);
        nextStep(c);
        return true;
      }
      break;
    }
  }
  c.stepT += rate;
  if (c.stepT < st.t) return true;
  const ok = applyEffect(w, c, st);
  if (!ok) {
    dropPlan(w, c);
    return false;
  }
  nextStep(c);
  return true;
}
