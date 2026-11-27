import type { BuildingType } from '../data/buildings';
import type { ResId, Stock } from '../data/resources';
import type { TechId } from '../data/techs';

export const TERRAIN = {
  grass: 0,
  fertile: 1,
  rock: 2,
  ore: 3,
  water: 4,
  sand: 5,
} as const;
export type Terrain = (typeof TERRAIN)[keyof typeof TERRAIN];

export const BUSH = { none: 0, berries: 1, herbs: 2 } as const;

export type MapId = 'val' | 'lac' | 'plateaux';
export type Difficulty = 'douce' | 'rude' | 'implacable';

/** Étape d'un plan d'action d'habitant (sérialisable). */
export type Step =
  | { k: 'go'; x: number; y: number; adj?: boolean }
  | { k: 'work'; t: number; fx: Effect; a?: number; b?: number }
  | { k: 'take'; items: [ResId, number][] }
  | { k: 'deposit' }
  | { k: 'deliver'; b: number };

export type Effect =
  | 'chop'
  | 'plant'
  | 'mine'
  | 'gather'
  | 'fish'
  | 'hunt'
  | 'convert'
  | 'build'
  | 'sow'
  | 'harvest'
  | 'study'
  | 'heal'
  | 'serve'
  | 'eat'
  | 'sleep'
  | 'warm'
  | 'leisure'
  | 'idle'
  | 'guard'
  | 'patient';

export type Sex = 'f' | 'm';

export interface Needs {
  food: number;
  rest: number;
  warmth: number;
  health: number;
  mood: number;
}

export interface Memory {
  id: string;
  label: string;
  mood: number;
  until: number;
}

export interface Colonist {
  id: number;
  name: string;
  sex: Sex;
  age: number;
  x: number;
  y: number;
  /** Chemin courant : indices de tuiles. */
  path: number[];
  plan: Step[];
  /** Ticks déjà passés dans l'étape « work » courante. */
  stepT: number;
  carry: [ResId, number][];
  needs: Needs;
  /** Derniers aliments mangés (variété). */
  diet: ResId[];
  memories: Memory[];
  sick: number;
  tool: number;
  coat: number;
  homeId: number;
  workId: number;
  partnerId: number;
  parents: [number, number];
  /** Jours de suite à humeur très basse (départ possible). */
  gloom: number;
  born: number;
  traits: string[];
}

export interface FieldCell {
  /** 0 en friche, 1 semé, 2 mûr. */
  s: number;
  g: number;
}

export interface Building {
  id: number;
  type: BuildingType;
  x: number;
  y: number;
  built: boolean;
  progress: number;
  delivered: Partial<Record<ResId, number>>;
  /** Nombre d'ouvriers voulu par le joueur. */
  want: number;
  workers: number[];
  residents: number[];
  fire: number;
  heated: boolean;
  /** Stock de poisson / gibier (0..100) pour pontons et pavillons. */
  pool: number;
  field: FieldCell[] | null;
  /** Étape du Grand Phare (0 = fondations). */
  stage: number;
  /** Bonus d'humeur de la taverne quand elle sert. */
  served: number;
}

export interface Wolf {
  id: number;
  x: number;
  y: number;
  hp: number;
  path: number[];
  target: number;
  flee: number;
  /** Tick à partir de laquelle la meute repart. */
  until: number;
}

export interface TradeOffer {
  give: [ResId, number];
  get: [ResId, number];
  left: number;
}

export interface Caravan {
  name: string;
  arrive: number;
  leave: number;
  offers: TradeOffer[];
}

export interface ActiveEvent {
  id: string;
  until: number;
  data?: number;
}

export interface LogEntry {
  t: number;
  text: string;
  tone: 'info' | 'good' | 'bad' | 'story';
}

export interface Stats {
  births: number;
  deaths: number;
  arrivals: number;
  departures: number;
  trades: number;
  healed: number;
  toolsMade: number;
  grainHarvested: number;
  maxPop: number;
  winters: number;
  wolvesRepelled: number;
  generations: number;
}

export interface GameState {
  version: number;
  seed: number;
  mapId: MapId;
  difficulty: Difficulty;
  villageName: string;
  tick: number;
  w: number;
  h: number;
  terrain: Uint8Array;
  trees: Uint8Array;
  rock: Uint16Array;
  bushType: Uint8Array;
  bushAmt: Uint8Array;
  road: Uint8Array;
  elevation: Float32Array;
  buildings: Building[];
  colonists: Colonist[];
  wolves: Wolf[];
  nextId: number;
  stock: Stock;
  research: { current: TechId | null; progress: number; done: TechId[] };
  chapter: number;
  victory: boolean;
  caravan: Caravan | null;
  nextCaravan: number;
  events: ActiveEvent[];
  log: LogEntry[];
  stats: Stats;
  rng: number;
  /** Faune chassable (0..1). */
  wildlife: number;
  lastDay: number;
  /** Couverture neigeuse 0..1 (rendu + marche ralentie). */
  snow: number;
  /** Savoir accumulé sans recherche choisie. */
  knowledgeBank: number;
  /** Chantier prioritaire choisi par le joueur (0 = aucun). */
  priority: number;
  /** Nombre d'adultes gardés comme bâtisseurs quand il y a des chantiers. */
  reserveBuilders: number;
  /** Cibles jugées inaccessibles : paires [case, tick d'expiration] (sauvegardées pour une reprise exacte). */
  unreach: number[];
}
