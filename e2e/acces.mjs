// Accessibilité dans un vrai navigateur : jeu au clavier (fenêtres de dialogue, focus, Tab piégé,
// construction sans souris), appuis longs qui ne se perdent plus, et au doigt sur sept tailles
// d'écran, du 320 px au téléphone couché : chaque cible fait au moins 44 px, est dans l'écran et
// n'est recouverte par rien.
// Usage : npm run build && npm run e2e:acces
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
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

async function newGame(ctx, { manual = false } = {}) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(manual ? `${URL}&clock=manual` : URL);
  await page.waitForSelector('[data-testid=new-game]');
  await page.click('[data-testid=new-game]');
  await page.click('[data-testid=start]');
  await page.waitForSelector('[data-testid=dock]');
  return page;
}
const active = (page) => page.evaluate(() => document.activeElement?.dataset?.testid ?? document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
const inModal = (page) => page.evaluate(() => !!document.activeElement?.closest('[data-testid=modal]'));
const camPos = (page) => page.evaluate(() => ({ x: window.__kevaube.app.renderer.cam.x, y: window.__kevaube.app.renderer.cam.y }));

/**
 * Centre d'un bouton, lu en une seule évaluation : la fiche est redessinée 4 fois par seconde,
 * un élément tenu d'une évaluation à l'autre peut avoir été remplacé (et mesurer 0 × 0).
 */
const centre = (page, testid) =>
  page.evaluate((t) => {
    const b = document.querySelector(`[data-testid=${t}]`).getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, testid);

/**
 * Amène un bâtiment bâti au milieu de l'écran et renvoie un point de sa surface où le doigt ne
 * touche que la carte (rien de l'interface à moins de 24 px) et où le jeu voit bien ce bâtiment.
 */
const clearSpotOn = (page, type) =>
  page.evaluate((type) => {
    const k = window.__kevaube;
    const b = k.world.s.buildings.find((x) => x.type === type && x.built);
    const cam = k.app.renderer.cam;
    const free = (x, y) => {
      for (const dx of [-24, 0, 24]) for (const dy of [-24, 0, 24]) if (document.elementFromPoint(x + dx, y + dy)?.tagName !== 'CANVAS') return false;
      return true;
    };
    // Plusieurs cadrages (centre, puis décalé) et plusieurs points du bâtiment.
    for (const [fx, fy] of [[0.5, 0.5], [0.65, 0.55], [0.35, 0.55], [0.5, 0.7], [0.65, 0.4]]) {
      cam.x = b.x + 1 - (innerWidth * (fx - 0.5)) / cam.scale;
      cam.y = b.y + 1 - (innerHeight * (fy - 0.5)) / cam.scale;
      for (const [ox, oy] of [[1, 1], [0.5, 0.5], [1.5, 1.5], [0.5, 1.5], [1.5, 0.5]]) {
        const q = cam.toScreen(b.x + ox, b.y + oy);
        if (q.x < 30 || q.y < 30 || q.x > innerWidth - 30 || q.y > innerHeight - 30) continue;
        if (!free(q.x, q.y)) continue;
        if (k.app.renderer.pick(k.world, q.x, q.y).building?.id !== b.id) continue;
        return { ok: true, x: q.x, y: q.y, why: 'trouvé' };
      }
    }
    const q = cam.toScreen(b.x + 1, b.y + 1);
    const at = document.elementFromPoint(q.x, q.y);
    return { ok: false, x: q.x, y: q.y, why: `rien de dégagé ; au centre : ${at?.className || at?.tagName}` };
  }, type);

/** Ouvre la fiche d'un atelier bâti (cabane de bûcheron) en cliquant dessus. */
async function openWorkshop(page) {
  await page.evaluate(() => {
    const k = window.__kevaube;
    k.autoplay(true);
    k.turbo(12);
    k.autoplay(false);
  });
  const p = await page.evaluate(() => {
    const b = window.__kevaube.world.s.buildings.find((x) => x.type === 'woodcutter' && x.built);
    const cam = window.__kevaube.app.renderer.cam;
    cam.x = b.x + 1;
    cam.y = b.y + 1;
    return cam.toScreen(b.x + 1, b.y + 1);
  });
  await page.waitForTimeout(100);
  await page.mouse.click(p.x, p.y);
  await page.waitForSelector('[data-testid=workers-minus]');
}

try {
  // ---------------- Clavier (ordinateur) ----------------
  const desk = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  let page = await newGame(desk);

  step('pause au clavier : fenêtre de dialogue, focus dedans, Tab piégé, focus rendu');
  await page.focus('[data-testid=menu]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-testid=modal-menu]');
  ok(await page.$eval('[data-testid=modal-menu]', (e) => e.getAttribute('role') === 'dialog' && e.getAttribute('aria-modal') === 'true' && !!document.getElementById(e.getAttribute('aria-labelledby'))), 'la pause est une fenêtre de dialogue nommée');
  ok((await active(page)) === 'resume', `focus sur « Reprendre » à l'ouverture (${await active(page)})`);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    ok(await inModal(page), `Tab n°${i + 1} reste dans la pause`);
  }
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Shift+Tab');
    ok(await inModal(page), `Maj+Tab n°${i + 1} reste dans la pause`);
  }
  {
    const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    ok(outline !== 'none', `contour de focus visible (${outline})`);
  }
  await page.keyboard.press('Escape');
  ok(!(await page.$('[data-testid=modal-menu]')), 'Échap ferme la pause');
  ok((await active(page)) === 'menu', `le focus revient sur ☰ (${await active(page)})`);

  step('flèches tenues : la carte ne bouge pas derrière une fenêtre, et s’arrête quand la fenêtre perd le focus');
  await page.evaluate(() => window.__kevaube.app.openModal('people'));
  let c0 = await camPos(page);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowRight');
  let c1 = await camPos(page);
  ok(c0.x === c1.x && c0.y === c1.y, 'flèche dans une fenêtre : la carte ne défile pas');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(250);
  // L'utilisateur part sur une autre fenêtre (Alt+Tab) touche enfoncée : le relâchement n'arrive jamais.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  c0 = await camPos(page);
  await page.waitForTimeout(400);
  c1 = await camPos(page);
  ok(c0.x === c1.x, `après Alt+Tab la carte s'arrête (${c0.x.toFixed(2)} → ${c1.x.toFixed(2)})`);
  await page.keyboard.up('ArrowRight');

  step('chapitre replié et déplié au clavier');
  await page.focus('[data-testid=chapter]');
  const exp0 = await page.$eval('[data-testid=chapter]', (e) => e.getAttribute('aria-expanded'));
  await page.keyboard.press('Enter');
  const exp1 = await page.$eval('[data-testid=chapter]', (e) => e.getAttribute('aria-expanded'));
  ok(exp0 !== exp1 && (exp1 === 'true' || exp1 === 'false'), `Entrée replie ou déplie le chapitre (${exp0} → ${exp1})`);

  step('construction sans souris : B, Tab, Entrée, flèches, Entrée');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('b');
  await page.waitForSelector('[data-testid=drawer].open');
  ok((await active(page)) === 'tab-habitat', `B ouvre le tiroir, focus sur l'onglet (${await active(page)})`);
  for (let i = 0; i < 12 && (await active(page)) !== 'bcard-hut'; i++) await page.keyboard.press('Tab');
  ok((await active(page)) === 'bcard-hut', 'Tab atteint la cabane');
  await page.keyboard.press('Enter');
  ok(await page.evaluate(() => window.__kevaube.app.mode.k === 'build'), 'Entrée prend la cabane en main');
  ok((await page.textContent('[data-testid=hint]')).includes('Entrée'), 'la consigne dit comment viser au clavier');
  const before = await page.evaluate(() => window.__kevaube.world.s.buildings.length);
  const spot = await page.evaluate(() => window.__kevaube.suggestSpot('hut'));
  ok(!!spot, 'un emplacement existe');
  // Flèches : la visée suit le centre de l'écran.
  c0 = await camPos(page);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(120);
  await page.keyboard.up('ArrowLeft');
  c1 = await camPos(page);
  ok(c1.x < c0.x, 'les flèches déplacent la visée');
  await page.evaluate(() => window.__kevaube.suggestSpot('hut'));
  await page.keyboard.press('Enter');
  ok((await page.evaluate(() => window.__kevaube.world.s.buildings.length)) === before + 1, 'Entrée pose la cabane sous l’aperçu');
  const placed = await page.evaluate(() => window.__kevaube.world.s.buildings.at(-1));
  ok(placed.type === 'hut' && placed.x === spot.tx && placed.y === spot.ty, `cabane posée au centre visé (${placed.x},${placed.y} pour ${spot.tx},${spot.ty})`);
  await page.keyboard.press('Escape');
  ok(await page.evaluate(() => window.__kevaube.app.mode.k === 'none'), 'Échap repose l’outil');
  await page.close();

  step('fenêtres vivantes et fiche : le focus survit aux rafraîchissements, Entrée répétée compte à chaque fois');
  page = await newGame(desk);
  await page.evaluate(() => window.__kevaube.app.openModal('people'));
  await page.focus('[data-testid=builders-plus]');
  const b0 = await page.evaluate(() => window.__kevaube.world.s.reserveBuilders ?? null);
  await page.waitForTimeout(700);
  ok((await active(page)) === 'builders-plus', `« + » des bâtisseurs garde le focus pendant que le temps passe (${await active(page)})`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  ok((await active(page)) === 'builders-plus', 'toujours sur « + » après Entrée');
  await page.keyboard.press('Escape');
  ok(b0 === null || (await page.evaluate(() => window.__kevaube.world.s.reserveBuilders)) !== b0, 'Entrée a changé le nombre de bâtisseurs');
  await openWorkshop(page);
  await page.focus('[data-testid=workers-minus]');
  await page.waitForTimeout(700);
  ok((await active(page)) === 'workers-minus', `« − » de la fiche garde le focus (${await active(page)})`);
  const want = () => page.$eval('[data-testid=workers-want]', (e) => e.textContent);
  const w0 = await want();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  ok((await want()) !== w0, `Entrée sur « − » de la fiche (${w0} → ${await want()})`);

  step('appui long à la souris (300 ms) sur la fiche : jamais perdu');
  let pris = 0;
  for (let i = 0; i < 6; i++) {
    const avant = await want();
    const btn = avant.trim().endsWith('/ 0') ? 'workers-plus' : 'workers-minus';
    const r = await centre(page, btn);
    await page.mouse.move(r.x, r.y);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(60);
    if ((await want()) !== avant) pris++;
  }
  ok(pris === 6, `appuis de 300 ms pris en compte : ${pris}/6`);
  ok(await page.$('[data-testid=panel].open'), 'la fiche reste ouverte');

  step('bandeau de chapitre et notifications ne prennent pas les clics destinés à la carte');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__kevaube.app.hud.banner('Chapitre 2', 'Avant les neiges'));
  const hit = await page.evaluate(() => {
    const b = document.querySelector('.banner').getBoundingClientRect();
    return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.tagName;
  });
  ok(hit === 'CANVAS', `sous le bandeau, c'est la carte qui reçoit le clic (${hit})`);
  await page.evaluate(() => window.__kevaube.app.hud.toast('Une notification de test assez longue pour couvrir la carte.', 'info'));
  const hit2 = await page.evaluate(() => {
    const t = document.querySelector('.toast').getBoundingClientRect();
    return document.elementFromPoint(t.x + t.width / 2, t.y + t.height / 2)?.tagName;
  });
  ok(hit2 === 'CANVAS', `sous une notification, c'est la carte (${hit2})`);
  await desk.close();

  // ---------------- Au doigt, sept tailles d'écran ----------------
  const SIZES = [
    ['iPhone SE 1 (320×568)', 320, 568],
    ['Android 360×640', 360, 640],
    ['iPhone SE (375×667)', 375, 667],
    ['Pixel 7 (412×915)', 412, 915],
    ['iPhone SE couché (667×375)', 667, 375],
    ['Pixel 7 couché (915×412)', 915, 412],
    ['tablette (768×1024)', 768, 1024],
  ];
  /** Cibles visibles trop petites, hors de l'écran ou recouvertes (dans `scope`, défaut : tout le document). */
  const audit = (page, scope) =>
    page.evaluate((scope) => {
      const bad = [];
      const root = scope ? document.querySelector(scope) : document;
      const vw = innerWidth;
      const vh = innerHeight;
      for (const input of root.querySelectorAll('button, input, [role=button]')) {
        // Case à cocher dans son libellé : c'est tout le libellé qu'on touche.
        const el = input.type === 'checkbox' && input.closest('label') ? input.closest('label') : input;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || !el.getClientRects().length) continue;
        let shown = true;
        for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') shown = false;
        if (!shown) continue;
        const name = el.dataset.testid || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24) || input.type;
        // Cible dans un conteneur qui défile : on la fait venir à l'écran comme le ferait le doigt.
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const q = el.getBoundingClientRect();
        if (q.width < 44 - 0.01 || q.height < 44 - 0.01) bad.push(`${name} : ${q.width.toFixed(1)}×${q.height.toFixed(1)} px`);
        if (q.left < -1 || q.top < -1 || q.right > vw + 1 || q.bottom > vh + 1) {
          bad.push(`${name} : hors de l'écran`);
          continue;
        }
        const top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        if (top && top !== el && !el.contains(top) && top !== input) bad.push(`${name} : recouvert par ${top.className || top.tagName}`);
      }
      return bad;
    }, scope);

  for (const [label, w, h] of SIZES) {
    step(`au doigt, ${label}`);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`pageerror (${label}): ${e.message}`));
    await p.goto(`${URL}&clock=manual`);
    await p.waitForSelector('[data-testid=new-game]');
    let bad = await audit(p, '#title');
    ok(bad.length === 0, `${label}, titre :\n  ${bad.join('\n  ')}`);
    await p.tap('[data-testid=new-game]');
    bad = await audit(p, '#newgame');
    ok(bad.length === 0, `${label}, fondation :\n  ${bad.join('\n  ')}`);
    await p.tap('[data-testid=start]');
    await p.waitForSelector('[data-testid=dock]');
    await p.evaluate(() => {
      window.__kevaube.autoplay(true);
      window.__kevaube.turbo(12);
      window.__kevaube.autoplay(false);
    });
    await p.waitForTimeout(300);
    // Le bandeau du chapitre et les notifications ne comptent pas : ils laissent passer les touchers.
    bad = await audit(p, '#hud');
    ok(bad.length === 0, `${label}, partie :\n  ${bad.join('\n  ')}`);
    if (h < 500) ok(await p.$eval('[data-testid=chapter]', (e) => e.classList.contains('min')), `${label} : le chapitre est replié sur téléphone couché`);
    await p.tap('[data-testid=tool-build]');
    bad = await audit(p, '[data-testid=drawer]');
    ok(bad.length === 0, `${label}, tiroir :\n  ${bad.join('\n  ')}`);
    await p.tap('[data-testid=tool-build]');
    // Fiche d'un atelier : ne cache ni les vitesses ni le menu.
    // On touche l'atelier à un endroit dégagé : la carte (et rien d'autre) sur 24 px autour du doigt.
    // Sinon le navigateur attribue le toucher au bouton voisin (« touch adjustment »), comme un vrai téléphone.
    const pt = await clearSpotOn(p, 'woodcutter');
    ok(pt.ok, `${label} : un endroit dégagé sur l'atelier (${pt.why})`);
    await p.touchscreen.tap(pt.x, pt.y);
    const opened = await p.waitForSelector('[data-testid=panel].open', { timeout: 5000 }).then(() => true, () => false);
    if (!opened) console.log('   diagnostic :', await p.evaluate((q) => ({ selection: window.__kevaube.app.selection, mode: window.__kevaube.app.mode.k, at: document.elementFromPoint(q.x, q.y)?.className, q }), pt));
    ok(opened, `${label} : toucher l'atelier ouvre sa fiche`);
    bad = await audit(p, '#hud');
    ok(bad.length === 0, `${label}, fiche ouverte :\n  ${bad.join('\n  ')}`);
    // La fiche se redessine 4 fois par seconde : on la ferme comme un doigt, à l'endroit du bouton.
    {
      const c = await centre(p, 'panel-close');
      await p.touchscreen.tap(c.x, c.y);
      await p.waitForSelector('[data-testid=panel].open', { state: 'detached' });
    }
    for (const m of ['menu', 'save', 'options', 'help', 'research', 'people', 'caravan', 'chronicle']) {
      await p.evaluate((m) => window.__kevaube.app.openModal(m), m);
      bad = await audit(p, '[data-testid=modal]');
      ok(bad.length === 0, `${label}, fenêtre ${m} :\n  ${bad.join('\n  ')}`);
      await p.evaluate(() => window.__kevaube.app.closeModal());
    }
    await ctx.close();
  }

  step('appui long au doigt (300 ms) sur « + » de la fiche, horloge réelle');
  {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await newGame(ctx);
    await openWorkshop(p);
    const cdp = await ctx.newCDPSession(p);
    const wantP = () => p.$eval('[data-testid=workers-want]', (e) => e.textContent);
    let n = 0;
    for (let i = 0; i < 6; i++) {
      const avant = await wantP();
      const btn = avant.trim().endsWith('/ 0') ? 'workers-plus' : 'workers-minus';
      const r = await centre(p, btn);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
      await p.waitForTimeout(300);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await p.waitForTimeout(80);
      if ((await wantP()) !== avant) n++;
    }
    ok(n === 6, `touchers de 300 ms pris en compte : ${n}/6`);
    await ctx.close();
  }

  ok(errors.length === 0, `erreurs dans la page :\n${errors.join('\n')}`);
  console.log(`✔ Accessibilité : ${checks} vérifications réussies.`);
} catch (e) {
  console.error(e);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.stop();
}
