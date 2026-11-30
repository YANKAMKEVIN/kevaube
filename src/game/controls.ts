import { BUILDINGS } from '../data/buildings';
import { Commands } from '../core/commands';
import { canRoad } from '../core/placement';
import type { Overlay, Renderer } from '../render/renderer';
import type { Hud } from '../ui/hud';
import type { Host, Mode } from './types';

/** Ce dont les commandes du joueur ont besoin du jeu. */
export interface ControlsHost extends Host {
  readonly renderer: Renderer;
  readonly hud: Hud | null;
  inGame(): boolean;
  modalOpen(): boolean;
  togglePause(): void;
}

interface Tile {
  x: number;
  y: number;
}

/** Longueur maximale d'un tracé de chemin en un seul glissé. */
const MAX_ROAD_DRAG = 120;

/**
 * Traduit les gestes (toucher, souris, clavier) en commandes de jeu :
 * bâtir, tracer ou effacer des chemins, raser, sélectionner.
 */
export class Controls {
  private hoverTile: Tile | null = null;
  private roadDrag: { x0: number; y0: number; tiles: (Tile & { ok: boolean })[] } | null = null;
  /** Surimpression réutilisée d'une image à l'autre. */
  private readonly ov: Overlay = {};
  /** Visée au clavier : l'aperçu suit le centre de l'écran (flèches pour viser, Entrée pour bâtir). */
  private kbAim = false;

  constructor(private readonly host: ControlsHost) {}

  /** Oublie l'aperçu et le tracé en cours (changement d'outil). */
  resetGesture(): void {
    this.roadDrag = null;
    this.hoverTile = null;
    this.kbAim = false;
  }

  /** Passe à la visée au clavier si un bâtiment est en main (l'aperçu se place au centre de l'écran). */
  aimWithKeys(): void {
    if (this.host.mode.k !== 'build' || this.kbAim) return;
    this.kbAim = true;
    this.host.hud?.hint('Flèches : viser · Entrée : bâtir · Échap : terminer.', {
      label: 'Terminer',
      run: () => {
        this.host.setMode({ k: 'none' });
        this.host.hud?.closeDrawer();
      },
    });
  }

  /** Place l'aperçu au centre de l'écran (sans objet temporaire quand il existe déjà). */
  private aimAtCenter(): void {
    const m = this.host.mode;
    if (m.k !== 'build') return;
    const cam = this.host.renderer.cam;
    const d = BUILDINGS[m.type];
    const x = Math.round(cam.x - d.w / 2);
    const y = Math.round(cam.y - d.h / 2);
    if (this.hoverTile) {
      this.hoverTile.x = x;
      this.hoverTile.y = y;
    } else this.hoverTile = { x, y };
  }

  /** Visée au clavier : vrai tant que l'aperçu suit le centre de l'écran. */
  get aimingWithKeys(): boolean {
    return this.kbAim;
  }

  private tileAt(sx: number, sy: number): Tile {
    const p = this.host.renderer.cam.toWorld(sx, sy);
    return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }

  /** Coin haut-gauche du bâtiment visé (centré sous le pointeur en mode construction). */
  private originFor(sx: number, sy: number): Tile {
    const p = this.host.renderer.cam.toWorld(sx, sy);
    const m = this.host.mode;
    if (m.k !== 'build') return { x: Math.floor(p.x), y: Math.floor(p.y) };
    const d = BUILDINGS[m.type];
    return { x: Math.round(p.x - d.w / 2), y: Math.round(p.y - d.h / 2) };
  }

  onHover(sx: number, sy: number): void {
    if (!this.host.inGame()) return;
    this.kbAim = false;
    this.hoverTile = this.originFor(sx, sy);
  }

  onTap(sx: number, sy: number, touch = false): void {
    const host = this.host;
    if (!host.inGame() || host.modalOpen()) return;
    const w = host.world;
    const m = host.mode;
    if (m.k === 'build') {
      const o = this.originFor(sx, sy);
      // Au doigt : un premier toucher montre l'aperçu, un second sur l'aperçu confirme.
      if (touch) {
        const prev = this.hoverTile;
        const d = BUILDINGS[m.type];
        const t = this.tileAt(sx, sy);
        const onGhost = prev && t.x >= prev.x - 1 && t.x <= prev.x + d.w && t.y >= prev.y - 1 && t.y <= prev.y + d.h;
        if (!onGhost) {
          this.hoverTile = o;
          host.sfx('click');
          return;
        }
      } else this.hoverTile = o;
      const at = this.hoverTile!;
      const chk = Commands.canBuild(w, m.type, at.x, at.y);
      if (!chk.ok) {
        host.sfx('deny');
        host.hud?.toast(chk.reason ?? 'Impossible ici.', 'bad');
        return;
      }
      const b = Commands.build(w, m.type, at.x, at.y);
      if (b) {
        host.sfx('place');
        if (!w.has(BUILDINGS[m.type].cost)) host.hud?.toast('Chantier posé, mais il manque des matériaux : il attendra.', 'info');
        if (BUILDINGS[m.type].unique) host.setMode({ k: 'none' });
      }
      return;
    }
    if (m.k === 'road' || m.k === 'unroad') {
      const t = this.tileAt(sx, sy);
      const ok = m.k === 'road' ? Commands.road(w, t.x, t.y) : Commands.unroad(w, t.x, t.y);
      host.sfx(ok ? 'click' : 'deny');
      return;
    }
    const pick = host.renderer.pick(w, sx, sy);
    if (m.k === 'demolish') {
      if (pick.building && pick.building.type !== 'camp' && pick.building.type !== 'lighthouse') {
        const label = BUILDINGS[pick.building.type].label;
        Commands.demolish(w, pick.building.id);
        host.sfx('place');
        host.hud?.toast(`${label} : bâtiment rasé.`);
      } else host.sfx('deny');
      return;
    }
    if (pick.colonist) host.select({ k: 'colonist', id: pick.colonist.id });
    else if (pick.building) host.select({ k: 'building', id: pick.building.id });
    else host.select(null);
    host.sfx('click');
  }

  onDragStart(sx: number, sy: number): boolean {
    const k = this.host.mode.k;
    if (!this.host.inGame() || (k !== 'road' && k !== 'unroad')) return false;
    const t = this.tileAt(sx, sy);
    this.roadDrag = { x0: t.x, y0: t.y, tiles: [] };
    this.onDragMove(sx, sy);
    return true;
  }

  onDragMove(sx: number, sy: number): void {
    const d = this.roadDrag;
    if (!d) return;
    const w = this.host.world;
    const building = this.host.mode.k === 'road';
    const t = this.tileAt(sx, sy);
    d.tiles = roadPath(d.x0, d.y0, t.x, t.y)
      .slice(0, MAX_ROAD_DRAG)
      .map((q) => ({ ...q, ok: building ? canRoad(w, q.x, q.y) : w.inB(q.x, q.y) && !!w.s.road[w.idx(q.x, q.y)] }));
  }

  onDragEnd(): void {
    const d = this.roadDrag;
    this.roadDrag = null;
    if (!d) return;
    const w = this.host.world;
    const building = this.host.mode.k === 'road';
    let n = 0;
    for (const t of d.tiles) if (t.ok && (building ? Commands.road(w, t.x, t.y) : Commands.unroad(w, t.x, t.y))) n++;
    this.host.sfx(n ? 'place' : 'deny');
  }

  onKey(e: KeyboardEvent): void {
    const host = this.host;
    if (!host.inGame()) return;
    const k = e.key.toLowerCase();
    const cam = host.renderer.cam;
    if (k === 'escape') {
      if (host.modalOpen()) host.closeModal();
      else if (host.hud?.drawerOpen && host.mode.k === 'none') host.hud.closeDrawer();
      else if (host.mode.k !== 'none') {
        host.setMode({ k: 'none' });
        host.hud?.closeDrawer();
      } else if (host.selection) host.select(null);
      else host.openModal('menu');
    } else if (host.modalOpen()) return;
    else if (k === 'enter' && host.mode.k === 'build' && !onControl(e.target)) {
      // Entrée sur la carte (pas sur un bouton) : la première vise au centre, les suivantes bâtissent.
      e.preventDefault();
      if (!this.kbAim) this.aimWithKeys();
      else this.onTap(this.host.renderer.cam.viewW / 2, this.host.renderer.cam.viewH / 2);
    } else if (k === ' ') {
      e.preventDefault();
      host.togglePause();
    } else if (k >= '1' && k <= '4') host.setSpeed([1, 2, 4, 8][Number(k) - 1]!);
    else if (k === 'b') (document.querySelector('[data-testid="tool-build"]') as HTMLElement | null)?.click();
    else if (k === 'r') host.setMode(host.mode.k === 'road' ? { k: 'none' } : { k: 'road' });
    else if (k === '+' || k === '=') cam.zoomAt(1.2, window.innerWidth / 2, window.innerHeight / 2);
    else if (k === '-') cam.zoomAt(1 / 1.2, window.innerWidth / 2, window.innerHeight / 2);
  }

  /** Surimpression du moment (aperçu, tracé, sélection). Le même objet est réutilisé. */
  overlay(): Overlay {
    const ov = this.ov;
    const host = this.host;
    ov.ghost = null;
    ov.roadGhost = undefined;
    ov.selectedBuilding = undefined;
    ov.selectedColonist = undefined;
    if (!host.inGame()) return ov;
    const m = host.mode;
    if (m.k === 'build' && this.kbAim) this.aimAtCenter();
    if (m.k === 'build' && this.hoverTile) {
      const { x, y } = this.hoverTile;
      ov.ghost = { type: m.type, x, y, ok: Commands.canBuild(host.world, m.type, x, y).ok };
    }
    if (this.roadDrag) ov.roadGhost = this.roadDrag.tiles;
    const s = host.selection;
    if (s?.k === 'building') ov.selectedBuilding = s.id;
    if (s?.k === 'colonist') ov.selectedColonist = s.id;
    return ov;
  }
}

/** La cible d'une touche est-elle un bouton ou un champ (qui gère lui-même Entrée) ? */
function onControl(t: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(t instanceof HTMLElement)) return false;
  return /^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(t.tagName) || t.getAttribute('role') === 'button';
}

/** Tracé en L d'un chemin de (x0, y0) à (x1, y1) : d'abord l'axe le plus long, sans doublon. */
export function roadPath(x0: number, y0: number, x1: number, y1: number): Tile[] {
  const tiles: Tile[] = [];
  const horizFirst = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
  const corner = horizFirst ? { x: x1, y: y0 } : { x: x0, y: y1 };
  const seg = (a: Tile, b: Tile): void => {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let k = 0; k <= n; k++) {
      const x = a.x + Math.sign(b.x - a.x) * Math.min(k, Math.abs(b.x - a.x));
      const y = a.y + Math.sign(b.y - a.y) * Math.min(k, Math.abs(b.y - a.y));
      if (!tiles.some((q) => q.x === x && q.y === y)) tiles.push({ x, y });
    }
  };
  seg({ x: x0, y: y0 }, corner);
  seg(corner, { x: x1, y: y1 });
  return tiles;
}

/** Consigne affichée quand un outil est choisi (null : aucun outil). */
export function modeHint(m: Mode): string | null {
  switch (m.k) {
    case 'build':
      return `${BUILDINGS[m.type].label} : touchez la carte pour viser, puis touchez l’aperçu pour bâtir.`;
    case 'road':
      return 'Glissez pour tracer un chemin (on y marche plus vite). Retouchez « Chemins » pour effacer.';
    case 'unroad':
      return 'Glissez sur un chemin pour l’effacer.';
    case 'demolish':
      return 'Touchez un bâtiment pour le raser (les matériaux sont en partie rendus).';
    default:
      return null;
  }
}
