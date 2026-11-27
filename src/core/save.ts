import { BUILDINGS, BUILDING_TYPES } from '../data/buildings';
import { RES_IDS, emptyStock, isResId } from '../data/resources';
import { TECH_IDS, type TechId } from '../data/techs';
import { hashString } from './rng';
import { SAVE_VERSION } from './sim';
import type { Building, Colonist, GameState } from './state';
import { World } from './world';

/* ------------------------------------------------------------------ */
/* Encodage des grilles                                                 */
/* ------------------------------------------------------------------ */

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const ARRAYS = ['terrain', 'trees', 'rock', 'bushType', 'bushAmt', 'road', 'elevation'] as const;
type ArrayKey = (typeof ARRAYS)[number];

function arrBytes(a: Uint8Array | Uint16Array | Float32Array): Uint8Array {
  return new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
}

function restoreArray(key: ArrayKey, b64: string, n: number): Uint8Array | Uint16Array | Float32Array {
  const bytes = b64ToBytes(b64);
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  let out: Uint8Array | Uint16Array | Float32Array;
  if (key === 'rock') out = new Uint16Array(copy.buffer);
  else if (key === 'elevation') out = new Float32Array(copy.buffer);
  else out = copy;
  if (out.length !== n) throw new SaveError(`Grille ${key} de taille inattendue`);
  return out;
}

/* ------------------------------------------------------------------ */
/* Enveloppe et intégrité                                               */
/* ------------------------------------------------------------------ */

export class SaveError extends Error {}

interface Envelope {
  app: 'kevaube';
  v: number;
  sum: string;
  savedAt: number;
  data: Record<string, unknown>;
}

export function checksum(text: string): string {
  return hashString(text).toString(16).padStart(8, '0');
}

export function serialize(w: World, now = Date.now()): string {
  w.syncRng();
  const s = w.s;
  const data: Record<string, unknown> = { ...s };
  for (const k of ARRAYS) data[k] = bytesToB64(arrBytes(s[k]));
  const json = JSON.stringify(data);
  const env: Envelope = { app: 'kevaube', v: SAVE_VERSION, sum: checksum(json), savedAt: now, data: JSON.parse(json) as Record<string, unknown> };
  return JSON.stringify(env);
}

export function deserialize(raw: string): World {
  let env: Envelope;
  try {
    env = JSON.parse(raw) as Envelope;
  } catch {
    throw new SaveError('Sauvegarde illisible');
  }
  if (!env || typeof env !== 'object' || env.app !== 'kevaube' || typeof env.data !== 'object' || env.data === null) {
    throw new SaveError('Ce fichier n’est pas une sauvegarde de Kevaube');
  }
  if (env.sum !== checksum(JSON.stringify(env.data))) throw new SaveError('Sauvegarde corrompue (somme de contrôle)');
  if (typeof env.v !== 'number' || env.v > SAVE_VERSION) throw new SaveError('Sauvegarde d’une version plus récente du jeu');
  const data = migrate(env.data, env.v);
  return new World(sanitize(data));
}

/* ------------------------------------------------------------------ */
/* Migrations                                                           */
/* ------------------------------------------------------------------ */

type Migration = (d: Record<string, unknown>) => void;

/** MIGRATIONS[n] fait passer une sauvegarde de la version n à n + 1. */
export const MIGRATIONS: Record<number, Migration> = {
  1: (d) => {
    // v1 → v2 : réserve de bâtisseurs, chantier prioritaire, savoir en attente,
    // neige, et durée de présence des loups.
    d.reserveBuilders ??= 2;
    d.priority ??= 0;
    d.knowledgeBank ??= 0;
    d.snow ??= 0;
    if (Array.isArray(d.wolves)) for (const wo of d.wolves as Record<string, unknown>[]) wo.until ??= (d.tick as number) + 1200;
  },
  2: (d) => {
    // v2 → v3 : mémoire des cibles inaccessibles.
    d.unreach ??= [];
  },
};

export function migrate(d: Record<string, unknown>, from: number): Record<string, unknown> {
  let v = from;
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) throw new SaveError(`Aucune migration depuis la version ${v}`);
    m(d);
    v++;
  }
  d.version = SAVE_VERSION;
  return d;
}

/* ------------------------------------------------------------------ */
/* Nettoyage défensif                                                   */
/* ------------------------------------------------------------------ */

const num = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : def);

function sanitize(d: Record<string, unknown>): GameState {
  const w = num(d.w, 72);
  const h = num(d.h, 72);
  const n = w * h;
  const arrays = {} as Record<ArrayKey, Uint8Array | Uint16Array | Float32Array>;
  for (const k of ARRAYS) {
    if (typeof d[k] !== 'string') throw new SaveError(`Grille ${k} manquante`);
    arrays[k] = restoreArray(k, d[k] as string, n);
  }
  const stock = emptyStock();
  const rawStock = (d.stock ?? {}) as Record<string, unknown>;
  for (const id of RES_IDS) stock[id] = Math.max(0, num(rawStock[id], 0));
  const buildings = (Array.isArray(d.buildings) ? d.buildings : []).filter(
    (b: Building) => b && BUILDING_TYPES.includes(b.type) && Number.isInteger(b.x) && Number.isInteger(b.y),
  ) as Building[];
  for (const b of buildings) {
    b.workers = Array.isArray(b.workers) ? b.workers : [];
    b.residents = Array.isArray(b.residents) ? b.residents : [];
    b.delivered = b.delivered ?? {};
    b.want = Math.min(BUILDINGS[b.type].maxWorkers, Math.max(0, num(b.want, BUILDINGS[b.type].maxWorkers)));
    b.stage = num(b.stage, 0);
    b.pool = num(b.pool, 70);
    b.served = num(b.served, 0);
    b.fire = num(b.fire, 0);
  }
  const colonists = (Array.isArray(d.colonists) ? d.colonists : []).filter((c: Colonist) => c && typeof c.id === 'number') as Colonist[];
  for (const c of colonists) {
    c.plan = Array.isArray(c.plan) ? c.plan : [];
    c.path = Array.isArray(c.path) ? c.path : [];
    c.carry = Array.isArray(c.carry) ? c.carry.filter(([r]) => isResId(r)) : [];
    c.memories = Array.isArray(c.memories) ? c.memories : [];
    c.diet = Array.isArray(c.diet) ? c.diet.filter(isResId) : [];
    c.traits = Array.isArray(c.traits) ? c.traits : [];
    c.parents = Array.isArray(c.parents) ? c.parents : [0, 0];
  }
  const research = (d.research ?? {}) as { current?: unknown; progress?: unknown; done?: unknown };
  const done = (Array.isArray(research.done) ? research.done : []).filter((t: unknown): t is TechId => TECH_IDS.includes(t as TechId));
  const stats = { births: 0, deaths: 0, arrivals: 0, departures: 0, trades: 0, healed: 0, toolsMade: 0, grainHarvested: 0, maxPop: 0, winters: 0, wolvesRepelled: 0, generations: 1, ...((d.stats ?? {}) as object) };
  return {
    version: SAVE_VERSION,
    seed: num(d.seed, 1),
    mapId: d.mapId === 'lac' || d.mapId === 'plateaux' ? d.mapId : 'val',
    difficulty: d.difficulty === 'douce' || d.difficulty === 'implacable' ? d.difficulty : 'rude',
    villageName: typeof d.villageName === 'string' ? d.villageName.slice(0, 32) : 'Aubemont',
    tick: num(d.tick, 0),
    w,
    h,
    terrain: arrays.terrain as Uint8Array,
    trees: arrays.trees as Uint8Array,
    rock: arrays.rock as Uint16Array,
    bushType: arrays.bushType as Uint8Array,
    bushAmt: arrays.bushAmt as Uint8Array,
    road: arrays.road as Uint8Array,
    elevation: arrays.elevation as Float32Array,
    buildings,
    colonists,
    wolves: Array.isArray(d.wolves) ? (d.wolves as GameState['wolves']) : [],
    nextId: Math.max(num(d.nextId, 1), ...buildings.map((b) => b.id + 1), ...colonists.map((c) => c.id + 1)),
    stock,
    research: {
      current: TECH_IDS.includes(research.current as TechId) ? (research.current as TechId) : null,
      progress: num(research.progress, 0),
      done,
    },
    chapter: num(d.chapter, 0),
    victory: d.victory === true,
    caravan: (d.caravan as GameState['caravan']) ?? null,
    nextCaravan: num(d.nextCaravan, 0),
    events: Array.isArray(d.events) ? (d.events as GameState['events']) : [],
    log: Array.isArray(d.log) ? (d.log as GameState['log']).slice(-120) : [],
    stats,
    rng: num(d.rng, 1),
    wildlife: num(d.wildlife, 0.8),
    lastDay: num(d.lastDay, 0),
    snow: num(d.snow, 0),
    knowledgeBank: num(d.knowledgeBank, 0),
    priority: num(d.priority, 0),
    reserveBuilders: num(d.reserveBuilders, 2),
    unreach: Array.isArray(d.unreach) ? (d.unreach as unknown[]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)) : [],
  };
}

/* ------------------------------------------------------------------ */
/* Emplacements (localStorage) avec copie de secours                    */
/* ------------------------------------------------------------------ */

export type Slot = 'auto' | '1' | '2' | '3';
export const SLOTS: Slot[] = ['auto', '1', '2', '3'];

export interface SlotStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const key = (slot: Slot): string => `kevaube.save.${slot}`;

export interface SlotInfo {
  slot: Slot;
  village: string;
  day: number;
  pop: number;
  chapter: number;
  savedAt: number;
}

export function saveToSlot(store: SlotStore, slot: Slot, w: World): void {
  const raw = serialize(w);
  const prev = store.getItem(key(slot));
  if (prev) store.setItem(`${key(slot)}.bak`, prev);
  store.setItem(key(slot), raw);
  store.setItem(`${key(slot)}.meta`, JSON.stringify(meta(slot, w)));
}

function meta(slot: Slot, w: World): SlotInfo {
  return {
    slot,
    village: w.s.villageName,
    day: Math.floor(w.s.tick / 1200),
    pop: w.s.colonists.length,
    chapter: w.s.chapter,
    savedAt: Date.now(),
  };
}

/** Charge un emplacement ; bascule sur la copie de secours si besoin. */
export function loadFromSlot(store: SlotStore, slot: Slot): { world: World; fromBackup: boolean } | null {
  const raw = store.getItem(key(slot));
  if (raw) {
    try {
      return { world: deserialize(raw), fromBackup: false };
    } catch {
      /* on tente la copie de secours */
    }
  }
  const bak = store.getItem(`${key(slot)}.bak`);
  if (bak) {
    try {
      return { world: deserialize(bak), fromBackup: true };
    } catch {
      return null;
    }
  }
  return null;
}

export function slotInfo(store: SlotStore, slot: Slot): SlotInfo | null {
  try {
    const m = store.getItem(`${key(slot)}.meta`);
    return m ? (JSON.parse(m) as SlotInfo) : null;
  } catch {
    return null;
  }
}

export function deleteSlot(store: SlotStore, slot: Slot): void {
  store.removeItem(key(slot));
  store.removeItem(`${key(slot)}.bak`);
  store.removeItem(`${key(slot)}.meta`);
}
