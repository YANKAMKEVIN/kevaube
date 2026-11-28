// Parcours complet automatisé : écran titre → fondation → construction à la main →
// fenêtres → sauvegarde → partie entière jouée par le bot jusqu'à la victoire →
// rechargement de la sauvegarde → mode libre → parcours tactile sur téléphone.
// Déterministe : graine fixe et horloge simulée (?clock=manual) ; la partie n'avance que
// par `turbo`, jamais au rythme des images réelles. Deux lancements donnent la même victoire,
// au même jour, avec la même empreinte de monde (E2E_EXPECT_DAY la vérifie si fournie).
// Usage : npm run build && npm run e2e   (captures dans e2e/out/)
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'e2e', 'out');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const PORT = Number(process.env.E2E_PORT ?? 4321);
const URL = `http://127.0.0.1:${PORT}/?seed=${process.env.E2E_SEED ?? 42}&clock=manual`;
const MAX_DAYS = Number(process.env.E2E_MAX_DAYS ?? 1400);
const SEED_NAME = 'Clairval';

const step = (msg) => console.log(`▸ ${msg}`);
function assert(cond, msg) {
  if (!cond) throw new Error(`Échec : ${msg}`);
}

const server = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
{
  const until = Date.now() + 30000;
  for (;;) {
    try {
      if ((await fetch(URL)).ok) break;
    } catch {
      /* pas encore prêt */
    }
    if (Date.now() > until) throw new Error('le serveur de prévisualisation ne répond pas');
    await new Promise((r) => setTimeout(r, 250));
  }
}

const launchOpts = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const browser = await chromium.launch(launchOpts);
const errors = [];
const t0 = Date.now();

async function shot(page, name) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(out, `${name}.png`) });
}

function watch(page) {
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
}

const summary = (page) => page.evaluate(() => window.__kevaube.summary());

try {
  // ---------------- Ordinateur ----------------
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watch(page);
  step('écran titre');
  await page.goto(URL);
  await page.waitForSelector('[data-testid=new-game]');
  {
    const firstFrame = await page.evaluate(() => window.performance.getEntriesByName('kevaube:first-frame')[0]?.startTime ?? -1);
    assert(firstFrame > 0, 'aucune image dessinée');
    console.log(`   première image de l’écran titre à ${firstFrame.toFixed(0)} ms`);
  }
  // Le village de démo joue ses jours d'avance par tranches, sans bloquer l'affichage.
  await page.waitForFunction(() => window.__kevaube.app.demoReady, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  await shot(page, '01-titre');

  step('fondation du village');
  await page.click('[data-testid=new-game]');
  await page.click('[data-testid=map-lac]');
  await page.click('[data-testid=map-val]');
  await page.click('[data-testid=diff-rude]');
  await page.fill('[data-testid=village-name]', SEED_NAME);
  await shot(page, '02-fondation');
  await page.click('[data-testid=start]');
  await page.waitForSelector('[data-testid=dock]');
  let s = await summary(page);
  assert(s.pop === 8 && s.buildings === 1 && s.village === SEED_NAME, 'nouvelle partie incorrecte');
  await page.waitForTimeout(1500);
  await shot(page, '03-premier-feu');

  step('construction à la main : cabane puis bûcheron');
  for (const [tab, type] of [['habitat', 'hut'], ['ressources', 'woodcutter'], ['vivres', 'gatherer']]) {
    await page.click('[data-testid=tool-build]');
    await page.click(`[data-testid=tab-${tab}]`);
    if (type === 'hut') await shot(page, '04-tiroir-construction');
    await page.click(`[data-testid=bcard-${type}]`);
    const spot = await page.evaluate((t) => window.__kevaube.suggestSpot(t), type);
    assert(spot, `aucun emplacement pour ${type}`);
    await page.mouse.move(spot.x, spot.y);
    await page.waitForTimeout(150);
    if (type === 'hut') await shot(page, '05-apercu-placement');
    const before = (await summary(page)).buildings;
    await page.mouse.click(spot.x, spot.y);
    await page.waitForTimeout(100);
    assert((await summary(page)).buildings === before + 1, `${type} non posé`);
    await page.keyboard.press('Escape');
  }

  step('tracé d’un chemin à la souris (glisser)');
  {
    const roadsBefore = await page.evaluate(() => window.__kevaube.world.s.road.reduce((a, r) => a + (r ? 1 : 0), 0));
    const pts = await page.evaluate(() => {
      const w = window.__kevaube.world;
      const camp = w.s.buildings.find((b) => b.type === 'camp');
      const cam = window.__kevaube.app.renderer.cam;
      cam.x = camp.x + 1;
      cam.y = camp.y + 4;
      return [cam.toScreen(camp.x - 2 + 0.5, camp.y + 3 + 0.5), cam.toScreen(camp.x + 5 + 0.5, camp.y + 3 + 0.5)];
    });
    await page.keyboard.press('r');
    await page.mouse.move(pts[0].x, pts[0].y);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(pts[0].x + ((pts[1].x - pts[0].x) * k) / 8, pts[0].y, { steps: 2 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    const roadsAfter = await page.evaluate(() => window.__kevaube.world.s.road.reduce((a, r) => a + (r ? 1 : 0), 0));
    assert(roadsAfter > roadsBefore, `aucun chemin tracé (${roadsBefore} → ${roadsAfter})`);
  }

  step('vitesse et fiche de chantier');
  await page.click('[data-testid=speed-4]');
  await page.waitForTimeout(400);
  const hut = await page.evaluate(() => {
    const w = window.__kevaube.world;
    const b = w.s.buildings.find((x) => x.type === 'hut');
    const cam = window.__kevaube.app.renderer.cam;
    cam.x = b.x + 1;
    cam.y = b.y + 1;
    return cam.toScreen(b.x + 1, b.y + 1);
  });
  await page.mouse.click(hut.x, hut.y);
  await page.waitForSelector('[data-testid=panel].open');
  await page.click('[data-testid=prioritize]');
  await shot(page, '06-fiche-chantier');
  await page.click('[data-testid=panel-close]');

  step('fenêtres : savoir, habitants, chronique');
  for (const id of ['research', 'people', 'chronicle', 'caravan']) {
    await page.click(`[data-testid=tool-${id}]`);
    await page.waitForSelector(`[data-testid=modal-${id}]`);
    if (id === 'people') await shot(page, '07-habitants');
    await page.click('[data-testid=modal-close]');
  }

  step('les premiers jours passent (simulation réelle, bot éteint)');
  await page.evaluate(() => window.__kevaube.turbo(6));
  s = await summary(page);
  assert(s.pop >= 8, 'des colons sont morts dès le début');
  const built = await page.evaluate(() => window.__kevaube.world.s.buildings.filter((b) => b.built).length);
  assert(built >= 2, 'les colons n’ont rien bâti en six jours');
  await shot(page, '08-premiers-jours');

  step('sauvegarde manuelle dans l’emplacement 1');
  await page.click('[data-testid=menu]');
  await page.click('[data-testid=open-save]');
  await page.click('[data-testid=save-1]');
  const meta = await page.evaluate(() => localStorage.getItem('kevaube.save.1.meta'));
  assert(meta && JSON.parse(meta).village === SEED_NAME, 'sauvegarde absente');
  await page.click('[data-testid=modal-close]');

  step(`partie complète jouée par le bot (au plus ${MAX_DAYS} jours)`);
  await page.evaluate(() => window.__kevaube.autoplay(true));
  const milestones = { winter: false, mid: false, wonder: false };
  let day = 6;
  while (day < MAX_DAYS) {
    await page.evaluate(() => window.__kevaube.turbo(15));
    day += 15;
    s = await summary(page);
    assert(s.pop > 0, `le village s’est éteint au jour ${day}`);
    if (await page.$('[data-testid=victory]')) break;
    const season = Math.floor((s.tick / 1200) % 48 / 12);
    if (!milestones.winter && season === 3) {
      milestones.winter = true;
      await page.click('[data-testid=speed-1]');
      await shot(page, '09-premier-hiver');
    }
    if (!milestones.mid && s.chapter >= 6) {
      milestones.mid = true;
      await page.evaluate(() => {
        const cam = window.__kevaube.app.renderer.cam;
        cam.zoom = 0.8;
      });
      await shot(page, '10-village-prospere');
    }
    if (!milestones.wonder && s.chapter >= 11) {
      milestones.wonder = true;
      await page.evaluate(() => {
        const w = window.__kevaube.world;
        const b = w.s.buildings.find((x) => x.type === 'lighthouse');
        if (b) {
          const cam = window.__kevaube.app.renderer.cam;
          cam.x = b.x + 1.5;
          cam.y = b.y;
          cam.zoom = 1.6;
        }
      });
      await shot(page, '11-grand-phare');
    }
    if (day % 150 < 15) console.log(`   jour ${day} · chapitre ${s.chapter + 1} · ${s.pop} habitants`);
  }
  if (!(await page.$('[data-testid=victory]'))) console.log('   objectifs en cours :', JSON.stringify(await page.evaluate(() => window.__kevaube.goals())));
  await page.waitForSelector('[data-testid=victory]', { timeout: 5000 });
  s = await summary(page);
  assert(s.victory, 'pas de victoire');
  const victoryDay = Math.floor(s.tick / 1200);
  const print = await page.evaluate(() => window.__kevaube.fingerprint());
  console.log(`   victoire au jour ${victoryDay} avec ${s.pop} habitants (empreinte ${print})`);
  if (process.env.E2E_EXPECT_DAY) assert(victoryDay === Number(process.env.E2E_EXPECT_DAY), `victoire au jour ${victoryDay}, attendu ${process.env.E2E_EXPECT_DAY} : le parcours n’est plus déterministe`);
  await shot(page, '12-victoire');

  step('mode libre puis rechargement de la page (sauvegarde auto)');
  await page.click('[data-testid=free-play]');
  await page.waitForSelector('[data-testid=dock]');
  await page.evaluate(() => window.__kevaube.autoplay(false));
  const tickBefore = (await summary(page)).tick;
  await page.evaluate(() => window.__kevaube.app.saveTo('auto'));
  await page.reload();
  await page.waitForSelector('[data-testid=continue]');
  await page.click('[data-testid=continue]');
  await page.waitForSelector('[data-testid=dock]');
  s = await summary(page);
  assert(s.village === SEED_NAME && s.victory && Math.abs(s.tick - tickBefore) < 200, 'la sauvegarde auto n’a pas restauré la partie');
  await page.evaluate(() => {
    const cam = window.__kevaube.app.renderer.cam;
    cam.zoom = 0.9;
  });
  await page.waitForTimeout(800);
  await shot(page, '13-mode-libre');

  step('chargement de l’emplacement 1 depuis le titre');
  await page.click('[data-testid=menu]');
  await page.click('[data-testid=quit]');
  await page.click('[data-testid=load-game]');
  await page.click('[data-testid=load-1]');
  await page.waitForSelector('[data-testid=dock]');
  s = await summary(page);
  assert(s.chapter < 3 && s.village === SEED_NAME, 'l’emplacement 1 ne correspond pas');

  step('options : qualité basse');
  await page.click('[data-testid=menu]');
  await page.click('[data-testid=open-options]');
  await page.click('[data-testid=quality-basse]');
  s = await summary(page);
  assert(s.quality === 'basse', 'qualité non appliquée');
  await page.click('[data-testid=modal-close]');

  step('onglet caché : la boucle s’arrête, puis reprend (horloge réelle)');
  await page.evaluate(() => window.__kevaube.manualClock(false));
  await page.click('[data-testid=speed-1]');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hiddenTick = (await summary(page)).tick;
  assert(!(await page.evaluate(() => window.__kevaube.app.running)), 'la boucle tourne encore onglet caché');
  await page.waitForTimeout(600);
  assert((await summary(page)).tick === hiddenTick, 'la simulation avance onglet caché');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(600);
  assert(await page.evaluate(() => window.__kevaube.app.running), 'la boucle n’a pas repris');
  assert((await summary(page)).tick > hiddenTick, 'la simulation n’a pas repris');
  await ctx.close();

  // ---------------- Téléphone (tactile) ----------------
  step('téléphone : fondation et construction au doigt');
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const mp = await phone.newPage();
  watch(mp);
  await mp.goto(URL);
  await mp.waitForSelector('[data-testid=new-game]');
  await mp.waitForTimeout(800);
  await shot(mp, '14-mobile-titre');
  {
    // Écran 3× : la densité de pixels du canevas est plafonnée (2× au plus).
    const c = await mp.evaluate(() => ({ w: document.getElementById('world').width, css: window.innerWidth }));
    assert(c.w <= c.css * 2, `densité de pixels non plafonnée (${c.w} px pour ${c.css} px CSS)`);
  }
  await mp.tap('[data-testid=new-game]');
  await mp.tap('[data-testid=start]');
  await mp.waitForSelector('[data-testid=dock]');
  await mp.waitForTimeout(800);
  await mp.tap('[data-testid=tool-build]');
  await mp.tap('[data-testid=bcard-hut]');
  const spot = await mp.evaluate(() => window.__kevaube.suggestSpot('hut'));
  const nb = (await summary(mp)).buildings;
  await mp.touchscreen.tap(spot.x, spot.y);
  await mp.waitForTimeout(200);
  await shot(mp, '15-mobile-apercu');
  assert((await summary(mp)).buildings === nb, 'le premier toucher ne doit que viser');
  await mp.touchscreen.tap(spot.x, spot.y);
  await mp.waitForTimeout(150);
  assert((await summary(mp)).buildings === nb + 1, 'le second toucher doit bâtir');
  await mp.evaluate(() => {
    window.__kevaube.autoplay(true);
    window.__kevaube.turbo(70);
  });
  await mp.waitForTimeout(600);
  await shot(mp, '16-mobile-village');
  const perf = await mp.evaluate(() => window.__kevaube.summary().lastMs);
  console.log(`   rendu mobile : ${perf.toFixed(1)} ms par image`);
  await phone.close();

  assert(errors.length === 0, `erreurs dans la page :\n${errors.join('\n')}`);
  console.log(`✔ Parcours complet réussi en ${((Date.now() - t0) / 1000).toFixed(0)} s. Captures : e2e/out/`);
} catch (e) {
  console.error(e);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
