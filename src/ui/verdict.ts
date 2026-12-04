import type { World } from '../core/world';
import { FILE_STEP_S, deathCauses, nextReward, performanceLine, verdictKicker, verdictStats, verdictTitle, type Verdict } from '../game/praise';
import { $, clear, h } from './dom';
import { illustration } from './illustrations';
import { titre } from './chronique/lettrine';
import { ligne, renvoi } from './chronique/ligne';
import type { ScreenActions } from './screens';

/** Ce que l'écran de fin retient d'un monde. */
export function verdictOf(w: World, won: boolean): Verdict {
  const s = w.s;
  return { won, village: s.villageName, seed: s.seed, mapId: s.mapId, difficulty: s.difficulty, years: w.cal().year - 1, stats: s.stats, causes: deathCauses(s.log) };
}

/**
 * Fin de partie. Les lignes arrivent en file, une toutes les 300 ms : surtitre, titre, phrase qui
 * nomme l'exploit (ou la cause de l'échec), chiffres, et en dernier ce qui attend le joueur.
 * Les boutons, eux, sont là tout de suite : la célébration ne retient pas la main.
 */
export function renderEnd(w: World, won: boolean, act: ScreenActions): void {
  const el = $('#end');
  clear(el);
  const v = verdictOf(w, won);
  let i = 0;
  const queued = <T extends HTMLElement>(node: T): T => {
    node.style.setProperty('--i', String(i++));
    return node;
  };
  const retry = (): void => act.start({ mapId: v.mapId, difficulty: v.difficulty, villageName: v.village, seed: (Math.random() * 2 ** 31) >>> 0 });
  el.append(
    h(
      'div',
      { class: `sheet parch verdict file ${won ? 'is-win' : 'is-lost'}`, testid: won ? 'victory' : 'defeat', style: `--file-step:${FILE_STEP_S}s` },
      (won ? illustration('victoire', 'illus wide') : null) ?? '',
      queued(h('div', { class: 'kicker', testid: 'surtitre' }, `${won ? '✦' : '✧'} ${verdictKicker(v)}`)),
      queued(titre('h2', verdictTitle(v))),
      queued(h('p', { class: 'exploit', testid: 'exploit' }, performanceLine(v))),
      h('dl', { class: 'tally' }, ...verdictStats(v).map(([k, n]) => queued(h('div', {}, h('dt', {}, k), h('dd', {}, String(n)))))),
      queued(h('p', { class: 'suite', testid: 'suite' }, h('span', { 'aria-hidden': 'true' }, won ? '➜ ' : '☞ '), nextReward(v))),
      h(
        'div',
        { class: 'actions' },
        won
          ? ligne({ label: 'Poursuivre la chronique', note: 'mode libre', testid: 'free-play', principale: true, onclick: () => act.freePlay() })
          : ligne({ label: 'Refonder un village', testid: 'retry', principale: true, onclick: retry }),
        renvoi({ label: 'Refermer la chronique', testid: 'end-title', onclick: () => act.toTitle() }),
      ),
    ),
  );
}
