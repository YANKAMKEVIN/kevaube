import { calendar } from '../core/calendar';
import { housingCapacity } from '../core/population';
import type { World } from '../core/world';

export interface Tip {
  id: string;
  text: string;
  when(w: World): boolean;
}

/** Conseils du conteur, montrés une fois chacun quand la situation s'y prête. */
export const TIPS: Tip[] = [
  { id: 'start', text: 'Glissez pour explorer. Touchez « Bâtir » : un bûcheron et une cueillette sont un bon début.', when: (w) => w.s.tick > 20 && w.s.tick < 1200 * 4 && w.s.buildings.length < 4 },
  { id: 'woodcutter', text: 'Le bois est la base de tout. Placez un bûcheron près d’une forêt.', when: (w) => w.s.tick > 1200 && !w.s.buildings.some((b) => b.type === 'woodcutter') },
  { id: 'food', text: 'Les vivres baissent. Une cabane de pêcheur au bord de l’eau ou un cueilleur près des buissons aideront.', when: (w) => w.foodTotal() < w.s.colonists.length * 10 },
  { id: 'housing', text: 'Plus de monde que de lits : bâtissez des huttes, sinon le froid de la nuit fera des dégâts.', when: (w) => housingCapacity(w) < w.s.colonists.length && w.s.tick > 1200 * 3 },
  { id: 'firewood', text: 'L’automne est là. Un fendeur transforme les rondins en bûches de chauffe pour l’hiver.', when: (w) => calendar(w.s.tick).season === 2 && w.countBuilt('chopper') === 0 },
  { id: 'school', text: 'Une Maison du savoir (onglet « Vie du village ») permet de faire des découvertes.', when: (w) => w.s.chapter >= 2 && w.countBuilt('school') === 0 },
  { id: 'research', text: 'La Maison du savoir attend un projet : ouvrez « Savoir » et choisissez une découverte.', when: (w) => w.countBuilt('school') > 0 && !w.s.research.current },
  { id: 'caravan', text: 'Une caravane est arrivée ! Ouvrez « Caravane » pour échanger vos surplus.', when: (w) => !!w.s.caravan },
  { id: 'winter', text: 'L’hiver mord. Gardez les bûches au-dessus de zéro et habillez les colons de manteaux.', when: (w) => calendar(w.s.tick).season === 3 },
  { id: 'storage', text: 'Les réserves sont pleines : un entrepôt ou un grenier débloquera la production.', when: (w) => w.used('goods') >= w.capacity('goods') - 3 },
];
