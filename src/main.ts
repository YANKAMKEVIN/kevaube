import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/700.css';
import '@fontsource/cormorant-garamond/600-italic.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './chronique.css';
import './style.css';
import './grille.css';
import { App } from './game/app';
import { loadIllustrations } from './ui/illustrations';
import { forceEvent } from './core/events';
import { checksum, serialize } from './core/save';
import { chapterStatus } from './core/objectives';
import { findSpot } from './core/bot';
import { BUILDINGS, type BuildingType } from './data/buildings';
import { initNatif } from './native/natif';

const canvas = document.getElementById('world') as HTMLCanvasElement;
const app = new App(canvas);
// ?clock=manual : horloge simulée pour les tests de bout en bout (la partie n'avance que par turbo).
app.manualClock = new URLSearchParams(location.search).get('clock') === 'manual';
void loadIllustrations();

// Appli Android : bouton retour (même ordre que la touche Échap) et passage en arrière-plan.
const aideTitre = (): HTMLElement | null => document.querySelector('[data-testid=title-help]');
initNatif({
  etatRetour() {
    const e = document.body.dataset.screen;
    return {
      ecran: e === 'title' ? 'title' : e === 'game' && app.inGame() ? 'game' : 'other',
      aide: aideTitre()?.style.display === 'block',
      fenetre: app.modalOpen(),
      tiroir: !!app.hud?.drawerOpen,
      outil: app.mode.k !== 'none',
      selection: !!app.selection,
    };
  },
  retour(a) {
    if (a === 'aide') {
      const aide = aideTitre();
      if (aide) aide.style.display = 'none';
    } else if (a === 'titre') app.toTitle();
    else if (a === 'fenetre') app.closeModal();
    else if (a === 'tiroir') app.hud?.closeDrawer();
    else if (a === 'outil') {
      app.setMode({ k: 'none' });
      app.hud?.closeDrawer();
    } else if (a === 'selection') app.select(null);
    else app.openModal('menu');
  },
  veille(active) {
    // La WebView ne prévient pas toujours la page (visibilitychange) : on applique la même chose
    // qu'un onglet caché (sauvegarde, boucle et son arrêtés), et la partie attend sur la pause.
    if (active && app.inGame() && !app.modalOpen()) app.openModal('menu');
    app.onVisibility(active);
  },
});

/** Crochets pour les tests de bout en bout (sans effet sur le jeu normal). */
declare global {
  interface Window {
    __kevaube?: unknown;
  }
}
window.__kevaube = {
  app,
  get world() {
    return app.world;
  },
  autoplay(on: boolean) {
    app.autoplay = on;
  },
  /** Horloge simulée (vrai) ou temps réel (faux). */
  manualClock(on: boolean) {
    app.manualClock = on;
  },
  turbo(days: number) {
    app.turbo(days);
  },
  summary() {
    const s = app.world.s;
    return { tick: s.tick, pop: s.colonists.length, chapter: s.chapter, victory: s.victory, buildings: s.buildings.length, village: s.villageName, quality: app.renderer.quality, lastMs: app.renderer.lastMs };
  },
  /** Objectifs du chapitre en cours (diagnostic quand le bot cale). */
  goals() {
    const w = app.world;
    const lh = w.s.buildings.find((b) => b.type === 'lighthouse');
    return { chapter: w.s.chapter + 1, goals: chapterStatus(w), lighthouse: lh ? { stage: lh.stage, built: lh.built, progress: lh.progress, delivered: lh.delivered, x: lh.x, y: lh.y } : null, stock: w.s.stock, research: w.s.research };
  },
  forceEvent(id: string) {
    return forceEvent(app.world, id);
  },
  serialize() {
    return serialize(app.world);
  },
  /** Empreinte du monde (somme de contrôle hors date) : deux parties identiques ont la même. */
  fingerprint() {
    return checksum(serialize(app.world, 0));
  },
  /** Centre la caméra sur un bon emplacement et renvoie ses coordonnées écran (centre du bâtiment). */
  suggestSpot(type: BuildingType) {
    const spot = findSpot(app.world, type);
    if (!spot) return null;
    const d = BUILDINGS[type];
    const cam = app.renderer.cam;
    cam.x = spot.x + d.w / 2;
    cam.y = spot.y + d.h / 2;
    cam.clamp();
    const p = cam.toScreen(spot.x + d.w / 2, spot.y + d.h / 2);
    return { x: p.x, y: p.y, tx: spot.x, ty: spot.y };
  },
};
