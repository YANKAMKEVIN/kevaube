import { BUILDINGS } from '../data/buildings';
import { isNight } from './calendar';
import { isAdult } from './colonists';
import { dropPlan } from './steps';
import type { Colonist, Wolf } from './state';
import type { World } from './world';

const WOLF_SPEED = 0.1;

export function spawnWolves(w: World, count: number): void {
  const s = w.s;
  const side = w.rng.int(0, 4);
  for (let k = 0; k < count; k++) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 40; tries++) {
      const t = w.rng.int(2, s.w - 2);
      [x, y] = side === 0 ? [t, 1] : side === 1 ? [s.w - 2, t] : side === 2 ? [t, s.h - 2] : [1, t];
      if (w.cost[w.idx(x, y)]! > 0) break;
    }
    s.wolves.push({ id: w.newId(), x, y, hp: 3, path: [], target: 0, flee: 0, until: s.tick + w.rng.int(1000, 1800) });
  }
}

function outdoors(c: Colonist): boolean {
  const st = c.plan[0];
  return !(st && st.k === 'work' && (st.fx === 'sleep' || st.fx === 'warm' || st.fx === 'patient' || st.fx === 'leisure'));
}

export function tickWolves(w: World): void {
  const s = w.s;
  if (s.wolves.length === 0) return;
  const night = isNight(w.cal().hour);
  const towers = s.buildings.filter((b) => b.type === 'watchtower' && b.built && b.workers.length > 0);
  for (const wolf of [...s.wolves]) {
    // Les tours de guet tirent sur les loups à portée.
    for (const t of towers) {
      const r = BUILDINGS.watchtower.radius ?? 9;
      if (Math.hypot(t.x - wolf.x, t.y - wolf.y) <= r && w.rng.chance(0.006)) {
        wolf.hp -= 1;
        w.fx.push({ kind: 'arrow', x: wolf.x, y: wolf.y });
        wolf.flee = Math.max(wolf.flee, 400);
      }
    }
    if (wolf.hp <= 0) {
      s.wolves = s.wolves.filter((o) => o !== wolf);
      s.stats.wolvesRepelled++;
      w.addStock('leather', 2);
      w.log('Un loup a été abattu par les guetteurs.', 'good');
      continue;
    }
    if (wolf.flee > 0) {
      wolf.flee--;
      moveAway(w, wolf);
      if (wolf.flee === 0 && !night) despawnIfEdge(w, wolf);
      continue;
    }
    if (s.tick > wolf.until || (!night && w.rng.chance(0.001))) wolf.flee = 800;
    const prey = pickPrey(w, wolf);
    if (!prey) {
      wander(w, wolf);
      continue;
    }
    const d = Math.hypot(prey.x - wolf.x, prey.y - wolf.y);
    if (d < 0.9) {
      prey.needs.health -= 0.15;
      if (prey.plan[0]?.k !== 'go') {
        dropPlan(w, prey);
      }
      // Un groupe d'adultes fait front et chasse le loup.
      const defenders = s.colonists.filter((c) => isAdult(c) && Math.hypot(c.x - wolf.x, c.y - wolf.y) < 3).length;
      if (defenders >= 3 && w.rng.chance(0.01)) {
        wolf.hp -= 1;
        wolf.flee = 600;
      }
      if (prey.needs.health <= 0) w.fx.push({ kind: 'wolfkill', x: prey.x, y: prey.y });
      continue;
    }
    if (wolf.path.length === 0 || wolf.target !== prey.id || w.rng.chance(0.03)) {
      wolf.target = prey.id;
      wolf.path = w.pf.find(Math.round(wolf.x), Math.round(wolf.y), Math.round(prey.x), Math.round(prey.y), true, 2500) ?? [];
    }
    stepPath(w, wolf);
  }
}

function pickPrey(w: World, wolf: Wolf): Colonist | null {
  let best: Colonist | null = null;
  let bd = 16;
  for (const c of w.s.colonists) {
    if (!outdoors(c)) continue;
    const d = Math.hypot(c.x - wolf.x, c.y - wolf.y);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

function stepPath(w: World, wolf: Wolf): void {
  const next = wolf.path[0];
  if (next === undefined) return;
  const tx = next % w.w;
  const ty = (next / w.w) | 0;
  const dx = tx - wolf.x;
  const dy = ty - wolf.y;
  const d = Math.hypot(dx, dy);
  if (d <= WOLF_SPEED) {
    wolf.x = tx;
    wolf.y = ty;
    wolf.path.shift();
  } else {
    wolf.x += (dx / d) * WOLF_SPEED;
    wolf.y += (dy / d) * WOLF_SPEED;
  }
}

function wander(w: World, wolf: Wolf): void {
  if (wolf.path.length === 0) {
    const camp = w.s.buildings.find((b) => b.type === 'camp');
    const cx = camp ? camp.x : w.w / 2;
    const cy = camp ? camp.y : w.h / 2;
    const tx = Math.round(wolf.x + (cx - wolf.x) * 0.3 + w.rng.range(-6, 6));
    const ty = Math.round(wolf.y + (cy - wolf.y) * 0.3 + w.rng.range(-6, 6));
    if (w.inB(tx, ty)) wolf.path = w.pf.find(Math.round(wolf.x), Math.round(wolf.y), tx, ty, true, 1500) ?? [];
  }
  stepPath(w, wolf);
}

function moveAway(w: World, wolf: Wolf): void {
  if (wolf.path.length === 0) {
    const tx = wolf.x < w.w / 2 ? 1 : w.w - 2;
    const ty = Math.round(Math.max(1, Math.min(w.h - 2, wolf.y)));
    wolf.path = w.pf.find(Math.round(wolf.x), Math.round(wolf.y), tx, ty, true, 4000) ?? [];
    if (wolf.path.length === 0) {
      despawnIfEdge(w, wolf, true);
      return;
    }
  }
  stepPath(w, wolf);
  if (wolf.path.length === 0) despawnIfEdge(w, wolf, true);
}

function despawnIfEdge(w: World, wolf: Wolf, force = false): void {
  const edge = wolf.x < 3 || wolf.y < 3 || wolf.x > w.w - 4 || wolf.y > w.h - 4;
  if (edge || force) {
    w.s.wolves = w.s.wolves.filter((o) => o !== wolf);
    w.s.stats.wolvesRepelled++;
  }
}
