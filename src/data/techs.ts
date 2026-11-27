export type TechId =
  | 'farming'
  | 'masonry'
  | 'smoking'
  | 'baking'
  | 'wells'
  | 'tailoring'
  | 'medicine'
  | 'smithing'
  | 'archery'
  | 'trade'
  | 'brewing'
  | 'rites'
  | 'cropRotation'
  | 'sharpTools'
  | 'insulation'
  | 'herbalism'
  | 'calendar'
  | 'astronomy';

export interface TechDef {
  id: TechId;
  label: string;
  desc: string;
  cost: number;
  requires: TechId[];
}

export const TECHS: Record<TechId, TechDef> = {
  farming: { id: 'farming', label: 'Agriculture', desc: 'Débloque le champ de seigle.', cost: 30, requires: [] },
  masonry: { id: 'masonry', label: 'Maçonnerie', desc: 'Débloque la maison de pierre.', cost: 50, requires: [] },
  wells: { id: 'wells', label: 'Puisatiers', desc: 'Débloque le puits : moins de maladies, incendies maîtrisés.', cost: 40, requires: [] },
  smoking: { id: 'smoking', label: 'Fumaison', desc: 'Débloque le fumoir.', cost: 50, requires: [] },
  baking: { id: 'baking', label: 'Boulangerie', desc: 'Débloque le fournil.', cost: 70, requires: ['farming'] },
  tailoring: { id: 'tailoring', label: 'Couture', desc: "Débloque l'atelier du tailleur.", cost: 65, requires: [] },
  medicine: { id: 'medicine', label: 'Médecine', desc: "Débloque l'infirmerie.", cost: 80, requires: ['wells'] },
  smithing: { id: 'smithing', label: 'Forge', desc: 'Débloque la mine de fer et la forge.', cost: 95, requires: ['masonry'] },
  archery: { id: 'archery', label: 'Archerie', desc: 'Débloque la tour de guet.', cost: 65, requires: [] },
  trade: { id: 'trade', label: 'Négoce', desc: 'Débloque le comptoir et les caravanes.', cost: 110, requires: ['masonry'] },
  brewing: { id: 'brewing', label: 'Brasserie', desc: 'Débloque la taverne.', cost: 95, requires: ['farming'] },
  rites: { id: 'rites', label: 'Rites des aïeux', desc: 'Débloque le sanctuaire.', cost: 90, requires: ['masonry'] },
  cropRotation: { id: 'cropRotation', label: 'Assolement', desc: 'Les champs rendent 40 % de plus.', cost: 145, requires: ['farming'] },
  sharpTools: { id: 'sharpTools', label: 'Outils trempés', desc: 'Les outils durent deux fois plus longtemps.', cost: 160, requires: ['smithing'] },
  insulation: { id: 'insulation', label: 'Torchis et laine', desc: 'Toutes les maisons brûlent 30 % de bois de chauffe en moins.', cost: 145, requires: ['tailoring', 'masonry'] },
  herbalism: { id: 'herbalism', label: 'Herboristerie', desc: 'Les cueilleurs trouvent deux fois plus d’herbes.', cost: 110, requires: ['medicine'] },
  calendar: { id: 'calendar', label: 'Calendrier', desc: 'Annonce les grands froids et les caravanes à l’avance ; les érudits travaillent 25 % plus vite.', cost: 175, requires: ['farming', 'masonry'] },
  astronomy: { id: 'astronomy', label: 'Astronomie', desc: 'Débloque le Grand Phare de l’Aube.', cost: 350, requires: ['calendar', 'smithing', 'trade'] },
};

export const TECH_IDS = Object.keys(TECHS) as TechId[];
