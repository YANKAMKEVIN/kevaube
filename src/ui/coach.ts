import { findSpot } from '../core/bot';
import type { BuildingGroup } from '../data/buildings';
import { FIRST_BUILDING, HAND_PATH, HAND_REACH, cameraFor, guideAnchor, guideCaption, guideDone, guideStep, guideTarget, inComfortZone, type GuideStep } from '../game/guide-step';
import { loadProfile, saveProfile } from '../game/profile';
import type { SlotStore } from '../core/save';
import type { Host } from '../game/types';
import type { Camera } from '../render/camera';
import { h } from './dom';

export interface CoachHost extends Host {
  readonly store: SlotStore;
  readonly autoplay: boolean;
  readonly renderer: { readonly cam: Camera };
  modalOpen(): boolean;
}

type Ghost = { x: number; y: number; ok: boolean } | null;

const SVG = 'http://www.w3.org/2000/svg';

function hand(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('class', 'coach-hand');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset.testid = 'main-guide';
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', HAND_PATH);
  svg.append(path);
  return svg;
}

/**
 * Main fantôme du premier geste. Elle désigne « Bâtir », la cabane, puis une clairière ; la cible est
 * éclairée et le reste assombri. Rien ici ne prend les touchers (`pointer-events: none`) : on tape
 * « à travers » la main. Elle s'efface au premier bâtiment posé et ne revient plus (profil versionné).
 */
export class Coach {
  /** Voile sous l'interface : il assombrit la carte autour de la cible. */
  private readonly veil = h('div', { class: 'coach-veil', 'aria-hidden': 'true' });
  /** La main, par-dessus toute l'interface. */
  private readonly layer = h('div', { class: 'coach', 'aria-hidden': 'true' }, hand());
  private done: boolean;
  private spot: { x: number; y: number } | null | undefined;
  private key = '';
  private lit: HTMLElement | null = null;
  private caption: string | null = null;
  private pos = '';

  constructor(
    private readonly host: CoachHost,
    private readonly root: HTMLElement,
    private readonly drawer: { readonly open: boolean; readonly tab: BuildingGroup },
    private readonly say: (text: string | null) => void,
  ) {
    this.done = loadProfile(host.store).premierGeste;
    this.layer.hidden = this.veil.hidden = true;
    root.prepend(this.veil);
    root.append(this.layer);
    // Une partie reprise avec des bâtiments prouve que le joueur sait bâtir.
    if (!this.done && guideDone(this.placed())) this.finish();
  }

  /** La main est-elle à l'écran ? (les conseils écrits attendent leur tour) */
  get active(): boolean {
    return !this.layer.hidden;
  }

  private placed(): number {
    let n = 0;
    for (const b of this.host.world.s.buildings) if (b.type !== 'camp') n++;
    return n;
  }

  private finish(): void {
    this.done = true;
    saveProfile(this.host.store, { v: 1, premierGeste: true });
    this.show(null, null);
  }

  /** À chaque image tant que le premier geste n'est pas fait : suit l'état du jeu et la caméra. */
  frame(ghost: Ghost): void {
    if (this.done) return;
    const host = this.host;
    const placed = this.placed();
    if (guideDone(placed)) return this.finish();
    const building = host.mode.k === 'build';
    if (building && this.spot === undefined) this.spot = findSpot(host.world, FIRST_BUILDING);
    const step = guideStep({
      done: false,
      enabled: host.options.tutorial && !host.autoplay,
      placed,
      modal: host.modalOpen(),
      drawerOpen: this.drawer.open,
      tab: this.drawer.tab,
      mode: host.mode,
      ghost,
      spot: this.spot ?? null,
      coarse: window.matchMedia('(pointer: coarse)').matches,
    });
    this.show(step, step ? this.place(step) : null);
  }

  /** Point d'écran désigné (bout du doigt), ou null si la cible n'est pas affichée. */
  private place(step: GuideStep): { x: number; y: number; el: HTMLElement | null } | null {
    const sel = guideTarget(step);
    if (sel) {
      const el = this.root.querySelector<HTMLElement>(sel);
      const r = el?.getBoundingClientRect();
      if (!el || !r || r.width === 0) return null;
      const a = guideAnchor(step);
      return { x: r.left + r.width * a.fx, y: Math.max(r.top + 4, Math.min(r.top + r.height * a.fy, window.innerHeight - HAND_REACH)), el };
    }
    if (step.kind !== 'viser' && step.kind !== 'poser') return null;
    const cam = this.host.renderer.cam;
    // L'emplacement conseillé est amené une fois dans la zone libre d'interface ; ensuite le joueur reste maître de la carte.
    if (step.kind === 'viser' && this.key !== 'viser' && !inComfortZone(cam.toScreen(step.x, step.y), cam.viewW, cam.viewH)) {
      const c = cameraFor(step, cam.viewW, cam.viewH, cam.scale);
      cam.centerOn(c.x, c.y);
    }
    const p = cam.toScreen(step.x, step.y);
    return { x: p.x, y: p.y, el: null };
  }

  private show(step: GuideStep | null, at: { x: number; y: number; el: HTMLElement | null } | null): void {
    const visible = !!step && !!at;
    const key = visible ? step.kind : '';
    if (this.layer.hidden === visible) this.layer.hidden = this.veil.hidden = !visible;
    const lit = at?.el ?? null;
    if (lit !== this.lit) {
      this.lit?.classList.remove('coach-lit');
      this.lit?.parentElement?.classList.remove('coach-dim');
      lit?.classList.add('coach-lit');
      lit?.parentElement?.classList.add('coach-dim');
      this.lit = lit;
    }
    if (key !== this.key) {
      this.key = key;
      this.layer.dataset.step = this.veil.dataset.step = key;
      const caption = visible ? guideCaption(step) : null;
      // La main ne retire que la consigne qu'elle a écrite (pas celle d'un outil pris entre-temps).
      if (caption) this.say(caption);
      else if (this.caption && this.root.querySelector('[data-testid="hint"] span')?.textContent === this.caption) this.say(null);
      this.caption = caption;
    }
    if (!at) return;
    const pos = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
    if (pos === this.pos) return;
    this.pos = pos;
    const [x, y] = pos.split(' ') as [string, string];
    this.layer.style.transform = `translate(${x}, ${y})`;
    this.veil.style.setProperty('--x', x);
    this.veil.style.setProperty('--y', y);
  }
}
