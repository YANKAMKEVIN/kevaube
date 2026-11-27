import type { ResId, ResMap } from './resources';
import type { TechId } from './techs';

export type BuildingType =
  | 'camp'
  | 'hut'
  | 'stonehouse'
  | 'storehouse'
  | 'granary'
  | 'woodcutter'
  | 'forester'
  | 'gatherer'
  | 'hunter'
  | 'fishery'
  | 'field'
  | 'quarry'
  | 'mine'
  | 'chopper'
  | 'bakery'
  | 'smokehouse'
  | 'forge'
  | 'tailor'
  | 'school'
  | 'infirmary'
  | 'well'
  | 'tavern'
  | 'shrine'
  | 'watchtower'
  | 'tradepost'
  | 'lighthouse';

export type JobKind =
  | 'chop'
  | 'plant'
  | 'gather'
  | 'hunt'
  | 'fish'
  | 'farm'
  | 'quarry'
  | 'mine'
  | 'convert'
  | 'study'
  | 'heal'
  | 'tavern'
  | 'guard';

export type BuildingGroup = 'habitat' | 'vivres' | 'ressources' | 'artisanat' | 'vie' | 'merveille';

export interface Recipe {
  input: ResMap;
  output: ResMap;
  /** Durée d'un cycle de fabrication, en ticks. */
  ticks: number;
}

export interface BuildingDef {
  type: BuildingType;
  label: string;
  group: BuildingGroup;
  desc: string;
  w: number;
  h: number;
  cost: ResMap;
  /** Travail de construction, en ticks-ouvrier. */
  work: number;
  maxWorkers: number;
  job?: JobKind;
  radius?: number;
  recipe?: Recipe;
  housing?: number;
  storage?: { food: number; goods: number };
  /** Bois de chauffe brûlé par jour froid. */
  heating?: number;
  /** Rayon de chaleur (feux, foyers). */
  warmRadius?: number;
  tech?: TechId;
  /** Contraintes de placement. */
  needsWater?: boolean;
  needsRock?: 'rock' | 'ore';
  walkable?: boolean;
  /** Bonus d'humeur pour toute la colonie, et rayon d'influence de bien-être. */
  mood?: number;
  /** Nombre d'exemplaires maximum (merveilles). */
  unique?: boolean;
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  camp: {
    type: 'camp', label: 'Feu du campement', group: 'habitat', w: 2, h: 2,
    desc: "Le cœur du village : un grand feu et la charrette des fondateurs. Il stocke un peu de tout, son tas de bois garde toujours 60 rondins et 60 bûches, et il réchauffe qui s'en approche.",
    cost: {}, work: 0, maxWorkers: 0, storage: { food: 160, goods: 220 }, warmRadius: 4, unique: true,
  },
  hut: {
    type: 'hut', label: 'Cabane', group: 'habitat', w: 2, h: 2,
    desc: 'Un toit de bardeaux pour une famille de cinq. Brûle du bois de chauffe quand il fait froid.',
    cost: { wood: 18 }, work: 260, maxWorkers: 0, housing: 5, heating: 1.4,
  },
  stonehouse: {
    type: 'stonehouse', label: 'Maison de pierre', group: 'habitat', w: 2, h: 2,
    desc: 'Murs épais et cheminée : six habitants, deux fois moins de bois brûlé, et un vrai confort.',
    cost: { wood: 16, stone: 26 }, work: 420, maxWorkers: 0, housing: 6, heating: 0.7, tech: 'masonry', mood: 1,
  },
  storehouse: {
    type: 'storehouse', label: 'Entrepôt', group: 'habitat', w: 3, h: 2,
    desc: 'Abrite matériaux, outils et marchandises.',
    cost: { wood: 26, stone: 8 }, work: 300, maxWorkers: 0, storage: { food: 0, goods: 420 },
  },
  granary: {
    type: 'granary', label: 'Grenier', group: 'vivres', w: 2, h: 2,
    desc: 'Garde les vivres au sec et loin des rats.',
    cost: { wood: 22, stone: 12 }, work: 300, maxWorkers: 0, storage: { food: 360, goods: 0 },
  },
  woodcutter: {
    type: 'woodcutter', label: 'Cabane de bûcheron', group: 'ressources', w: 2, h: 2,
    desc: 'Les bûcherons abattent les arbres mûrs alentour.',
    cost: { wood: 12, stone: 4 }, work: 200, maxWorkers: 3, job: 'chop', radius: 11,
  },
  forester: {
    type: 'forester', label: 'Pépinière du forestier', group: 'ressources', w: 2, h: 2,
    desc: 'Replante de jeunes arbres pour que la forêt ne disparaisse jamais.',
    cost: { wood: 14 }, work: 200, maxWorkers: 2, job: 'plant', radius: 9,
  },
  gatherer: {
    type: 'gatherer', label: 'Hutte de cueillette', group: 'vivres', w: 2, h: 2,
    desc: "Baies l'été, herbes médicinales toute l'année sauf sous la neige.",
    cost: { wood: 14 }, work: 180, maxWorkers: 3, job: 'gather', radius: 12,
  },
  hunter: {
    type: 'hunter', label: 'Pavillon de chasse', group: 'vivres', w: 2, h: 2,
    desc: 'Gibier et cuir. Il faut de la forêt pour que le gibier prospère.',
    cost: { wood: 20 }, work: 220, maxWorkers: 2, job: 'hunt', radius: 14,
  },
  fishery: {
    type: 'fishery', label: 'Ponton de pêche', group: 'vivres', w: 2, h: 2,
    desc: "Au bord de l'eau. Le poisson revient de lui-même si l'on ne surpêche pas.",
    cost: { wood: 18 }, work: 220, maxWorkers: 3, job: 'fish', needsWater: true,
  },
  field: {
    type: 'field', label: 'Champ de seigle', group: 'vivres', w: 4, h: 4,
    desc: "Semé au printemps, récolté à l'automne. La terre grasse donne double.",
    cost: { wood: 6 }, work: 120, maxWorkers: 2, job: 'farm', walkable: true, tech: 'farming',
  },
  quarry: {
    type: 'quarry', label: 'Carrière', group: 'ressources', w: 2, h: 2,
    desc: 'Taille la roche voisine en pierre de construction.',
    cost: { wood: 20 }, work: 260, maxWorkers: 3, job: 'quarry', radius: 9, needsRock: 'rock',
  },
  mine: {
    type: 'mine', label: 'Mine de fer', group: 'ressources', w: 2, h: 2,
    desc: 'Arrache le minerai aux veines sombres de la montagne.',
    cost: { wood: 30, stone: 20 }, work: 400, maxWorkers: 3, job: 'mine', radius: 8, needsRock: 'ore', tech: 'smithing',
  },
  chopper: {
    type: 'chopper', label: 'Billot de chauffe', group: 'ressources', w: 2, h: 2,
    desc: 'Fend les rondins en bûches : un rondin donne trois bûches.',
    cost: { wood: 14 }, work: 180, maxWorkers: 2, job: 'convert',
    recipe: { input: { wood: 2 }, output: { firewood: 6 }, ticks: 130 },
  },
  bakery: {
    type: 'bakery', label: 'Fournil', group: 'vivres', w: 2, h: 2,
    desc: 'Change le grain en pain chaud, nourrissant et apprécié.',
    cost: { wood: 18, stone: 18 }, work: 320, maxWorkers: 2, job: 'convert', tech: 'baking',
    recipe: { input: { grain: 4, firewood: 1 }, output: { bread: 4 }, ticks: 300 },
  },
  smokehouse: {
    type: 'smokehouse', label: 'Fumoir', group: 'vivres', w: 2, h: 2,
    desc: 'Fume poisson et gibier : plus nourrissant, et apprécié en hiver.',
    cost: { wood: 20, stone: 6 }, work: 260, maxWorkers: 2, job: 'convert', tech: 'smoking',
    recipe: { input: { fish: 3, firewood: 1 }, output: { smoked: 4 }, ticks: 300 },
  },
  forge: {
    type: 'forge', label: 'Forge', group: 'artisanat', w: 2, h: 2,
    desc: 'Minerai et bois deviennent des outils solides.',
    cost: { wood: 24, stone: 30 }, work: 420, maxWorkers: 2, job: 'convert', tech: 'smithing',
    recipe: { input: { ore: 2, wood: 2 }, output: { tools: 1 }, ticks: 300 },
  },
  tailor: {
    type: 'tailor', label: 'Atelier du tailleur', group: 'artisanat', w: 2, h: 2,
    desc: 'Coud des manteaux de cuir doublés : le froid mord moins.',
    cost: { wood: 20, stone: 10 }, work: 300, maxWorkers: 2, job: 'convert', tech: 'tailoring',
    recipe: { input: { leather: 2 }, output: { clothes: 1 }, ticks: 260 },
  },
  school: {
    type: 'school', label: 'Maison du savoir', group: 'vie', w: 3, h: 2,
    desc: 'Les érudits y consignent observations et inventions : ils font avancer les techniques.',
    cost: { wood: 30, stone: 16 }, work: 420, maxWorkers: 3, job: 'study',
  },
  infirmary: {
    type: 'infirmary', label: 'Infirmerie', group: 'vie', w: 2, h: 2,
    desc: 'Un guérisseur soigne les malades avec des herbes.',
    cost: { wood: 20, stone: 14 }, work: 320, maxWorkers: 2, job: 'heal', tech: 'medicine',
  },
  well: {
    type: 'well', label: 'Puits', group: 'vie', w: 1, h: 1,
    desc: "Eau propre : moins de maladies, et de quoi éteindre les incendies alentour.",
    cost: { stone: 12 }, work: 160, maxWorkers: 0, radius: 9, tech: 'wells',
  },
  tavern: {
    type: 'tavern', label: 'Taverne', group: 'vie', w: 3, h: 2,
    desc: 'Le soir, on y chante et on y boit la bière de seigle. Grand remède contre la morosité.',
    cost: { wood: 30, stone: 14 }, work: 380, maxWorkers: 1, job: 'tavern', tech: 'brewing', mood: 6,
  },
  shrine: {
    type: 'shrine', label: 'Sanctuaire des aïeux', group: 'vie', w: 2, h: 2,
    desc: 'On y honore les disparus. Le deuil pèse moins, l’espoir dure plus.',
    cost: { wood: 10, stone: 30 }, work: 360, maxWorkers: 0, mood: 5, tech: 'rites',
  },
  watchtower: {
    type: 'watchtower', label: 'Tour de guet', group: 'vie', w: 1, h: 1,
    desc: 'Un archer veille : les loups qui approchent sont repoussés.',
    cost: { wood: 18, stone: 8 }, work: 220, maxWorkers: 1, job: 'guard', radius: 9, tech: 'archery',
  },
  tradepost: {
    type: 'tradepost', label: 'Comptoir', group: 'vie', w: 3, h: 2,
    desc: 'Les caravanes des plaines y font halte pour échanger.',
    cost: { wood: 34, stone: 18 }, work: 420, maxWorkers: 0, tech: 'trade', unique: true,
  },
  lighthouse: {
    type: 'lighthouse', label: 'Grand Phare de l’Aube', group: 'merveille', w: 3, h: 3,
    desc: 'La flamme qui guidera les égarés vers le Val. Œuvre de toute une génération, bâtie en trois étapes.',
    cost: { wood: 240, stone: 380, tools: 30 }, work: 4800, maxWorkers: 0, tech: 'astronomy', unique: true, mood: 10,
  },
};

export const BUILDING_TYPES = Object.keys(BUILDINGS) as BuildingType[];

/** Coûts supplémentaires des étapes 2 et 3 du Grand Phare. */
export const LIGHTHOUSE_STAGES: ResMap[] = [
  { wood: 240, stone: 380, tools: 30 },
  { wood: 180, stone: 480, tools: 45, clothes: 20 },
  { wood: 300, stone: 400, tools: 60, firewood: 300 },
];
export const LIGHTHOUSE_WORK = [4800, 5600, 6400];

export function costList(cost: ResMap): [ResId, number][] {
  return Object.entries(cost).filter(([, v]) => (v ?? 0) > 0) as [ResId, number][];
}
