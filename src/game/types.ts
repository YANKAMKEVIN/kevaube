import type { BuildingType } from '../data/buildings';
import type { World } from '../core/world';

/** Outil actif dans la vue de jeu. */
export type Mode =
  | { k: 'none' }
  | { k: 'build'; type: BuildingType }
  | { k: 'road' }
  | { k: 'unroad' }
  | { k: 'demolish' };

export type Selection = { k: 'building'; id: number } | { k: 'colonist'; id: number } | null;

export type ModalId = 'research' | 'people' | 'caravan' | 'chronicle' | 'menu' | 'save' | 'options' | 'help';

/** Ce que l'interface peut demander au jeu (évite les dépendances circulaires). */
export interface Host {
  readonly world: World;
  speed: number;
  mode: Mode;
  selection: Selection;
  setSpeed(n: number): void;
  setMode(m: Mode): void;
  /** Bâtiment choisi au clavier : l'aperçu suit le centre de l'écran (flèches, puis Entrée). */
  aimWithKeys?(): void;
  select(s: Selection): void;
  focus(x: number, y: number): void;
  openModal(id: ModalId): void;
  closeModal(): void;
  saveTo(slot: 'auto' | '1' | '2' | '3'): boolean;
  quitToTitle(): void;
  sfx(name: SfxName): void;
  options: Options;
  setOptions(o: Partial<Options>): void;
}

export type SfxName = 'click' | 'place' | 'deny' | 'chapter' | 'bad' | 'good' | 'open';

export interface Options {
  music: number;
  sfx: number;
  quality: 'auto' | 'basse' | 'moyenne' | 'haute';
  autosave: boolean;
  tutorial: boolean;
}

export const DEFAULT_OPTIONS: Options = { music: 0.5, sfx: 0.7, quality: 'auto', autosave: true, tutorial: true };
