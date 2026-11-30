// Icône et écran de démarrage iOS, depuis la même source que l'icône Android (mobile/mobile.config.json).
// iOS arrondit lui-même les coins : l'icône est un carré plein, sans transparence (exigé par l'App Store).
// Lancer : npm run mobile:icones-ios
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const cfg = JSON.parse(readFileSync(join(ROOT, 'mobile/mobile.config.json'), 'utf8')).icon;
const ASSETS = join(ROOT, 'ios/App/App/Assets.xcassets');

/** Le carré de l'affiche choisi pour l'icône, en s × s. @param {number} s */
const carre = (s) => sharp(join(ROOT, cfg.background)).extract(cfg.backgroundCrop).resize(s, s).modulate({ saturation: 1.08 });

await carre(1024).flatten({ background: cfg.color }).removeAlpha().png().toFile(join(ASSETS, 'AppIcon.appiconset/AppIcon-512@2x.png'));

// Démarrage : fond uni de la couleur du jeu, l'icône au centre (arrondie), visible quel que soit le recadrage.
const S = 2732, I = 640, R = 140;
const masque = Buffer.from(`<svg width="${I}" height="${I}"><rect width="${I}" height="${I}" rx="${R}" ry="${R}"/></svg>`);
const icone = await carre(I).composite([{ input: masque, blend: 'dest-in' }]).png().toBuffer();
const splash = await sharp({ create: { width: S, height: S, channels: 3, background: cfg.color } })
  .composite([{ input: icone, left: (S - I) / 2, top: (S - I) / 2 }]).png().toBuffer();
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await sharp(splash).toFile(join(ASSETS, 'Splash.imageset', f));
console.log('Icône et démarrage iOS générés.');
