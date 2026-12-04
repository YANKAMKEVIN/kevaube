import { CHAPTERS } from '../data/chapters';
import { RESOURCES, RES_IDS, FOOD_IDS, type ResId } from '../data/resources';
import { SEASON_NAMES, calendar, formatDate, formatHour } from '../core/calendar';
import { chapterStatus } from '../core/objectives';
import { averageMood, housingCapacity } from '../core/population';
import type { Host, ModalId } from '../game/types';
import { $, clear, h, setText } from './dom';
import { BuildDrawer } from './drawer';
import { ICONS } from './icons';
import { illustration } from './illustrations';
import { lettrine, titre } from './chronique/lettrine';
import { romain } from './chronique/texte';

const ALWAYS: ResId[] = ['wood', 'stone', 'firewood', 'tools', 'clothes', 'herbs'];

const TOOLS: { id: string; label: string; icon: keyof typeof ICONS; modal?: ModalId }[] = [
  { id: 'build', label: 'Bâtir', icon: 'hammer' },
  { id: 'road', label: 'Chemins', icon: 'road' },
  { id: 'demolish', label: 'Raser', icon: 'axe' },
  { id: 'research', label: 'Savoir', icon: 'book', modal: 'research' },
  { id: 'people', label: 'Habitants', icon: 'people', modal: 'people' },
  { id: 'caravan', label: 'Caravane', icon: 'cart', modal: 'caravan' },
  { id: 'chronicle', label: 'Chronique', icon: 'scroll', modal: 'chronicle' },
];

/** Interface en jeu : barres d'état, chapitre, barre d'outils, tiroir de construction, notifications. */
export class Hud {
  readonly root: HTMLElement;
  private chips: Record<string, HTMLElement> = {};
  private dateEl = h('span', { class: 'jour' });
  private hourEl = h('span', { class: 'heure' });
  private glyphs: Record<string, HTMLElement> = {};
  private values: Record<string, HTMLElement> = {};
  private resEls = new Map<ResId | 'food', HTMLElement>();
  private resbar!: HTMLElement;
  private chapterEl!: HTMLElement;
  private chapterKey = '';
  private dock!: HTMLElement;
  private dockBtns: Record<string, HTMLButtonElement> = {};
  readonly builder: BuildDrawer;
  private drawer: HTMLElement;
  private toasts!: HTMLElement;
  private bannerEl!: HTMLElement;
  private bannerTimer = 0;
  private hintEl!: HTMLElement;
  private speedBtns: HTMLButtonElement[] = [];
  private lastLogTick = -1;
  readonly panel: HTMLElement;
  readonly modal: HTMLElement;

  constructor(private host: Host) {
    this.root = $('#hud');
    clear(this.root);
    this.buildTopbar();
    this.resbar = h('div', { class: 'resbar', testid: 'resbar' });
    // Le chapitre se replie et se déplie au toucher, au clic, ou avec Entrée quand il a le focus.
    this.chapterEl = h('div', { class: 'chapter parch', testid: 'chapter', role: 'button', tabindex: 0, 'aria-label': 'Objectifs du chapitre (replier ou déplier)' });
    const fold = (min?: boolean): void => {
      this.chapterEl.classList.toggle('min', min);
      this.chapterEl.setAttribute('aria-expanded', String(!this.chapterEl.classList.contains('min')));
    };
    this.chapterEl.addEventListener('click', () => fold());
    this.chapterEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        fold();
      }
    });
    // Sur téléphone, debout ou couché, le chapitre se replie pour laisser voir le village.
    fold(window.innerWidth < 640 || window.innerHeight < 500);
    this.buildDock();
    this.builder = new BuildDrawer(host, (text, tone) => this.toast(text, tone));
    this.drawer = this.builder.el;
    this.panel = h('div', { class: 'panel parch', testid: 'panel' });
    this.modal = h('div', { class: 'modal', testid: 'modal' });
    this.modal.addEventListener('pointerdown', (e) => {
      if (e.target === this.modal) host.closeModal();
    });
    this.toasts = h('div', { class: 'toasts' });
    this.bannerEl = h('div', { class: 'banner' });
    this.hintEl = h('div', { class: 'hint', testid: 'hint' });
    this.root.append(this.resbar, this.chapterEl, this.drawer, this.panel, this.toasts, this.bannerEl, this.hintEl, this.dock, this.modal);
    this.lastLogTick = host.world.s.log.at(-1)?.t ?? -1;
  }

  private buildTopbar(): void {
    const host = this.host;
    const bar = h('div', { class: 'topbar' });
    const mk = (id: string, cls = 'chip'): HTMLElement => (this.chips[id] = h('div', { class: cls, testid: `chip-${id}` }));
    // Mesures du registre : un glyphe passé à l'encre (voir `.gl`), puis la valeur.
    const mesure = (id: string): HTMLElement => {
      const el = mk(id);
      el.append((this.glyphs[id] = h('i', { class: 'gl', 'aria-hidden': 'true' })), (this.values[id] = h('span')));
      return el;
    };
    const speed = h('div', { class: 'chip speed', testid: 'speed' });
    const speeds: [number, string][] = [
      [0, '❚❚'],
      [1, '▶'],
      [2, '▶▶'],
      [4, '▶▶▶'],
    ];
    for (const [v, lbl] of speeds) {
      const b = h('button', { 'aria-label': v === 0 ? 'Pause' : `Vitesse ×${v}`, testid: `speed-${v}`, onclick: () => host.setSpeed(v) }, lbl);
      this.speedBtns.push(b);
      speed.append(b);
    }
    const menu = h('button', { class: 'chip', testid: 'menu', 'aria-label': 'Menu', onclick: () => host.openModal('menu') }, '☰');
    mk('date').append(this.dateEl, this.hourEl);
    bar.append(mk('title', 'chip title'), this.chips.date!, mesure('temp'), mesure('pop'), mesure('mood'), mesure('food'), h('div', { class: 'spacer' }), speed, menu);
    this.root.append(bar);
  }

  private buildDock(): void {
    this.dock = h('div', { class: 'dock', testid: 'dock' });
    for (const t of TOOLS) {
      const b = h(
        'button',
        { testid: `tool-${t.id}`, onclick: (e: Event) => this.onTool(t.id, t.modal, (e as MouseEvent).detail === 0) },
        h('span', { class: 'ico', html: ICONS[t.icon] }),
        t.label,
      );
      this.dockBtns[t.id] = b;
      this.dock.append(b);
    }
  }

  /** `keyboard` : outil choisi avec Entrée ou la touche B (le focus suit dans le tiroir). */
  private onTool(id: string, modal?: ModalId, keyboard = false): void {
    const host = this.host;
    host.sfx('click');
    if (modal) {
      host.setMode({ k: 'none' });
      this.drawer.classList.remove('open');
      host.openModal(modal);
      return;
    }
    if (id === 'build') {
      const open = !this.drawer.classList.contains('open');
      this.drawer.classList.toggle('open', open);
      if (!open) host.setMode({ k: 'none' });
      this.builder.invalidate();
      this.update();
      if (open && keyboard) (this.drawer.querySelector('.tabs .on') as HTMLElement | null)?.focus();
      return;
    }
    this.drawer.classList.remove('open');
    const m = host.mode;
    if (id === 'road') host.setMode(m.k === 'road' ? { k: 'unroad' } : m.k === 'unroad' ? { k: 'none' } : { k: 'road' });
    if (id === 'demolish') host.setMode(m.k === 'demolish' ? { k: 'none' } : { k: 'demolish' });
  }

  get drawerOpen(): boolean {
    return this.drawer.classList.contains('open');
  }

  closeDrawer(): void {
    this.drawer.classList.remove('open');
  }

  /** Rafraîchissement de l'interface (≈4 fois par seconde). */
  update(): void {
    const host = this.host;
    const w = host.world;
    const s = w.s;
    const c = calendar(s.tick);
    setText(this.chips.title!, s.villageName);
    // Sur téléphone, la date tient sur deux lignes (le jour, puis l'heure) à gauche des cases de cadence.
    setText(this.dateEl, window.innerWidth < 640 ? `${SEASON_NAMES[c.season]} ${c.dayOfSeason} · An ${romain(c.year)}` : formatDate(c));
    setText(this.hourEl, formatHour(c));
    const temp = Math.round(w.temperature(c));
    this.mesure('temp', temp < 0 ? '❄' : '☀', `${temp} °C`);
    this.chips.temp!.classList.toggle('warn', temp < -4);
    const housing = housingCapacity(w);
    this.mesure('pop', '👪', `${s.colonists.length} · ${housing} lits`);
    this.chips.pop!.title = 'Habitants · places dans les maisons';
    this.chips.pop!.classList.toggle('warn', s.colonists.length > housing);
    const mood = Math.round(averageMood(w));
    this.mesure('mood', mood >= 60 ? '😊' : mood >= 35 ? '😐' : '😟', String(mood));
    this.chips.mood!.classList.toggle('warn', mood < 35);
    const days = s.colonists.length ? w.foodTotal() / (s.colonists.length * 1.6) : 99;
    this.mesure('food', '🍲', `${Math.floor(days)} j`);
    this.chips.food!.title = 'Jours de vivres en réserve';
    this.chips.food!.classList.toggle('warn', days < 6);
    this.speedBtns.forEach((b, i) => b.classList.toggle('on', [0, 1, 2, 4][i] === host.speed));
    this.updateRes();
    this.updateChapter();
    this.updateDock();
    if (this.drawer.classList.contains('open')) this.builder.update();
    this.pumpLog();
    this.layout();
  }

  private mesure(id: string, glyphe: string, valeur: string): void {
    setText(this.glyphs[id]!, glyphe);
    setText(this.values[id]!, valeur);
  }

  /** Empile barre d'état, ressources et chapitre quelle que soit la largeur (les rangées peuvent passer à la ligne). */
  private layout(): void {
    const top = this.root.querySelector('.topbar') as HTMLElement | null;
    if (!top) return;
    // Le registre des réserves est cousu sous le bandeau de tête : pas d'intervalle.
    const resTop = top.offsetTop + top.offsetHeight;
    if (this.resbar.style.top !== `${resTop}px`) this.resbar.style.top = `${resTop}px`;
    const chTop = resTop + this.resbar.offsetHeight + 8;
    if (this.chapterEl.style.top !== `${chTop}px`) this.chapterEl.style.top = `${chTop}px`;
    // Sur téléphone, le bandeau de chapitre s'affiche sous le chapitre replié, jamais par-dessus.
    const bTop = window.innerWidth < 640 ? `${Math.max(window.innerHeight * 0.22, chTop + this.chapterEl.offsetHeight + 8)}px` : '';
    if (this.bannerEl.style.top !== bTop) this.bannerEl.style.top = bTop;
    // La fiche (à droite) commence sous la barre d'état, même repliée sur deux rangées (téléphone couché) :
    // elle ne cache plus les boutons de vitesse ni le menu. Sur téléphone debout, elle est ancrée en bas (CSS).
    const panelTop = window.innerWidth >= 640 ? `${resTop}px` : '';
    if (this.panel.style.top !== panelTop) {
      this.panel.style.top = panelTop;
      this.panel.style.maxHeight = panelTop ? `calc(100% - ${resTop + 84}px - var(--safe-bottom))` : '';
    }
  }

  private updateRes(): void {
    const w = this.host.world;
    const s = w.s;
    const capF = w.capacity('food');
    const capG = w.capacity('goods');
    const show: (ResId | 'food')[] = ['food', ...ALWAYS, ...RES_IDS.filter((r) => !ALWAYS.includes(r) && RESOURCES[r].category === 'goods' && s.stock[r] >= 1)];
    const seen = new Set(show);
    for (const [k, el] of this.resEls) if (!seen.has(k)) {
      el.remove();
      this.resEls.delete(k);
    }
    for (const k of show) {
      let el = this.resEls.get(k);
      if (!el) {
        el = h('div', { class: 'res', testid: `res-${k}` });
        this.resEls.set(k, el);
      }
      if (el.parentElement !== this.resbar || this.resbar.children[show.indexOf(k)] !== el) this.resbar.insertBefore(el, this.resbar.children[show.indexOf(k)] ?? null);
      if (k === 'food') {
        const f = Math.floor(w.foodTotal());
        el.innerHTML = `<i>🧺</i>${f}<small style="opacity:.8">/${capF}</small>`;
        el.title = 'Vivres : ' + FOOD_IDS.filter((r) => s.stock[r] >= 1).map((r) => `${RESOURCES[r].label} ${Math.floor(s.stock[r])}`).join(', ');
        el.classList.toggle('full', f >= capF - 2);
        el.classList.toggle('low', f < s.colonists.length * 6);
      } else {
        const v = Math.floor(s.stock[k]);
        el.innerHTML = `<i>${RESOURCES[k].glyph}</i>${v}`;
        el.title = RESOURCES[k].label;
        const cold = calendar(s.tick).season >= 2;
        el.classList.toggle('low', (k === 'firewood' && cold && v < s.colonists.length * 2) || (k === 'wood' && v < 10));
        el.classList.toggle('full', w.used('goods') >= capG - 2 && v > 0);
      }
    }
  }

  private updateChapter(): void {
    const w = this.host.world;
    const ch = CHAPTERS[w.s.chapter];
    const el = this.chapterEl;
    if (!ch) {
      const key = 'fin';
      if (this.chapterKey !== key) {
        this.chapterKey = key;
        clear(el);
        el.append(h('div', { class: 'k' }, 'Mode libre'), titre('h3', 'Le Val brille'), h('p', { class: 'story' }, 'Le Grand Phare veille. Fais prospérer le village aussi longtemps que tu le souhaites.'));
      }
      return;
    }
    const st = chapterStatus(w);
    const key = `${w.s.chapter}|${st.map((g) => `${g.cur}/${g.done}`).join(',')}`;
    if (key === this.chapterKey) return;
    this.chapterKey = key;
    clear(el);
    const ul = h('ul');
    for (const g of st) {
      const pct = g.target > 0 ? Math.min(100, (g.cur / g.target) * 100) : g.done ? 100 : 0;
      const fill = h('div');
      fill.style.width = `${pct}%`;
      ul.append(
        h('li', { class: g.done ? 'done' : '' }, h('span', {}, g.done ? '✔' : '◇'), h('span', {}, g.label), h('span', {}, g.target > 1 ? `${Math.floor(g.cur)}/${g.target}` : ''), h('div', { class: 'bar' }, fill)),
      );
    }
    el.append(illustration(`chapitre-${String(w.s.chapter + 1).padStart(2, '0')}`) ?? '', h('div', { class: 'k' }, `Chapitre ${romain(w.s.chapter + 1)} sur ${romain(CHAPTERS.length)}`), titre('h3', ch.title), h('p', { class: 'story' }, ch.story), ul);
  }

  private updateDock(): void {
    const host = this.host;
    const m = host.mode;
    this.dockBtns.build!.classList.toggle('on', this.drawer.classList.contains('open') || m.k === 'build');
    this.dockBtns.road!.classList.toggle('on', m.k === 'road' || m.k === 'unroad');
    this.dockBtns.demolish!.classList.toggle('on', m.k === 'demolish');
    const cv = this.dockBtns.caravan!;
    const present = !!host.world.s.caravan;
    let badge = cv.querySelector('.badge');
    if (present && !badge) cv.append(h('span', { class: 'badge' }, '!'));
    if (!present && badge) badge.remove();
    const rs = this.dockBtns.research!;
    badge = rs.querySelector('.badge');
    const idle = !host.world.s.research.current;
    if (idle && !badge && host.world.countBuilt('school') > 0) rs.append(h('span', { class: 'badge' }, '?'));
    if (!idle && badge) badge.remove();
  }

  /** Transforme les nouvelles entrées du journal en notifications. */
  private pumpLog(): void {
    const log = this.host.world.s.log;
    let start = log.length;
    while (start > 0 && log[start - 1]!.t > this.lastLogTick) start--;
    if (start < log.length) {
      const fresh = log.slice(start);
      this.lastLogTick = fresh.at(-1)!.t;
      const important = fresh.filter((e) => e.tone !== 'info').slice(-3);
      for (const e of important) {
        this.toast(e.text, e.tone);
        if (e.tone === 'bad') this.host.sfx('bad');
      }
    }
  }

  resetLogCursor(): void {
    this.lastLogTick = this.host.world.s.log.at(-1)?.t ?? -1;
    this.chapterKey = '';
    this.builder.invalidate();
  }

  toast(text: string, tone: 'info' | 'good' | 'bad' | 'story' = 'info'): void {
    const t = h('div', { class: `toast ${tone}` }, text);
    this.toasts.append(t);
    const max = window.innerWidth < 640 ? 2 : 4;
    while (this.toasts.children.length > max) this.toasts.firstElementChild!.remove();
    window.setTimeout(() => t.remove(), tone === 'story' ? 9000 : 6000);
  }

  banner(kicker: string, title: string): void {
    clear(this.bannerEl);
    this.bannerEl.append(h('div', { class: 'k' }, kicker), h('div', { class: 't' }, ...lettrine(title, true)));
    this.bannerEl.classList.add('show');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.bannerEl.classList.remove('show'), 4200);
  }

  hint(content: string | null, action?: { label: string; run: () => void }): void {
    clear(this.hintEl);
    if (!content) {
      this.hintEl.classList.remove('show');
      return;
    }
    // Manicule d'imprimeur : elle désigne la consigne (un <i>, pour que le premier <span> reste le texte).
    this.hintEl.append(h('i', { class: 'manicule', 'aria-hidden': 'true' }, '☞'), h('span', {}, content));
    if (action) this.hintEl.append(h('button', { class: 'btn small', onclick: action.run }, action.label));
    this.hintEl.classList.add('show');
  }
}
