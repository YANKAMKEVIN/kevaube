/**
 * Bouton retour d'Android, sans dépendance au navigateur (testé tel quel) : il défait la dernière
 * chose ouverte, dans le même ordre que la touche Échap au clavier, met la partie en pause au lieu
 * de fermer l'appli en plein village, et ne quitte l'appli que depuis l'écran titre.
 */
export type ActionRetour = 'quitter' | 'aide' | 'titre' | 'fenetre' | 'tiroir' | 'outil' | 'selection' | 'pause';

export interface EtatRetour {
  /** Écran affiché : titre, partie, ou un écran intermédiaire (fondation, chargement). */
  ecran: 'title' | 'game' | 'other';
  /** Aide « Comment jouer » dépliée sur l'écran titre. */
  aide: boolean;
  /** Une fenêtre (pause, savoir, habitants…) est ouverte. */
  fenetre: boolean;
  /** Tiroir de construction ouvert. */
  tiroir: boolean;
  /** Un outil est en main (construire, tracer un chemin, démolir…). */
  outil: boolean;
  /** Un bâtiment ou un habitant est sélectionné. */
  selection: boolean;
}

export function actionRetour(e: EtatRetour): ActionRetour {
  if (e.ecran === 'title') return e.aide ? 'aide' : 'quitter';
  if (e.ecran === 'other') return 'titre';
  if (e.fenetre) return 'fenetre';
  if (e.tiroir && !e.outil) return 'tiroir';
  if (e.outil) return 'outil';
  if (e.selection) return 'selection';
  return 'pause';
}
