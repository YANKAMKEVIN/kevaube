import { BUILDINGS, type BuildingGroup, type BuildingType } from '../data/buildings';
import type { Mode } from './types';

/**
 * Premier geste guidé : au tout début de la première partie, une main montre comment poser la
 * première cabane (le chapitre 1 en demande deux). Module pur : il dit quoi désigner selon l'état,
 * l'affichage est dans `ui/coach.ts`.
 */
export const FIRST_BUILDING: BuildingType = 'hut';

export type GuideStep =
  /** Toucher « Bâtir » dans la barre d'outils. */
  | { kind: 'outil' }
  /** Le tiroir montre une autre famille : revenir à l'onglet de la cabane. */
  | { kind: 'onglet'; tab: BuildingGroup }
  /** Choisir la cabane dans le tiroir. */
  | { kind: 'fiche'; type: BuildingType }
  /** Toucher la carte à l'endroit conseillé (coordonnées monde du centre du bâtiment). */
  | { kind: 'viser'; x: number; y: number }
  /** Au doigt : l'aperçu est bien placé, le toucher pour bâtir. */
  | { kind: 'poser'; x: number; y: number };

export interface GuideInput {
  /** Le premier geste a déjà été fait sur cet appareil. */
  done: boolean;
  /** Conseils activés dans les options, et pas de bot aux commandes. */
  enabled: boolean;
  /** Bâtiments posés par le joueur dans cette partie (le campement ne compte pas). */
  placed: number;
  /** Une fenêtre est ouverte par-dessus la carte. */
  modal: boolean;
  drawerOpen: boolean;
  /** Onglet affiché par le tiroir de construction. */
  tab: BuildingGroup | null;
  mode: Mode;
  /** Aperçu de placement en cours (coin haut-gauche, en tuiles). */
  ghost: { x: number; y: number; ok: boolean } | null;
  /** Emplacement conseillé pour la première cabane (coin haut-gauche), s'il en existe un. */
  spot: { x: number; y: number } | null;
  /** Écran tactile : un premier toucher vise, un second sur l'aperçu bâtit. */
  coarse: boolean;
}

/** Ce que la main doit désigner maintenant (null : rien à montrer). */
export function guideStep(i: GuideInput): GuideStep | null {
  if (i.done || !i.enabled || i.placed > 0 || i.modal) return null;
  const m = i.mode;
  if (m.k === 'build') {
    const d = BUILDINGS[m.type];
    if (i.coarse && i.ghost?.ok) return { kind: 'poser', x: i.ghost.x + d.w / 2, y: i.ghost.y + d.h / 2 };
    if (m.type === FIRST_BUILDING && i.spot) return { kind: 'viser', x: i.spot.x + d.w / 2, y: i.spot.y + d.h / 2 };
    return null;
  }
  // Un autre outil en main (chemins, rasage) : le joueur explore, la main attend.
  if (m.k !== 'none') return null;
  if (!i.drawerOpen) return { kind: 'outil' };
  const tab = BUILDINGS[FIRST_BUILDING].group;
  return i.tab === tab ? { kind: 'fiche', type: FIRST_BUILDING } : { kind: 'onglet', tab };
}

/** Le premier geste est-il fait ? (un bâtiment posé par le joueur, quel qu'il soit) */
export function guideDone(placed: number): boolean {
  return placed > 0;
}

/** Sélecteur de l'élément d'interface désigné (null : la cible est sur la carte). */
export function guideTarget(step: GuideStep): string | null {
  switch (step.kind) {
    case 'outil':
      return '[data-testid="tool-build"]';
    case 'onglet':
      return `[data-testid="tab-${step.tab}"]`;
    case 'fiche':
      return `[data-testid="bcard-${step.type}"]`;
    default:
      return null;
  }
}

/**
 * Où poser le bout du doigt sur l'élément désigné (fractions de sa largeur et de sa hauteur).
 * Sur « Bâtir », la main se tient à droite de l'icône pour ne cacher ni l'icône ni le mot.
 */
export function guideAnchor(step: GuideStep): { fx: number; fy: number } {
  return step.kind === 'outil' ? { fx: 0.8, fy: 0.22 } : { fx: 0.5, fy: 0.55 };
}

/** Hauteur de la main sous le bout du doigt (dessin et battement compris) : elle ne sort pas de l'écran. */
export const HAND_REACH = 56;

/**
 * Consigne courte affichée avec la main : une règle à la fois. Tiroir ouvert, la main suffit (une
 * consigne cacherait les fiches) ; cabane en main, la consigne de l'outil explique déjà le geste.
 */
export function guideCaption(step: GuideStep): string | null {
  return step.kind === 'outil' ? 'Vos colons n’ont pas de toit. Touchez « Bâtir ».' : null;
}

/**
 * Zone de la carte libre d'interface sur un téléphone tenu debout : sous le chapitre, au-dessus de
 * la consigne et de la barre d'outils. Un emplacement conseillé hors de cette zone y est ramené.
 */
export const COMFORT = { x0: 0.14, x1: 0.86, y0: 0.4, y1: 0.7, cx: 0.5, cy: 0.56 } as const;

export function inComfortZone(p: { x: number; y: number }, viewW: number, viewH: number): boolean {
  return p.x >= viewW * COMFORT.x0 && p.x <= viewW * COMFORT.x1 && p.y >= viewH * COMFORT.y0 && p.y <= viewH * COMFORT.y1;
}

/** Centre de caméra (en tuiles) qui amène le point monde `t` au milieu de la zone libre. */
export function cameraFor(t: { x: number; y: number }, viewW: number, viewH: number, scale: number): { x: number; y: number } {
  return { x: t.x - (viewW * (COMFORT.cx - 0.5)) / scale, y: t.y - (viewH * (COMFORT.cy - 0.5)) / scale };
}

/** Main fantôme (index pointé vers le haut), dessinée dans une boîte de 64 × 64 ; le bout du doigt est en (29, 9). */
export const HAND_PATH =
  'M24 30V12a5 5 0 0110 0v14l12.6 3.2A6 6 0 0151 35.6L49 50a8 8 0 01-8 7H30.5a8 8 0 01-6.4-3.2L13.6 39.7a4.4 4.4 0 016.8-5.5L24 38z';
