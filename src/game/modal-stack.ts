import type { SafeStore } from './storage';
import { clear } from '../ui/dom';
import type { Hud } from '../ui/hud';
import { modalContent } from '../ui/modals';
import type { Host, ModalId } from './types';

/** Fenêtres qui mettent la partie en pause tant qu'elles sont ouvertes. */
export const PAUSING_MODALS: readonly ModalId[] = ['menu', 'save', 'options', 'help'];

export interface ModalHost extends Host {
  readonly hud: Hud | null;
  readonly store: SafeStore;
  /** Met en pause en retenant la vitesse courante. */
  holdPause(): void;
  /** Reprend à la vitesse retenue si la partie est toujours en pause. */
  releasePause(): void;
}

/** Une seule fenêtre ouverte à la fois ; les fenêtres « vivantes » se rafraîchissent pendant le jeu. */
export class ModalStack {
  current: ModalId | null = null;

  constructor(private readonly host: ModalHost) {}

  open(id: ModalId): void {
    const hud = this.host.hud;
    if (!hud) return;
    if (!this.current && PAUSING_MODALS.includes(id)) this.host.holdPause();
    if (this.current !== id) this.host.sfx('open');
    this.current = id;
    clear(hud.modal);
    hud.modal.append(modalContent(this.host, id, this.host.store));
    hud.modal.classList.add('open');
  }

  close(): void {
    if (!this.current) return;
    const wasPausing = PAUSING_MODALS.includes(this.current);
    this.current = null;
    const hud = this.host.hud;
    if (hud) {
      hud.modal.classList.remove('open');
      clear(hud.modal);
    }
    if (wasPausing) this.host.releasePause();
  }

  /** Redessine une fenêtre vivante (habitants, savoir…) sans perdre le défilement. */
  refreshLive(): void {
    const hud = this.host.hud;
    const id = this.current;
    if (!hud || !id || PAUSING_MODALS.includes(id) || this.host.speed <= 0) return;
    const sheet = hud.modal.firstElementChild as HTMLElement | null;
    const scroll = sheet?.scrollTop ?? 0;
    clear(hud.modal);
    const fresh = modalContent(this.host, id, this.host.store);
    hud.modal.append(fresh);
    fresh.scrollTop = scroll;
  }
}
