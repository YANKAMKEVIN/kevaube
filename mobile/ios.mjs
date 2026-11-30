// Prépare le projet iOS (ios/App) après « cap sync ios » : version de l'appli tirée de package.json,
// réglages de jeu plein écran dans Info.plist (barre d'état masquée, plein écran, aucun chiffrement
// propriétaire déclaré pour l'App Store). Lancer : npm run mobile:ios
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const PBX = join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj');
const PLIST = join(ROOT, 'ios/App/App/Info.plist');

/** Numéro de build croissant tiré de la version (le même calcul que versionCode sur Android). @param {string} v */
export function buildNumber(v) {
  const [a, b, c] = v.split('.').map(Number);
  return a * 10000 + b * 100 + c;
}

/** @param {string} pbx @param {string} version @returns {string} */
export function setVersion(pbx, version) {
  return pbx
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${buildNumber(version)};`);
}

/** Clés Info.plist d'un jeu plein écran. */
export const PLIST_KEYS = {
  UIStatusBarHidden: '<true/>',
  UIRequiresFullScreen: '<true/>',
  ITSAppUsesNonExemptEncryption: '<false/>',
};

/** Ajoute ou remplace les clés voulues ; arm64 au lieu d'armv7 (iPhone 64 bits). @param {string} plist */
export function setPlist(plist) {
  let out = plist.replace(/<string>armv7<\/string>/, '<string>arm64</string>');
  for (const [k, v] of Object.entries(PLIST_KEYS)) {
    const re = new RegExp(`\\s*<key>${k}</key>\\s*<(true|false)/>`);
    out = out.replace(re, '');
    out = out.replace(/\n<\/dict>\n<\/plist>\s*$/, `\n\t<key>${k}</key>\n\t${v}\n</dict>\n</plist>\n`);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  writeFileSync(PBX, setVersion(readFileSync(PBX, 'utf8'), version));
  writeFileSync(PLIST, setPlist(readFileSync(PLIST, 'utf8')));
  console.log(`Projet iOS prêt (version ${version}, build ${buildNumber(version)}).`);
}
