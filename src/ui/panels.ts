import { BUILDINGS, LIGHTHOUSE_STAGES } from '../data/buildings';
import { TRAITS } from '../data/names';
import { RESOURCES, type ResId } from '../data/resources';
import { isAdult, jobLabel } from '../core/colonists';
import { isSite } from '../core/construction';
import { capacityOf } from '../core/population';
import { missingMaterials, reachMap, siteCost, siteWork } from '../core/placement';
import { Commands } from '../core/commands';
import type { Building, Colonist, Effect, Step } from '../core/state';
import type { World } from '../core/world';
import type { Host } from '../game/types';
import { bar, h } from './dom';
import { titre } from './chronique/lettrine';

const ACTIVITY: Record<Effect, string> = {
  chop: 'abat un arbre',
  plant: 'plante de jeunes arbres',
  mine: 'taille la roche',
  gather: 'cueille des baies',
  fish: 'pêche',
  hunt: 'chasse',
  convert: "travaille à l'atelier",
  build: 'construit',
  sow: 'sème le seigle',
  harvest: 'moissonne',
  study: 'étudie',
  heal: 'soigne',
  serve: 'sert à la taverne',
  eat: 'mange',
  sleep: 'dort',
  warm: 'se réchauffe',
  leisure: 'se détend',
  idle: 'flâne',
  guard: 'monte la garde',
  patient: 'se repose, malade',
};

export function activityLabel(c: Colonist): string {
  const st: Step | undefined = c.plan[0];
  if (!st) return 'réfléchit';
  if (st.k === 'work') return ACTIVITY[st.fx];
  if (st.k === 'go') {
    const nxt = c.plan.find((p) => p.k === 'work');
    return nxt && nxt.k === 'work' ? `en chemin, puis ${ACTIVITY[nxt.fx]}` : 'marche';
  }
  if (st.k === 'take') return 'se sert au grenier';
  if (st.k === 'deliver') return 'livre un chantier';
  return 'dépose sa charge';
}

const needColor = (v: number): string => (v > 60 ? '#5f6b58' : v > 30 ? '#c9a24a' : '#e86a2a');

function need(label: string, v: number): HTMLElement {
  return h('div', { class: 'need' }, h('span', {}, label), bar(v, needColor(v)), h('span', {}, String(Math.round(v))));
}

function resList(m: Partial<Record<ResId, number>>): string {
  return Object.entries(m)
    .map(([r, n]) => `${RESOURCES[r as ResId].glyph} ${Math.ceil(n as number)}`)
    .join('  ');
}

/** Fiche d'un habitant. */
export function colonistPanel(host: Host, c: Colonist): HTMLElement[] {
  const w = host.world;
  const out: HTMLElement[] = [];
  const partner = c.partnerId ? w.colonist(c.partnerId) : undefined;
  const home = c.homeId ? w.building(c.homeId) : undefined;
  out.push(titre('h3', c.name), h('div', { class: 'muted' }, `${c.sex === 'f' ? 'Femme' : 'Homme'} · ${Math.floor(c.age)} ans · ${jobLabel(w, c)}`));
  out.push(h('p', { style: 'margin:6px 0;font-style:italic' }, `En ce moment : ${activityLabel(c)}.`));
  const tags = h('div');
  for (const t of c.traits) tags.append(h('span', { class: 'tag', title: TRAITS[t]?.desc ?? '' }, TRAITS[t]?.label ?? t));
  if (c.sick > 0) tags.append(h('span', { class: 'tag bad' }, 'Malade'));
  if (c.coat > 0) tags.append(h('span', { class: 'tag good' }, 'Manteau'));
  if (c.tool > 0) tags.append(h('span', { class: 'tag good' }, 'Outil'));
  out.push(tags);
  out.push(need('Faim', c.needs.food), need('Repos', c.needs.rest), need('Chaleur', c.needs.warmth), need('Santé', c.needs.health), need('Humeur', c.needs.mood));
  out.push(
    h(
      'div',
      { class: 'kv' },
      h('span', {}, 'Foyer'),
      h('span', {}, home ? BUILDINGS[home.type].label : 'aucun'),
      h('span', {}, 'Conjoint·e'),
      h('span', {}, partner ? partner.name : '—'),
    ),
  );
  if (c.memories.length) {
    const list = h('div', { class: 'list' });
    for (const m of c.memories.slice(-5)) list.append(h('div', { class: 'item' }, h('b', {}, m.label), h('span', { class: m.mood >= 0 ? 'tag good' : 'tag bad' }, `${m.mood > 0 ? '+' : ''}${m.mood}`)));
    out.push(h('div', { class: 'muted', style: 'margin-top:8px' }, 'Souvenirs récents'), list);
  }
  if (!isAdult(c)) out.push(h('p', { class: 'muted' }, `Deviendra adulte à 14 ans.`));
  return out;
}

/** Fiche d'un bâtiment, avec ses commandes. */
export function buildingPanel(host: Host, b: Building): HTMLElement[] {
  const w = host.world;
  const d = BUILDINGS[b.type];
  const out: HTMLElement[] = [titre('h3', d.label), h('p', { class: 'muted', style: 'margin:0 0 8px' }, d.desc)];
  if (isSite(b)) out.push(...sitePart(host, b));
  if (b.built) out.push(...builtPart(host, w, b));
  const actions = h('div', { class: 'actions', style: 'justify-content:flex-start' });
  if (isSite(b) && w.s.priority !== b.id)
    actions.append(h('button', { class: 'btn small', testid: 'prioritize', onclick: () => { Commands.prioritize(w, b.id); host.sfx('click'); host.select({ k: 'building', id: b.id }); } }, '⚑ Prioritaire'));
  if (b.type !== 'camp' && b.type !== 'lighthouse')
    actions.append(
      h('button', { class: 'btn small ghost', testid: 'demolish-one', onclick: () => {
        Commands.demolish(w, b.id);
        host.sfx('place');
        host.select(null);
      } }, b.built ? 'Raser' : 'Annuler le chantier'),
    );
  out.push(actions);
  return out;
}

function sitePart(host: Host, b: Building): HTMLElement[] {
  const w = host.world;
  const out: HTMLElement[] = [];
  const work = siteWork(b);
  const missing = missingMaterials(b);
  const stageTxt = b.type === 'lighthouse' ? ` — étape ${b.stage + 1} / ${LIGHTHOUSE_STAGES.length}` : '';
  out.push(h('div', { class: 'muted' }, `Chantier${stageTxt}${w.s.priority === b.id ? ' · prioritaire' : ''}`));
  const p = h('div', { class: 'progress', style: 'margin:6px 0' }, h('div'));
  (p.firstChild as HTMLElement).style.width = `${Math.min(100, (b.progress / Math.max(1, work)) * 100)}%`;
  out.push(p);
  out.push(h('div', { class: 'kv' }, h('span', {}, 'Coût'), h('span', {}, resList(siteCost(b)) || '—'), h('span', {}, 'Manque'), h('span', {}, missing.length ? resList(Object.fromEntries(missing)) : 'rien, on bâtit !')));
  if (missing.some(([r]) => w.s.stock[r] < 1)) out.push(h('p', { class: 'tag bad' }, 'Le stock du village ne suffit pas.'));
  const e = w.entry(b);
  if (!BUILDINGS[b.type].walkable && !reachMap(w)[w.idx(e.x, e.y)]) out.push(h('p', { class: 'tag bad' }, 'Inaccessible : l’entrée est enclavée. Annule ce chantier.'));
  return out;
}

function builtPart(host: Host, w: World, b: Building): HTMLElement[] {
  const d = BUILDINGS[b.type];
  const out: HTMLElement[] = [];
  if (d.maxWorkers > 0) {
    const names = b.workers.map((id) => w.colonist(id)?.name).filter(Boolean).join(', ');
    const step = (delta: number) => () => {
      Commands.setWorkers(w, b.id, b.want + delta);
      host.sfx('click');
      host.select({ k: 'building', id: b.id });
    };
    out.push(
      h(
        'div',
        { class: 'row', style: 'margin:6px 0' },
        h('span', {}, 'Ouvriers'),
        h('div', { class: 'stepper' }, h('button', { testid: 'workers-minus', onclick: step(-1), 'aria-label': 'Moins d’ouvriers' }, '−'), h('b', { testid: 'workers-want' }, `${b.workers.length} / ${b.want}`), h('button', { testid: 'workers-plus', onclick: step(1), 'aria-label': 'Plus d’ouvriers' }, '+')),
        h('span', { class: 'muted' }, `max ${d.maxWorkers}`),
      ),
    );
    if (names) out.push(h('div', { class: 'muted' }, names));
  }
  const kv = h('div', { class: 'kv' });
  const add = (k: string, v: string): void => void kv.append(h('span', {}, k), h('span', {}, v));
  if (d.housing) add('Habitants', `${b.residents.length} / ${capacityOf(b)} · ${b.residents.map((id) => w.colonist(id)?.name).filter(Boolean).join(', ') || 'vide'}`);
  if (d.storage) add('Capacité', `${d.storage.food ? `${d.storage.food} vivres` : ''}${d.storage.food && d.storage.goods ? ' · ' : ''}${d.storage.goods ? `${d.storage.goods} matériaux` : ''}`);
  if (d.recipe) add('Recette', `${resList(d.recipe.input)} → ${resList(d.recipe.output)}`);
  if (d.heating) add('Chauffage', `${d.heating} bûches/jour froid${b.heated ? ' · chauffé' : ' · froid'}`);
  if (b.type === 'fishery' || b.type === 'hunter') add('Ressource', `${Math.round(b.pool)} %`);
  if (b.field) {
    const ripe = b.field.filter((f) => f.s === 2).length;
    const sown = b.field.filter((f) => f.s === 1).length;
    add('Parcelles', `${sown} semées · ${ripe} mûres · ${b.field.length - ripe - sown} en friche`);
  }
  if (b.fire > 0) add('Incendie', `${Math.round(b.fire)} %`);
  if (b.type === 'lighthouse') add('Étape', b.stage >= LIGHTHOUSE_STAGES.length ? 'Achevé' : `${b.stage + 1} / ${LIGHTHOUSE_STAGES.length}`);
  if (kv.childElementCount) out.push(kv);
  return out;
}
