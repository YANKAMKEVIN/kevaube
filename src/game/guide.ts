import { pressingIn, rebuildKeepingFocus } from '../ui/a11y';
import { Coach } from '../ui/coach';
import { clear, h } from '../ui/dom';
import type { Hud } from '../ui/hud';
import { buildingPanel, colonistPanel } from '../ui/panels';
import type { Camera } from '../render/camera';
import { saveSeenTips, type SafeStore } from './storage';
import { TIPS } from './tips';
import type { Host } from './types';

export interface GuideHost extends Host {
  readonly hud: Hud | null;
  readonly store: SafeStore;
  readonly autoplay: boolean;
  readonly renderer: { readonly cam: Camera };
  modalOpen(): boolean;
}

/** Premier geste guidé, conseils du tutoriel et panneau latéral de la sélection. */
export class Guide {
  private tipShown: string | null = null;
  private coach: Coach | null = null;

  constructor(
    private readonly host: GuideHost,
    private readonly seenTips: Set<string>,
  ) {}

  /** À l'entrée dans une partie : la main du premier geste, si le joueur n'a encore jamais bâti. */
  enter(): void {
    const hud = this.host.hud;
    this.coach = hud ? new Coach(this.host, hud.root, hud.builder, (text) => hud.hint(text)) : null;
  }

  /** À chaque image : la main suit l'état du jeu et la caméra. */
  frame(ghost: { x: number; y: number; ok: boolean } | null): void {
    if (this.host.hud) this.coach?.frame(ghost);
  }

  /** Le conseil affiché a été remplacé par un autre message. */
  forgetTip(): void {
    this.tipShown = null;
  }

  /** Affiche le prochain conseil pertinent, ou masque le conseil courant s'il gêne. */
  tips(): void {
    const host = this.host;
    const hud = host.hud;
    if (!host.options.tutorial || !hud || host.mode.k !== 'none' || host.autoplay || hud.drawerOpen) {
      if (this.tipShown && (hud?.drawerOpen || host.autoplay)) {
        this.tipShown = null;
        hud?.hint(null);
      }
      return;
    }
    // La main du premier geste parle seule : les conseils écrits viennent après.
    if (this.tipShown || this.coach?.active) return;
    for (const t of TIPS) {
      if (this.seenTips.has(t.id) || !t.when(host.world)) continue;
      this.tipShown = t.id;
      hud.hint(`💡 ${t.text}`, {
        label: 'Compris',
        run: () => {
          this.seenTips.add(t.id);
          saveSeenTips(host.store, this.seenTips);
          this.tipShown = null;
          host.hud?.hint(null);
        },
      });
      return;
    }
  }

  /** Redessine le panneau de la sélection (ou le ferme si elle a disparu). */
  refreshPanel(): void {
    const host = this.host;
    const hud = host.hud;
    if (!hud) return;
    const p = hud.panel;
    const s = host.selection;
    const w = host.world;
    const target = s?.k === 'building' ? w.building(s.id) : s?.k === 'colonist' ? w.colonist(s.id) : undefined;
    if (!s || !target) {
      if (s) host.selection = null;
      p.classList.remove('open');
      clear(p);
      return;
    }
    // Un bouton tenu enfoncé (« + », « Prioritaire »…) ne doit pas disparaître avant d'être relâché.
    if (p.classList.contains('open') && pressingIn(p)) return;
    const scroll = p.scrollTop;
    rebuildKeepingFocus(p, () => {
      clear(p);
      p.append(h('button', { class: 'close', 'aria-label': 'Fermer la fiche', testid: 'panel-close', onclick: () => host.select(null) }, '✕'));
      const body = s.k === 'building' ? buildingPanel(host, w.building(s.id)!) : colonistPanel(host, w.colonist(s.id)!);
      p.append(...body);
    });
    p.classList.add('open');
    p.scrollTop = scroll;
  }
}
