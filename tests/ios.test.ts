// Appli iOS : projet Xcode cohérent avec Android et package.json, réglages de jeu plein écran, icône App Store.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildNumber, PLIST_KEYS, setPlist, setVersion } from '../mobile/ios.mjs';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const cap = JSON.parse(read('capacitor.config.json'));
const pkg = JSON.parse(read('package.json'));
const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
const plist = read('ios/App/App/Info.plist');

describe('appli iOS', () => {
  it("même identifiant que l'appli Android, nom affiché sous l'icône", () => {
    expect(pbx).toContain(`PRODUCT_BUNDLE_IDENTIFIER = ${cap.appId};`);
    expect(plist).toMatch(new RegExp(`<key>CFBundleDisplayName</key>\\s*<string>${cap.appName}</string>`));
  });

  it('version et numéro de build tirés de package.json (comme versionName et versionCode)', () => {
    expect(pbx).toContain(`MARKETING_VERSION = ${pkg.version};`);
    expect(pbx).toContain(`CURRENT_PROJECT_VERSION = ${buildNumber(pkg.version)};`);
    expect(buildNumber('1.5.0')).toBe(10500);
    expect(setVersion('MARKETING_VERSION = 1.0;\nCURRENT_PROJECT_VERSION = 1;', '2.3.4')).toBe('MARKETING_VERSION = 2.3.4;\nCURRENT_PROJECT_VERSION = 20304;');
  });

  it("jeu plein écran : barre d'état masquée, pas de multifenêtre, iPhone 64 bits, déclaration de chiffrement", () => {
    for (const k of Object.keys(PLIST_KEYS)) expect(plist).toMatch(new RegExp(`<key>${k}</key>`));
    expect(plist).not.toMatch(/armv7/);
    expect(setPlist(setPlist(plist)), 'relancer mobile:ios ne duplique rien').toBe(plist);
    expect(cap.ios.contentInset, "la page passe sous l'encoche : les marges viennent de env(safe-area-inset-*)").toBe('never');
    expect(cap.ios.scrollEnabled, 'pas de rebond de la page').toBe(false);
  });

  it('contrôleur de jeu : barre d\'état masquée, geste du bas différé, glisser du bord gauche = retour, arrière-plan', () => {
    const swift = read('ios/App/App/SceneDelegate.swift');
    expect(swift).toMatch(/class KevViewController: CAPBridgeViewController/);
    expect(swift).toMatch(/rootViewController = KevViewController\(\)/);
    for (const m of ['prefersStatusBarHidden', 'preferredScreenEdgesDeferringSystemGestures', 'UIScreenEdgePanGestureRecognizer', 'kevretour', 'kevpause', 'kevreprise']) expect(swift).toContain(m);
    // Capacitor fixe déjà l'indicateur d'accueil (non surchargeable : Xcode refuse) ; le module SystemBars le masque.
    expect(swift).not.toMatch(/override var prefersHomeIndicatorAutoHidden/);
    expect(cap.plugins.SystemBars.hidden).toBe(true);
  });

  it('icône App Store : 1024 px, carrée, sans transparence', async () => {
    const m = await sharp(join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')).metadata();
    expect([m.width, m.height, m.hasAlpha]).toEqual([1024, 1024, false]);
  });

  it("les marges de l'encoche et de la barre d'accueil sont respectées par l'interface", () => {
    expect(read('index.html')).toMatch(/viewport-fit=cover/);
    const css = read('src/style.css');
    expect(css).toMatch(/env\(safe-area-inset-(top|left)/);
    expect(css).toMatch(/env\(safe-area-inset-(bottom|right)/);
  });
});
