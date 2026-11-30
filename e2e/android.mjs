/**
 * Parcours complet de l'appli Android de Kevaube sur un vrai Android (émulateur de la CI ou
 * téléphone branché en USB) : installation, démarrage, polices embarquées, pont natif, menus au
 * doigt, fondation d'un village, cabane posée en touchant la carte (viser puis bâtir), bouton
 * retour (aide, fondation, tiroir, outil, sélection, pause, titre), arrière-plan (partie
 * enregistrée, pause au retour), paysage, cadence d'images, puis sortie de l'appli.
 *
 * Lancer : npm run mobile:test -- [chemin/vers/app.apk]
 * (APK de debug par défaut : il autorise l'inspection de la WebView par adb)
 */
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { back, check, diag, finish, homeAndBack, inForeground, launch, measureFps, MIN_FPS, rotate, screenPoint, sh, shot, sleep, tapOn, until, VERSION } from './android-kit.mjs';

const APK = process.argv[2] || 'android/app/build/outputs/apk/debug/app-debug.apk';
const etat = (page) =>
  page.evaluate(() => {
    const a = window.__kevaube.app;
    return { ecran: document.body.dataset.screen, fenetre: a.modalOpen(), tiroir: !!a.hud?.drawerOpen, outil: a.mode.k, selection: !!a.selection, batiments: a.world.s.buildings.length };
  });

/** Bouton retour, puis attente de l'état attendu. */
async function retourVers(page, libelle, fn, arg = null) {
  await back();
  if (await until(page, libelle, fn, 8000, arg)) check(true, libelle);
  else await diag(libelle);
}
const enJeuLibre = () => {
  const a = window.__kevaube.app;
  return document.body.dataset.screen === 'game' && !a.modalOpen() && !a.hud?.drawerOpen && a.mode.k === 'none' && !a.selection;
};

/** Touche un point de la carte (coordonnées CSS de la WebView). */
async function toucher(page, x, y) {
  const p = await screenPoint(page, x, y);
  await sh(`input tap ${p.x} ${p.y}`);
  await sleep(500);
}

// Journal d'Android en continu dans un fichier : il reste lisible même si l'émulateur s'arrête net.
mkdirSync('e2e/out', { recursive: true });
const journal = createWriteStream('e2e/out/logcat-continu.txt');
const logcat = spawn('adb', ['logcat', '-v', 'time'], { stdio: ['ignore', 'pipe', 'ignore'] });
logcat.stdout.pipe(journal);
const finJournal = () => {
  logcat.kill();
  const lignes = readFileSync('e2e/out/logcat-continu.txt', 'utf8').split('\n');
  const utiles = lignes.filter((l) => /chromium|WebView|renderer|lowmem|lmkd|kill|crash|SIGSEGV|OOM|ActivityManager|Capacitor|AndroidRuntime|DEBUG|libc/i.test(l));
  console.log(`      journal continu (${lignes.length} lignes), dernières lignes utiles :\n${utiles.slice(-60).map((l) => '      | ' + l.trim()).join('\n')}`);
};

let error = null;
try {
  const t0 = Date.now();
  const page = await launch(APK);
  await until(page, 'le jeu démarre', () => !!window.__kevaube && document.body.dataset.screen === 'title' && !!document.querySelector('[data-testid=new-game]'), 60000);
  check(true, `appli ouverte et écran titre affiché en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // Charge les polices depuis les fichiers de l'appli (elles ne sont lues qu'à leur premier usage).
  await page.evaluate(() => Promise.all(['700 20px "Cormorant Garamond"', '700 20px Nunito'].map((f) => document.fonts.load(f))).then(() => document.fonts.ready)).catch(() => {});
  check(
    await page.evaluate(() => ['Cormorant Garamond', 'Nunito'].every((n) => [...document.fonts].some((f) => f.family.replace(/"/g, '') === n && f.status === 'loaded'))),
    'polices embarquées chargées (hors ligne)',
  );
  check(await page.evaluate(() => window.Capacitor?.isNativePlatform() && document.documentElement.classList.contains('natif')), 'pont natif Capacitor actif');
  check((await sh('logcat -d -s Capacitor/Console:*')).includes(`KEVAUBE natif prêt v${VERSION}`), `plugin App branché (journal : « natif prêt v${VERSION} »)`);
  check(await page.evaluate(() => !navigator.serviceWorker?.controller), "pas de service worker dans l'appli (fichiers déjà embarqués)");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'portrait : aucun débordement horizontal');
  await shot('1-titre');

  // Aide « Comment jouer » au doigt ; le retour la replie sans quitter l'appli.
  await tapOn(page, 'text=Comment jouer');
  await until(page, 'aide dépliée au toucher', () => document.querySelector('[data-testid=title-help]').style.display === 'block');
  await retourVers(page, "retour sur l'aide : elle se replie (on reste au titre)", () => document.body.dataset.screen === 'title' && document.querySelector('[data-testid=title-help]').style.display === 'none');

  // Fondation : le retour ramène au titre ; puis on fonde pour de bon.
  await tapOn(page, '[data-testid=new-game]');
  await until(page, 'écran de fondation au toucher', () => document.body.dataset.screen === 'newgame');
  await shot('2-fondation');
  await retourVers(page, 'retour depuis la fondation : titre', () => document.body.dataset.screen === 'title');
  await tapOn(page, '[data-testid=new-game]');
  await until(page, 'écran de fondation', () => document.body.dataset.screen === 'newgame');
  await tapOn(page, '[data-testid=start]');
  if (!(await until(page, 'le village est fondé', () => document.body.dataset.screen === 'game' && !!document.querySelector('[data-testid=dock]'), 20000))) throw new Error("la partie n'a pas commencé");
  check((await etat(page)).batiments === 1, 'nouvelle partie : un seul bâtiment (le campement)');
  await sleep(1000);

  // Tiroir de construction : le retour le referme.
  await tapOn(page, '[data-testid=tool-build]');
  await until(page, 'tiroir de construction au toucher', () => !!window.__kevaube.app.hud?.drawerOpen);
  await retourVers(page, 'retour sur le tiroir : il se referme', enJeuLibre);

  // Cabane au doigt : un premier toucher vise, le second bâtit ; le retour repose l'outil.
  await tapOn(page, '[data-testid=tool-build]');
  await until(page, 'tiroir de construction', () => !!window.__kevaube.app.hud?.drawerOpen);
  await tapOn(page, '[data-testid=bcard-hut]');
  await until(page, 'outil « cabane » en main', () => window.__kevaube.app.mode.k === 'build');
  const spot = await page.evaluate(() => window.__kevaube.suggestSpot('hut'));
  if (!spot) throw new Error('aucun emplacement pour la cabane');
  const avant = (await etat(page)).batiments;
  await toucher(page, spot.x, spot.y);
  await shot('3-apercu');
  check((await etat(page)).batiments === avant, 'premier toucher : la cabane est seulement visée');
  await toucher(page, spot.x, spot.y);
  if (!check((await etat(page)).batiments === avant + 1, 'second toucher : la cabane est posée')) await diag('cabane');
  await retourVers(page, "retour avec l'outil en main : il est reposé", enJeuLibre);

  // Fiche du chantier au toucher ; le retour désélectionne.
  const hutPt = await page.evaluate(() => {
    const w = window.__kevaube.world;
    const b = w.s.buildings.find((x) => x.type === 'hut');
    const cam = window.__kevaube.app.renderer.cam;
    cam.x = b.x + 1;
    cam.y = b.y + 1;
    return cam.toScreen(b.x + 1, b.y + 1);
  });
  await sleep(300);
  await toucher(page, hutPt.x, hutPt.y);
  if (await until(page, 'fiche du chantier au toucher', () => !!window.__kevaube.app.selection, 5000)) {
    await shot('4-fiche');
    await retourVers(page, 'retour sur la fiche : désélection', enJeuLibre);
  }

  const fps = await measureFps(page);
  check(fps >= MIN_FPS, `cadence en partie : ${fps.toFixed(0)} images/s (minimum ${MIN_FPS} sur l'émulateur sans carte graphique)`);

  // Bouton retour en partie : pause ; une deuxième fois : la pause se referme.
  await retourVers(page, "retour en partie : pause (l'appli ne se ferme pas)", () => !!document.querySelector('[data-testid=modal-menu]') || window.__kevaube.app.modalOpen());
  await shot('5-pause');
  await retourVers(page, 'retour en pause : la partie reprend', enJeuLibre);

  // Arrière-plan (bouton accueil) : sauvegarde automatique et pause au retour.
  await page.evaluate(() => localStorage.removeItem('kevaube.save.auto'));
  await homeAndBack();
  await sleep(1500);
  const sauve = await page.evaluate(() => (localStorage.getItem('kevaube.save.auto') || '').length > 20);
  const e = await etat(page);
  if (!check(sauve && e.ecran === 'game' && e.fenetre, `après un passage en arrière-plan : partie enregistrée (${sauve}) et en pause (${e.fenetre})`)) await diag('après accueil');
  if (!e.fenetre) await back();

  // Paysage (téléphone tenu à l'horizontale), en pause : menu entier, carte plein écran.
  await rotate(page, 1);
  const land = await page.evaluate(() => {
    const inside = (el) => { const b = el?.getBoundingClientRect(); return !!b && b.width > 0 && b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1; };
    const c = document.getElementById('world').getBoundingClientRect();
    return { w: innerWidth, h: innerHeight, landscape: innerWidth > innerHeight, overflow: document.documentElement.scrollWidth > innerWidth + 1, carte: c.width >= innerWidth - 1 && c.height >= innerHeight - 1, reprendre: inside(document.querySelector('[data-testid=resume]')), quitter: inside(document.querySelector('[data-testid=quit]')) };
  });
  check(land.landscape && !land.overflow && land.carte && land.reprendre && land.quitter, `paysage : carte plein écran et menu de pause entier (${JSON.stringify(land)})`);
  await shot('6-paysage');
  await rotate(page, 0);

  // « Quitter vers le titre » au doigt (partie gardée), « Continuer » proposé, puis sortie.
  await tapOn(page, '[data-testid=quit]');
  await until(page, 'titre après « Quitter »', () => document.body.dataset.screen === 'title', 10000);
  check(await page.evaluate(() => !!document.querySelector('[data-testid=continue]')), 'partie gardée : « Continuer » proposé au titre');
  await sleep(800);
  await back();
  await sleep(2500);
  if (!check(!(await inForeground()), "retour depuis le titre : l'appli se ferme")) await diag('retour au titre');
  logcat.kill();
} catch (e) {
  error = e;
  finJournal();
}
await finish(error);
