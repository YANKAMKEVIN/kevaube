import { generateMap, MAPS } from '../core/mapgen';
import { SLOTS, slotInfo, type Slot, type SlotStore } from '../core/save';
import { TERRAIN, type Difficulty, type MapId } from '../core/state';
import type { World } from '../core/world';
import { VILLAGE_NAMES } from '../data/names';
import { $, clear, h } from './dom';
import { HELP, slotLabel } from './modals';
import { illustration } from './illustrations';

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

/** Écran titre : le monde de démonstration tourne derrière. */
export function renderTitle(store: SlotStore, act: ScreenActions & { cont(): void; newGame(): void; openLoad(): void }): void {
  const el = $('#title');
  clear(el);
  const auto = slotInfo(store, 'auto');
  const any = SLOTS.some((s) => slotInfo(store, s));
  const help = h('div', { class: 'sheet parch', style: 'display:none;max-width:640px;margin-top:8px', testid: 'title-help' });
  for (const [t, p] of HELP) help.append(h('h3', { style: 'margin-top:8px' }, t), h('p', { style: 'margin:2px 0' }, p));
  el.append(
    h('div', { class: 'logo' }, h('h1', {}, 'Kev', h('span', {}, 'aube')), h('p', {}, 'Chroniques d’un village au bout du monde')),
    h(
      'div',
      { class: 'menu' },
      auto ? h('button', { class: 'btn primary', testid: 'continue', onclick: () => act.cont() }, `Continuer — ${auto.village}`) : null,
      h('button', { class: auto ? 'btn' : 'btn primary', testid: 'new-game', onclick: () => act.newGame() }, 'Nouvelle partie'),
      any ? h('button', { class: 'btn', testid: 'load-game', onclick: () => act.openLoad() }, 'Charger') : null,
      h('button', { class: 'btn ghost', onclick: () => { act.click(); help.style.display = help.style.display === 'none' ? 'block' : 'none'; } }, 'Comment jouer'),
    ),
    help,
    h('div', { class: 'credits' }, 'Un jeu de gestion de colonie · tout est dessiné par le code · sauvegarde locale sur cet appareil'),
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

export function renderNewGame(act: ScreenActions): void {
  const el = $('#newgame');
  clear(el);
  let mapId: MapId = 'val';
  let diff: Difficulty = 'rude';
  // ?seed=… dans l'adresse fixe la vallée (parties reproductibles, tests).
  const forced = Number(new URLSearchParams(location.search).get('seed'));
  let seed = Number.isInteger(forced) && forced > 0 ? forced : (Math.random() * 2 ** 31) >>> 0;
  const name = h('input', { class: 'text', value: VILLAGE_NAMES[seed % VILLAGE_NAMES.length]!, maxlength: 24, testid: 'village-name', 'aria-label': 'Nom du village' });
  const cards = h('div', { class: 'cards' });
  const diffSeg = h('div', { class: 'seg' });
  const diffDesc = h('p', { class: 'muted', style: 'margin:6px 0 0' });
  const drawCards = (): void => {
    clear(cards);
    for (const id of Object.keys(MAPS) as MapId[]) {
      const p = MAPS[id];
      cards.append(
        h(
          'button',
          { class: `card${id === mapId ? ' sel' : ''}`, testid: `map-${id}`, onclick: () => { act.click(); mapId = id; drawCards(); } },
          mapPreview(id, seed),
          h('div', { class: 'body' }, h('b', {}, p.label), h('p', {}, p.desc)),
        ),
      );
    }
  };
  const drawDiff = (): void => {
    clear(diffSeg);
    for (const d of DIFFICULTIES) diffSeg.append(h('button', { class: d.id === diff ? 'on' : '', testid: `diff-${d.id}`, onclick: () => { act.click(); diff = d.id; drawDiff(); } }, d.label));
    diffDesc.textContent = DIFFICULTIES.find((d) => d.id === diff)!.desc;
  };
  drawCards();
  drawDiff();
  el.append(
    h(
      'div',
      { class: 'sheet parch' },
      h('h2', {}, 'Fonder un village'),
      h('p', { class: 'muted' }, 'Huit colons, une charrette et un feu. Choisissez la terre où tout commence.'),
      cards,
      h('div', { class: 'row' }, h('b', {}, 'Difficulté'), diffSeg),
      diffDesc,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('b', {}, 'Nom du village'), name, h('button', { class: 'btn small ghost', onclick: () => { act.click(); seed = (Math.random() * 2 ** 31) >>> 0; drawCards(); } }, '🎲 Autre terre')),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn ghost', onclick: () => act.toTitle() }, 'Retour'),
        h('button', { class: 'btn primary', testid: 'start', onclick: () => act.start({ mapId, difficulty: diff, villageName: name.value.trim() || 'Aube', seed }) }, 'Allumer le premier feu'),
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
        info ? h('button', { class: 'btn small', testid: `load-${s}`, onclick: () => act.load(s) }, 'Charger') : null,
        info ? h('button', { class: 'btn small ghost', testid: `del-${s}`, onclick: () => { act.remove(s); renderLoad(store, act); } }, 'Effacer') : null,
      ),
    );
  }
  el.append(h('div', { class: 'sheet parch', style: 'max-width:640px' }, h('h2', {}, 'Reprendre une chronique'), list, h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: () => act.toTitle() }, 'Retour'))));
}

export function renderEnd(w: World, won: boolean, act: ScreenActions): void {
  const el = $('#end');
  clear(el);
  const st = w.s.stats;
  const c = w.cal();
  el.append(
    h(
      'div',
      { class: 'sheet parch', style: 'max-width:620px;text-align:center', testid: won ? 'victory' : 'defeat' },
      (won ? illustration('victoire', 'illus wide') : null) ?? '',
      h('div', { style: 'letter-spacing:.3em;text-transform:uppercase;font-size:12px;color:var(--ember);font-weight:800' }, won ? 'Le Grand Phare brille' : 'Le dernier feu s’éteint'),
      h('h2', { style: 'font-size:40px' }, won ? `L'Aube de ${w.s.villageName}` : `${w.s.villageName} n'est plus`),
      h(
        'p',
        { style: 'font-family:var(--font-title);font-size:19px;font-style:italic' },
        won
          ? `Après ${c.year - 1} ans et ${st.winters} hivers, la lumière du phare guide désormais les voyageurs jusqu'au Val. ${st.generations} générations ont porté ce rêve.`
          : `Le Val retourne au silence après ${c.year - 1} ans. Peut-être d'autres viendront rallumer le feu.`,
      ),
      h(
        'div',
        { class: 'kv', style: 'max-width:320px;margin:10px auto;text-align:left' },
        ...[
          ['Population maximale', st.maxPop],
          ['Naissances', st.births],
          ['Hivers', st.winters],
          ['Échanges', st.trades],
          ['Loups repoussés', st.wolvesRepelled],
        ].flatMap(([k, v]) => [h('span', {}, String(k)), h('span', {}, String(v))]),
      ),
      h('div', { class: 'actions', style: 'justify-content:center' }, won ? h('button', { class: 'btn primary', testid: 'free-play', onclick: () => act.freePlay() }, 'Continuer en mode libre') : null, h('button', { class: 'btn', testid: 'end-title', onclick: () => act.toTitle() }, 'Écran titre')),
    ),
  );
}
