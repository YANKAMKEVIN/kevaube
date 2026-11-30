import { BUILDINGS } from '../data/buildings';
import type { Building } from './state';
import type { World } from './world';

// Gestion du bois par le bot : repérer les cabanes de bûcheron dont la forêt est épuisée
// pour en bâtir une ailleurs (sans rien changer aux règles du jeu).

/** En dessous de ce nombre d'arbres mûrs, une cabane de bûcheron est considérée comme épuisée. */
export const DRY_TREES = 6;

/** Arbres abattables (mûrs, hors bâtiment) dans le rayon de travail d'une cabane de bûcheron. */
export function matureAround(w: World, b: Building): number {
  const d = BUILDINGS[b.type];
  const r = d.radius ?? 10;
  const cx = b.x + d.w / 2;
  const cy = b.y + d.h / 2;
  let n = 0;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(w.h - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w.w - 1, Math.ceil(cx + r)); x++) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r) continue;
      const i = w.idx(x, y);
      if (w.s.trees[i]! >= 75 && !w.occ[i]) n++;
    }
  }
  return n;
}

/** Cabane de bûcheron dont la forêt est (presque) épuisée. */
export function isDry(w: World, b: Building): boolean {
  return matureAround(w, b) < DRY_TREES;
}

export function productiveWoodcutters(w: World): number {
  let n = 0;
  for (const b of w.s.buildings) if (b.type === 'woodcutter' && b.built && !isDry(w, b)) n++;
  return n;
}
