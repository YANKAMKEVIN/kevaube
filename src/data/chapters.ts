import type { BuildingType } from './buildings';
import type { ResMap } from './resources';
import type { TechId } from './techs';

export type Goal =
  | { kind: 'build'; type: BuildingType; n: number }
  | { kind: 'pop'; n: number }
  | { kind: 'stock'; res: keyof ResMap; n: number }
  | { kind: 'housing'; n: number }
  | { kind: 'survive'; season: number; year: number; minPop: number }
  | { kind: 'techs'; n: number }
  | { kind: 'tech'; id: TechId }
  | { kind: 'stat'; stat: 'trades' | 'healed' | 'toolsMade' | 'grainHarvested' | 'births'; n: number }
  | { kind: 'mood'; n: number }
  | { kind: 'food'; n: number }
  | { kind: 'lighthouse'; stage: number };

export interface Chapter {
  title: string;
  story: string;
  goals: Goal[];
  reward: ResMap;
  rewardText: string;
  /** Nouveaux arrivants offerts en récompense. */
  migrants?: number;
}

export const CHAPTERS: Chapter[] = [
  {
    title: 'Le premier feu',
    story: 'Huit fondateurs ont posé leur charrette au cœur du Val d’Aube. Il faut des toits et du bois avant que le vent ne tourne.',
    goals: [
      { kind: 'build', type: 'hut', n: 2 },
      { kind: 'build', type: 'woodcutter', n: 1 },
      { kind: 'build', type: 'gatherer', n: 1 },
    ],
    reward: { tools: 6, berries: 30 },
    rewardText: '6 outils et 30 baies laissés par un chasseur de passage',
  },
  {
    title: 'Avant les neiges',
    story: 'Les anciens disent que l’hiver du Val gèle les rivières jusqu’au fond. On fend du bois, on remplit les greniers.',
    goals: [
      { kind: 'housing', n: 10 },
      { kind: 'build', type: 'chopper', n: 1 },
      { kind: 'stock', res: 'firewood', n: 60 },
      { kind: 'food', n: 150 },
    ],
    reward: { firewood: 40, fish: 30 },
    rewardText: '40 bûches et 30 poissons offerts par des pêcheurs du lac',
  },
  {
    title: 'Le premier hiver',
    story: 'Tenir jusqu’au dégel. Chaque bûche compte, chaque repas aussi.',
    goals: [{ kind: 'survive', season: 0, year: 2, minPop: 6 }],
    reward: { tools: 8 },
    rewardText: 'des familles du sud entendent parler du Val',
    migrants: 4,
  },
  {
    title: 'Des racines',
    story: 'Le village a survécu. Il est temps de cultiver la terre et de voir grandir les enfants.',
    goals: [
      { kind: 'pop', n: 16 },
      { kind: 'build', type: 'school', n: 1 },
      { kind: 'tech', id: 'farming' },
      { kind: 'stat', stat: 'grainHarvested', n: 60 },
    ],
    reward: { stone: 40, wood: 40 },
    rewardText: '40 pierres et 40 rondins',
  },
  {
    title: 'Pierre et savoir',
    story: 'Les érudits couvrent les murs de croquis. Les maisons de pierre tiendront des siècles.',
    goals: [
      { kind: 'techs', n: 5 },
      { kind: 'build', type: 'stonehouse', n: 3 },
      { kind: 'build', type: 'granary', n: 1 },
    ],
    reward: { tools: 10, clothes: 6 },
    rewardText: '10 outils et 6 manteaux',
  },
  {
    title: 'Le fer et le feu',
    story: 'Au flanc de la montagne, une veine sombre. Avec elle, des outils qui ne cassent plus.',
    goals: [
      { kind: 'build', type: 'mine', n: 1 },
      { kind: 'build', type: 'forge', n: 1 },
      { kind: 'stat', stat: 'toolsMade', n: 25 },
    ],
    reward: { ore: 30, firewood: 60 },
    rewardText: '30 minerais et 60 bûches',
  },
  {
    title: 'Les routes du sel',
    story: 'Les plaines ont entendu parler du Val. Ouvrons un comptoir et commerçons.',
    goals: [
      { kind: 'build', type: 'tradepost', n: 1 },
      { kind: 'stat', stat: 'trades', n: 6 },
      { kind: 'pop', n: 26 },
    ],
    reward: { tools: 10, smoked: 40 },
    rewardText: 'les caravaniers recommandent le Val à leurs cousins',
    migrants: 5,
  },
  {
    title: 'Soigner et honorer',
    story: 'Les fièvres reviennent chaque printemps. Il faut des guérisseurs, et un lieu pour nos morts.',
    goals: [
      { kind: 'build', type: 'infirmary', n: 1 },
      { kind: 'build', type: 'well', n: 2 },
      { kind: 'build', type: 'shrine', n: 1 },
    ],
    reward: { herbs: 30, clothes: 10 },
    rewardText: '30 herbes et 10 manteaux',
  },
  {
    title: 'Un val prospère',
    story: 'Une génération est née ici. Faisons de ce village un lieu où il fait bon vieillir.',
    goals: [
      { kind: 'pop', n: 40 },
      { kind: 'mood', n: 62 },
      { kind: 'build', type: 'tavern', n: 1 },
      { kind: 'build', type: 'stonehouse', n: 8 },
    ],
    reward: { stone: 80, tools: 15 },
    rewardText: '80 pierres et 15 outils',
  },
  {
    title: 'Lire les étoiles',
    story: 'Les érudits rêvent d’une flamme si haute que les égarés la verraient depuis les plaines.',
    goals: [
      { kind: 'tech', id: 'astronomy' },
      { kind: 'techs', n: 14 },
      { kind: 'lighthouse', stage: 1 },
    ],
    reward: { tools: 20, firewood: 80 },
    rewardText: '20 outils et 80 bûches',
  },
  {
    title: 'L’œuvre d’une génération',
    story: 'Pierre après pierre, le Phare s’élève. Il faudra du fer, de la laine et beaucoup de patience.',
    goals: [
      { kind: 'lighthouse', stage: 2 },
      { kind: 'pop', n: 50 },
    ],
    reward: { stone: 100, wood: 100 },
    rewardText: '100 pierres et 100 rondins',
  },
  {
    title: 'L’Aube',
    story: 'Allumez la flamme. Que le Val d’Aube brille pour les siècles à venir.',
    goals: [{ kind: 'lighthouse', stage: 3 }],
    reward: {},
    rewardText: 'la gloire éternelle du Val',
  },
];
