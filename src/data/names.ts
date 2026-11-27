export const NAMES_F = [
  'Aline', 'Berthe', 'Clémence', 'Doriane', 'Elise', 'Fanchon', 'Gisèle', 'Héloïse', 'Ilona', 'Jeanne',
  'Louve', 'Maïwenn', 'Nolwenn', 'Oriane', 'Perrine', 'Rosalie', 'Solène', 'Tiphaine', 'Ysaline', 'Margaux',
  'Anouk', 'Bérénice', 'Capucine', 'Edwige', 'Garance', 'Isaure', 'Léonie', 'Mahaut', 'Ombeline', 'Sidonie',
];
export const NAMES_M = [
  'Aubin', 'Bastien', 'Côme', 'Denis', 'Eloi', 'Florent', 'Gaspard', 'Hugues', 'Isidore', 'Josselin',
  'Lancelin', 'Mathurin', 'Noé', 'Octave', 'Pacôme', 'Quentin', 'Romaric', 'Silvère', 'Tanguy', 'Urbain',
  'Valentin', 'Yvon', 'Achille', 'Barnabé', 'Clovis', 'Elouan', 'Gildas', 'Léandre', 'Marius', 'Ronan',
];
export const VILLAGE_NAMES = ['Aubemont', 'Clairval', 'Brasaube', 'Feuval', 'Lueur-sur-Aube', 'Hautbrandon', 'Combefeu', 'Pré-Doré'];

export const TRAITS: Record<string, { label: string; desc: string }> = {
  robuste: { label: 'Robuste', desc: 'Craint moins le froid.' },
  vaillant: { label: 'Vaillant', desc: 'Travaille 15 % plus vite.' },
  gourmand: { label: 'Gourmand', desc: 'A faim plus souvent.' },
  frileux: { label: 'Frileux', desc: 'Le froid le mord davantage.' },
  joyeux: { label: 'Joyeux', desc: 'Humeur plus haute.' },
  sombre: { label: 'Mélancolique', desc: 'Humeur plus basse.' },
  erudit: { label: 'Curieux', desc: 'Étudie 30 % plus vite.' },
  habile: { label: 'Habile', desc: 'Artisanat 25 % plus rapide.' },
  agile: { label: 'Agile', desc: 'Marche plus vite.' },
};
export const TRAIT_IDS = Object.keys(TRAITS);
