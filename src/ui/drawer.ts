import { BUILDINGS, type BuildingGroup, type BuildingType } from '../data/buildings';
import { RESOURCES, type ResId } from '../data/resources';
import { TECHS } from '../data/techs';
import { isUnlocked } from '../core/placement';
import type { Host } from '../game/types';
import { clear, h } from './dom';
import { thumb } from './thumbs';

type Toast = (text: string, tone: 'info' | 'good' | 'bad' | 'story') => void;

const GROUPS: { id: BuildingGroup; label: string }[] = [
  { id: 'habitat', label: 'Habitat' },
  { id: 'vivres', label: 'Vivres' },
  { id: 'ressources', label: 'Matériaux' },
  { id: 'artisanat', label: 'Artisanat' },
  { id: 'vie', label: 'Vie du village' },
  { id: 'merveille', label: 'Merveille' },
];

/** Tiroir de construction : onglets par famille et cartes de bâtiments. Ne se redessine que si son contenu change. */
export class BuildDrawer {
  readonly el = h('div', { class: 'drawer parch', testid: 'drawer' });
  /** Famille affichée. */
  tab: BuildingGroup = 'habitat';
  private key = '';

  constructor(
    private host: Host,
    private toast: Toast,
  ) {}

  get open(): boolean {
    return this.el.classList.contains('open');
  }

  /** Force le prochain update() à tout redessiner. */
  invalidate(): void {
    this.key = '';
  }

  update(): void {
    const host = this.host;
    const w = host.world;
    const sel = host.mode.k === 'build' ? host.mode.type : '';
    const afford = (t: BuildingType): boolean => w.has(BUILDINGS[t].cost);
    const types = (Object.keys(BUILDINGS) as BuildingType[]).filter((t) => BUILDINGS[t].group === this.tab && t !== 'camp');
    const key = `${this.tab}|${sel}|${types.map((t) => `${isUnlocked(w, t) ? 1 : 0}${afford(t) ? 1 : 0}`).join('')}`;
    if (key === this.key) return;
    this.key = key;
    clear(this.el);
    const tabs = h('div', { class: 'tabs' });
    for (const g of GROUPS) {
      tabs.append(
        h('button', { class: g.id === this.tab ? 'on' : '', testid: `tab-${g.id}`, onclick: () => {
          this.tab = g.id;
          this.key = '';
          this.update();
        } }, g.label),
      );
    }
    const grid = h('div', { class: 'grid' });
    for (const t of types) {
      const d = BUILDINGS[t];
      const unlocked = isUnlocked(w, t);
      const cost = Object.entries(d.cost).map(([r, n]) => `${RESOURCES[r as ResId].glyph}${n}`).join(' ');
      const lock = d.tech && !unlocked ? `🔒 ${TECHS[d.tech].label}` : '';
      const card = h(
        'button',
        {
          class: `bcard${unlocked ? '' : ' locked'}${afford(t) ? '' : ' cant'}${sel === t ? ' sel' : ''}`,
          testid: `bcard-${t}`,
          title: d.desc,
          onclick: (e: Event) => {
            if (!unlocked) {
              host.sfx('deny');
              this.toast(`${d.label} : il faut d'abord découvrir « ${TECHS[d.tech!].label} ».`, 'bad');
              return;
            }
            host.sfx('click');
            this.el.classList.remove('open');
            const keyboard = (e as MouseEvent).detail === 0;
            if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
            host.setMode(sel === t ? { k: 'none' } : { k: 'build', type: t });
            // Choisi au clavier (Entrée) : on vise au clavier tout de suite.
            if (keyboard) host.aimWithKeys?.();
            this.key = '';
          },
        },
        h('img', { src: thumb(t, 104), alt: '' }),
        h('div', {}, h('b', {}, d.label), h('small', { class: 'cost' }, lock || (cost && !afford(t) ? `${cost} · manque` : cost) || 'Gratuit'), h('small', {}, shortDesc(t))),
      );
      grid.append(card);
    }
    this.el.append(tabs, grid);
  }
}

function shortDesc(t: BuildingType): string {
  const d = BUILDINGS[t];
  if (d.housing) return `Loge ${d.housing}`;
  if (d.recipe) {
    const io = (m: Partial<Record<ResId, number>>): string => Object.entries(m).map(([r, n]) => `${n}${RESOURCES[r as ResId].glyph}`).join('+');
    return `${io(d.recipe.input)} → ${io(d.recipe.output)}`;
  }
  if (d.storage) return `Stocke ${d.storage.food || d.storage.goods}`;
  if (d.maxWorkers) return `${d.maxWorkers} postes`;
  return d.group === 'merveille' ? 'Trois étapes' : '';
}
