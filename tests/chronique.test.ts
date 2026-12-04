// Identité « chronique gravée sur bois » : vocabulaire, entrées du feuillet de titre, lettrines, braise.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VERBES, coupeLettrine, entreesTitre, romain } from '../src/ui/chronique/texte';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const chronique = read('../src/chronique.css');
const css = read('../src/style.css');
const grille = read('../src/grille.css');

describe('vocabulaire : on ne « joue » pas, on ouvre une chronique', () => {
  it('les deux verbes du jeu', () => {
    expect(VERBES.ouvrir).toBe('Ouvrir la chronique');
    expect(VERBES.reprendre).toBe('Reprendre le récit');
  });

  it('aucun bouton « Jouer » ni « Continuer » dans l’interface', () => {
    for (const f of ['screens.ts', 'modals.ts', 'verdict.ts', 'hud.ts', 'chronique/texte.ts']) {
      const src = read(`../src/ui/${f}`);
      expect(src, f).not.toMatch(/'Jouer'|'Continuer'|'Continuer en mode libre'|'Charger'/);
    }
    // La pause reprend le récit avec le même verbe que le feuillet de titre.
    expect(read('../src/ui/modals.ts')).toContain("ligne({ label: VERBES.reprendre, testid: 'resume', principale: true");
  });
});

describe('feuillet de titre : ses entrées', () => {
  it('premier lancement : ouvrir la chronique, choisir sa terre, comment jouer', () => {
    const e = entreesTitre(null, false);
    expect(e.map((x) => x.testid)).toEqual(['found-now', 'new-game', 'how-to']);
    expect(e.map((x) => x.label)).toEqual(['Ouvrir la chronique', 'Choisir ma terre', 'Comment jouer']);
    expect(e.map((x) => x.action)).toEqual(['ouvrir', 'fonder', 'aide']);
  });

  it('chronique gardée : reprendre le récit (village et jour en note), puis les renvois', () => {
    const e = entreesTitre({ village: 'Clairval', day: 14 }, true);
    expect(e.map((x) => x.testid)).toEqual(['continue', 'new-game', 'load-game', 'how-to']);
    expect(e[0]).toMatchObject({ label: 'Reprendre le récit', note: 'Clairval · jour 14', action: 'reprendre' });
    expect(e.map((x) => x.label).slice(1)).toEqual(['Nouvelle chronique', 'Chroniques gardées', 'Comment jouer']);
  });

  it('une sauvegarde manuelle sans sauvegarde auto : on ouvre, et les chroniques gardées restent accessibles', () => {
    expect(entreesTitre(null, true).map((x) => x.testid)).toEqual(['found-now', 'new-game', 'load-game', 'how-to']);
  });

  it('une seule ligne principale, toujours la première', () => {
    for (const e of [entreesTitre(null, false), entreesTitre(null, true), entreesTitre({ village: 'Aube', day: 3 }, true)]) {
      expect(e.filter((x) => x.principale)).toHaveLength(1);
      expect(e[0]!.principale).toBe(true);
    }
  });
});

describe('lettrines', () => {
  it('l’initiale est détachée, en capitale, accents compris', () => {
    expect(coupeLettrine('Pause')).toEqual({ initiale: 'P', suite: 'ause' });
    expect(coupeLettrine('écran')).toEqual({ initiale: 'É', suite: 'cran' });
    expect(coupeLettrine('L’Aube de Clairval')).toEqual({ initiale: 'L', suite: '’Aube de Clairval' });
  });

  it('pas de lettrine pour un texte qui ne commence pas par une lettre', () => {
    expect(coupeLettrine('« Citation »')).toEqual({ initiale: '', suite: '« Citation »' });
    expect(coupeLettrine('12 hivers')).toEqual({ initiale: '', suite: '12 hivers' });
    expect(coupeLettrine('')).toEqual({ initiale: '', suite: '' });
  });

  it('la lettrine ne coupe pas le nom accessible : titres et lignes portent leur libellé entier', () => {
    expect(read('../src/ui/chronique/lettrine.ts')).toContain("h(tag, { 'aria-label': texte, ...attrs }");
    const ligne = read('../src/ui/chronique/ligne.ts');
    expect(ligne).toContain("'aria-label': o.note ? `${o.label}, ${o.note}` : o.label");
    // Le pied-de-mouche est un ornement : dessiné par la feuille de style, hors du texte et du nom du bouton.
    expect(ligne).toContain("'aria-label': o.label, onclick: o.onclick }, h('span', { class: 'pied', 'aria-hidden': 'true' }), o.label)");
    expect(chronique).toContain(".btn .pied::before { content: '¶'; }");
    // Ce sont de vrais boutons : atteignables au clavier, sans rôle bricolé.
    expect(ligne.match(/h\(\s*'button'/g)).toHaveLength(2);
  });
});

describe('chiffres romains des chapitres', () => {
  it('de I à XII, et au-delà', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(romain)).toEqual(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']);
    expect(romain(1949)).toBe('MCMXLIX');
  });
  it('hors bornes : le nombre tel quel', () => {
    expect(romain(0)).toBe('0');
    expect(romain(2.5)).toBe('2.5');
  });
});

describe('mouvement signature : la braise respire', () => {
  it('seulement en opacité et en échelle (aucun filtre, aucune mise en page animée)', () => {
    const kf = chronique.slice(chronique.indexOf('@keyframes braise {'), chronique.indexOf('/* ---------- Boutons'));
    const props = [...kf.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
    expect(props.length).toBeGreaterThan(0);
    expect(new Set(props)).toEqual(new Set(['opacity', 'transform']));
    expect(chronique).toMatch(/\.lettrine \.lueur \{[^}]*animation: braise [\d.]+s ease-in-out infinite alternate;/);
    expect(css).toMatch(/@keyframes braise-pt \{ from \{ opacity: [\d.]+; \} to \{ opacity: 1; \} \}/);
  });

  it('coupée en mouvement réduit : lueur fixe, marques fixes', () => {
    expect(chronique).toMatch(/prefers-reduced-motion: reduce\) \{[\s\S]*\.lettrine \.lueur \{ animation: none;/);
    expect(grille).toMatch(/prefers-reduced-motion: reduce\) \{[\s\S]*\.chip\.warn::after, \.res\.low::after \{ animation: none; \}/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{[\s\S]*\.dock \.badge, \.toast \{ animation: none; \}/);
  });
});

describe('composants retirés', () => {
  it('plus de bouton doré arrondi, de pastille sombre ni de voile d’affiche plein écran', () => {
    for (const sheet of [chronique, css, grille]) {
      expect(sheet).not.toMatch(/border-radius: 999px/);
      expect(sheet).not.toContain('#f3b257');
      expect(sheet).not.toContain('rgba(14, 9, 5');
    }
    // Les seuls arrondis restants : 2 px (coins de page) et l'anneau du premier geste.
    const radii = [...`${chronique}${css}${grille}`.matchAll(/border-radius: ([^;]+);/g)].map((m) => m[1]);
    expect(new Set(radii)).toEqual(new Set(['2px', '0', '50%']));
  });
});
