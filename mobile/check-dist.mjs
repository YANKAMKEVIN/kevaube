// Vérifie que le jeu construit (dist/) est autonome avant de l'embarquer dans l'appli :
// tout fichier référencé existe et rien n'est chargé depuis Internet (l'appli marche hors ligne).
import { checkWww } from './www-check.mjs';

const problems = checkWww(new URL('../dist', import.meta.url).pathname);
if (problems.length) {
  console.error(`dist/ n'est pas autonome :\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('dist/ autonome : prêt pour l\'appli.');
