// Couleurs : contraste des textes (4,5:1 en composant l'alpha), daltonisme (ΔE ≥ 10), jamais la couleur seule.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Deficiency, type Rgb, contrast, deltaE, hex, simulate } from './support/vision';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../src/style.css');
const grille = read('../src/grille.css');
const token = (name: string): Rgb => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`jeton introuvable : ${name}`);
  return hex(m[1]!);
};
/** Couleur d'une règle CSS (`sélecteur { … color: #xxxxxx … }`), jetons résolus. */
const ruleColor = (sheet: string, selector: string, prop = 'color'): Rgb => {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`règle introuvable : ${selector}`);
  const body = sheet.slice(at, sheet.indexOf('}', at));
  const m = new RegExp(`(?:^|[;{\\s])${prop}:\\s*(#[0-9a-fA-F]{6}|var\\(--([a-z0-9-]+)\\))`).exec(body);
  if (!m) throw new Error(`${prop} introuvable dans ${selector}`);
  return m[2] ? token(m[2]) : hex(m[1]!);
};
/** Une couleur translucide posée sur un fond opaque. */
const over = (fg: Rgb, alpha: number, bg: Rgb): Rgb => fg.map((v, i) => Math.round(v * alpha + bg[i]! * (1 - alpha))) as Rgb;
const WHITE: Rgb = [255, 255, 255];
const DEFICIENCIES: Deficiency[] = ['protanopie', 'deutéranopie', 'tritanopie'];
const apart = (a: Rgb, b: Rgb, what: string) => {
  for (const d of DEFICIENCIES) expect(deltaE(simulate(a, d), simulate(b, d)), `${what} en ${d}`).toBeGreaterThanOrEqual(10);
};

describe('palette : lisibilité', () => {
  it('fond crème et texte brun, jamais blanc pur ni noir pur', () => {
    expect(css).not.toMatch(/--parch:\s*#fff(fff)?\b/i);
    expect(css).not.toMatch(/--ink:\s*#000(000)?\b/i);
    expect(contrast(token('ink'), token('parch-2'))).toBeGreaterThanOrEqual(7);
  });

  it('les textes sur parchemin tiennent 4,5:1 (jusqu’au parchemin le plus sombre)', () => {
    for (const bg of ['parch', 'parch-2'] as const) {
      for (const fg of ['ink', 'ink-soft', 'wood', 'ember-ink', 'moss-ink', 'blood-ink'] as const) {
        expect(contrast(token(fg), token(bg)), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Les couleurs vives, elles, n'y passent pas : elles ne servent jamais d'encre sur le parchemin.
    expect(contrast(token('ember'), token('parch-2'))).toBeLessThan(4.5);
    for (const sel of ['.chapter .k', '.chapter li.done', '.tag.good', '.tag.bad', '.bcard.cant small.cost', '.parch .muted']) {
      expect(contrast(ruleColor(css, sel), token('parch-2')), sel).toBeGreaterThanOrEqual(4.5);
    }
    for (const sel of ['.verdict .kicker', '.verdict .tally dt']) expect(contrast(ruleColor(grille, sel), token('parch-2')), sel).toBeGreaterThanOrEqual(4.5);
  });

  it('les textes clairs de l’interface tiennent 4,5:1 même sur une carte toute blanche (neige)', () => {
    const chip = over([40, 26, 16], 0.92, WHITE); // bas du dégradé des pastilles
    const res = over([30, 20, 12], 0.78, WHITE); // jauges de ressources
    const toast = over([30, 20, 12], 0.88, WHITE);
    const banner = over([24, 15, 8], 0.8, WHITE);
    expect(css).toContain('.res { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px 3px 6px; border-radius: 999px; background: rgba(30, 20, 12, 0.78);');
    expect(css).toContain('background: rgba(24, 15, 8, 0.8);');
    expect(contrast(token('parch'), chip)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ruleColor(css, '.chip.warn'), chip), 'pastille en alerte').toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('parch'), res)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ruleColor(css, '.res.low'), res), 'ressource basse').toBeGreaterThanOrEqual(4.5);
    expect(contrast(ruleColor(css, '.res.full'), res), 'réserve pleine').toBeGreaterThanOrEqual(4.5);
    // « /160 » : la capacité, écrite en plus discret (opacité 0,8) à côté du stock.
    expect(read('../src/ui/hud.ts')).toContain('<small style="opacity:.8">');
    expect(contrast(over(token('parch'), 0.8, res), res), 'capacité des vivres').toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('parch'), toast)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('gold'), banner), 'surtitre du bandeau de chapitre').toBeGreaterThanOrEqual(4.5);
  });

  it('boutons : une seule couleur d’action (ambre), texte sombre lisible dessus', () => {
    const dark = hex('#2b1606');
    expect(css).toContain('.btn.primary { background: linear-gradient(180deg, #f3b257, #d9772f); color: #2b1606;');
    for (const bg of ['#f3b257', '#d9772f']) expect(contrast(dark, hex(bg)), bg).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, token('amber')), 'vitesse choisie').toBeGreaterThanOrEqual(4.5);
    for (const bg of ['#7a5233', '#4d3320']) expect(contrast(token('parch'), hex(bg)), `bouton secondaire ${bg}`).toBeGreaterThanOrEqual(4.5);
    // Le gros bouton : gras, au moins 20 px.
    expect(grille).toMatch(/\.btn\.hero \{[^}]*font-size: 20px; font-weight: 800;/);
  });

  it('écran titre : sous le logo et sous les boutons, le voile sombre garde 4,5:1 sur n’importe quel paysage', () => {
    const stops = [...grille.slice(grille.indexOf('#title {'), grille.indexOf('#title .logo')).matchAll(/rgba\(14, 9, 5, ([\d.]+)\) (\d+)%/g)].map((m) => ({ a: Number(m[1]), at: Number(m[2]) }));
    expect(stops.length).toBeGreaterThanOrEqual(6);
    const alphaAt = (pct: number): number => {
      const i = stops.findIndex((s) => s.at >= pct);
      const [lo, hi] = [stops[Math.max(0, i - 1)]!, stops[i]!];
      return hi.at === lo.at ? hi.a : lo.a + ((hi.a - lo.a) * (pct - lo.at)) / (hi.at - lo.at);
    };
    // Logo : de 9 % à 30 % de la hauteur ; boutons et crédits : de 66 % au bas de l'écran.
    for (const pct of [0, 9, 20, 30, 66, 72, 79, 90, 100]) {
      const veil = over([14, 9, 5], alphaAt(pct), WHITE);
      expect(contrast(token('parch'), veil), `texte à ${pct} %`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hex('#f7dcae'), veil), `sous-titre à ${pct} %`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ruleColor(grille, '#title .credits'), veil), `crédits à ${pct} %`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('palette : daltonisme', () => {
  it('deux couleurs qui portent une règle restent distinctes dans chaque simulation (ΔE ≥ 10)', () => {
    apart(token('moss'), token('blood'), 'bon / mauvais (notifications, chronique)');
    apart(token('amber'), token('blood'), 'information / mauvais');
    apart(token('moss'), token('amber'), 'bon / information');
    apart(token('gold'), token('moss'), 'récit / bon');
    apart(token('gold'), token('blood'), 'récit / mauvais');
    apart(ruleColor(css, '.res.low'), ruleColor(css, '.res.full'), 'ressource basse / réserve pleine');
    apart(token('parch'), ruleColor(css, '.res.low'), 'ressource normale / basse');
    apart(token('parch'), ruleColor(css, '.res.full'), 'ressource normale / pleine');
    apart(token('parch'), ruleColor(css, '.chip.warn'), 'pastille normale / en alerte');
    apart(token('moss-ink'), token('ink'), 'objectif atteint / à faire');
    apart(token('blood-ink'), token('ink-soft'), 'coût manquant / coût payable');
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
  it('alertes de la barre d’état : une pastille « ! » ; réserve pleine : « max »', () => {
    expect(grille).toMatch(/\.chip\.warn::after, \.res\.low::after \{\s*content: '!'/);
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
