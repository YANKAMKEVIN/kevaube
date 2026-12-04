import { generateMap, MAPS } from '../core/mapgen';
import { SLOTS, slotInfo, type Slot, type SlotStore } from '../core/save';
import { TERRAIN, type Difficulty, type MapId } from '../core/state';
import { VILLAGE_NAMES } from '../data/names';
import { $, clear, h } from './dom';
import { HELP, slotLabel } from './modals';
import { titre } from './chronique/lettrine';
import { ligne, renvoi } from './chronique/ligne';
import { entreesTitre, type ActionTitre } from './chronique/texte';

export interface ScreenActions {
  start(opts: { mapId: MapId; difficulty: Difficulty; villageName: string; seed: number }): void;
  load(slot: Slot): void;
  remove(slot: Slot): void;
  freePlay(): void;
  toTitle(): void;
  click(): void;
}

export const DIFFICULTIES: { id: Difficulty; label: string; desc: string }[] = [
  { id: 'douce', label: 'Douce', desc: 'Hivers cléments, réserves généreuses. Pour découvrir le Val.' },
  { id: 'rude', label: 'Rude', desc: "L'expérience prévue : chaque hiver se prépare." },
  { id: 'implacable', label: 'Implacable', desc: 'Froid mordant, peu de vivres, loups affamés.' },
];

export type ScreenId = 'title' | 'newgame' | 'load' | 'end' | 'game';

export function showScreen(id: ScreenId): void {
  document.body.dataset.screen = id;
}

/**
 * Écran titre : un feuillet de chronique posé sur le village de démonstration, qui vit dans la vignette
 * gravée au milieu de la page. Une seule ligne à lettrine de braise sous le pouce (ouvrir la chronique,
 * ou reprendre le récit gardé) ; le reste tient en renvois discrets au pied du feuillet.
 */
export function renderTitle(store: SlotStore, act: ScreenActions & { cont(): void; newGame(): void; foundNow(): void; openLoad(): void }): void {
  const el = $('#title');
  clear(el);
  const auto = slotInfo(store, 'auto');
  const any = SLOTS.some((s) => slotInfo(store, s));
  // L'aide s'ouvre par-dessus le titre ; le bouton retour d'Android la referme (voir main.ts).
  const help = h('div', { class: 'sheet parch title-help', style: 'display:none', testid: 'title-help', role: 'dialog', 'aria-label': 'Comment jouer' });
  const toggleHelp = (): void => {
    act.click();
    const open = help.style.display === 'none';
    help.style.display = open ? 'block' : 'none';
    // Le focus suit : dans l'aide à l'ouverture, de retour sur son bouton à la fermeture.
    (open ? closeHelp : howTo()).focus({ preventScroll: true });
  };
  const closeHelp = h('button', { class: 'btn', testid: 'title-help-close', onclick: toggleHelp }, 'Refermer');
  for (const [t, p] of HELP) help.append(titre('h3', t), h('p', {}, p));
  help.append(h('div', { class: 'actions' }, closeHelp));
  const run: Record<ActionTitre, () => void> = { reprendre: () => act.cont(), ouvrir: () => act.foundNow(), fonder: () => act.newGame(), charger: () => act.openLoad(), aide: toggleHelp };
  const more = h('div', { class: 'title-more' });
  const cta = h('div', { class: 'title-cta' });
  for (const e of entreesTitre(auto, any)) {
    if (e.principale) cta.append(ligne({ label: e.label, note: e.note, testid: e.testid, principale: true, onclick: run[e.action] }));
    else more.append(renvoi({ label: e.label, testid: e.testid, onclick: run[e.action] }));
  }
  cta.append(more);
  const howTo = (): HTMLElement => $('[data-testid=how-to]', more);
  el.append(
    h(
      'div',
      { class: 'feuillet' },
      h(
        'div',
        { class: 'feuillet-tete' },
        h('div', { class: 'reclame', 'aria-hidden': 'true' }, h('span', {}, 'Feuillet premier'), h('span', {}, 'Val d’Aube')),
        h('div', { class: 'logo' }, titre('h1', 'Kevaube', {}, true), h('p', {}, 'Chroniques d’un village au bout du monde')),
      ),
      // La vignette est une fenêtre découpée dans le feuillet : le village de démonstration y vit.
      h('div', { class: 'vignette', 'aria-hidden': 'true' }, h('span', { class: 'vignette-legende' }, 'Le Val, gravé d’après nature')),
      h('div', { class: 'feuillet-corps' }, cta, h('div', { class: 'credits' }, 'Un jeu de gestion de colonie · tout est dessiné par le code · sauvegarde locale sur cet appareil')),
    ),
    help,
  );
}

function mapPreview(mapId: MapId, seed: number): HTMLCanvasElement {
  const m = generateMap(seed, mapId);
  const W = 72;
  const c = document.createElement('canvas');
  c.width = W * 3;
  c.height = Math.round(W * 1.5);
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, W);
  const col: Record<number, [number, number, number]> = {
    [TERRAIN.grass]: [126, 160, 86],
    [TERRAIN.fertile]: [104, 140, 64],
    [TERRAIN.rock]: [138, 132, 124],
    [TERRAIN.ore]: [118, 100, 120],
    [TERRAIN.water]: [72, 118, 156],
    [TERRAIN.sand]: [214, 196, 146],
  };
  for (let i = 0; i < W * W; i++) {
    let [r, gg, b] = col[m.terrain[i]!] ?? [0, 0, 0];
    const e = m.elevation[i]! - 0.5;
    r += e * 40;
    gg += e * 40;
    b += e * 30;
    if (m.trees[i]! > 0) {
      r *= 0.62;
      gg *= 0.74;
      b *= 0.6;
    }
    img.data.set([r, gg, b, 255], i * 4);
  }
  const tmp = document.createElement('canvas');
  tmp.width = W;
  tmp.height = W;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(tmp, 0, W * 0.25, W, W * 0.5, 0, 0, c.width, c.height);
  // Le feu du départ.
  const sx = (m.start.x / W) * c.width;
  const sy = ((m.start.y - W * 0.25) / (W * 0.5)) * c.height;
  const grd = g.createRadialGradient(sx, sy, 0, sx, sy, 14);
  grd.addColorStop(0, 'rgba(255,200,90,.95)');
  grd.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = grd;
  g.fillRect(sx - 14, sy - 14, 28, 28);
  return c;
}

/** Fondation : tout tient à l'écran d'un téléphone, le bouton « Allumer le premier feu » sans défiler. */
/**
 * Village fondé sans formulaire : le Val d'Aube, la difficulté prévue (Rude), un nom tiré de la graine.
 * C'est aussi ce que le formulaire propose d'emblée. `?seed=…` dans l'adresse fixe la vallée (tests).
 */
export function defaultFoundation(search: string = location.search, random: () => number = Math.random): { mapId: MapId; difficulty: Difficulty; villageName: string; seed: number } {
  const forced = Number(new URLSearchParams(search).get('seed'));
  const seed = Number.isInteger(forced) && forced > 0 ? forced : (random() * 2 ** 31) >>> 0;
  return { mapId: 'val', difficulty: 'rude', villageName: VILLAGE_NAMES[seed % VILLAGE_NAMES.length]!, seed };
}

export function renderNewGame(act: ScreenActions): void {
  const el = $('#newgame');
  clear(el);
  const base = defaultFoundation();
  let mapId: MapId = base.mapId;
  let diff: Difficulty = base.difficulty;
  let seed = base.seed;
  const name = h('input', { class: 'text', value: base.villageName, maxlength: 24, testid: 'village-name', 'aria-label': 'Nom du village' });
  const cards = h('div', { class: 'cards' });
  // Sur téléphone, les cartes sont réduites à leur aperçu : la description de la terre choisie est écrite dessous.
  const mapDesc = h('p', { class: 'muted map-desc', testid: 'map-desc' });
  const diffSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Difficulté' });
  const diffDesc = h('p', { class: 'muted diff-desc' });
  const drawCards = (): void => {
    clear(cards);
    for (const id of Object.keys(MAPS) as MapId[]) {
      const p = MAPS[id];
      cards.append(
        h(
          'button',
          { class: `card${id === mapId ? ' sel' : ''}`, testid: `map-${id}`, 'aria-pressed': String(id === mapId), onclick: () => { act.click(); mapId = id; drawCards(); } },
          mapPreview(id, seed),
          h('div', { class: 'body' }, h('b', {}, id === mapId ? `✓ ${p.label}` : p.label), h('p', {}, p.desc)),
        ),
      );
    }
    mapDesc.textContent = MAPS[mapId].desc;
  };
  const drawDiff = (): void => {
    clear(diffSeg);
    for (const d of DIFFICULTIES) diffSeg.append(h('button', { class: d.id === diff ? 'on' : '', testid: `diff-${d.id}`, 'aria-pressed': String(d.id === diff), onclick: () => { act.click(); diff = d.id; drawDiff(); } }, d.label));
    diffDesc.textContent = DIFFICULTIES.find((d) => d.id === diff)!.desc;
  };
  drawCards();
  drawDiff();
  el.append(
    h(
      'div',
      { class: 'sheet parch found' },
      titre('h2', 'Fonder un village'),
      h('p', { class: 'muted intro' }, 'Huit colons, une charrette et un feu. Choisis la terre où tout commence.'),
      cards,
      mapDesc,
      h('div', { class: 'row' }, h('b', { class: 'lbl' }, 'Difficulté'), diffSeg),
      diffDesc,
      h('div', { class: 'row name-row' }, h('b', { class: 'lbl' }, 'Nom du village'), name, h('button', { class: 'btn small', testid: 'reroll', onclick: () => { act.click(); seed = (Math.random() * 2 ** 31) >>> 0; drawCards(); } }, 'Autre terre')),
      h(
        'div',
        { class: 'actions' },
        renvoi({ label: 'Retour', testid: 'found-back', cls: 'ghost', onclick: () => act.toTitle() }),
        ligne({ label: 'Allumer le premier feu', testid: 'start', principale: true, onclick: () => act.start({ mapId, difficulty: diff, villageName: name.value.trim() || 'Aube', seed }) }),
      ),
    ),
  );
}

export function renderLoad(store: SlotStore, act: ScreenActions): void {
  const el = $('#load');
  clear(el);
  const list = h('div', { class: 'list' });
  for (const s of SLOTS) {
    const info = slotInfo(store, s);
    list.append(
      h(
        'div',
        { class: 'item' },
        h('b', {}, slotLabel(store, s)),
        info ? h('button', { class: 'btn small', testid: `load-${s}`, onclick: () => act.load(s) }, 'Reprendre') : null,
        info ? h('button', { class: 'btn small ghost', testid: `del-${s}`, onclick: () => { act.remove(s); renderLoad(store, act); } }, 'Effacer') : null,
      ),
    );
  }
  el.append(h('div', { class: 'sheet parch', style: 'max-width:640px' }, titre('h2', 'Chroniques gardées'), list, h('div', { class: 'actions' }, renvoi({ label: 'Retour', cls: 'ghost', onclick: () => act.toTitle() }))));
}
