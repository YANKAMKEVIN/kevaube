import { CHAPTERS } from '../data/chapters';
import { TICKS_PER_DAY } from '../core/constants';
import { isLost } from '../core/sim';
import type { World } from '../core/world';

export interface MilestoneEvents {
  /** Bannière à afficher quand le chapitre change. */
  banner: { title: string; subtitle: string } | null;
  /** Une nouvelle aube s'est levée (sauvegarde automatique). */
  dawn: boolean;
  /** Fin de partie à montrer : victoire ou défaite. */
  end: 'won' | 'lost' | null;
}

/** Repère les grands moments de la partie entre deux tics. */
export class Milestones {
  private chapter = 0;
  private day = 0;
  private endShown = false;
  /** Réutilisé à chaque tic (appelé jusqu'à 240 fois par image). */
  private readonly ev: MilestoneEvents = { banner: null, dawn: false, end: null };

  /** À appeler en entrant dans une partie (nouvelle ou chargée). */
  reset(w: World): void {
    this.chapter = w.s.chapter;
    this.day = Math.floor(w.s.tick / TICKS_PER_DAY);
    this.endShown = w.s.victory;
  }

  /** Événements survenus depuis l'appel précédent (objet réutilisé : à lire aussitôt). */
  check(w: World): Readonly<MilestoneEvents> {
    const ev = this.ev;
    ev.banner = null;
    ev.dawn = false;
    ev.end = null;
    if (w.s.chapter !== this.chapter) {
      const done = CHAPTERS[this.chapter];
      this.chapter = w.s.chapter;
      const next = CHAPTERS[w.s.chapter];
      if (next) ev.banner = { title: `Chapitre ${w.s.chapter + 1}`, subtitle: next.title };
      else if (done) ev.banner = { title: 'Accompli', subtitle: done.title };
    }
    const day = Math.floor(w.s.tick / TICKS_PER_DAY);
    if (day !== this.day) {
      this.day = day;
      ev.dawn = true;
    }
    if (w.s.victory && !this.endShown) {
      this.endShown = true;
      ev.end = 'won';
    } else if (isLost(w)) {
      this.endShown = true;
      ev.end = 'lost';
    }
    return ev;
  }
}
