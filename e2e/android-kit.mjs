// Outils communs des parcours Android (émulateur de la CI ou téléphone branché en USB) :
// installation propre, lancement, touchers réels à l'écran, diagnostic et bilan.
// Le parcours propre au jeu est dans e2e/android.mjs.
import { _android as android } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
export const PKG = JSON.parse(readFileSync(`${ROOT}capacitor.config.json`, 'utf8')).appId;
export const VERSION = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).version;
export const OUT = process.env.SMOKE_SHOTS || 'e2e/out';
/** Émulateur logiciel de la CI (sans carte graphique) : lent ; un vrai téléphone tient 60 images/s. */
export const MIN_FPS = Number(process.env.ANDROID_MIN_FPS || 4);
mkdirSync(OUT, { recursive: true });

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fails = [];
export const check = (ok, msg) => {
  console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${msg}`);
  if (!ok) fails.push(msg);
  return ok;
};

const [device] = await android.devices();
if (!device) {
  console.error('Aucun appareil Android (adb devices est vide).');
  process.exit(1);
}
console.log(`Appareil : ${device.model()} (${device.serial()})`);
export { device };
export const sh = async (cmd) => String(await device.shell(cmd));
export const shot = async (name) => writeFileSync(`${OUT}/android-${name}.png`, await device.shell('screencap -p'));

/** Attend une condition dans la page ; un délai dépassé compte comme un échec. */
export async function until(page, what, fn, ms = 15000, arg = null) {
  try {
    await page.waitForFunction(fn, arg, { timeout: ms });
    return true;
  } catch {
    return check(false, `${what} (délai dépassé)`);
  }
}

/** Point de l'écran (en pixels réels) qui correspond à un point de la page. */
export async function screenPoint(page, cssX, cssY) {
  const v = await page.evaluate(() => ({ dpr: devicePixelRatio, w: innerWidth, h: innerHeight }));
  // La WebView ne commence pas forcément au bord de l'écran : la zone de la caméra perforée
  // (en haut en portrait, à gauche en paysage) est laissée libre par Android.
  const m = (await sh('wm size')).match(/(\d+)x(\d+)\s*$/m);
  let [sw, shh] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  if (v.w > v.h !== sw > shh) [sw, shh] = [shh, sw];
  const offX = v.w > v.h ? Math.max(0, Math.round(sw - v.w * v.dpr)) : 0;
  const offY = v.w > v.h ? 0 : Math.max(0, Math.round(shh - v.h * v.dpr));
  return { x: Math.round(cssX * v.dpr + offX), y: Math.round(cssY * v.dpr + offY) };
}

/** Ramène l'appli au premier plan si l'écran d'accueil d'Android est repassé devant (sur
 * l'émulateur lent, le lanceur sort parfois d'un « ne répond pas » par-dessus l'appli). */
export async function front() {
  if (await inForeground()) return;
  console.log("      appli passée derrière l'écran d'accueil : retour au premier plan");
  await sh(`am start -W -n ${PKG}/.MainActivity`);
  await sleep(1500);
}

/** Touche retour du téléphone, appli ramenée au premier plan d'abord. */
export async function back() {
  await front();
  await sh('input keyevent KEYCODE_BACK');
}

/** Toucher réel au centre d'un élément (amené à l'écran d'abord). `holdMs` : doigt maintenu.
 * Sans attendre la fin si `background` (pour lire l'état du jeu pendant l'appui). */
export async function tapOn(page, sel, { holdMs = 0, background = false, fx = 0.5, fy = 0.5 } = {}) {
  await front();
  // « text=Jouer » : le bouton (ou lien) visible dont le texte commence par « Jouer »
  const find = (s) => (s.startsWith('text=') ? [...document.querySelectorAll('button, a, [role=button]')].find((e) => e.offsetParent && e.textContent.trim().startsWith(s.slice(5))) : document.querySelector(s));
  await page.evaluate(([f, s]) => new Function(`return ${f}`)()(s)?.scrollIntoView({ block: 'center', inline: 'center' }), [find.toString(), sel]);
  await sleep(400);
  const r = await page.evaluate(
    ([f, s, fx, fy]) => {
      const el = new Function(`return ${f}`)()(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const x = b.x + b.width * fx,
        y = b.y + b.height * fy;
      const hit = document.elementFromPoint(x, y);
      return { x, y, ok: !!hit && (hit === el || el.contains(hit)), hit: hit ? `${hit.tagName}.${hit.className}` : 'rien' };
    },
    [find.toString(), sel, fx, fy],
  );
  if (!r) return check(false, `élément ${sel} absent`);
  const p = await screenPoint(page, r.x, r.y);
  console.log(`      toucher ${sel} à ${p.x},${p.y} px (sous le doigt : ${r.hit})`);
  const cmd = holdMs ? `input swipe ${p.x} ${p.y} ${p.x} ${p.y} ${holdMs}` : `input tap ${p.x} ${p.y}`;
  if (background) void sh(cmd);
  else await sh(cmd);
  return r.ok;
}

/** Diagnostic d'un échec : fenêtre qui a le focus et dernières lignes utiles du journal. */
export async function diag(what) {
  const focus = (await sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | head -2')).trim().replace(/\s+/g, ' ');
  const tag = PKG.split('.').pop();
  const re = new RegExp(`Capacitor/AppPlugin|Capacitor/Console|Firing change|backButton|ANR in|not responding|AndroidRuntime|Fatal signal|lowmemorykiller|lmkd|chromium.*(crash|Renderer)|has died|ActivityTaskManager.*(${tag}|finish)|${tag}.*(died|Kill)|InputDispatcher.*(drop|focus)|${tag.toUpperCase()}`);
  const log = (await sh('logcat -d -v time'))
    .split('\n')
    .filter((l) => !/AppsFilter|ImeTracker|InputMethod/.test(l) && re.test(l))
    .slice(-25);
  console.log(`      ${what}\n      focus : ${focus}\n${log.map((l) => '      | ' + l.trim()).join('\n')}`);
}

/** Installation propre puis lancement ; renvoie la page de la WebView du jeu. */
export async function launch(apk) {
  await device.installApk(readFileSync(apk));
  await sh(`pm clear ${PKG}`);
  await sh('settings put system accelerometer_rotation 0; settings put system user_rotation 0');
  // Bulle « Plein écran : balayez vers le bas pour quitter » qu'Android montre une seule fois
  // par appli : tant qu'elle est là, elle prend le focus et la touche retour (sur un vrai
  // téléphone on la ferme d'un toucher). On la marque comme déjà vue.
  await sh('settings put secure immersive_mode_confirmations confirmed');
  // L'émulateur logiciel de la CI est si lent que l'écran d'accueil d'Android finit parfois
  // en « Application ne répond pas » : la fenêtre d'alerte vole alors le focus et les touches.
  await sh('settings put global hide_error_dialogs 1');
  // Laisse l'écran d'accueil d'Android finir de démarrer avant d'ouvrir l'appli.
  await sh('input keyevent KEYCODE_HOME');
  await sleep(4000);
  await sh('logcat -c');
  await sh(`am start -W -n ${PKG}/.MainActivity`);
  const webview = await device.webView({ pkg: PKG }, { timeout: 30000 });
  return webview.page();
}

/** Revient dans l'appli après un passage par l'écran d'accueil d'Android. */
export async function homeAndBack() {
  await sh('input keyevent KEYCODE_HOME');
  await sleep(2000);
  await sh(`am start -W -n ${PKG}/.MainActivity`);
}

/** Tourne l'écran (1 = paysage, 0 = portrait) et attend que la page suive. */
export async function rotate(page, r) {
  await sh(`settings put system user_rotation ${r}; wm user-rotation lock ${r}`);
  await page.waitForFunction((land) => innerWidth > innerHeight === land, r === 1, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
}

/** L'appli est-elle encore au premier plan ? */
export async function inForeground() {
  // Fenêtre qui a le focus (plus sûr que la liste des activités, qui garde la dernière reprise).
  return (await sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | head -2')).includes(PKG);
}

/** Cadence d'images mesurée pendant 3 s dans la page. */
export const measureFps = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        let n = 0;
        const t = performance.now();
        const f = () => {
          n++;
          if (performance.now() - t < 3000) requestAnimationFrame(f);
          else res(n / 3);
        };
        requestAnimationFrame(f);
      }),
  );

/** Fin du parcours : plantages natifs, erreurs JavaScript, bilan et code de sortie. */
export async function finish(error) {
  if (error) {
    check(false, `parcours interrompu : ${error instanceof Error ? error.message : error}`);
    await shot('erreur').catch(() => {});
    await diag("après l'interruption").catch(() => {});
  }
  const log = await sh('logcat -d').catch(() => '');
  const crash = log.split('\n').filter((l) => /FATAL EXCEPTION|AndroidRuntime.*dev\.kevin|Fatal signal|Force removing ActivityRecord.*dev\.kevin.*app died/.test(l));
  check(crash.length === 0, `aucun plantage natif${crash.length ? ' : ' + crash.slice(0, 2).join(' | ') : ''}`);
  const jsErr = log.split('\n').filter((l) => /Capacitor\/Console/.test(l) && /\sE\s|Uncaught|TypeError|ReferenceError/.test(l));
  check(jsErr.length === 0, `aucune erreur JavaScript${jsErr.length ? ' : ' + jsErr.slice(0, 3).join(' | ') : ''}`);
  writeFileSync(`${OUT}/android-logcat.txt`, log);
  await device.close();
  console.log(fails.length ? `\n${fails.length} échec(s) sur Android.` : '\nParcours Android réussi.');
  process.exit(fails.length ? 1 : 0);
}
