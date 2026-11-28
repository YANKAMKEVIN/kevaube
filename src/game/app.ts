import { Audio } from '../audio/audio';
import { CHAPTERS } from '../data/chapters';
import { Bot } from '../core/bot';
import { calendar } from '../core/calendar';
import { TICKS_PER_DAY } from '../core/constants';
import { deleteSlot, loadFromSlot, saveToSlot, type Slot } from '../core/save';
import { newGame, step } from '../core/sim';
import type { Difficulty, MapId } from '../core/state';
import type { World } from '../core/world';
import { Renderer } from '../render/renderer';
import { clear } from '../ui/dom';
import { Hud } from '../ui/hud';
import { renderEnd, renderLoad, renderNewGame, renderTitle, showScreen, type ScreenActions } from '../ui/screens';
import { Input } from './input';
import { FixedStep, FrameBudget, MAX_FRAME_DT, effectiveDpr, initialQuality } from './clock';
import { Controls, modeHint } from './controls';
import { Milestones } from './milestones';
import { ModalStack } from './modal-stack';
import { Guide } from './guide';
import { DemoVillage, driftCamera, flash, isDemoWorld } from './title';
import { SafeStore, loadOptions, loadSeenTips, saveOptions } from './storage';
import type { Host, ModalId, Mode, Options, Selection, SfxName } from './types';

/** Chef d'orchestre : boucle de jeu, écrans, interface, sauvegardes. */
export class App implements Host {
  world: World;
  speed = 1;
  mode: Mode = { k: 'none' };
  selection: Selection = null;
  options: Options;
  readonly store = new SafeStore();
  readonly renderer: Renderer;
  readonly audio = new Audio();
  hud: Hud | null = null;
  private input: Input;
  private screen: 'title' | 'game' | 'other' = 'title';
  private last = 0;
  private uiTimer = 0;
  private readonly modals = new ModalStack(this);
  private prevSpeed = 1;
  private readonly milestones = new Milestones();
  private readonly clock = new FixedStep();
  private readonly budget = new FrameBudget();
  private demo = new DemoVillage();
  /** Temps de mise en route du village de démo accordé à chaque image (ms). */
  static readonly DEMO_WARM_MS = 6;
  /** Le bot joue à la place du joueur (tests de bout en bout et démo). */
  autoplay = false;
  /**
   * Horloge simulée (tests) : les images réelles ne font plus avancer la partie,
   * seul `turbo` le fait. Une même graine et les mêmes gestes donnent alors la même partie.
   */
  manualClock = false;
  private bot = new Bot();
  private readonly controls: Controls;
  private readonly guide: Guide;
  private rafId = 0;
  private firstFrame = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.options = loadOptions(this.store);
    this.audio.setVolumes(this.options.music, this.options.sfx);
    this.guide = new Guide(this, loadSeenTips(this.store));
    this.controls = new Controls(this);
    this.world = this.demo.world;
    const c = this.controls;
    this.input = new Input(canvas, () => this.renderer.cam, {
      tap: (x, y, touch) => c.onTap(x, y, touch),
      hover: (x, y) => c.onHover(x, y),
      dragStart: (x, y) => c.onDragStart(x, y),
      dragMove: (x, y) => c.onDragMove(x, y),
      dragEnd: () => c.onDragEnd(),
      key: (e) => c.onKey(e),
    });
    const unlock = (): void => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.onVisibility(document.hidden));
    this.resize();
    this.applyQuality();
    this.toTitle();
    this.last = performance.now();
    this.rafId = requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- Écrans ----------

  private actions(): ScreenActions {
    return {
      start: (o) => this.startGame(o),
      load: (s) => this.loadSlot(s),
      remove: (s) => deleteSlot(this.store, s),
      freePlay: () => {
        showScreen('game');
        this.screen = 'game';
        this.setSpeed(1);
      },
      toTitle: () => this.toTitle(),
      click: () => this.sfx('click'),
    };
  }

  toTitle(): void {
    this.closeModal();
    this.screen = 'title';
    if (this.hud) clear(this.hud.root);
    this.hud = null;
    if (!isDemoWorld(this.world)) {
      this.demo = new DemoVillage();
      this.world = this.demo.world;
      this.renderer.reset();
    }
    const cam = this.renderer.cam;
    const camp = this.world.s.buildings[0]!;
    cam.x = camp.x + 1;
    cam.y = camp.y + 1;
    cam.zoom = 1.6;
    this.speed = 2;
    showScreen('title');
    const a = this.actions();
    renderTitle(this.store, {
      ...a,
      cont: () => this.loadSlot('auto'),
      newGame: () => {
        this.sfx('open');
        showScreen('newgame');
        this.screen = 'other';
        renderNewGame(a);
      },
      openLoad: () => {
        this.sfx('open');
        showScreen('load');
        this.screen = 'other';
        renderLoad(this.store, a);
      },
    });
  }

  quitToTitle(): void {
    if (this.options.autosave) this.saveTo('auto', true);
    this.toTitle();
  }

  startGame(o: { mapId: MapId; difficulty: Difficulty; villageName: string; seed: number }): void {
    this.sfx('chapter');
    this.enterWorld(newGame(o));
    this.hud!.banner(`Chapitre 1`, CHAPTERS[0]!.title);
    this.saveTo('auto', true);
  }

  loadSlot(slot: Slot): void {
    let res: ReturnType<typeof loadFromSlot> = null;
    try {
      res = loadFromSlot(this.store, slot);
    } catch {
      res = null;
    }
    if (!res) {
      this.sfx('deny');
      flash('Cette sauvegarde est illisible, et sa copie de secours aussi.');
      return;
    }
    this.enterWorld(res.world);
    if (res.fromBackup) this.hud!.toast('La sauvegarde était abîmée : la copie de secours a été chargée.', 'bad');
    else this.hud!.toast('Chronique reprise.', 'good');
  }

  private enterWorld(w: World): void {
    this.world = w;
    this.renderer.reset();
    this.selection = null;
    this.mode = { k: 'none' };
    this.milestones.reset(w);
    this.screen = 'game';
    showScreen('game');
    this.hud = new Hud(this);
    const camp = w.s.buildings.find((b) => b.type === 'camp') ?? w.s.buildings[0];
    const cam = this.renderer.cam;
    if (camp) {
      cam.x = camp.x + 1;
      cam.y = camp.y + 1;
    }
    cam.zoom = Math.min(1.6, Math.max(1, window.innerWidth / 900));
    this.speed = 1;
    this.clock.reset();
    this.hud.update();
  }

  // ---------- Host ----------

  setSpeed(n: number): void {
    this.speed = n;
    if (n > 0) this.prevSpeed = n;
    this.hud?.update();
  }

  setMode(m: Mode): void {
    this.mode = m;
    this.controls.resetGesture();
    if (m.k !== 'none') this.select(null);
    const msg = modeHint(m);
    this.hud?.hint(msg, msg ? { label: 'Terminer', run: () => { this.setMode({ k: 'none' }); this.hud?.closeDrawer(); } } : undefined);
    this.guide.forgetTip();
    this.hud?.update();
  }

  select(s: Selection): void {
    this.selection = s;
    this.guide.refreshPanel();
  }

  inGame(): boolean {
    return this.screen === 'game';
  }

  modalOpen(): boolean {
    return this.modals.current !== null;
  }

  togglePause(): void {
    this.setSpeed(this.speed === 0 ? this.prevSpeed || 1 : 0);
  }

  focus(x: number, y: number): void {
    const cam = this.renderer.cam;
    cam.x = x + 0.5;
    cam.y = y + 0.5;
    cam.clamp();
  }

  openModal(id: ModalId): void {
    this.modals.open(id);
  }

  closeModal(): void {
    this.modals.close();
  }

  holdPause(): void {
    this.prevSpeed = this.speed || this.prevSpeed;
    this.speed = 0;
  }

  releasePause(): void {
    if (this.speed === 0) this.speed = this.prevSpeed || 1;
  }

  saveTo(slot: Slot, silent = false): boolean {
    if (this.screen !== 'game' && !silent) return false;
    try {
      saveToSlot(this.store, slot, this.world);
      if (!silent) {
        this.hud?.toast(slot === 'auto' ? 'Sauvegarde automatique.' : `Partie écrite dans l’emplacement ${slot}.`, 'good');
        this.sfx('good');
      }
      return true;
    } catch {
      this.hud?.toast('Impossible de sauvegarder : l’espace de stockage du navigateur est plein ou bloqué.', 'bad');
      return false;
    }
  }

  sfx(n: SfxName): void {
    this.audio.sfx(n);
  }

  setOptions(o: Partial<Options>): void {
    this.options = { ...this.options, ...o };
    saveOptions(this.store, this.options);
    this.audio.setVolumes(this.options.music, this.options.sfx);
    if (o.quality) this.applyQuality();
    if (o.tutorial === false) this.hud?.hint(null);
  }

  private applyQuality(): void {
    this.renderer.quality = initialQuality(this.options.quality, navigator.hardwareConcurrency ?? 4, window.innerWidth);
    this.resize();
  }

  private resize(): void {
    this.renderer.resize(window.innerWidth, window.innerHeight, effectiveDpr(this.renderer.quality, window.devicePixelRatio || 1));
  }

  // ---------- Boucle ----------

  /**
   * Onglet caché : sauvegarde, boucle arrêtée (ni simulation, ni rendu, ni batterie) et son coupé.
   * Au retour, l'horloge repart de zéro : pas de rattrapage brutal.
   */
  onVisibility(hidden: boolean): void {
    if (hidden) {
      if (this.screen === 'game' && this.options.autosave) this.saveTo('auto', true);
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.audio.suspend();
      return;
    }
    if (this.rafId) return;
    this.last = performance.now();
    this.clock.reset();
    this.audio.resume();
    this.rafId = requestAnimationFrame((t) => this.frame(t));
  }

  /** Le village de démo a-t-il fini ses jours d'avance ? */
  get demoReady(): boolean {
    return this.demo.ready;
  }

  /** La boucle d'images tourne-t-elle ? (faux quand l'onglet est caché) */
  get running(): boolean {
    return this.rafId !== 0;
  }

  private frame(now: number): void {
    this.rafId = requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(MAX_FRAME_DT, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.input.tick(dt);
    this.simulate(dt);
    if (this.screen === 'title') driftCamera(this.renderer.cam, this.world, now / 1000, dt);
    this.draw(now, dt);
    if (!this.firstFrame) {
      this.firstFrame = true;
      performance.mark('kevaube:first-frame');
    }
    // Après le dessin : la première image part sans attendre la démo.
    if (this.screen === 'title' && !this.demo.ready) this.demo.warm(App.DEMO_WARM_MS);
    this.uiTimer -= dt;
    if (this.uiTimer <= 0) {
      this.uiTimer = 0.25;
      this.slowUpdate();
    }
  }

  private simulate(dt: number): void {
    const w = this.world;
    if (this.screen !== 'game' && this.screen !== 'title') return;
    if (this.manualClock && this.screen === 'game') return;
    let n = this.clock.advance(dt, this.speed);
    if (n === 0) return;
    while (n-- > 0) {
      if (this.screen === 'title') this.demo.bot.think(w);
      else if (this.autoplay) this.bot.think(w);
      step(w);
      if (this.screen === 'game' && this.checkMilestones()) break;
    }
    w.syncRng();
  }

  /** Changements de chapitre, aube (sauvegarde), victoire ou défaite. Vrai s'il faut interrompre. */
  private checkMilestones(): boolean {
    const ev = this.milestones.check(this.world);
    if (ev.banner) {
      this.sfx('chapter');
      this.hud?.banner(ev.banner.title, ev.banner.subtitle);
    }
    if (ev.dawn && this.options.autosave && !this.autoplay) this.saveTo('auto', true);
    if (!ev.end) return false;
    if (ev.end === 'won') this.saveTo('auto', true);
    this.showEnd(ev.end === 'won');
    return true;
  }

  private showEnd(won: boolean): void {
    this.closeModal();
    this.speed = 0;
    this.screen = 'other';
    renderEnd(this.world, won, this.actions());
    showScreen('end');
  }

  private draw(now: number, dt: number): void {
    this.renderer.draw(this.world, now / 1000, dt, this.controls.overlay());
    if (this.options.quality === 'auto') this.autoQuality();
    const c = calendar(this.world.s.tick);
    this.audio.ambient(c.hour, c.season, this.world.temperature(c), this.speed > 0);
  }

  /** Baisse la qualité si le rendu est trop lent (téléphones modestes). */
  private autoQuality(): void {
    const lower = this.budget.add(this.renderer.lastMs, this.renderer.quality);
    if (!lower) return;
    this.renderer.quality = lower;
    this.resize();
  }

  private slowUpdate(): void {
    if (this.screen !== 'game' || !this.hud) return;
    this.hud.update();
    this.guide.refreshPanel();
    this.modals.refreshLive();
    this.guide.tips();
  }

  // ---------- Crochets de test ----------

  /** Avance la simulation de n jours d'un coup (tests, bot). */
  turbo(days: number): void {
    const w = this.world;
    const n = days * TICKS_PER_DAY;
    for (let i = 0; i < n; i++) {
      if (this.autoplay) this.bot.think(w);
      step(w);
      if (this.screen === 'game' && this.checkMilestones()) break;
    }
    w.syncRng();
    this.slowUpdate();
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.input.dispose();
  }
}
