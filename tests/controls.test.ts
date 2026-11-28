import { describe, expect, it } from 'vitest';
import { modeHint, roadPath } from '../src/game/controls';

describe('tracé de chemin', () => {
  it('un seul point', () => {
    expect(roadPath(3, 4, 3, 4)).toEqual([{ x: 3, y: 4 }]);
  });
  it('ligne droite horizontale, dans les deux sens', () => {
    expect(roadPath(0, 0, 3, 0)).toHaveLength(4);
    expect(roadPath(3, 0, 0, 0).map((t) => t.x)).toEqual([3, 2, 1, 0]);
  });
  it('tracé en L : l’axe le plus long d’abord, coin partagé sans doublon', () => {
    const p = roadPath(0, 0, 4, 2);
    expect(p).toHaveLength(4 + 2 + 1);
    expect(p[4]).toEqual({ x: 4, y: 0 });
    expect(p[p.length - 1]).toEqual({ x: 4, y: 2 });
    expect(new Set(p.map((t) => `${t.x},${t.y}`)).size).toBe(p.length);
  });
  it('vertical d’abord quand l’écart vertical domine', () => {
    const p = roadPath(0, 0, 1, 5);
    expect(p[5]).toEqual({ x: 0, y: 5 });
  });
  it('chaque case touche la précédente (chemin continu)', () => {
    const p = roadPath(10, 10, 2, 17);
    for (let i = 1; i < p.length; i++) expect(Math.abs(p[i]!.x - p[i - 1]!.x) + Math.abs(p[i]!.y - p[i - 1]!.y)).toBe(1);
  });
});

describe('consignes des outils', () => {
  it('une consigne par outil, aucune sans outil', () => {
    expect(modeHint({ k: 'none' })).toBeNull();
    expect(modeHint({ k: 'build', type: 'hut' })).toMatch(/Cabane|touchez/);
    for (const k of ['road', 'unroad', 'demolish'] as const) expect(modeHint({ k })).toBeTruthy();
  });
});
