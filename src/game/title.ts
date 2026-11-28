import { Bot } from '../core/bot';
import { TICKS_PER_DAY } from '../core/constants';
import { newGame, step, type NewGameOptions } from '../core/sim';
import type { World } from '../core/world';
import type { Camera } from '../render/camera';
import { h } from '../ui/dom';

/** Village de démonstration qui vit derrière l'écran titre. */
export const DEMO: Required<Pick<NewGameOptions, 'seed' | 'mapId' | 'difficulty' | 'villageName'>> = {
  seed: 20261127,
  mapId: 'val',
  difficulty: 'douce',
  villageName: 'Aube',
};
/** Jours joués d'avance par le bot pour que la démo ait déjà quelques maisons. */
export const DEMO_DAYS = 30;

/** Tics joués d'un bloc entre deux lectures de l'horloge pendant la mise en route. */
const WARM_CHUNK = 120;

/**
 * Village de démonstration, mis en route sans bloquer le premier affichage :
 * l'écran titre s'affiche tout de suite sur le campement de départ, puis les
 * 30 jours d'avance sont joués par tranches de quelques millisecondes par image
 * (le village se bâtit en accéléré derrière le titre). Chaque démo a son propre bot.
 */
export class DemoVillage {
  readonly world: World = newGame(DEMO);
  readonly bot = new Bot();
  private left = TICKS_PER_DAY * DEMO_DAYS;

  /** Les jours d'avance sont-ils tous joués ? */
  get ready(): boolean {
    return this.left === 0;
  }

  /** Tics d'avance restant à jouer. */
  get remaining(): number {
    return this.left;
  }

  /** Joue d'avance pendant au plus `budgetMs` (horloge injectable pour les tests). Vrai une fois prêt. */
  warm(budgetMs: number, now: () => number = () => performance.now()): boolean {
    const until = now() + budgetMs;
    while (this.left > 0) {
      const n = Math.min(WARM_CHUNK, this.left);
      for (let i = 0; i < n; i++) this.tick();
      this.left -= n;
      if (now() >= until) break;
    }
    if (this.left === 0) this.world.syncRng();
    return this.ready;
  }

  /** Un tic de démo : le bot réfléchit, le monde avance. */
  tick(): void {
    this.bot.think(this.world);
    step(this.world);
  }
}

export function isDemoWorld(w: World | undefined): boolean {
  return !!w && w.s.villageName === DEMO.villageName && w.s.seed === DEMO.seed;
}

/** Lente dérive de la caméra autour du feu de camp (écran titre). */
export function driftCamera(cam: Camera, w: World, t: number, dt: number): void {
  const camp = w.s.buildings[0];
  if (!camp) return;
  cam.x += (camp.x + 1 + Math.cos(t * 0.05) * 6 - cam.x) * dt * 0.3;
  cam.y += (camp.y + 2 + Math.sin(t * 0.04) * 3 - cam.y) * dt * 0.3;
}

/** Message bref hors partie (écran titre). */
export function flash(text: string): void {
  const el = h('div', { class: 'toast bad', style: 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9' }, text);
  document.body.append(el);
  window.setTimeout(() => el.remove(), 5000);
}
