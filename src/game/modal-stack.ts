import type { SafeStore } from './storage';
import { focusables, pressingIn, rebuildKeepingFocus, trapTab } from '../ui/a11y';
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
  /** Élément qui avait le focus avant la première fenêtre : il le retrouve à la fermeture. */
  private opener: HTMLElement | null = null;

  constructor(private readonly host: ModalHost) {
    // Tab et Maj+Tab restent dans la fenêtre ouverte (la barre et le dock derrière ne prennent pas le focus).
    window.addEventListener('keydown', (e) => {
      const hud = this.host.hud;
      if (this.current && hud) trapTab(hud.modal, e);
    });
  }

  open(id: ModalId): void {
    const hud = this.host.hud;
    if (!hud) return;
    if (!this.current) {
      if (PAUSING_MODALS.includes(id)) this.host.holdPause();
      const a = document.activeElement;
      this.opener = a instanceof HTMLElement && a !== document.body ? a : null;
    }
    const same = this.current === id;
    if (!same) this.host.sfx('open');
    this.current = id;
    const fill = (): HTMLElement => {
      clear(hud.modal);
      const sheet = modalContent(this.host, id, this.host.store);
      hud.modal.append(sheet);
      hud.modal.classList.add('open');
      return sheet;
    };
    // La même fenêtre redessinée (« + » des bâtisseurs, emplacement écrit…) garde le focus où il était.
    if (same) return rebuildKeepingFocus(hud.modal, () => void fill());
    // Nouvelle fenêtre de dialogue : le focus y entre (premier bouton après « Fermer »), Tab y reste piégé.
    const list = focusables(fill());
    (list[1] ?? list[0])?.focus({ preventScroll: true });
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
    const back = this.opener;
    this.opener = null;
    if (back?.isConnected && back.getClientRects().length > 0) back.focus({ preventScroll: true });
  }

  /** Redessine une fenêtre vivante (habitants, savoir…) sans perdre le défilement. */
  refreshLive(): void {
    const hud = this.host.hud;
    const id = this.current;
    if (!hud || !id || PAUSING_MODALS.includes(id) || this.host.speed <= 0) return;
    // Un bouton tenu enfoncé ne doit pas disparaître avant d'être relâché (clic perdu).
    if (pressingIn(hud.modal)) return;
    const sheet = hud.modal.firstElementChild as HTMLElement | null;
    const scroll = sheet?.scrollTop ?? 0;
    rebuildKeepingFocus(hud.modal, () => {
      clear(hud.modal);
      const fresh = modalContent(this.host, id, this.host.store);
      hud.modal.append(fresh);
      fresh.scrollTop = scroll;
    });
  }
}
