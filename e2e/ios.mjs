/**
 * L'appli iOS de KEVAUBE sur un simulateur iPhone (CI macOS) : installation, démarrage, pont natif
 * (journal « natif prêt »), contrôleur plein écran, passage en arrière-plan et retour (événements
 * « kevpause » / « kevreprise » reçus par le jeu), aucune erreur JavaScript, captures d'écran.
 *
 * Lancer (macOS, Xcode) : node e2e/ios.mjs chemin/vers/App.app
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const APP = process.argv[2] || 'ios/build/Build/Products/Debug-iphonesimulator/App.app';
const ROOT = new URL('../', import.meta.url).pathname;
const ID = JSON.parse(readFileSync(`${ROOT}capacitor.config.json`, 'utf8')).appId;
const VERSION = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).version;
const UP = JSON.parse(readFileSync(`${ROOT}capacitor.config.json`, 'utf8')).appId.split('.').pop().toUpperCase();
const OUT = process.env.SMOKE_SHOTS || 'e2e/out';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const simctl = (...a) => execFileSync('xcrun', ['simctl', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${msg}`); if (!ok) fails.push(msg); return ok; };

// L'iPhone le plus récent disponible sur la machine.
const { devices } = JSON.parse(simctl('list', 'devices', 'available', '-j'));
const runtimes = Object.keys(devices).filter((r) => r.includes('iOS')).sort((a, b) => {
  const v = (s) => s.match(/iOS-(\d+)-(\d+)/).slice(1).map(Number);
  const [x, y] = [v(a), v(b)];
  return x[0] - y[0] || x[1] - y[1];
});
const rt = runtimes[runtimes.length - 1];
const phone = devices[rt].filter((d) => /^iPhone \d+( Pro)?$/.test(d.name)).pop() || devices[rt].find((d) => d.name.startsWith('iPhone'));
console.log(`      simulateur : ${phone.name} (${rt.split('.').pop()})`);
try { simctl('boot', phone.udid); } catch { /* déjà démarré */ }
simctl('bootstatus', phone.udid, '-b');
simctl('install', phone.udid, APP);

let journal = '';
// Deux sources : la console de l'appli (print, stdout) et le journal unifié du simulateur (NSLog,
// console de la WebView), qui reste lisible même si la console n'est pas rattachée à temps.
const flux = spawn('xcrun', ['simctl', 'spawn', phone.udid, 'log', 'stream', '--level', 'debug', '--style', 'compact', '--predicate', 'process == "App"'], { stdio: ['ignore', 'pipe', 'pipe'] });
flux.stdout.on('data', (d) => { journal += d; });
await sleep(2000);
const lancer = () => {
  const p = spawn('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', phone.udid, ID], { stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => { journal += d; });
  p.stderr.on('data', (d) => { journal += d; });
  return p;
};
// Journal enregistré du simulateur, relu régulièrement : il ne dépend pas du moment où « log stream » s'est rattaché.
let archive = '';
const relire = () => { try { archive = simctl('spawn', phone.udid, 'log', 'show', '--last', '15m', '--style', 'compact', '--predicate', 'process == "App"'); } catch { /* journal pas encore lisible */ } };
const vu = (motif) => journal.includes(motif) || archive.includes(motif);
const attendre = async (motif, ms) => {
  const t0 = Date.now();
  let lu = 0;
  while (Date.now() - t0 < ms) {
    if (vu(motif)) return true;
    if (Date.now() - lu > 4000) { relire(); lu = Date.now(); continue; }
    await sleep(250);
  }
  relire();
  return vu(motif);
};
const capture = (nom) => simctl('io', phone.udid, 'screenshot', `${OUT}/ios-${nom}.png`);

try {
  const t0 = Date.now();
  const app = lancer();
  check(await attendre(`${UP} natif prêt v${VERSION}`, 300000), `appli ouverte, pont natif prêt (« natif prêt v${VERSION} ») en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  relire();
  check(vu(`${UP} iOS : contrôleur prêt`), 'contrôleur plein écran (barre d\'état masquée, retour par glisser du bord gauche)');
  await sleep(4000);
  // Les jeux à illustrations écrivent « <JEU> illustrations n/total » : chacune doit se décoder sous iOS.
  relire();
  const ill = `${journal}\n${archive}`.match(new RegExp(`${UP} illustrations (\\d+)/(\\d+)`));
  if (ill) check(ill[1] === ill[2], `illustrations décodées par WebKit : ${ill[1]}/${ill[2]}`);
  capture('1-demarrage');
  // Arrière-plan : on ouvre Réglages par-dessus, puis on revient au jeu.
  simctl('launch', phone.udid, 'com.apple.Preferences');
  check(await attendre(`${UP} iOS : kevpause`, 15000), 'arrière-plan : le jeu est prévenu (kevpause)');
  await sleep(1500);
  journal += '\n--- retour ---\n';
  simctl('launch', phone.udid, ID);
  check(await attendre(`${UP} iOS : kevreprise`, 15000), 'retour dans l\'appli : le jeu est prévenu (kevreprise)');
  await sleep(2000);
  capture('2-retour');
  const erreurs = journal.split('\n').filter((l) => /\[error\]|TypeError|ReferenceError|SyntaxError|Unhandled/.test(l));
  check(erreurs.length === 0, `aucune erreur JavaScript${erreurs.length ? ' : ' + erreurs.slice(0, 3).join(' | ') : ''}`);
  // Avant de couper la console : la fin du « simctl launch --console-pty » ferme aussi l'appli.
  const enCours = (() => { try { return simctl('spawn', phone.udid, 'launchctl', 'list').includes(ID); } catch { return false; } })();
  check(enCours, "l'appli tourne encore à la fin (pas de plantage)");
  app.kill();
} catch (e) {
  check(false, `exception : ${e.message}`);
}
flux.kill();
writeFileSync(`${OUT}/ios-journal.txt`, `${journal}\n--- journal enregistré ---\n${archive}`);
if (fails.length) {
  // Diagnostic dans le journal de la CI : les fichiers joints ne sont pas toujours lisibles.
  const utiles = `${journal}\n${archive}`.split('\n').filter((l) => !/User Defaults|BacklightServices|KeyWindow|EventDelivery|TextInput|EmojiPreferences|cfprefsd/.test(l) && /natif|iOS :|Capacitor|⚡|error|Error|fault|crash|Terminat|exception/i.test(l));
  console.log(`\n--- journal de l'appli (${utiles.length} lignes utiles sur ${journal.split('\n').length}) ---\n${utiles.slice(-80).join('\n')}`);
  try {
    const dir = `${process.env.HOME}/Library/Logs/DiagnosticReports`;
    const rapports = execFileSync('ls', ['-t', dir], { encoding: 'utf8' }).split('\n').filter((f) => /^App[-_.]/.test(f));
    for (const f of rapports.slice(0, 1)) console.log(`\n--- rapport de plantage ${f} ---\n${readFileSync(`${dir}/${f}`, 'utf8').slice(0, 6000)}`);
    if (!rapports.length) console.log('\n(aucun rapport de plantage)');
  } catch { /* pas de dossier */ }
}
try { simctl('terminate', phone.udid, ID); } catch { /* déjà fermée */ }
console.log(fails.length ? `\n${fails.length} échec(s) sur iOS.` : '\nAppli iOS vérifiée sur simulateur.');
process.exit(fails.length ? 1 : 0);
