import { Audio } from '../audio/audio';
import { BUILDINGS } from '../data/buildings';
import { CHAPTERS } from '../data/chapters';
import { Bot } from '../core/bot';
import { calendar } from '../core/calendar';
import { Commands } from '../core/commands';
import { TICKS_PER_DAY } from '../core/constants';
import { canRoad } from '../core/placement';
import { deleteSlot, loadFromSlot, saveToSlot, type Slot } from '../core/save';
import { isLost, newGame, step } from '../core/sim';
import type { Difficulty, MapId } from '../core/state';
import type { World } from '../core/world';
import { Renderer, type Overlay } from '../render/renderer';
import { clear, h } from '../ui/dom';
import { Hud } from '../ui/hud';
import { modalContent } from '../ui/modals';
import { buildingPanel, colonistPanel } from '../ui/panels';
import { renderEnd, renderLoad, renderNewGame, renderTitle, showScreen, type ScreenActions } from '../ui/screens';
import { Input } from './input';
import { SafeStore, loadOptions, loadSeenTips, saveOptions, saveSeenTips } from './storage';
import { TIPS } from './tips';
import type { Host, ModalId, Mode, Options, Selection, SfxName } from './types';

const TICKS_PER_SECOND = 10;
const MAX_STEPS_PER_FRAME = 240;
const PAUSING_MODALS: ModalId[] = ['menu', 'save', 'options', 'help'];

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
  private acc = 0;
  private last = 0;
  private uiTimer = 0;
  private modal: ModalId | null = null;
  private prevSpeed = 1;
  private hoverTile: { x: number; y: number } | null = null;
  private roadDrag: { x0: number; y0: number; tiles: { x: number; y: number; ok: boolean }[] } | null = null;
  private lastChapter = 0;
  private endShown = false;
  private lastDay = 0;
  private demoBot = new Bot();
  /** Le bot joue à la place du joueur (tests de bout en bout et démo). */
  autoplay = false;
  private bot = new Bot();
  private seenTips: Set<string>;
  private tipShown: string | null = null;
  private frameMs: number[] = [];
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.options = loadOptions(this.store);
    this.audio.setVolumes(this.options.music, this.options.sfx);
    this.seenTips = loadSeenTips(this.store);
    this.world = this.makeDemo();
    this.input = new Input(canvas, () => this.renderer.cam, {
      tap: (x, y, touch) => this.onTap(x, y, touch),
      hover: (x, y) => this.onHover(x, y),
      dragStart: (x, y) => this.onDragStart(x, y),
      dragMove: (x, y) => this.onDragMove(x, y),
      dragEnd: () => this.onDragEnd(),
      key: (e) => this.onKey(e),
    });
    const unlock = (): void => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'game' && this.options.autosave) this.saveTo('auto', true);
    });
    this.resize();
    this.applyQuality();
    this.toTitle();
    this.last = performance.now();
    this.rafId = requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- Écrans ----------

  private makeDemo(): World {
    const w = newGame({ seed: 20261127, mapId: 'val', difficulty: 'douce', villageName: 'Aube' });
    for (let i = 0; i < TICKS_PER_DAY * 30; i++) {
      this.demoBot.think(w);
      step(w);
    }
    return w;
  }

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
    if (!this.world || this.world.s.villageName !== 'Aube' || this.world.s.seed !== 20261127) {
      this.world = this.makeDemo();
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
    this.endShown = w.s.victory;
    this.lastChapter = w.s.chapter;
    this.lastDay = Math.floor(w.s.tick / TICKS_PER_DAY);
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
    this.acc = 0;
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
    this.roadDrag = null;
    this.hoverTile = null;
    if (m.k !== 'none') this.select(null);
    const msg =
      m.k === 'build'
        ? `${BUILDINGS[m.type].label} : touchez la carte pour viser, puis touchez l’aperçu pour bâtir.`
        : m.k === 'road'
          ? 'Glissez pour tracer un chemin (on y marche plus vite). Retouchez « Chemins » pour effacer.'
          : m.k === 'unroad'
            ? 'Glissez sur un chemin pour l’effacer.'
            : m.k === 'demolish'
              ? 'Touchez un bâtiment pour le raser (les matériaux sont en partie rendus).'
              : null;
    this.hud?.hint(msg, msg ? { label: 'Terminer', run: () => { this.setMode({ k: 'none' }); this.hud?.closeDrawer(); } } : undefined);
    this.tipShown = null;
    this.hud?.update();
  }

  select(s: Selection): void {
    this.selection = s;
    this.refreshPanel();
  }

  focus(x: number, y: number): void {
    const cam = this.renderer.cam;
    cam.x = x + 0.5;
    cam.y = y + 0.5;
    cam.clamp();
  }

  openModal(id: ModalId): void {
    if (!this.hud) return;
    if (!this.modal && PAUSING_MODALS.includes(id)) {
      this.prevSpeed = this.speed || this.prevSpeed;
      this.speed = 0;
    }
    if (this.modal !== id) this.sfx('open');
    this.modal = id;
    const m = this.hud.modal;
    clear(m);
    m.append(modalContent(this, id, this.store));
    m.classList.add('open');
  }

  closeModal(): void {
    if (!this.modal) return;
    const wasPausing = PAUSING_MODALS.includes(this.modal);
    this.modal = null;
    if (this.hud) {
      this.hud.modal.classList.remove('open');
      clear(this.hud.modal);
    }
    if (wasPausing && this.speed === 0) this.speed = this.prevSpeed || 1;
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
    const q = this.options.quality;
    const lowEnd = (navigator.hardwareConcurrency ?? 4) <= 4 && window.innerWidth < 800;
    this.renderer.quality = q === 'auto' ? (lowEnd ? 'moyenne' : 'haute') : q;
    this.resize();
  }

  private resize(): void {
    const dprCap = this.renderer.quality === 'basse' ? 1 : this.renderer.quality === 'moyenne' ? 1.5 : 2;
    this.renderer.resize(window.innerWidth, window.innerHeight, Math.min(dprCap, window.devicePixelRatio || 1));
  }

  // ---------- Entrées ----------

  private tileAt(sx: number, sy: number): { x: number; y: number } {
    const p = this.renderer.cam.toWorld(sx, sy);
    return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }

  private originFor(sx: number, sy: number): { x: number; y: number } {
    const p = this.renderer.cam.toWorld(sx, sy);
    if (this.mode.k !== 'build') return { x: Math.floor(p.x), y: Math.floor(p.y) };
    const d = BUILDINGS[this.mode.type];
    return { x: Math.round(p.x - d.w / 2), y: Math.round(p.y - d.h / 2) };
  }

  private onHover(sx: number, sy: number): void {
    if (this.screen !== 'game') return;
    this.hoverTile = this.originFor(sx, sy);
  }

  private onTap(sx: number, sy: number, touch = false): void {
    if (this.screen !== 'game' || this.modal) return;
    const w = this.world;
    const m = this.mode;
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
          this.sfx('click');
          return;
        }
      } else this.hoverTile = o;
      const at = this.hoverTile!;
      const chk = Commands.canBuild(w, m.type, at.x, at.y);
      if (!chk.ok) {
        this.sfx('deny');
        this.hud?.toast(chk.reason ?? 'Impossible ici.', 'bad');
        return;
      }
      const b = Commands.build(w, m.type, at.x, at.y);
      if (b) {
        this.sfx('place');
        if (!w.has(BUILDINGS[m.type].cost)) this.hud?.toast('Chantier posé, mais il manque des matériaux : il attendra.', 'info');
        if (BUILDINGS[m.type].unique) this.setMode({ k: 'none' });
      }
      return;
    }
    if (m.k === 'road' || m.k === 'unroad') {
      const t = this.tileAt(sx, sy);
      const ok = m.k === 'road' ? Commands.road(w, t.x, t.y) : Commands.unroad(w, t.x, t.y);
      this.sfx(ok ? 'click' : 'deny');
      return;
    }
    const pick = this.renderer.pick(w, sx, sy);
    if (m.k === 'demolish') {
      if (pick.building && pick.building.type !== 'camp' && pick.building.type !== 'lighthouse') {
        const label = BUILDINGS[pick.building.type].label;
        Commands.demolish(w, pick.building.id);
        this.sfx('place');
        this.hud?.toast(`${label} : bâtiment rasé.`);
      } else this.sfx('deny');
      return;
    }
    if (pick.colonist) this.select({ k: 'colonist', id: pick.colonist.id });
    else if (pick.building) this.select({ k: 'building', id: pick.building.id });
    else this.select(null);
    this.sfx('click');
  }

  private onDragStart(sx: number, sy: number): boolean {
    if (this.screen !== 'game' || (this.mode.k !== 'road' && this.mode.k !== 'unroad')) return false;
    const t = this.tileAt(sx, sy);
    this.roadDrag = { x0: t.x, y0: t.y, tiles: [] };
    this.onDragMove(sx, sy);
    return true;
  }

  private onDragMove(sx: number, sy: number): void {
    const d = this.roadDrag;
    if (!d) return;
    const t = this.tileAt(sx, sy);
    const tiles: { x: number; y: number; ok: boolean }[] = [];
    // Tracé en L : d'abord l'axe le plus long.
    const horizFirst = Math.abs(t.x - d.x0) >= Math.abs(t.y - d.y0);
    const corner = horizFirst ? { x: t.x, y: d.y0 } : { x: d.x0, y: t.y };
    const seg = (a: { x: number; y: number }, b: { x: number; y: number }): void => {
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      for (let k = 0; k <= n; k++) {
        const x = a.x + Math.sign(b.x - a.x) * Math.min(k, Math.abs(b.x - a.x));
        const y = a.y + Math.sign(b.y - a.y) * Math.min(k, Math.abs(b.y - a.y));
        if (!tiles.some((q) => q.x === x && q.y === y)) tiles.push({ x, y, ok: this.mode.k === 'road' ? canRoad(this.world, x, y) : this.world.inB(x, y) && !!this.world.s.road[this.world.idx(x, y)] });
      }
    };
    seg({ x: d.x0, y: d.y0 }, corner);
    seg(corner, t);
    d.tiles = tiles.slice(0, 120);
  }

  private onDragEnd(): void {
    const d = this.roadDrag;
    this.roadDrag = null;
    if (!d) return;
    let n = 0;
    for (const t of d.tiles) if (t.ok && (this.mode.k === 'road' ? Commands.road(this.world, t.x, t.y) : Commands.unroad(this.world, t.x, t.y))) n++;
    this.sfx(n ? 'place' : 'deny');
  }

  private onKey(e: KeyboardEvent): void {
    if (this.screen !== 'game') return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (this.modal) this.closeModal();
      else if (this.hud?.drawerOpen && this.mode.k === 'none') this.hud.closeDrawer();
      else if (this.mode.k !== 'none') {
        this.setMode({ k: 'none' });
        this.hud?.closeDrawer();
      } else if (this.selection) this.select(null);
      else this.openModal('menu');
    } else if (this.modal) return;
    else if (k === ' ') {
      e.preventDefault();
      this.setSpeed(this.speed === 0 ? this.prevSpeed || 1 : 0);
    } else if (k >= '1' && k <= '4') this.setSpeed([1, 2, 4, 8][Number(k) - 1]!);
    else if (k === 'b') (document.querySelector('[data-testid="tool-build"]') as HTMLElement | null)?.click();
    else if (k === 'r') this.setMode(this.mode.k === 'road' ? { k: 'none' } : { k: 'road' });
    else if (k === '+' || k === '=') this.renderer.cam.zoomAt(1.2, window.innerWidth / 2, window.innerHeight / 2);
    else if (k === '-') this.renderer.cam.zoomAt(1 / 1.2, window.innerWidth / 2, window.innerHeight / 2);
  }

  // ---------- Boucle ----------

  private frame(now: number): void {
    this.rafId = requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.input.tick(dt);
    this.simulate(dt);
    if (this.screen === 'title') this.driftCamera(dt);
    this.draw(now, dt);
    this.uiTimer -= dt;
    if (this.uiTimer <= 0) {
      this.uiTimer = 0.25;
      this.slowUpdate();
    }
  }

  private simulate(dt: number): void {
    const w = this.world;
    if (this.speed <= 0 || (this.screen !== 'game' && this.screen !== 'title')) return;
    this.acc += dt * TICKS_PER_SECOND * this.speed;
    let n = Math.min(MAX_STEPS_PER_FRAME, Math.floor(this.acc));
    this.acc -= n;
    if (this.acc > MAX_STEPS_PER_FRAME) this.acc = 0;
    while (n-- > 0) {
      if (this.screen === 'title') this.demoBot.think(w);
      else if (this.autoplay) this.bot.think(w);
      step(w);
      if (this.screen === 'game' && this.checkMilestones()) break;
    }
    w.syncRng();
  }

  /** Changements de chapitre, aube (sauvegarde), victoire ou défaite. Vrai s'il faut interrompre. */
  private checkMilestones(): boolean {
    const w = this.world;
    if (w.s.chapter !== this.lastChapter) {
      const done = CHAPTERS[this.lastChapter];
      this.lastChapter = w.s.chapter;
      const next = CHAPTERS[w.s.chapter];
      this.sfx('chapter');
      if (next) this.hud?.banner(`Chapitre ${w.s.chapter + 1}`, next.title);
      else if (done) this.hud?.banner('Accompli', done.title);
    }
    const day = Math.floor(w.s.tick / TICKS_PER_DAY);
    if (day !== this.lastDay) {
      this.lastDay = day;
      if (this.options.autosave && !this.autoplay) this.saveTo('auto', true);
    }
    if (w.s.victory && !this.endShown) {
      this.endShown = true;
      this.saveTo('auto', true);
      this.showEnd(true);
      return true;
    }
    if (isLost(w)) {
      this.endShown = true;
      this.showEnd(false);
      return true;
    }
    return false;
  }

  private showEnd(won: boolean): void {
    this.closeModal();
    this.speed = 0;
    this.screen = 'other';
    renderEnd(this.world, won, this.actions());
    showScreen('end');
  }

  private driftCamera(dt: number): void {
    const cam = this.renderer.cam;
    const camp = this.world.s.buildings[0];
    if (!camp) return;
    const t = performance.now() / 1000;
    cam.x += (camp.x + 1 + Math.cos(t * 0.05) * 6 - cam.x) * dt * 0.3;
    cam.y += (camp.y + 2 + Math.sin(t * 0.04) * 3 - cam.y) * dt * 0.3;
  }

  private overlay(): Overlay {
    const ov: Overlay = {};
    if (this.screen !== 'game') return ov;
    const m = this.mode;
    if (m.k === 'build' && this.hoverTile) {
      const { x, y } = this.hoverTile;
      ov.ghost = { type: m.type, x, y, ok: Commands.canBuild(this.world, m.type, x, y).ok };
    }
    if (this.roadDrag) ov.roadGhost = this.roadDrag.tiles;
    if (this.selection?.k === 'building') ov.selectedBuilding = this.selection.id;
    if (this.selection?.k === 'colonist') ov.selectedColonist = this.selection.id;
    return ov;
  }

  private draw(now: number, dt: number): void {
    this.renderer.draw(this.world, now / 1000, dt, this.overlay());
    if (this.options.quality === 'auto') this.autoQuality();
    const c = calendar(this.world.s.tick);
    this.audio.ambient(c.hour, c.season, this.world.temperature(c), this.speed > 0);
  }

  /** Baisse la qualité si le rendu est trop lent (téléphones modestes). */
  private autoQuality(): void {
    this.frameMs.push(this.renderer.lastMs);
    if (this.frameMs.length < 90) return;
    const avg = this.frameMs.reduce((a, b) => a + b, 0) / this.frameMs.length;
    this.frameMs.length = 0;
    const r = this.renderer;
    if (avg > 14 && r.quality !== 'basse') {
      r.quality = r.quality === 'haute' ? 'moyenne' : 'basse';
      this.resize();
    }
  }

  private slowUpdate(): void {
    if (this.screen !== 'game' || !this.hud) return;
    this.hud.update();
    this.refreshPanel();
    if (this.modal && this.modal !== 'menu' && this.modal !== 'save' && this.modal !== 'options' && this.modal !== 'help' && this.speed > 0) {
      // Fenêtres vivantes : on les rafraîchit sans voler le défilement.
      const sheet = this.hud.modal.firstElementChild as HTMLElement | null;
      const scroll = sheet?.scrollTop ?? 0;
      clear(this.hud.modal);
      const fresh = modalContent(this, this.modal, this.store);
      this.hud.modal.append(fresh);
      fresh.scrollTop = scroll;
    }
    this.tips();
  }

  private tips(): void {
    if (!this.options.tutorial || !this.hud || this.mode.k !== 'none' || this.autoplay || this.hud.drawerOpen) {
      if (this.tipShown && (this.hud?.drawerOpen || this.autoplay)) {
        this.tipShown = null;
        this.hud?.hint(null);
      }
      return;
    }
    if (this.tipShown) return;
    for (const t of TIPS) {
      if (this.seenTips.has(t.id) || !t.when(this.world)) continue;
      this.tipShown = t.id;
      this.hud.hint(`💡 ${t.text}`, {
        label: 'Compris',
        run: () => {
          this.seenTips.add(t.id);
          saveSeenTips(this.store, this.seenTips);
          this.tipShown = null;
          this.hud?.hint(null);
        },
      });
      return;
    }
  }

  private refreshPanel(): void {
    const hud = this.hud;
    if (!hud) return;
    const p = hud.panel;
    const s = this.selection;
    const w = this.world;
    const target = s?.k === 'building' ? w.building(s.id) : s?.k === 'colonist' ? w.colonist(s.id) : undefined;
    if (!s || !target) {
      if (s) this.selection = null;
      p.classList.remove('open');
      clear(p);
      return;
    }
    const scroll = p.scrollTop;
    clear(p);
    p.append(h('button', { class: 'close', 'aria-label': 'Fermer', testid: 'panel-close', onclick: () => this.select(null) }, '✕'));
    const body = s.k === 'building' ? buildingPanel(this, w.building(s.id)!) : colonistPanel(this, w.colonist(s.id)!);
    p.append(...body);
    p.classList.add('open');
    p.scrollTop = scroll;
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

/** Message bref hors partie (écran titre). */
function flash(text: string): void {
  const el = h('div', { class: 'toast bad', style: 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9' }, text);
  document.body.append(el);
  window.setTimeout(() => el.remove(), 5000);
}
