import { BUILDINGS, type BuildingDef } from '../data/buildings';
import { RESOURCES, type ResId } from '../data/resources';
import { isAdult } from './colonists';
import { BUSH, TERRAIN, type Building, type Colonist, type Step } from './state';
import { WOODPILE, type World } from './world';

const deliverSteps = (w: World, _c: Colonist, from: { x: number; y: number }, res: ResId): Step[] => {
  const store = w.nearestStorage(from.x, from.y, RESOURCES[res].category);
  if (!store) return [];
  const e = w.entry(store);
  return [
    { k: 'go', x: e.x, y: e.y },
    { k: 'deposit' },
  ];
};

function idle(w: World, b: Building, t = 90): Step[] {
  const e = w.entry(b);
  return [
    { k: 'go', x: e.x, y: e.y },
    { k: 'work', t, fx: 'idle', a: b.id },
  ];
}

/** Cherche la case la plus proche du bâtiment qui satisfait un prédicat. */
export function nearestTile(w: World, b: Building, r: number, pred: (i: number) => boolean): number {
  const d = BUILDINGS[b.type];
  const cx = b.x + d.w / 2;
  const cy = b.y + d.h / 2;
  let best = -1;
  let bd = Infinity;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(w.h - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w.w - 1, Math.ceil(cx + r)); x++) {
      const dd = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
      if (dd > r * r || dd >= bd) continue;
      const i = w.idx(x, y);
      if (w.reserved[i]) continue;
      if (!pred(i) || w.isUnreachable(i)) continue;
      bd = dd;
      best = i;
    }
  }
  return best;
}

export function resourceLoop(w: World, c: Colonist, b: Building, i: number, fx: 'chop' | 'mine' | 'gather' | 'plant', t: number, res: ResId | null, adj: boolean): Step[] {
  w.reserved[i] = c.id;
  const x = i % w.w;
  const y = (i / w.w) | 0;
  const steps: Step[] = [
    { k: 'go', x, y, adj },
    { k: 'work', t, fx, a: i },
  ];
  if (res) steps.push(...deliverSteps(w, c, { x, y }, res));
  else steps.push(...idle(w, b, 20));
  return steps;
}

export function planWork(w: World, c: Colonist, b: Building): Step[] | null {
  const d = BUILDINGS[b.type];
  const s = w.s;
  const season = w.cal().season;
  const r = d.radius ?? 10;
  switch (d.job) {
    case 'chop': {
      if (full(w, 'goods') && s.stock.wood >= WOODPILE - 4) return idle(w, b, 150);
      const i = nearestTile(w, b, r, (k) => s.trees[k]! >= 75 && !w.occ[k]);
      return i < 0 ? idle(w, b) : resourceLoop(w, c, b, i, 'chop', 100, 'wood', false);
    }
    case 'plant': {
      let trees = 0;
      const i = nearestTile(w, b, r, (k) => {
        if (s.trees[k]! > 0) trees++;
        return canPlant(w, k);
      });
      if (i < 0 || trees > r * r * 2.2 || season === 3) return idle(w, b);
      return resourceLoop(w, c, b, i, 'plant', 60, null, false);
    }
    case 'gather': {
      if (season === 3) return idle(w, b, 180);
      const herbsOk = s.stock.herbs < 60 && !full(w, 'goods');
      const berriesOk = !full(w, 'food');
      const i = nearestTile(w, b, r, (k) => s.bushAmt[k]! > 0 && ((s.bushType[k] === BUSH.herbs && herbsOk) || (s.bushType[k] === BUSH.berries && berriesOk)));
      if (i < 0) return idle(w, b);
      const kind = s.bushType[i];
      const steps = resourceLoop(w, c, b, i, 'gather', 70, kind === BUSH.herbs ? 'herbs' : 'berries', true);
      // Un second buisson voisin du même type, cueilli dans la foulée.
      const x0 = i % w.w;
      const y0 = (i / w.w) | 0;
      let j = -1;
      let bd = 26;
      for (let y = y0 - 5; y <= y0 + 5; y++) {
        for (let x = x0 - 5; x <= x0 + 5; x++) {
          if (!w.inB(x, y)) continue;
          const k = w.idx(x, y);
          const dd = (x - x0) ** 2 + (y - y0) ** 2;
          if (k === i || dd >= bd || w.reserved[k] || s.bushType[k] !== kind || s.bushAmt[k]! <= 0) continue;
          bd = dd;
          j = k;
        }
      }
      if (j >= 0) {
        w.reserved[j] = c.id;
        steps.splice(2, 0, { k: 'go', x: j % w.w, y: (j / w.w) | 0, adj: true }, { k: 'work', t: 70, fx: 'gather', a: j });
      }
      return steps;
    }
    case 'quarry':
    case 'mine': {
      if (full(w, 'goods')) return idle(w, b, 150);
      const kind = d.job === 'mine' ? TERRAIN.ore : TERRAIN.rock;
      const i = nearestTile(w, b, r, (k) => s.terrain[k] === kind && s.rock[k]! > 0 && reachableSide(w, k));
      return i < 0 ? idle(w, b) : resourceLoop(w, c, b, i, 'mine', 110, d.job === 'mine' ? 'ore' : 'stone', true);
    }
    case 'fish': {
      if (full(w, 'food')) return idle(w, b, 150);
      const e = w.entry(b);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: season === 3 ? 250 : 150, fx: 'fish', a: b.id },
        ...deliverSteps(w, c, e, 'fish'),
      ];
    }
    case 'hunt': {
      if (full(w, 'food')) return idle(w, b, 150);
      const i = randomForest(w, b, r);
      if (i < 0 || s.wildlife < 0.05) return idle(w, b, 120);
      const x = i % w.w;
      const y = (i / w.w) | 0;
      return [
        { k: 'go', x, y },
        { k: 'work', t: 220, fx: 'hunt', a: b.id },
        ...deliverSteps(w, c, { x, y }, 'game'),
      ];
    }
    case 'farm':
      return planFarm(w, c, b) ?? idle(w, b, 90);
    case 'convert':
      return planConvert(w, c, b, d) ?? idle(w, b);
    case 'study': {
      const e = w.entry(b);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 300, fx: 'study', a: b.id },
      ];
    }
    case 'heal': {
      const waiting = s.colonists.some((p) => p.sick > 0 && p.plan[0]?.k === 'work' && p.plan[0].fx === 'patient' && p.plan[0].a === b.id);
      if (!waiting || s.stock.herbs < 1) return idle(w, b, 80);
      const e = w.entry(b);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 180, fx: 'heal', a: b.id },
      ];
    }
    case 'tavern': {
      const h = w.cal().hour;
      if (h < 14 || h > 20 || b.served > s.tick + 400 || s.stock.grain < 3) return idle(w, b, 100);
      const store = w.nearestStorage(c.x, c.y, 'food');
      if (!store) return idle(w, b);
      const se = w.entry(store);
      const e = w.entry(b);
      return [
        { k: 'go', x: se.x, y: se.y },
        { k: 'take', items: [['grain', 3]] },
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 150, fx: 'serve', a: b.id },
      ];
    }
    case 'guard': {
      const e = w.entry(b);
      return [
        { k: 'go', x: e.x, y: e.y },
        { k: 'work', t: 400, fx: 'guard', a: b.id },
      ];
    }
    default:
      return null;
  }
}

function full(w: World, cat: 'food' | 'goods'): boolean {
  return w.used(cat) >= w.capacity(cat) - 2;
}

export function canPlant(w: World, k: number): boolean {
  const s = w.s;
  const t = s.terrain[k];
  if (t !== TERRAIN.grass && t !== TERRAIN.fertile) return false;
  if (s.trees[k] || w.occ[k] || s.road[k] || s.bushType[k]) return false;
  const x = k % w.w;
  const y = (k / w.w) | 0;
  // Pas d'arbre collé aux bâtiments.
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (w.inB(x + dx, y + dy) && w.occ[w.idx(x + dx, y + dy)]) return false;
    }
  }
  return true;
}

function reachableSide(w: World, k: number): boolean {
  const x = k % w.w;
  const y = (k / w.w) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (w.inB(x + dx, y + dy) && w.cost[w.idx(x + dx, y + dy)]! > 0) return true;
  }
  return false;
}

function randomForest(w: World, b: Building, r: number): number {
  const d = BUILDINGS[b.type];
  for (let k = 0; k < 30; k++) {
    const x = Math.round(b.x + d.w / 2 + w.rng.range(-r, r));
    const y = Math.round(b.y + d.h / 2 + w.rng.range(-r, r));
    if (!w.inB(x, y)) continue;
    const i = w.idx(x, y);
    if (w.s.trees[i]! > 30 && w.cost[i]! > 0) return i;
  }
  return -1;
}

function planFarm(w: World, c: Colonist, b: Building): Step[] | null {
  const f = b.field;
  if (!f) return null;
  const cal = w.cal();
  const d = BUILDINGS[b.type];
  const busy = new Set<number>();
  for (const o of w.s.colonists) {
    if (o.id === c.id) continue;
    for (const st of o.plan) if (st.k === 'work' && st.a === b.id && st.b !== undefined) busy.add(st.b);
  }
  const canSow = cal.season === 0 || (cal.season === 1 && cal.dayOfSeason <= 4);
  const want = (cell: number): boolean => !busy.has(cell) && (f[cell]!.s === 2 || (canSow && f[cell]!.s === 0));
  const cells: number[] = [];
  for (let k = 0; k < f.length && cells.length < 3; k++) if (want(k)) cells.push(k);
  if (cells.length === 0) return null;
  const steps: Step[] = [];
  let harvested = false;
  for (const cell of cells) {
    const x = b.x + (cell % d.w);
    const y = b.y + Math.floor(cell / d.w);
    steps.push({ k: 'go', x, y });
    if (f[cell]!.s === 2) {
      steps.push({ k: 'work', t: 60, fx: 'harvest', a: b.id, b: cell });
      harvested = true;
    } else steps.push({ k: 'work', t: 45, fx: 'sow', a: b.id, b: cell });
  }
  if (harvested) steps.push(...deliverSteps(w, c, { x: b.x, y: b.y }, 'grain'));
  return steps;
}

function planConvert(w: World, c: Colonist, b: Building, d: BuildingDef): Step[] | null {
  const r = d.recipe;
  if (!r) return null;
  let input = Object.entries(r.input) as [ResId, number][];
  if (b.type === 'smokehouse' && w.s.stock.fish < 3 && w.s.stock.game >= 3) input = [['game', 3], ['firewood', 1]];
  if (!w.has(input)) return null;
  const outRes = Object.keys(r.output)[0] as ResId;
  const cat = RESOURCES[outRes].category;
  if (w.used(cat) >= w.capacity(cat) - 4) return null;
  // Évite de transformer la dernière réserve de bois en bûches.
  if (b.type === 'chopper' && w.s.stock.wood < 6) return null;
  const store = w.nearestStorage(c.x, c.y, RESOURCES[input[0]![0]].category) ?? w.nearestStorage(c.x, c.y, 'goods');
  if (!store) return null;
  const se = w.entry(store);
  const e = w.entry(b);
  return [
    { k: 'go', x: se.x, y: se.y },
    { k: 'take', items: input },
    { k: 'go', x: e.x, y: e.y },
    { k: 'work', t: r.ticks, fx: 'convert', a: b.id },
    ...deliverSteps(w, c, e, outRes),
  ];
}

/** Affecte les adultes sans emploi aux postes vacants, libère les surplus. */
export function assignWorkers(w: World): void {
  const s = w.s;
  for (const b of s.buildings) {
    b.workers = b.workers.filter((id) => {
      const c = w.colonist(id);
      return c && c.workId === b.id;
    });
    const d = BUILDINGS[b.type];
    const want = b.built ? Math.min(b.want, d.maxWorkers) : 0;
    while (b.workers.length > want) {
      const id = b.workers.pop()!;
      const c = w.colonist(id);
      if (c) c.workId = 0;
    }
  }
  const free = s.colonists.filter((c) => isAdult(c) && c.workId === 0);
  if (free.length === 0) return;
  // Garde au moins un bâtisseur s'il y a des chantiers.
  const sites = s.buildings.some((b) => !b.built || (b.type === 'lighthouse' && b.stage < 3));
  const builders = s.reserveBuilders;
  let available = free.length - (sites ? builders : 0);
  const vacancies = s.buildings
    .filter((b) => b.built && b.workers.length < Math.min(b.want, BUILDINGS[b.type].maxWorkers))
    .sort((a, b) => a.workers.length - b.workers.length);
  for (const b of vacancies) {
    while (available > 0 && b.workers.length < Math.min(b.want, BUILDINGS[b.type].maxWorkers)) {
      const cx = b.x;
      const cy = b.y;
      let best = -1;
      let bd = Infinity;
      for (let k = 0; k < free.length; k++) {
        const f = free[k]!;
        if (f.workId) continue;
        const dd = Math.abs(f.x - cx) + Math.abs(f.y - cy);
        if (dd < bd) {
          bd = dd;
          best = k;
        }
      }
      if (best < 0) return;
      const f = free[best]!;
      f.workId = b.id;
      b.workers.push(f.id);
      available--;
    }
  }
}
