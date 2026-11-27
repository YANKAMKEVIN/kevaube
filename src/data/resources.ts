/** Ressources stockées par la colonie. */
export const RES_IDS = [
  'wood',
  'stone',
  'firewood',
  'berries',
  'fish',
  'game',
  'bread',
  'smoked',
  'grain',
  'herbs',
  'leather',
  'clothes',
  'ore',
  'tools',
] as const;

export type ResId = (typeof RES_IDS)[number];
export type ResMap = Partial<Record<ResId, number>>;
export type Stock = Record<ResId, number>;

export type ResCategory = 'food' | 'goods';

export interface ResDef {
  id: ResId;
  label: string;
  category: ResCategory;
  /** Valeur nutritive pour un repas (0 = non comestible). */
  food: number;
  /** Valeur d'échange de base auprès des caravanes. */
  value: number;
  /** Couleur d'icône (DA). */
  color: string;
  glyph: string;
}

export const RESOURCES: Record<ResId, ResDef> = {
  wood: { id: 'wood', label: 'Bois', category: 'goods', food: 0, value: 1, color: '#a0703f', glyph: '🪵' },
  stone: { id: 'stone', label: 'Pierre', category: 'goods', food: 0, value: 1.2, color: '#9aa0a6', glyph: '🪨' },
  firewood: { id: 'firewood', label: 'Bois de chauffe', category: 'goods', food: 0, value: 1.4, color: '#d9813b', glyph: '🔥' },
  berries: { id: 'berries', label: 'Baies', category: 'food', food: 24, value: 1, color: '#b23a5b', glyph: '🫐' },
  fish: { id: 'fish', label: 'Poisson', category: 'food', food: 34, value: 1.4, color: '#5b9bc4', glyph: '🐟' },
  game: { id: 'game', label: 'Gibier', category: 'food', food: 40, value: 1.6, color: '#9b4a32', glyph: '🍖' },
  bread: { id: 'bread', label: 'Pain', category: 'food', food: 52, value: 2.2, color: '#d9a85b', glyph: '🍞' },
  smoked: { id: 'smoked', label: 'Fumaisons', category: 'food', food: 46, value: 2.4, color: '#8a5a3c', glyph: '🥓' },
  grain: { id: 'grain', label: 'Grain', category: 'food', food: 20, value: 1, color: '#e3c26a', glyph: '🌾' },
  herbs: { id: 'herbs', label: 'Herbes', category: 'goods', food: 0, value: 2, color: '#6aa35b', glyph: '🌿' },
  leather: { id: 'leather', label: 'Cuir', category: 'goods', food: 0, value: 2, color: '#8b5e3c', glyph: '🥾' },
  clothes: { id: 'clothes', label: 'Manteaux', category: 'goods', food: 0, value: 5, color: '#5f6fa8', glyph: '🧥' },
  ore: { id: 'ore', label: 'Minerai', category: 'goods', food: 0, value: 1.8, color: '#7a6a8a', glyph: '⛏️' },
  tools: { id: 'tools', label: 'Outils', category: 'goods', food: 0, value: 6, color: '#c9cfd6', glyph: '🔨' },
};

export const FOOD_IDS: readonly ResId[] = RES_IDS.filter((r) => RESOURCES[r].food > 0);

export function emptyStock(): Stock {
  const s = {} as Stock;
  for (const id of RES_IDS) s[id] = 0;
  return s;
}

export function isResId(x: unknown): x is ResId {
  return typeof x === 'string' && (RES_IDS as readonly string[]).includes(x);
}
