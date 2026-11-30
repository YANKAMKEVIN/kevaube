// Appli Android : cohérence de la configuration, jeu construit autonome, icônes, bouton retour.
import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { actionRetour } from '../src/native/retour';
import { checkWww, jsRefs } from '../mobile/www-check.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const cap = JSON.parse(read('capacitor.config.json'));
const gradle = read('android/app/build.gradle');

describe('appli Android', () => {
  it('bouton retour : défait la dernière chose ouverte (comme Échap), met en pause en partie, quitte depuis le titre', () => {
    const jeu = { ecran: 'game', aide: false, fenetre: false, tiroir: false, outil: false, selection: false } as const;
    expect(actionRetour({ ...jeu, ecran: 'title' })).toBe('quitter');
    expect(actionRetour({ ...jeu, ecran: 'title', aide: true })).toBe('aide');
    expect(actionRetour({ ...jeu, ecran: 'other' })).toBe('titre');
    expect(actionRetour({ ...jeu, fenetre: true, tiroir: true, outil: true, selection: true })).toBe('fenetre');
    expect(actionRetour({ ...jeu, tiroir: true })).toBe('tiroir');
    expect(actionRetour({ ...jeu, tiroir: true, outil: true })).toBe('outil');
    expect(actionRetour({ ...jeu, outil: true, selection: true })).toBe('outil');
    expect(actionRetour({ ...jeu, selection: true })).toBe('selection');
    expect(actionRetour(jeu)).toBe('pause');
  });

  it("un seul identifiant d'appli partout (Capacitor, Gradle, code Java, nom affiché)", () => {
    expect(cap.appId).toMatch(/^dev\.kevin\.[a-z0-9]+$/);
    expect(gradle).toContain(`namespace = "${cap.appId}"`);
    expect(gradle).toContain(`applicationId "${cap.appId}"`);
    const java = read(`android/app/src/main/java/${cap.appId.replaceAll('.', '/')}/MainActivity.java`);
    expect(java.startsWith(`package ${cap.appId};`)).toBe(true);
    expect(read('android/app/src/main/res/values/strings.xml')).toContain(`<string name="app_name">${cap.appName}</string>`);
    expect(cap.webDir).toBe('dist');
    expect(read('vite.config.ts')).toMatch(/base:\s*'\.\/'/); // chemins relatifs : l'appli sert dist/ depuis ses fichiers
  });

  it("la version de l'appli vient de package.json et la clé de signature de la CI", () => {
    expect(gradle).toContain("rootProject.file('../package.json')");
    expect(gradle).toContain('versionName pkg.version');
    expect(gradle).toContain('semver[0] * 10000 + semver[1] * 100 + semver[2]');
    expect(gradle).toContain('env.KEV_KEYSTORE');
    const ignored = read('android/.gitignore') + read('.gitignore');
    expect(ignored).toMatch(/\*\.keystore/);
  });

  it('le contrôle des fichiers embarqués repère une ressource manquante ou en ligne', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kevchk-'));
    try {
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'index.html'), '<link href="a.css" rel="stylesheet"><script src="https://cdn.example/x.js"></script><img src="data:image/png;base64,AA">');
      writeFileSync(join(dir, 'a.css'), "/* url(commentaire.png) */ @font-face{src:url('f.woff2')} b{background:url(#id)}");
      writeFileSync(join(dir, 'assets/m.js'), "import { a } from './absent.js'; const x = import('../a.css');");
      const p = checkWww(dir);
      expect(p, p.join('\n')).toHaveLength(3);
      expect(p.some((m) => m.includes('https://cdn.example/x.js'))).toBe(true);
      expect(p.some((m) => m.includes('f.woff2'))).toBe(true);
      expect(p.some((m) => m.includes('./absent.js'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(jsRefs("import x from './a.js';\nexport * from \"../b.js\"")).toEqual(['./a.js', '../b.js']);
  });

  it('le jeu ne charge aucune police ni aucun script depuis Internet', () => {
    expect(read('index.html')).not.toMatch(/(src|href)="(https?:)?\/\//);
    expect(read('src/style.css')).not.toMatch(/@import\s+url\(\s*['"]?https?:/);
  });

  it("icônes et écran de démarrage présents pour toutes les densités", () => {
    for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      for (const f of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground', 'ic_launcher_background']) expect(existsSync(join(ROOT, `android/app/src/main/res/mipmap-${d}/${f}.webp`)), `${d}/${f}`).toBe(true);
      expect(existsSync(join(ROOT, `android/app/src/main/res/drawable-${d}/splash_icon.webp`)), `${d}/splash_icon`).toBe(true);
    }
    expect(read('android/app/src/main/res/values/styles.xml')).toMatch(/windowSplashScreenAnimatedIcon">@drawable\/splash_icon/);
  });

  it('les fichiers XML Android sont bien formés (ce que refuse aapt avant même la construction)', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.xml') ? [join(d, e.name)] : []));
    const files = walk(join(ROOT, 'android/app/src/main'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const xml = readFileSync(f, 'utf8');
      for (const [, c] of xml.matchAll(/<!--([\s\S]*?)-->/g)) expect((c ?? '').includes('--'), `${f} : « -- » interdit dans un commentaire XML`).toBe(false);
      const open = (xml.match(/<[A-Za-z][^>]*[^/]>/g) || []).filter((t) => !t.startsWith('<?')).length;
      const close = (xml.match(/<\/[^>]+>/g) || []).length;
      expect(open, f).toBe(close);
    }
  });
});
