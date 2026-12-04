// Couleurs de la chronique gravée : contraste des textes (4,5:1), braise seule couleur vive, daltonisme (ΔE ≥ 10), jamais la couleur seule.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Deficiency, type Rgb, contrast, deltaE, hex, simulate } from './support/vision';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
/** Matière, lettrage et boutons de la chronique : c'est là que vivent les jetons de couleur. */
const chronique = read('../src/chronique.css');
const css = read('../src/style.css');
const grille = read('../src/grille.css');
const token = (name: string): Rgb => {
  const m = chronique.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`jeton introuvable : ${name}`);
  return hex(m[1]!);
};
/** Corps d'une règle CSS (`sélecteur { … }`). */
const rule = (sheet: string, selector: string): string => {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`règle introuvable : ${selector}`);
  return sheet.slice(at, sheet.indexOf('}', at));
};
/** Couleur d'une règle CSS (`sélecteur { … color: #xxxxxx … }`), jetons résolus. */
const ruleColor = (sheet: string, selector: string, prop = 'color'): Rgb => {
  const m = new RegExp(`(?:^|[;{\\s])${prop}:\\s*(#[0-9a-fA-F]{6}|var\\(--([a-z0-9-]+)\\))`).exec(rule(sheet, selector));
  if (!m) throw new Error(`${prop} introuvable dans ${selector}`);
  return m[2] ? token(m[2]) : hex(m[1]!);
};
/** Une couleur translucide posée sur un fond opaque. */
const over = (fg: Rgb, alpha: number, bg: Rgb): Rgb => fg.map((v, i) => Math.round(v * alpha + bg[i]! * (1 - alpha))) as Rgb;
const DEFICIENCIES: Deficiency[] = ['protanopie', 'deutéranopie', 'tritanopie'];
const apart = (a: Rgb, b: Rgb, what: string) => {
  for (const d of DEFICIENCIES) expect(deltaE(simulate(a, d), simulate(b, d)), `${what} en ${d}`).toBeGreaterThanOrEqual(10);
};

describe('palette : lisibilité', () => {
  it('la palette de la planche : encre, braise, parchemin, vert-de-gris', () => {
    expect(token('ink')).toEqual(hex('#23201C'));
    expect(token('ember')).toEqual(hex('#E86A2A'));
    expect(token('parch')).toEqual(hex('#E8DCC0'));
    expect(token('verdigris')).toEqual(hex('#5F6B58'));
  });

  it('parchemin et encre, jamais blanc pur ni noir pur', () => {
    expect(chronique).not.toMatch(/--parch:\s*#fff(fff)?\b/i);
    expect(chronique).not.toMatch(/--ink:\s*#000(000)?\b/i);
    expect(contrast(token('ink'), token('parch-2'))).toBeGreaterThanOrEqual(7);
  });

  it('les textes sur parchemin tiennent 4,5:1 (jusqu’au parchemin le plus sombre)', () => {
    for (const bg of ['parch', 'parch-2'] as const) {
      for (const fg of ['ink', 'ink-soft', 'ember-ink', 'verdigris-ink'] as const) {
        expect(contrast(token(fg), token(bg)), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // La braise et le vert-de-gris purs n'y passent pas : ils ne servent jamais d'encre sur le parchemin.
    expect(contrast(token('ember'), token('parch-2'))).toBeLessThan(4.5);
    expect(contrast(token('verdigris'), token('parch-2'))).toBeLessThan(4.5);
    for (const sel of ['.chapter .k', '.chapter li.done', '.chapter .story', '.tag.good', '.tag.bad', '.bcard.cant small.cost', '.bcard small', '.tabs button', '.banner .k', '.banner .t', '.chip .heure']) {
      expect(contrast(ruleColor(css, sel), token('parch-2')), sel).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(ruleColor(chronique, '.parch .muted'), token('parch-2')), '.parch .muted').toBeGreaterThanOrEqual(4.5);
    expect(contrast(ruleColor(chronique, '.ligne-texte small'), token('parch-2')), 'note d’une ligne').toBeGreaterThanOrEqual(4.5);
    expect(contrast(ruleColor(chronique, '.btn .pied'), token('parch-2')), 'pied-de-mouche').toBeGreaterThanOrEqual(4.5);
    for (const sel of ['.verdict .kicker', '.verdict .tally dt', '.res.full::after', '.reclame', '.logo h1', '.logo p', '.credits']) {
      expect(contrast(ruleColor(grille, sel), token('parch-2')), sel).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('l’interface en jeu est opaque : son texte tient 4,5:1 même sur une carte toute blanche (neige)', () => {
    // Bandeau de tête, registre des réserves, notifications et bandeau de chapitre : encre sur parchemin plein.
    expect(rule(css, '.topbar')).toContain('background: var(--parch); color: var(--ink);');
    expect(rule(css, '.resbar')).toContain('background: var(--parch-2); color: var(--ink);');
    expect(rule(css, '.toast')).toContain('background: var(--parch); color: var(--ink);');
    expect(rule(css, '.banner')).toContain('background: var(--parch); color: var(--ink);');
    for (const sel of ['.chip', '.res', '.chip.warn, .res.low', '.res.full']) expect(ruleColor(css, sel), sel).toEqual(token('ink'));
    // « /160 » : la capacité, écrite en plus discret (opacité 0,8) à côté du stock.
    expect(read('../src/ui/hud.ts')).toContain('<small style="opacity:.8">');
    expect(contrast(over(token('ink'), 0.8, token('parch-2')), token('parch-2')), 'capacité des vivres').toBeGreaterThanOrEqual(4.5);
    // Réglette d'outils et consigne : parchemin sur bois encré plein ; l'outil en main : encre sur parchemin.
    expect(rule(css, '.dock')).toContain('background-color: var(--ink);');
    expect(rule(css, '.hint')).toContain('background-color: var(--ink);');
    expect(contrast(ruleColor(css, '.dock button'), token('ink'))).toBeGreaterThanOrEqual(4.5);
    expect(rule(css, '.dock button.on')).toContain('background: var(--parch); color: var(--ink);');
    expect(contrast(token('verdigris-pale'), token('ink')), 'vert-de-gris sur bois').toBeGreaterThanOrEqual(4.5);
  });

  it('la braise est la seule couleur vive : elle se lit sur le bois encré, et l’encre se lit sur elle', () => {
    expect(contrast(token('ember'), token('ink')), 'lettrine de braise').toBeGreaterThanOrEqual(4.5);
    expect(rule(chronique, '.lettrine.braise')).toContain('color: var(--ember);');
    expect(rule(chronique, '.lettrine')).toContain('background-color: var(--ink);');
    expect(contrast(ruleColor(chronique, '.lettrine'), token('ink')), 'lettrine ordinaire').toBeGreaterThanOrEqual(4.5);
    expect(rule(css, '.speed button.on')).toContain('background: var(--ink); color: var(--ember);');
    // Marques d'alerte et pastilles de la réglette : encre sur braise.
    expect(rule(grille, '.chip.warn::after, .res.low::after')).toContain('background: var(--ember); color: var(--ink);');
    expect(rule(css, '.dock .badge')).toContain('background: var(--ember); color: var(--ink);');
    // Aucune autre teinte vive : hors des jetons, les feuilles de style n'emploient que des gris-bruns translucides.
    for (const sheet of [css, grille]) {
      const hexes = [...sheet.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toLowerCase());
      for (const c of hexes) expect(['#14120f', '#e8dcc0', '#23201c', '#f1e7cf'], `couleur hors palette : ${c}`).toContain(c);
    }
  });

  it('boutons : encre sur parchemin, une seule ligne à lettrine de braise, en grand', () => {
    expect(contrast(ruleColor(chronique, '.btn'), token('parch'))).toBeGreaterThanOrEqual(7);
    expect(rule(chronique, '.btn')).toContain("font-family: var(--font-title);");
    // La ligne principale : au moins 22 px, 60 px de haut.
    const hero = rule(chronique, '.btn.hero');
    expect(Number(/font-size: (\d+)px/.exec(hero)?.[1])).toBeGreaterThanOrEqual(22);
    expect(Number(/min-height: (\d+)px/.exec(hero)?.[1])).toBeGreaterThanOrEqual(60);
    // Toute cible fait au moins 48 px.
    expect(Number(/min-height: (\d+)px/.exec(rule(chronique, '.btn'))?.[1])).toBeGreaterThanOrEqual(48);
    expect(Number(/min-height: (\d+)px/.exec(rule(chronique, '.btn.quiet, .btn.ghost'))?.[1])).toBeGreaterThanOrEqual(48);
  });

  it('écran titre : tête et corps du feuillet sont opaques, le texte y tient 4,5:1 sur n’importe quel paysage', () => {
    expect(rule(grille, '.feuillet-tete, .feuillet-corps')).toContain('background-color: var(--parch);');
    expect(rule(grille, '.vignette-legende')).toContain('background: var(--parch); color: var(--ink);');
    // Le « K » du titre : braise sur son bloc d'encre (grand texte : 3:1 suffirait, il tient 4,5:1).
    expect(read('../src/ui/screens.ts')).toContain("titre('h1', 'Kevaube', {}, true)");
  });

  it('la police de titre est embarquée (woff2 dans le dépôt, licence OFL à côté), jamais chargée en ligne', () => {
    expect(chronique).toContain("font-family: 'IM Fell English SC';");
    expect(chronique).toContain("src: url('./fonts/im-fell-english-sc-latin-400-normal.woff2') format('woff2');");
    expect(chronique).not.toMatch(/https?:\/\//);
    expect(read('../src/fonts/OFL-IM-Fell-English-SC.txt')).toContain('SIL Open Font License, Version 1.1');
    expect(chronique).toMatch(/--font-title: 'IM Fell English SC'/);
  });
});

describe('palette : daltonisme', () => {
  it('deux couleurs qui portent une règle restent distinctes dans chaque simulation (ΔE ≥ 10)', () => {
    apart(token('verdigris'), token('ember'), 'bon / mauvais (notifications, chronique)');
    apart(token('ink'), token('ember'), 'information / mauvais');
    apart(token('verdigris'), token('ink'), 'bon / information');
    apart(token('verdigris-ink'), token('ink'), 'objectif atteint / à faire');
    apart(token('ember-ink'), token('ink'), 'étiquette d’alerte / texte courant');
    apart(token('ember-ink'), token('verdigris-ink'), 'étiquette d’alerte / étiquette favorable');
    apart(token('ember'), token('parch'), 'braise / parchemin');
    // Le récit ne se distingue pas par la couleur mais par son trait double et son italique.
    expect(rule(css, '.toast.story')).toContain('border-left-style: double;');
    expect(rule(css, '.log div.story')).toContain('border-left-style: double;');
  });

  it('besoins des habitants : vert, ambre et rouge restent distincts, et le chiffre est écrit à côté', () => {
    const panels = read('../src/ui/panels.ts');
    const m = /needColor = \(v: number\): string => \(v > 60 \? '(#[0-9a-f]{6})' : v > 30 \? '(#[0-9a-f]{6})' : '(#[0-9a-f]{6})'\)/.exec(panels);
    expect(m).not.toBeNull();
    const [ok, mid, bad] = [hex(m![1]!), hex(m![2]!), hex(m![3]!)];
    apart(ok, mid, 'besoin comblé / moyen');
    apart(mid, bad, 'besoin moyen / critique');
    apart(ok, bad, 'besoin comblé / critique');
  });

  it('aperçu de placement : accepté et refusé se distinguent, et le refus est barré d’une croix', () => {
    const overlay = read('../src/render/overlay.ts');
    expect(overlay).toContain("ov.ghost.ok ? 'rgba(170,255,170,0.95)' : 'rgba(255,120,100,0.95)'");
    apart([170, 255, 170], [255, 120, 100], 'contour de l’aperçu');
    apart([220, 190, 120], [230, 80, 60], 'tracé de chemin');
    expect(overlay).toContain('if (!ov.ghost.ok) cross(');
    expect(overlay).toContain('if (!ov.ghost.ok) g.setLineDash(');
    expect(overlay).toContain('if (!r.ok) cross(');
  });
});

describe('jamais la couleur seule', () => {
  it('alertes de la barre d’état : une marque « ! » ; réserve pleine : « max »', () => {
    expect(grille).toMatch(/\.chip\.warn::after, \.res\.low::after \{\s*content: '!'/);
    // Le texte en alerte reste à l'encre : la braise le souligne, elle ne le colore pas.
    expect(rule(css, '.chip.warn, .res.low')).toContain('text-decoration: underline;');
    expect(grille).toMatch(/\.res\.full::after \{ content: 'max'/);
  });

  it('tiroir de construction : cadenas pour le savoir manquant, « manque » pour les matériaux', () => {
    const drawer = read('../src/ui/drawer.ts');
    expect(drawer).toContain('`🔒 ${TECHS[d.tech].label}`');
    expect(drawer).toContain('`${cost} · manque`');
  });

  it('objectifs, terre choisie et fin de partie portent un symbole', () => {
    expect(read('../src/ui/hud.ts')).toContain("g.done ? '✔' : '◇'");
    expect(read('../src/ui/screens.ts')).toContain('id === mapId ? `✓ ${p.label}` : p.label');
    expect(read('../src/ui/verdict.ts')).toContain("won ? '✦' : '✧'");
  });
});
