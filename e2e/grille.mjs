// Grille de qualité mobile, mesurée dans un vrai navigateur sur deux téléphones (412 × 915 et 360 × 640) :
// accueil à un seul gros bouton sous le pouce, deux touchers avant de jouer, premier geste guidé par
// une main qui ne prend aucun toucher puis s'efface pour de bon, cibles d'au moins 44 px, contrastes
// mesurés pixel par pixel sur une carte toute blanche (le pire paysage : la neige), fin de partie en file.
// Usage : npm run build && npm run e2e:grille
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { demarreServeur } from './serveur.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const server = await demarreServeur(root);
const URL = `${server.base}/?seed=42`;
let checks = 0;
const ok = (cond, msg) => {
  if (!cond) throw new Error(`Échec : ${msg}`);
  checks++;
};
const step = (msg) => console.log(`▸ ${msg}`);
const errors = [];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

const PHONES = [
  ['Pixel 7 (412 × 915)', 412, 915],
  ['Android 360 × 640', 360, 640],
];

function watch(page, label) {
  page.on('pageerror', (e) => errors.push(`pageerror (${label}) : ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console (${label}) : ${m.text()}`));
}

/** Rectangle d'un élément (pixels CSS). */
const box = (page, sel) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
  }, sel);

/** Cibles tactiles visibles de moins de 44 px, ou hors de l'écran. */
const smallTargets = (page, scope) =>
  page.evaluate((scope) => {
    const bad = [];
    for (const el of document.querySelector(scope).querySelectorAll('button, input, [role=button]')) {
      if (!el.getClientRects().length) continue;
      let shown = true;
      for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') shown = false;
      if (!shown) continue;
      const r = el.getBoundingClientRect();
      const name = el.dataset.testid || el.textContent.trim().slice(0, 24);
      if (r.width < 43.99 || r.height < 43.99) bad.push(`${name} : ${r.width.toFixed(1)} × ${r.height.toFixed(1)} px`);
      // Les onglets du tiroir défilent à l'horizontale : seuls les autres doivent tenir dans l'écran.
      if (!el.closest('.tabs') && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) bad.push(`${name} : hors de l'écran`);
    }
    return bad;
  }, scope);

const lum = (c) => {
  const f = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Contraste réel d'un texte, dans le pire des cas : la carte est masquée et remplacée par du blanc,
 * le texte est rendu transparent, puis chaque pixel du fond sous le texte est comparé à la couleur
 * du texte (alpha et opacités composés sur ce pixel). Renvoie le plus faible rapport trouvé.
 */
async function worstContrast(page, sel) {
  const info = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el || !el.getClientRects().length) return null;
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    const [cr, cg, cb, ca = 1] = getComputedStyle(el).color.match(/[\d.]+/g).map(Number);
    let alpha = ca;
    for (let p = el; p; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
    el.classList.add('mesure-texte');
    const x = Math.max(0, Math.floor(r.left));
    const y = Math.max(0, Math.floor(r.top));
    return { color: [cr, cg, cb], alpha, clip: { x, y, width: Math.min(innerWidth, Math.ceil(r.right)) - x, height: Math.min(innerHeight, Math.ceil(r.bottom)) - y } };
  }, sel);
  if (!info || info.clip.width <= 0 || info.clip.height <= 0) throw new Error(`Échec : texte introuvable ou hors de l'écran (${sel})`);
  const png = await page.screenshot({ clip: info.clip });
  await page.evaluate((sel) => document.querySelector(sel)?.classList.remove('mesure-texte'), sel);
  const { data, info: img } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let worst = 21;
  for (let i = 0; i < data.length; i += img.channels) {
    const bg = [data[i], data[i + 1], data[i + 2]];
    const fg = info.color.map((v, k) => v * info.alpha + bg[k] * (1 - info.alpha));
    worst = Math.min(worst, ratio(fg, bg));
  }
  return worst;
}

/** Pire paysage possible derrière l'interface : une carte toute blanche. Le texte mesuré devient transparent. */
const WORST_CASE = `
  canvas#world { visibility: hidden !important; }
  html, body { background: #fff !important; }
  .mesure-texte { color: transparent !important; text-shadow: none !important; }
  .mesure-texte * { visibility: hidden !important; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .banner, .toasts { display: none !important; }`;

async function readable(page, label, selectors, min = 4.5) {
  for (const sel of selectors) {
    const c = await worstContrast(page, sel);
    ok(c >= min, `${label} : contraste de « ${sel} » = ${c.toFixed(2)}:1 (minimum ${min}:1)`);
  }
}

/** La main : visible ? à quelle étape ? où pointe le bout du doigt ? */
const coach = (page) =>
  page.evaluate(() => {
    const layer = document.querySelector('.coach');
    const hand = document.querySelector('[data-testid=main-guide]');
    if (!layer || !hand) return { present: false, shown: false };
    const t = (layer.style.transform.match(/-?[\d.]+/g) ?? []).map(Number);
    const r = hand.getBoundingClientRect();
    return { present: true, shown: !layer.hidden && r.width > 0, step: layer.dataset.step, x: t[0], y: t[1], hand: { l: r.left, t: r.top, r: r.right, b: r.bottom }, pointer: getComputedStyle(hand).pointerEvents };
  });

async function waitCoach(page, stepName) {
  await page.waitForFunction((s) => {
    const l = document.querySelector('.coach');
    return !!l && !l.hidden && l.dataset.step === s;
  }, stepName, { timeout: 5000 });
  return coach(page);
}

const summary = (page) => page.evaluate(() => window.__kevaube.summary());
const filterOf = (page, sel) => page.$eval(sel, (e) => getComputedStyle(e).filter);
const DIM = 'brightness(0.5) saturate(0.6)';

/** Bouton principal de l'accueil : seul de sa couleur, sous le pouce, assez grand. */
async function checkHero(page, label, testid, h) {
  const primaries = await page.$$eval('#title .btn.primary', (els) => els.filter((e) => e.getClientRects().length).map((e) => e.dataset.testid));
  ok(primaries.length === 1 && primaries[0] === testid, `${label} : un seul bouton d'action à l'accueil, « ${testid} » (trouvé : ${primaries.join(', ')})`);
  const b = await box(page, `#title [data-testid=${testid}]`);
  const at = b.cy / h;
  ok(at >= 0.72 && at <= 0.79, `${label} : centre du bouton principal à ${(at * 100).toFixed(1)} % de la hauteur (attendu : 72 à 79 %)`);
  ok(b.w >= 240 && b.h >= 52, `${label} : bouton principal de ${b.w.toFixed(0)} × ${b.h.toFixed(0)} px (minimum 240 × 52)`);
  const others = await page.$$eval('#title .title-more .btn', (els) => els.map((e) => e.classList.contains('quiet') && !e.classList.contains('primary')));
  ok(others.length >= 1 && others.every(Boolean), `${label} : les autres entrées de l'accueil sont des boutons discrets`);
  return b;
}

/** Feuillet de titre : le verbe de la ligne principale, les renvois, leurs noms accessibles, la braise. */
async function checkFeuillet(page, label, testid, verbe, renvois) {
  const hero = await page.$eval(`#title [data-testid=${testid}]`, (e) => ({ tag: e.tagName, type: e.type, name: e.getAttribute('aria-label'), text: e.textContent, initiale: e.querySelector('.lettrine.braise .lettre')?.textContent ?? '', h: e.getBoundingClientRect().height }));
  ok(hero.tag === 'BUTTON' && hero.type === 'button', `${label} : la ligne principale est un vrai bouton`);
  ok(hero.name === verbe || hero.name.startsWith(`${verbe}, `), `${label} : la ligne principale se nomme « ${verbe} » (« ${hero.name} »)`);
  ok(hero.text.startsWith(verbe), `${label} : la lettrine ne coupe pas le libellé (« ${hero.text} »)`);
  ok(hero.initiale === verbe[0], `${label} : lettrine de braise « ${verbe[0]} » (« ${hero.initiale} »)`);
  ok(!/jouer$|^jouer|continuer/i.test(hero.name), `${label} : ni « Jouer » ni « Continuer » sur la ligne principale`);
  const others = await page.$$eval('#title .title-more button', (els) => els.map((e) => ({ name: e.getAttribute('aria-label'), text: e.textContent, h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width, pied: e.querySelector('.pied')?.getAttribute('aria-hidden') })));
  ok(JSON.stringify(others.map((o) => o.name)) === JSON.stringify(renvois), `${label} : renvois du feuillet (${others.map((o) => o.name).join(', ')})`);
  ok(others.every((o) => o.h >= 48 && o.w >= 48 && o.pied === 'true' && o.text === o.name), `${label} : renvois d'au moins 48 px, pied-de-mouche hors du nom (${JSON.stringify(others)})`);
  ok(hero.h >= 48, `${label} : ligne principale de ${hero.h} px de haut`);
  ok((await page.$$eval('#title button .lettrine.braise', (e) => e.length)) === 1, `${label} : une seule lettrine de braise parmi les boutons`);
  ok((await page.$eval('#title h1', (e) => e.getAttribute('aria-label') + '|' + e.textContent)) === 'Kevaube|Kevaube', `${label} : le titre se lit « Kevaube » malgré sa lettrine`);
  // Clavier : la ligne principale prend le focus et le montre.
  await page.focus(`#title [data-testid=${testid}]`);
  ok(await page.$eval(`#title [data-testid=${testid}]`, (e) => e.matches(':focus') && getComputedStyle(e).outlineStyle !== 'none' && parseFloat(getComputedStyle(e).outlineWidth) >= 2), `${label} : focus clavier visible sur la ligne principale`);
  await page.evaluate(() => document.activeElement?.blur());
  // La braise respire ; en mouvement réduit, elle reste allumée sans bouger.
  const lueur = () => page.$$eval('#title .lettrine .lueur', (els) => els.map((e) => ({ anim: getComputedStyle(e).animationName, opacity: Number(getComputedStyle(e).opacity) })));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let l = await lueur();
  ok(l.length === 2 && l.every((x) => x.anim === 'braise'), `${label} : la braise respire sous le « K » et sous la ligne principale (${JSON.stringify(l)})`);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  l = await lueur();
  ok(l.every((x) => x.anim === 'none' && x.opacity > 0.5), `${label} : mouvement réduit, braise fixe et allumée (${JSON.stringify(l)})`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

try {
  for (const [label, w, h] of PHONES) {
    step(`${label} : accueil, deux touchers, premier geste guidé`);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    watch(page, label);
    const t0 = Date.now();
    await page.goto(URL);
    await page.waitForSelector('[data-testid=found-now]');
    let taps = 0;

    // ---- Accueil ----
    await checkHero(page, label, 'found-now', h);
    await checkFeuillet(page, label, 'found-now', 'Ouvrir la chronique', ['Choisir ma terre', 'Comment jouer']);
    let bad = await smallTargets(page, '#title');
    ok(bad.length === 0, `${label}, accueil, cibles :\n  ${bad.join('\n  ')}`);
    ok((await page.$$('#title img.studio, #title .splash')).length === 0, `${label} : aucun logo de studio`);

    // ---- Fondation au choix (« Choisir ma terre », discret) : le bouton pour commencer est à l'écran sans défiler ----
    await page.tap('[data-testid=new-game]');
    await page.waitForFunction(() => document.body.dataset.screen === 'newgame');
    const start = await box(page, '[data-testid=start]');
    ok(start.y >= 0 && start.y + start.h <= h, `${label} : « Allumer le premier feu » visible sans défiler (bas à ${(start.y + start.h).toFixed(0)} px sur ${h})`);
    ok(start.w >= 240 && start.h >= 52, `${label} : bouton de fondation de ${start.w.toFixed(0)} × ${start.h.toFixed(0)} px (minimum 240 × 52)`);
    const sheet = await page.$eval('#newgame .sheet', (e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
    ok(sheet.sh <= sheet.ch + 1, `${label} : la fondation tient à l'écran (${sheet.sh} px pour ${sheet.ch})`);
    ok((await page.$$eval('#newgame .btn.primary', (e) => e.length)) === 1, `${label} : un seul bouton d'action sur la fondation`);
    bad = await smallTargets(page, '#newgame');
    ok(bad.length === 0, `${label}, fondation, cibles :\n  ${bad.join('\n  ')}`);

    await page.tap('[data-testid=found-back]');
    await page.waitForSelector('#title [data-testid=found-now]');

    // ---- Un seul toucher, et la partie commence (le Val d'Aube, difficulté prévue) ----
    const t1 = Date.now();
    await page.tap('[data-testid=found-now]');
    taps++;
    await page.waitForSelector('[data-testid=dock]');
    ok(taps === 1, `${label} : ${taps} toucher entre l'accueil et la partie (1 attendu)`);
    ok((await page.evaluate(() => window.__kevaube.world.s.difficulty)) === 'rude', `${label} : partie lancée en difficulté prévue (Rude)`);
    ok(Date.now() - t1 < 4000, `${label} : partie à l'écran ${Date.now() - t1} ms après le toucher`);

    // ---- Premier geste : la main désigne « Bâtir », le reste s'assombrit ----
    let c = await waitCoach(page, 'outil');
    ok(c.pointer === 'none', `${label} : la main ne prend aucun toucher (pointer-events : ${c.pointer})`);
    ok(c.hand.t >= 0 && c.hand.b <= h + 1 && c.hand.l >= -1 && c.hand.r <= w + 1, `${label} : la main est entière à l'écran (${JSON.stringify(c.hand)})`);
    ok(await page.$eval('[data-testid=tool-build]', (e) => e.classList.contains('coach-lit')), `${label} : « Bâtir » est éclairé`);
    ok((await filterOf(page, '[data-testid=tool-road]')) === DIM, `${label} : les autres outils sont assombris`);
    ok((await page.$eval('[data-testid=hint]', (e) => e.textContent)).includes('Touche « Bâtir »'), `${label} : la consigne dit quoi toucher`);
    ok((await page.$eval('.coach-veil', (e) => getComputedStyle(e).pointerEvents)) === 'none', `${label} : le voile ne prend aucun toucher`);
    bad = await smallTargets(page, '#hud');
    ok(bad.length === 0, `${label}, partie, cibles :\n  ${bad.join('\n  ')}`);
    // Toucher « à travers » la main : le doigt dessiné couvre ce point, et c'est bien « Bâtir » qui le reçoit.
    const tip = { x: c.x, y: c.y + 6 };
    ok(tip.x >= c.hand.l && tip.x <= c.hand.r && tip.y >= c.hand.t && tip.y <= c.hand.b, `${label} : le point touché est sous la main`);
    ok(await page.evaluate((p) => !!document.elementFromPoint(p.x, p.y)?.closest('[data-testid=tool-build]'), tip), `${label} : sous la main, c'est « Bâtir » qui reçoit le toucher`);
    await page.touchscreen.tap(tip.x, tip.y);
    const firstGesture = Date.now() - t0;
    await page.waitForFunction(() => window.__kevaube.app.hud.drawerOpen);
    ok(firstGesture < 10000, `${label} : premier geste de jeu ${(firstGesture / 1000).toFixed(1)} s après l'ouverture (moins de 10 s)`);

    // ---- La cabane dans le tiroir ----
    c = await waitCoach(page, 'fiche');
    ok(await page.$eval('[data-testid=bcard-hut]', (e) => e.classList.contains('coach-lit')), `${label} : la cabane est éclairée`);
    ok((await filterOf(page, '[data-testid=bcard-storehouse]')) === DIM, `${label} : les autres fiches sont assombries`);
    ok(await page.evaluate((p) => !!document.elementFromPoint(p.x, p.y)?.closest('[data-testid=bcard-hut]'), { x: c.x, y: c.y + 6 }), `${label} : sous la main, c'est la cabane qui reçoit le toucher`);
    await page.touchscreen.tap(c.x, c.y + 6);
    await page.waitForFunction(() => window.__kevaube.app.mode.k === 'build');

    // ---- La clairière sur la carte : un toucher vise, un second sur l'aperçu bâtit ----
    c = await waitCoach(page, 'viser');
    ok(await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.tagName === 'CANVAS', c), `${label} : l'endroit désigné sur la carte n'est couvert par aucun bouton`);
    ok(c.y > h * 0.3 && c.y < h * 0.75 && c.x > 40 && c.x < w - 40, `${label} : l'endroit désigné est au milieu de l'écran (${c.x}, ${c.y})`);
    const before = (await summary(page)).buildings;
    await page.touchscreen.tap(c.x, c.y);
    c = await waitCoach(page, 'poser');
    ok((await summary(page)).buildings === before, `${label} : le premier toucher ne fait que viser`);
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForFunction((n) => window.__kevaube.world.s.buildings.length === n + 1, before);
    console.log(`   première cabane posée ${((Date.now() - t0) / 1000).toFixed(1)} s après l'ouverture, en 6 touchers tous utiles`);

    // ---- La main s'efface et ne revient pas ----
    await page.waitForFunction(() => document.querySelector('.coach').hidden && document.querySelector('.coach-veil').hidden);
    ok(!(await coach(page)).shown, `${label} : la main disparaît une fois la cabane posée`);
    ok((await page.$$('.coach-lit, .coach-dim')).length === 0, `${label} : plus rien n'est éclairé ni assombri`);
    ok(JSON.parse(await page.evaluate(() => localStorage.getItem('kevaube.profil'))).premierGeste === true, `${label} : le premier geste est retenu dans le profil`);
    await page.tap('[data-testid=hint] button');
    await page.tap('[data-testid=tool-build]');
    await page.waitForTimeout(300);
    ok(!(await coach(page)).shown, `${label} : la main ne revient pas quand on rouvre « Bâtir »`);

    // ---- Interface en jeu : parchemin et bois encré, plus aucune pastille arrondie ----
    {
      const radius = await page.$$eval('#hud .topbar, #hud .chip, #hud .res, #hud .dock, #hud .dock button, #hud .hint, #hud .chapter', (els) => els.map((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius)));
      ok(radius.length > 15 && radius.every((r) => r <= 2), `${label} : bandeau, registre, réglette et consigne à coins vifs (${Math.max(...radius)} px)`);
      ok((await page.$eval('[data-testid=chapter] h3', (e) => `${e.getAttribute('aria-label')}|${e.textContent}|${e.querySelector('.lettrine .lettre')?.textContent}`)).split('|').every((v, i, a) => (i === 2 ? v === a[0][0] : v === a[0])), `${label} : le titre du chapitre porte sa lettrine sans perdre son nom`);
      ok(/^Chapitre [IVX]+ sur XII$/.test(await page.$eval('[data-testid=chapter] .k', (e) => e.textContent)), `${label} : chapitre numéroté en chiffres romains`);
    }

    // ---- Contrastes en partie, sur une carte blanche (tiroir ouvert) ----
    // La boucle d'images est arrêtée le temps de la mesure (comme onglet caché) : l'interface ne se redessine pas sous la capture.
    const freeze = (on) => page.evaluate((on) => window.__kevaube.app.onVisibility(on), on);
    const style = await page.addStyleTag({ content: WORST_CASE });
    await freeze(true);
    await readable(page, `${label}, partie`, [
      '[data-testid=chip-date]',
      '[data-testid=res-wood]',
      '[data-testid=res-food] small',
      '[data-testid=tool-road]',
      '[data-testid=chapter] .k',
      '[data-testid=chapter] h3',
      '[data-testid=tab-habitat]',
      '[data-testid=tab-vivres]',
      '[data-testid=bcard-hut] b',
      '[data-testid=bcard-hut] small:last-child',
      '[data-testid=bcard-stonehouse] b',
      '[data-testid=bcard-stonehouse] small:last-child',
    ]);
    await page.tap('[data-testid=tool-road]');
    await readable(page, `${label}, consigne`, ['[data-testid=hint] span', '[data-testid=hint] button']);
    await page.tap('[data-testid=hint] button');
    await freeze(false);
    await style.evaluate((e) => e.remove());

    // ---- Retour à l'accueil : « Continuer » devient le seul gros bouton, la main ne revient plus ----
    await page.evaluate(() => window.__kevaube.app.saveTo('auto'));
    await page.reload();
    await page.waitForSelector('[data-testid=continue]');
    await checkHero(page, `${label}, partie gardée`, 'continue', h);
    await checkFeuillet(page, `${label}, partie gardée`, 'continue', 'Reprendre le récit', ['Nouvelle chronique', 'Chroniques gardées', 'Comment jouer']);
    ok(/^Reprendre le récit, .+ · jour \d+$/.test(await page.$eval('[data-testid=continue]', (e) => e.getAttribute('aria-label'))), `${label} : la ligne principale dit quel village et quel jour`);
    bad = await smallTargets(page, '#title');
    ok(bad.length === 0, `${label}, accueil avec partie gardée, cibles :\n  ${bad.join('\n  ')}`);
    const st2 = await page.addStyleTag({ content: WORST_CASE });
    await readable(page, `${label}, accueil`, ['#title .logo p', '#title [data-testid=continue]', '#title [data-testid=continue] small', '#title [data-testid=new-game]', '#title [data-testid=how-to]']);
    // Les crédits laissent la place aux boutons sur les petits téléphones (700 px de haut et moins).
    if (h > 700) await readable(page, `${label}, crédits`, ['#title .credits']);
    else ok((await box(page, '#title .credits')) === null, `${label} : pas de crédits sous les boutons d'un petit téléphone`);
    // Le logo est un très grand texte (56 px et plus) : le seuil des grands textes (3:1) s'applique.
    await readable(page, `${label}, logo`, ['#title .logo h1', '#title .logo h1 span'], 3);
    await st2.evaluate((e) => e.remove());
    await page.tap('[data-testid=new-game]');
    const st3 = await page.addStyleTag({ content: WORST_CASE });
    await readable(page, `${label}, fondation`, ['#newgame h2', '#newgame .intro', '[data-testid=map-desc]', '[data-testid=map-val] b', '[data-testid=map-lac] b', '[data-testid=diff-rude]', '[data-testid=diff-douce]', '#newgame .diff-desc', '[data-testid=reroll]', '[data-testid=start]', '[data-testid=found-back]']);
    await st3.evaluate((e) => e.remove());
    await page.tap('[data-testid=start]');
    await page.waitForSelector('[data-testid=dock]');
    await page.waitForTimeout(600);
    ok(!(await coach(page)).shown, `${label} : nouvelle partie d'un joueur qui sait bâtir, pas de main`);
    await ctx.close();
  }

  // ---------------- Fin de partie ----------------
  step('échec : court, il dit pourquoi, et se relance en un toucher');
  {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    watch(page, 'fin de partie');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(`${URL}&clock=manual`);
    await page.tap('[data-testid=new-game]');
    await page.tap('[data-testid=start]');
    await page.waitForSelector('[data-testid=dock]');
    // La faim emporte le village : la chronique le raconte, comme le fait la simulation.
    await page.evaluate(() => {
      const w = window.__kevaube.world;
      for (const c of [...w.s.colonists]) {
        w.log(`${c.name} (${Math.floor(c.age)} ans) ${c.sex === 'f' ? 'est morte' : 'est mort'} — la faim.`, 'bad');
        w.removeColonist(c);
      }
      window.__kevaube.turbo(1);
    });
    await page.waitForSelector('[data-testid=defeat]');
    const text = (id) => page.$eval(`[data-testid=${id}]`, (e) => e.textContent);
    ok((await text('surtitre')).includes('Le dernier feu s’éteint'), 'échec : surtitre');
    ok((await text('exploit')).startsWith('La faim a emporté les derniers habitants'), `échec : la cause est dite (« ${await text('exploit')} »)`);
    ok((await text('suite')).includes('hutte de cueillette'), 'échec : un conseil pour la prochaine fois');
    ok((await text('defeat')).length < 420, `échec : écran court (${(await text('defeat')).length} caractères)`);
    const file = () => page.$$eval('.file [style*="--i"]', (els) => els.map((e) => ({ i: Number(e.style.getPropertyValue('--i')), id: e.dataset.testid ?? '', delay: parseFloat(getComputedStyle(e).animationDelay), anim: getComputedStyle(e).animationName })));
    let q = await file();
    ok(q.every((e, k) => e.i === k) && q.at(-1).id === 'suite', `échec : file dans l'ordre, la suite en dernier (${JSON.stringify(q.map((e) => e.id || e.i))})`);
    ok(q.every((e) => Math.abs(e.delay - e.i * 0.3) < 0.001), `échec : une ligne toutes les 300 ms (${q.map((e) => e.delay).join(', ')})`);
    ok((await page.$$eval('#end .btn.primary', (e) => e.length)) === 1, 'échec : un seul bouton d’action');
    const retry = await box(page, '[data-testid=retry]');
    ok(retry.w >= 240 && retry.h >= 52 && retry.y + retry.h <= 915, `échec : bouton de relance de ${retry.w.toFixed(0)} × ${retry.h.toFixed(0)} px, à l'écran`);
    let bad = await smallTargets(page, '#end');
    ok(bad.length === 0, `échec, cibles :\n  ${bad.join('\n  ')}`);
    const style = await page.addStyleTag({ content: WORST_CASE });
    await readable(page, 'échec', ['[data-testid=surtitre]', '#end h2', '[data-testid=exploit]', '#end .tally dt', '#end .tally dd', '[data-testid=suite]', '[data-testid=retry]', '[data-testid=end-title]']);
    await style.evaluate((e) => e.remove());
    // Un toucher, et un nouveau village est fondé (même vallée, même difficulté, même nom).
    const name = await page.evaluate(() => window.__kevaube.world.s.villageName);
    await page.tap('[data-testid=retry]');
    await page.waitForSelector('[data-testid=dock]');
    const s = await summary(page);
    ok(s.pop === 8 && s.buildings === 1 && s.village === name && s.tick < 1200, `relance en un toucher : nouveau village (${JSON.stringify(s)})`);

    step('victoire : la file nomme l’exploit et finit sur ce qui attend le joueur');
    await page.evaluate(() => {
      const w = window.__kevaube.world;
      Object.assign(w.s.stats, { winters: 9, births: 12, maxPop: 41, trades: 4, wolvesRepelled: 2, generations: 2 });
      w.s.tick += 1200 * 48 * 9;
      w.s.victory = true;
      window.__kevaube.turbo(1);
    });
    await page.waitForSelector('[data-testid=victory]');
    const kicker = await text('surtitre');
    ok(kicker.trim().length > 4 && !kicker.includes('Le dernier feu'), `victoire : surtitre « ${kicker} »`);
    ok(/^\d+ hivers traversés, 12 naissances, jusqu’à 41 habitants/.test(await text('exploit')), `victoire : la phrase nomme l'exploit (« ${await text('exploit')} »)`);
    ok((await text('suite')).includes('Implacable'), `victoire : la suite annonce le prochain défi (« ${await text('suite')} »)`);
    q = await file();
    ok(q.length >= 6 && q.every((e, k) => e.i === k) && q.at(-1).id === 'suite', `victoire : au moins six lignes en file, la suite en dernier (${q.length})`);
    ok(Math.abs(q.at(-1).delay - (q.length - 1) * 0.3) < 0.001 && q.every((e) => e.anim === 'file-in'), 'victoire : une ligne toutes les 300 ms');
    // Les boutons ne sont pas dans la file : la célébration ne retient pas la main.
    ok((await page.$eval('[data-testid=free-play]', (e) => getComputedStyle(e).animationName)) === 'none', 'victoire : le bouton est là tout de suite');
    const free = await box(page, '[data-testid=free-play]');
    ok(free.w >= 240 && free.h >= 52, `victoire : bouton de ${free.w.toFixed(0)} × ${free.h.toFixed(0)} px`);
    bad = await smallTargets(page, '#end');
    ok(bad.length === 0, `victoire, cibles :\n  ${bad.join('\n  ')}`);
    // Mouvement réduit : tout est là d'un coup.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    q = await file();
    ok(q.every((e) => e.anim === 'none' && e.delay === 0), 'mouvement réduit : pas de file, délai nul');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const st2 = await page.addStyleTag({ content: WORST_CASE });
    await readable(page, 'victoire', ['[data-testid=surtitre]', '#end h2', '[data-testid=exploit]', '#end .tally dt', '[data-testid=suite]', '[data-testid=free-play]', '[data-testid=end-title]']);
    await st2.evaluate((e) => e.remove());
    await page.tap('[data-testid=free-play]');
    await page.waitForSelector('[data-testid=dock]');
    ok(await page.evaluate(() => window.__kevaube.app.inGame()), 'victoire : le mode libre reprend en un toucher');
    await ctx.close();
  }

  ok(errors.length === 0, `erreurs dans la page :\n${errors.join('\n')}`);
  console.log(`✔ Grille mobile : ${checks} vérifications réussies.`);
} catch (e) {
  console.error(e);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.stop();
}
