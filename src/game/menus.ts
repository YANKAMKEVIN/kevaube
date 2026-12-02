import { deleteSlot, type Slot } from '../core/save';
import type { Difficulty, MapId } from '../core/state';
import { defaultFoundation, renderLoad, renderNewGame, renderTitle, showScreen, type ScreenActions } from '../ui/screens';
import type { SafeStore } from './storage';
import type { SfxName } from './types';

/** Ce dont les écrans hors partie (titre, fondation, chargement, fin) ont besoin du jeu. */
export interface MenuHost {
  readonly store: SafeStore;
  sfx(n: SfxName): void;
  startGame(o: { mapId: MapId; difficulty: Difficulty; villageName: string; seed: number }): void;
  loadSlot(s: Slot): void;
  toTitle(): void;
  /** Reprend la partie gagnée en mode libre. */
  freePlay(): void;
  /** Un écran de menu (ni titre, ni partie) a la main. */
  enterMenu(): void;
}

/** Actions communes des écrans de menu. */
export function screenActions(host: MenuHost): ScreenActions {
  return {
    start: (o) => host.startGame(o),
    load: (s) => host.loadSlot(s),
    remove: (s) => deleteSlot(host.store, s),
    freePlay: () => host.freePlay(),
    toTitle: () => host.toTitle(),
    click: () => host.sfx('click'),
  };
}

/** Menu de l'écran titre : continuer, nouvelle partie, charger, aide. */
export function showTitleMenu(host: MenuHost): void {
  showScreen('title');
  const a = screenActions(host);
  renderTitle(host.store, {
    ...a,
    cont: () => host.loadSlot('auto'),
    newGame: () => {
      host.sfx('open');
      showScreen('newgame');
      host.enterMenu();
      renderNewGame(a);
    },
    foundNow: () => host.startGame(defaultFoundation()),
    openLoad: () => {
      host.sfx('open');
      showScreen('load');
      host.enterMenu();
      renderLoad(host.store, a);
    },
  });
}
