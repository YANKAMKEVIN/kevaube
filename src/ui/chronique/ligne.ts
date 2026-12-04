import { h } from '../dom';
import { lettrine } from './lettrine';

export interface LigneOptions {
  label: string;
  /** Note en italique sous le libellé (lieu, jour…). */
  note?: string;
  testid?: string;
  /** Ligne principale de l'écran : lettrine de braise, double filet. Une seule par écran. */
  principale?: boolean;
  /** Classes supplémentaires. */
  cls?: string;
  onclick: (e: Event) => void;
}

/**
 * Bouton « ligne de chronique » : une lettrine gravée, le libellé en petites capitales, une note éventuelle.
 * Le nom accessible est le libellé entier (la lettrine ne le coupe pas), suivi de la note.
 */
export function ligne(o: LigneOptions): HTMLButtonElement {
  const cls = ['btn', 'ligne', o.principale ? 'primary hero' : '', o.cls ?? ''].filter(Boolean).join(' ');
  return h(
    'button',
    { class: cls, type: 'button', testid: o.testid, 'aria-label': o.note ? `${o.label}, ${o.note}` : o.label, onclick: o.onclick },
    ...lettrine(o.label, !!o.principale).map((n) => (typeof n === 'string' ? h('span', { class: 'ligne-texte' }, n, o.note ? h('small', {}, o.note) : null) : n)),
  );
}

export interface RenvoiOptions {
  label: string;
  testid?: string;
  cls?: string;
  onclick: (e: Event) => void;
}

/**
 * Renvoi discret : un pied-de-mouche (¶) puis le libellé, comme une note en marge du feuillet.
 * Le signe est dessiné par la feuille de style : le texte du bouton reste son seul libellé.
 */
export function renvoi(o: RenvoiOptions): HTMLButtonElement {
  return h('button', { class: ['btn', 'quiet', o.cls ?? ''].filter(Boolean).join(' '), type: 'button', testid: o.testid, 'aria-label': o.label, onclick: o.onclick }, h('span', { class: 'pied', 'aria-hidden': 'true' }), o.label);
}
