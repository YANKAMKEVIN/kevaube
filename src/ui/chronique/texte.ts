/** Vocabulaire et découpes de la chronique : rien ici ne touche au DOM (testable hors navigateur). */

/** Les verbes du jeu : on n'y « joue » pas, on ouvre une chronique et on en reprend le récit. */
export const VERBES = {
  ouvrir: 'Ouvrir la chronique',
  reprendre: 'Reprendre le récit',
} as const;

/** Sépare l'initiale (la lettrine) du reste. Un texte qui ne commence pas par une lettre n'a pas de lettrine. */
export function coupeLettrine(texte: string): { initiale: string; suite: string } {
  const premier = [...texte][0] ?? '';
  if (!/^\p{L}$/u.test(premier)) return { initiale: '', suite: texte };
  return { initiale: premier.toLocaleUpperCase('fr-FR'), suite: texte.slice(premier.length) };
}

const ROMAINS: [number, string][] = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

/** Chiffres romains des chapitres (1 à 3999) ; hors de ces bornes, le nombre est rendu tel quel. */
export function romain(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) return String(n);
  let reste = n;
  let out = '';
  for (const [v, s] of ROMAINS) {
    while (reste >= v) {
      out += s;
      reste -= v;
    }
  }
  return out;
}

export type ActionTitre = 'reprendre' | 'ouvrir' | 'fonder' | 'charger' | 'aide';

/** Une entrée du feuillet de titre. */
export interface EntreeTitre {
  testid: string;
  action: ActionTitre;
  label: string;
  /** Note en italique sous la ligne principale. */
  note?: string;
  /** La ligne à lettrine de braise : il n'y en a jamais qu'une. */
  principale: boolean;
}

/**
 * Entrées du feuillet de titre, dans l'ordre. Une chronique gardée : on reprend le récit ;
 * sinon on ouvre la chronique (un toucher, et le village est fondé). Le reste suit en renvois discrets.
 */
export function entreesTitre(garde: { village: string; day: number } | null, uneSauvegarde: boolean): EntreeTitre[] {
  const principale: EntreeTitre = garde
    ? { testid: 'continue', action: 'reprendre', label: VERBES.reprendre, note: `${garde.village} · jour ${garde.day}`, principale: true }
    : { testid: 'found-now', action: 'ouvrir', label: VERBES.ouvrir, note: 'Huit colons, une charrette et un feu', principale: true };
  const out: EntreeTitre[] = [principale, { testid: 'new-game', action: 'fonder', label: garde ? 'Nouvelle chronique' : 'Choisir ma terre', principale: false }];
  if (uneSauvegarde) out.push({ testid: 'load-game', action: 'charger', label: 'Chroniques gardées', principale: false });
  out.push({ testid: 'how-to', action: 'aide', label: 'Comment jouer', principale: false });
  return out;
}
