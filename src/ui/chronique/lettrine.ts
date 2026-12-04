import { h } from '../dom';
import { coupeLettrine } from './texte';

type Attrs = Parameters<typeof h>[1];

/**
 * Lettrine gravée : l'initiale dans son bloc d'encre, puis la suite du texte.
 * `braise` : l'initiale rougeoie (réservé au titre et à la ligne principale d'un écran).
 * La lettrine est un vrai élément (et non `::first-letter`) : un lecteur d'écran lit le libellé
 * posé par `titre()` ou `ligne()`, et les mesures de contraste peuvent la masquer.
 */
export function lettrine(texte: string, braise = false): (Node | string)[] {
  const { initiale, suite } = coupeLettrine(texte);
  if (!initiale) return [texte];
  // La lueur est un enfant (et non un pseudo-élément) : elle disparaît avec la lettrine quand on la masque.
  const bloc = h('span', { class: braise ? 'lettrine braise' : 'lettrine' }, braise ? h('i', { class: 'lueur', 'aria-hidden': 'true' }) : null, h('span', { class: 'lettre' }, initiale));
  return [bloc, suite];
}

/** Titre à lettrine (h1, h2, h3…). Son nom accessible est le texte entier, sans coupure. */
export function titre<K extends 'h1' | 'h2' | 'h3' | 'div'>(tag: K, texte: string, attrs: Attrs = {}, braise = false): HTMLElementTagNameMap[K] {
  return h(tag, { 'aria-label': texte, ...attrs }, ...lettrine(texte, braise));
}
