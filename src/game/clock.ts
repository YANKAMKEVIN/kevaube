import type { Quality } from '../render/renderer';
import type { Options } from './types';

/** Tics de simulation par seconde réelle à vitesse ×1. */
export const TICKS_PER_SECOND = 10;
/** Plafond de tics joués en une image : évite la spirale de rattrapage sur un téléphone lent. */
export const MAX_STEPS_PER_FRAME = 240;
/** Durée d'image maximale prise en compte (s) : un retour d'onglet ne fait pas sauter des heures. */
export const MAX_FRAME_DT = 0.1;

/** Accumulateur à pas fixe : convertit le temps réel en nombre de tics à jouer. */
export class FixedStep {
  private acc = 0;

  reset(): void {
    this.acc = 0;
  }

  /** Nombre de tics à jouer pour dt secondes réelles à la vitesse donnée. */
  advance(dt: number, speed: number): number {
    if (speed <= 0 || !(dt > 0)) return 0;
    this.acc += Math.min(dt, MAX_FRAME_DT) * TICKS_PER_SECOND * speed;
    const n = Math.min(MAX_STEPS_PER_FRAME, Math.floor(this.acc));
    this.acc -= n;
    if (this.acc > MAX_STEPS_PER_FRAME) this.acc = 0;
    return n;
  }
}

/** Densité de pixels maximale selon la qualité : un écran 3× ne coûte pas 9× plus cher. */
export function dprCap(q: Quality): number {
  return q === 'basse' ? 1 : q === 'moyenne' ? 1.5 : 2;
}

export function effectiveDpr(q: Quality, deviceDpr: number): number {
  return Math.min(dprCap(q), deviceDpr > 0 ? deviceDpr : 1);
}

/** Qualité de départ : « auto » choisit « moyenne » sur les petits appareils peu puissants. */
export function initialQuality(option: Options['quality'], cores: number, width: number): Quality {
  if (option !== 'auto') return option;
  return cores <= 4 && width < 800 ? 'moyenne' : 'haute';
}

/**
 * Moyenne glissante du temps de rendu, sans tableau ni allocation :
 * au bout de `window` images, propose une qualité plus basse si c'est trop lent.
 */
export class FrameBudget {
  private sum = 0;
  private n = 0;

  constructor(
    private readonly budgetMs = 14,
    private readonly window = 90,
  ) {}

  /** Renvoie la nouvelle qualité si elle doit baisser, sinon null. */
  add(ms: number, current: Quality): Quality | null {
    this.sum += ms;
    if (++this.n < this.window) return null;
    const avg = this.sum / this.n;
    this.sum = 0;
    this.n = 0;
    if (avg <= this.budgetMs || current === 'basse') return null;
    return current === 'haute' ? 'moyenne' : 'basse';
  }
}
