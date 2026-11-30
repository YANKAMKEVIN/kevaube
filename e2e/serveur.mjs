// Serveur de prévisualisation des tests navigateur, propre à chaque lancement (machine partagée) :
// port tiré au hasard entre 5200 et 5999 (ou E2E_PORT), jamais de serveur existant réutilisé,
// et la page servie est vérifiée (c'est bien Kevaube, servi par notre processus).
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const tirePort = () => 5200 + Math.floor(Math.random() * 800);

async function lance(root, port) {
  const child = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  let sorti = false;
  child.on('exit', () => (sorti = true));
  const base = `http://127.0.0.1:${port}`;
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    // --strictPort : si le port est déjà pris, notre serveur s'arrête aussitôt ; on n'interroge jamais celui d'un autre.
    if (sorti) return null;
    try {
      const html = await (await fetch(`${base}/`)).text();
      // Un serveur étranger peut répondre avant que le nôtre n'abandonne le port : on laisse le temps à l'échec de se voir.
      await new Promise((r) => setTimeout(r, 500));
      if (sorti) return null;
      if (!html.includes('<title>Kevaube</title>')) throw new Error(`le port ${port} sert une autre page que Kevaube`);
      return { base, stop: () => child.kill() };
    } catch (e) {
      if (e instanceof Error && e.message.includes('autre page')) {
        child.kill();
        throw e;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error('le serveur de prévisualisation ne répond pas');
}

/** Démarre un serveur à nous : { base, stop }. */
export async function demarreServeur(root) {
  const impose = process.env.E2E_PORT ? Number(process.env.E2E_PORT) : 0;
  for (let essai = 0; essai < (impose ? 1 : 6); essai++) {
    const port = impose || tirePort();
    const s = await lance(root, port);
    if (s) return s;
    console.log(`   port ${port} occupé, autre tirage`);
  }
  throw new Error(impose ? `le port ${impose} (E2E_PORT) est déjà pris` : 'aucun port libre trouvé');
}
