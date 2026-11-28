import type { Bot } from '../core/bot';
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

export function makeDemoWorld(bot: Bot): World {
  const w = newGame(DEMO);
  for (let i = 0; i < TICKS_PER_DAY * DEMO_DAYS; i++) {
    bot.think(w);
    step(w);
  }
  return w;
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
