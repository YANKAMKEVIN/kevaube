import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Écart 5 du comparatif top 10 : un seul registre, le tutoiement, partout où le joueur lit.
 * On cherche dans le code du jeu (hors commentaires) « vous », « votre », « vos » et les impératifs en « -ez ».
 */
const VOUVOIEMENT = /\b(vous|votre|vos)\b|\b(?!(?:assez|chez|nez|rez|lez)\b)[a-zéèêàçîôû]{2,}ez\b/i;
/** Identifiants du code qui finissent en « -ez » sans être du français (ajouter ici au besoin). */
const PERMIS = /\b(releaseZ|baseZ|posZ|camZ|minZ|maxZ|sizeZ|offsetZ)\b/g;

function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx|html)$/.test(n) ? [p] : [];
  });
}

describe('tutoiement', () => {
  it('aucun texte du jeu ne vouvoie le joueur', () => {
    const trouves: string[] = [];
    for (const f of [...fichiers('src'), 'index.html']) {
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((ligne, i) => {
          if (/^\s*(\*|\/\*)/.test(ligne)) return;
          const code = ligne.replace(/\/\/.*$/, '').replace(PERMIS, '');
          if (VOUVOIEMENT.test(code)) trouves.push(`${f}:${i + 1} ${code.trim().slice(0, 100)}`);
        });
    }
    expect(trouves).toEqual([]);
  });
});
