import { BUILDINGS } from '../data/buildings';
import { RESOURCES } from '../data/resources';
import { TECHS, TECH_IDS } from '../data/techs';
import { calendar, formatDate } from '../core/calendar';
import { isAdult, jobLabel } from '../core/colonists';
import { Commands } from '../core/commands';
import { canTrade } from '../core/events';
import { averageMood } from '../core/population';
import { available } from '../core/research';
import { SLOTS, slotInfo, type Slot, type SlotStore } from '../core/save';
import type { Host, ModalId } from '../game/types';
import { activityLabel } from './panels';
import { h } from './dom';
import { titre } from './chronique/lettrine';
import { ligne, renvoi } from './chronique/ligne';
import { VERBES } from './chronique/texte';

const SLOT_LABEL: Record<Slot, string> = { auto: 'Sauvegarde auto', '1': 'Emplacement 1', '2': 'Emplacement 2', '3': 'Emplacement 3' };

export function slotLabel(store: SlotStore, s: Slot): string {
  const info = slotInfo(store, s);
  if (!info) return `${SLOT_LABEL[s]} — vide`;
  const date = new Date(info.savedAt);
  return `${SLOT_LABEL[s]} — ${info.village}, jour ${info.day}, ${info.pop} hab., chap. ${info.chapter + 1} · ${date.toLocaleDateString('fr-FR')} ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Contenu d'une fenêtre modale. Recréé à chaque ouverture et rafraîchi périodiquement. */
export function modalContent(host: Host, id: ModalId, store: SlotStore): HTMLElement {
  const sheet = h('div', { class: 'sheet parch', testid: `modal-${id}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `titre-${id}` });
  sheet.append(h('button', { class: 'close', 'aria-label': 'Fermer', testid: 'modal-close', onclick: () => host.closeModal() }, '✕'));
  switch (id) {
    case 'research':
      research(host, sheet);
      break;
    case 'people':
      people(host, sheet);
      break;
    case 'caravan':
      caravan(host, sheet);
      break;
    case 'chronicle':
      chronicle(host, sheet);
      break;
    case 'menu':
      menu(host, sheet);
      break;
    case 'save':
      save(host, sheet, store);
      break;
    case 'options':
      options(host, sheet);
      break;
    case 'help':
      help(sheet);
      break;
  }
  const title = sheet.querySelector('h2');
  if (title) title.id = `titre-${id}`;
  return sheet;
}

function research(host: Host, el: HTMLElement): void {
  const w = host.world;
  const r = w.s.research;
  const avail = available(w);
  const schools = w.countBuilt('school');
  el.append(titre('h2', 'Le savoir du Val'));
  el.append(
    h(
      'p',
      { class: 'muted' },
      schools
        ? `Les érudits de la Maison du savoir étudient le projet choisi. ${w.s.knowledgeBank > 0 ? `Savoir en réserve : ${Math.floor(w.s.knowledgeBank)}.` : ''}`
        : "Bâtis une Maison du savoir (onglet Vie du village) et confie-lui des érudits pour faire avancer le savoir.",
    ),
  );
  const grid = h('div', { class: 'techs' });
  for (const id of TECH_IDS) {
    const t = TECHS[id];
    const done = r.done.includes(id);
    const cur = r.current === id;
    const can = avail.includes(id);
    const unlocks = (Object.values(BUILDINGS) as { tech?: string; label: string }[]).filter((b) => b.tech === id).map((b) => b.label);
    const card = h(
      'button',
      {
        class: `tech${done ? ' done' : ''}${cur ? ' cur' : ''}${!done && !can ? ' lock' : ''}`,
        testid: `tech-${id}`,
        disabled: !can || done,
        onclick: () => {
          if (Commands.research(w, id)) {
            host.sfx('click');
            host.openModal('research');
          }
        },
      },
      h('b', {}, `${done ? '✔ ' : ''}${t.label}`),
      h('p', {}, t.desc + (unlocks.length ? ` (${unlocks.join(', ')})` : '')),
      h('small', { class: 'muted' }, done ? 'Acquis' : t.requires.length && !can ? `Requiert : ${t.requires.map((q) => TECHS[q].label).join(', ')}` : `${t.cost} points de savoir`),
    );
    if (cur) {
      const p = h('div', { class: 'progress', style: 'margin-top:6px' }, h('div'));
      (p.firstChild as HTMLElement).style.width = `${Math.min(100, (r.progress / t.cost) * 100)}%`;
      card.append(p);
    }
    grid.append(card);
  }
  el.append(grid);
}

function people(host: Host, el: HTMLElement): void {
  const w = host.world;
  const cs = [...w.s.colonists].sort((a, b) => b.age - a.age);
  const adults = cs.filter(isAdult).length;
  el.append(titre('h2', `Les gens du Val (${cs.length})`));
  el.append(h('p', { class: 'muted' }, `${adults} adultes, ${cs.length - adults} enfants · humeur moyenne ${Math.round(averageMood(w))} · ${w.s.stats.births} naissances, ${w.s.stats.deaths} décès depuis la fondation.`));
  const builders = w.s.reserveBuilders;
  el.append(
    h(
      'div',
      { class: 'row', style: 'margin:6px 0 10px' },
      h('span', {}, 'Bâtisseurs réservés aux chantiers :'),
      h(
        'div',
        { class: 'stepper' },
        h('button', { testid: 'builders-minus', 'aria-label': 'Moins de bâtisseurs', onclick: () => { Commands.setBuilders(w, builders - 1); host.openModal('people'); } }, '−'),
        h('b', {}, String(builders)),
        h('button', { testid: 'builders-plus', 'aria-label': 'Plus de bâtisseurs', onclick: () => { Commands.setBuilders(w, builders + 1); host.openModal('people'); } }, '+'),
      ),
    ),
  );
  const list = h('div', { class: 'list' });
  for (const c of cs) {
    const mood = Math.round(c.needs.mood);
    list.append(
      h(
        'button',
        { class: 'item', style: 'border:0;text-align:left;color:inherit', onclick: () => { host.closeModal(); host.select({ k: 'colonist', id: c.id }); host.focus(c.x, c.y); } },
        h('b', {}, `${c.name}, ${Math.floor(c.age)} ans`),
        h('span', { class: 'muted' }, `${jobLabel(w, c)} · ${activityLabel(c)}`),
        h('span', { class: mood >= 50 ? 'tag good' : mood < 30 ? 'tag bad' : 'tag' }, `${mood}`),
      ),
    );
  }
  el.append(list);
}

function caravan(host: Host, el: HTMLElement): void {
  const w = host.world;
  const cv = w.s.caravan;
  el.append(titre('h2', 'Caravanes'));
  if (!cv) {
    const days = Math.max(0, Math.ceil((w.s.nextCaravan - w.s.tick) / 1200));
    el.append(h('p', { class: 'muted' }, w.countBuilt('tradepost') ? `Aucune caravane en vue. La prochaine est attendue dans environ ${days} jours.` : "Aucune caravane en vue. Un comptoir attirera des marchands plus souvent et avec de meilleures offres."));
    return;
  }
  const left = Math.max(0, Math.ceil((cv.leave - w.s.tick) / 1200));
  el.append(h('p', { class: 'muted' }, `${cv.name} campe près du feu et repart dans ${left} jour${left > 1 ? 's' : ''}.`));
  const list = h('div', { class: 'list' });
  cv.offers.forEach((o, i) => {
    const ok = canTrade(w, i);
    const [gr, gn] = o.give;
    const [tr, tn] = o.get;
    list.append(
      h(
        'div',
        { class: 'item' },
        h('b', {}, `${gn} ${RESOURCES[gr].glyph} ${RESOURCES[gr].label} → ${tn} ${RESOURCES[tr].glyph} ${RESOURCES[tr].label}`),
        h('span', { class: 'muted' }, `×${o.left}`),
        h('button', { class: 'btn small', disabled: !ok, testid: `trade-${i}`, onclick: () => { if (Commands.trade(w, i)) { host.sfx('good'); host.openModal('caravan'); } } }, 'Échanger'),
      ),
    );
  });
  el.append(list);
}

function chronicle(host: Host, el: HTMLElement): void {
  const w = host.world;
  const st = w.s.stats;
  el.append(titre('h2', `Chronique de ${w.s.villageName}`));
  el.append(
    h(
      'div',
      { class: 'kv' },
      ...[
        ['Hivers traversés', st.winters],
        ['Population maximale', st.maxPop],
        ['Naissances', st.births],
        ['Arrivées', st.arrivals],
        ['Décès', st.deaths],
        ['Départs', st.departures],
        ['Échanges', st.trades],
        ['Malades guéris', st.healed],
        ['Loups repoussés', st.wolvesRepelled],
        ['Générations', st.generations],
      ].flatMap(([k, v]) => [h('span', {}, String(k)), h('span', {}, String(v))]),
    ),
  );
  const log = h('div', { class: 'log', testid: 'chronicle-log' });
  for (const e of [...w.s.log].reverse().slice(0, 60)) {
    log.append(h('div', { class: e.tone }, e.text, h('small', { style: 'display:block;opacity:.6' }, formatDate(calendar(e.t)))));
  }
  el.append(log);
}

function menu(host: Host, el: HTMLElement): void {
  el.style.maxWidth = '420px';
  el.append(titre('h2', 'Pause'));
  el.append(h('p', { class: 'muted' }, 'Le temps est suspendu sur le Val.'));
  const m = h('div', { class: 'menu', style: 'min-width:0' });
  m.append(
    ligne({ label: VERBES.reprendre, testid: 'resume', principale: true, onclick: () => host.closeModal() }),
    ligne({ label: 'Consigner la partie', testid: 'open-save', onclick: () => host.openModal('save') }),
    ligne({ label: 'Réglages', testid: 'open-options', onclick: () => host.openModal('options') }),
    ligne({ label: 'Comment jouer', onclick: () => host.openModal('help') }),
    ligne({ label: 'Refermer la chronique', note: 'retour au feuillet de titre', testid: 'quit', onclick: () => host.quitToTitle() }),
  );
  el.append(m);
}

function save(host: Host, el: HTMLElement, store: SlotStore): void {
  el.style.maxWidth = '560px';
  el.append(titre('h2', 'Consigner la partie'));
  const list = h('div', { class: 'list' });
  for (const s of SLOTS) {
    if (s === 'auto') continue;
    list.append(
      h(
        'div',
        { class: 'item' },
        h('b', {}, slotLabel(store, s)),
        h('button', { class: 'btn small', testid: `save-${s}`, onclick: () => { if (host.saveTo(s)) host.openModal('save'); } }, 'Écrire ici'),
      ),
    );
  }
  el.append(list, h('p', { class: 'muted' }, `${slotLabel(store, 'auto')}. Le jeu sauvegarde seul à chaque aube.`));
  el.append(h('div', { class: 'actions' }, renvoi({ label: 'Retour', cls: 'ghost', onclick: () => host.openModal('menu') })));
}

function options(host: Host, el: HTMLElement): void {
  el.style.maxWidth = '520px';
  const o = host.options;
  el.append(titre('h2', 'Réglages'));
  const slider = (label: string, v: number, set: (n: number) => void): HTMLElement => {
    const input = h('input', { type: 'range', min: 0, max: 100, value: Math.round(v * 100), style: 'flex:1', 'aria-label': label });
    input.addEventListener('input', () => set(Number(input.value) / 100));
    return h('div', { class: 'row', style: 'margin:8px 0' }, h('span', { style: 'width:90px' }, label), input);
  };
  el.append(slider('Musique', o.music, (n) => host.setOptions({ music: n })), slider('Effets', o.sfx, (n) => host.setOptions({ sfx: n })));
  const seg = h('div', { class: 'seg' });
  for (const q of ['auto', 'basse', 'moyenne', 'haute'] as const) {
    seg.append(h('button', { class: o.quality === q ? 'on' : '', testid: `quality-${q}`, onclick: () => { host.setOptions({ quality: q }); host.openModal('options'); } }, q[0]!.toUpperCase() + q.slice(1)));
  }
  el.append(h('div', { class: 'row', style: 'margin:8px 0' }, h('span', { style: 'width:90px' }, 'Qualité'), seg));
  const toggle = (label: string, v: boolean, set: (b: boolean) => void): HTMLElement =>
    h('label', { class: 'row', style: 'margin:8px 0' }, h('input', { type: 'checkbox', checked: v, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), h('span', {}, label));
  el.append(toggle('Sauvegarde automatique à l’aube', o.autosave, (b) => host.setOptions({ autosave: b })), toggle('Conseils du conteur', o.tutorial, (b) => host.setOptions({ tutorial: b })));
  el.append(h('div', { class: 'actions' }, renvoi({ label: 'Retour', cls: 'ghost', onclick: () => host.openModal('menu') })));
}

export const HELP: [string, string][] = [
  ['Le but', "Mener le village à travers douze chapitres, jusqu'à l'allumage du Grand Phare. Chaque chapitre fixe quelques objectifs, visibles en haut à gauche."],
  ['Les habitants', 'Ils vivent seuls : ils mangent, dorment, se réchauffent, travaillent, tombent amoureux et vieillissent. Tu ne les commandes pas un par un : tu décides de ce que le village bâtit et de qui y travaille.'],
  ['Bâtir', 'Choisis un bâtiment dans « Bâtir », puis touche la carte. Les bâtisseurs apportent les matériaux et montent le chantier. « Prioritaire » fait passer un chantier en premier.'],
  ['Travail', "Touche un atelier pour régler le nombre d'ouvriers. Les adultes sans poste deviennent bâtisseurs ou ramassent du bois."],
  ['L’hiver', 'Il fait froid, la nourriture ne pousse plus. Avant les neiges : bûches de chauffe (fendeur), maisons solides, manteaux et des réserves pour plusieurs semaines.'],
  ['Le savoir', "La Maison du savoir produit du savoir. Choisis un projet dans « Savoir » pour débloquer champs, maisons de pierre, forge et la suite."],
  ['Commandes', 'Glisser pour se déplacer, pincer ou molette pour zoomer. Clavier : Espace = pause, 1-4 = vitesse, B = bâtir, flèches puis Entrée = viser et poser le bâtiment, R = chemins, Tab = parcourir les boutons, Échap = annuler.'],
];

function help(el: HTMLElement): void {
  el.style.maxWidth = '640px';
  el.append(titre('h2', 'Comment jouer'));
  for (const [t, p] of HELP) el.append(titre('h3', t, { style: 'margin-top:10px' }), h('p', { style: 'margin:2px 0' }, p));
}
