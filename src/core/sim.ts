import { VILLAGE_NAMES } from '../data/names';
import { emptyStock } from '../data/resources';
import { decide } from './ai';
import { addMemory, makeColonist } from './colonists';
import { MAP_H, MAP_W, TICKS_PER_DAY, TICKS_PER_HOUR } from './constants';
import { dailyEvents } from './events';
import { assignWorkers } from './jobs';
import { generateMap } from './mapgen';
import { dailyNature, hourlyHeating, tickFires } from './nature';
import { checkChapter } from './objectives';
import { newBuilding } from './placement';
import { assignHomes, dailyPopulation, kill } from './population';
import { checkResearch } from './research';
import { Rng } from './rng';
import type { Difficulty, GameState, MapId } from './state';
import { runPlan } from './steps';
import { tickNeeds } from './needs';
import { tickWolves } from './wolves';
import { World } from './world';

export const SAVE_VERSION = 3;

export interface NewGameOptions {
  seed?: number;
  mapId?: MapId;
  difficulty?: Difficulty;
  villageName?: string;
}

const START_STOCK = {
  douce: { wood: 90, stone: 30, firewood: 40, berries: 140, fish: 60, tools: 20, herbs: 8, clothes: 8 },
  rude: { wood: 75, stone: 20, firewood: 24, berries: 110, fish: 40, tools: 14, herbs: 5, clothes: 4 },
  implacable: { wood: 55, stone: 10, firewood: 12, berries: 80, fish: 30, tools: 10, herbs: 3, clothes: 0 },
} as const;

export function newGame(opts: NewGameOptions = {}): World {
  const seed = (opts.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
  const mapId = opts.mapId ?? 'val';
  const difficulty = opts.difficulty ?? 'rude';
  const map = generateMap(seed, mapId);
  const rng = new Rng(seed ^ 0x77aa);
  const state: GameState = {
    version: SAVE_VERSION,
    seed,
    mapId,
    difficulty,
    villageName: opts.villageName ?? rng.pick(VILLAGE_NAMES),
    tick: 7 * TICKS_PER_HOUR,
    w: MAP_W,
    h: MAP_H,
    terrain: map.terrain,
    trees: map.trees,
    rock: map.rock,
    bushType: map.bushType,
    bushAmt: map.bushAmt,
    road: new Uint8Array(MAP_W * MAP_H),
    elevation: map.elevation,
    buildings: [],
    colonists: [],
    wolves: [],
    nextId: 1,
    stock: emptyStock(),
    research: { current: null, progress: 0, done: [] },
    chapter: 0,
    victory: false,
    caravan: null,
    nextCaravan: 0,
    events: [],
    log: [],
    stats: {
      births: 0, deaths: 0, arrivals: 0, departures: 0, trades: 0, healed: 0, toolsMade: 0,
      grainHarvested: 0, maxPop: 0, winters: 0, wolvesRepelled: 0, generations: 1,
    },
    rng: rng.getState(),
    wildlife: 0.8,
    lastDay: 0,
    snow: 0,
    knowledgeBank: 0,
    priority: 0,
    reserveBuilders: 2,
    unreach: [],
  };
  const w = new World(state);
  const camp = newBuilding(w, 'camp', map.start.x - 1, map.start.y - 1, true);
  w.addBuilding(camp);
  Object.assign(state.stock, START_STOCK[difficulty]);
  const e = w.entry(camp);
  const sexes = ['f', 'm', 'f', 'm', 'f', 'm', 'f', 'm'] as const;
  for (const sex of sexes) {
    const c = makeColonist(w, { x: e.x + w.rng.int(-2, 3), y: e.y + w.rng.int(0, 2), sex });
    c.tool = 1;
    w.addColonist(c);
  }
  const cs = state.colonists;
  for (const [a, b] of [[0, 1], [2, 3]] as const) {
    cs[a]!.partnerId = cs[b]!.id;
    cs[b]!.partnerId = cs[a]!.id;
    cs[b]!.age = Math.max(18, cs[a]!.age + w.rng.range(-4, 4));
  }
  for (const c of cs) addMemory(w, c, 'hope', 'L’espoir d’une vie nouvelle', 10, 6);
  state.stats.maxPop = cs.length;
  w.log(`Les fondateurs de ${state.villageName} posent leur charrette dans le ${mapLabel(mapId)}.`, 'story');
  w.syncRng();
  return w;
}

function mapLabel(id: MapId): string {
  return id === 'val' ? "Val d'Aube" : id === 'lac' ? 'pays du Lac des Brumes' : 'pays des Hauts Plateaux';
}

/** Avance la simulation d'une tick. */
export function step(w: World): void {
  const s = w.s;
  s.tick++;
  const day = Math.floor(s.tick / TICKS_PER_DAY);
  if (day !== s.lastDay) {
    s.lastDay = day;
    daily(w);
  }
  if (s.tick % TICKS_PER_HOUR === 0) hourly(w);
  const temp = w.temperature();
  for (const c of [...s.colonists]) {
    const cause = tickNeeds(w, c, temp);
    if (cause) {
      kill(w, c, cause);
      continue;
    }
    if (c.plan.length === 0) c.plan = decide(w, c);
    runPlan(w, c);
  }
  tickWolves(w);
  if ((s.tick & 7) === 0) tickFires(w);
}

function hourly(w: World): void {
  hourlyHeating(w);
  assignWorkers(w);
  checkResearch(w);
  checkChapter(w);
}

function daily(w: World): void {
  const cal = w.cal();
  dailyNature(w);
  dailyPopulation(w);
  dailyEvents(w);
  assignHomes(w);
  if (cal.season === 0 && cal.dayOfSeason === 1 && cal.year > 1) {
    w.s.stats.winters++;
    w.log(`Le printemps revient sur le Val. ${w.s.colonists.length} habitants ont vu passer l’hiver.`, 'story');
  }
}

export function stepMany(w: World, n: number): void {
  for (let i = 0; i < n; i++) step(w);
  w.syncRng();
}

export function isLost(w: World): boolean {
  return w.s.colonists.length === 0;
}
