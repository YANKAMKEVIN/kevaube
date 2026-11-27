import { describe, expect, it } from 'vitest';
import { PathFinder } from '../src/core/path';

function grid(rows: string[]): { pf: PathFinder; w: number } {
  const h = rows.length;
  const w = rows[0]!.length;
  const cost = new Float32Array(w * h);
  rows.forEach((r, y) => [...r].forEach((ch, x) => (cost[y * w + x] = ch === '#' ? 0 : ch === '=' ? 0.5 : 1)));
  return { pf: new PathFinder(w, h, cost), w };
}

describe('PathFinder', () => {
  it('trouve un chemin simple', () => {
    const { pf, w } = grid(['.....', '.....', '.....']);
    const p = pf.find(0, 0, 4, 2)!;
    expect(p).not.toBeNull();
    expect(p.at(-1)).toBe(2 * w + 4);
    expect(p.length).toBeLessThanOrEqual(5);
  });
  it('contourne un mur', () => {
    const { pf, w } = grid(['..#..', '..#..', '.....']);
    const p = pf.find(0, 0, 4, 0)!;
    expect(p).not.toBeNull();
    for (const i of p) expect([2, w + 2]).not.toContain(i);
  });
  it('renvoie null si la cible est enclavée', () => {
    const { pf } = grid(['..#..', '..#..', '..#..']);
    expect(pf.find(0, 0, 4, 2)).toBeNull();
  });
  it('accepte une case voisine en mode adjacent', () => {
    const { pf } = grid(['...#.', '.....']);
    expect(pf.find(0, 0, 3, 0)).toBeNull();
    expect(pf.find(0, 0, 3, 0, true)).not.toBeNull();
  });
  it('ne coupe pas les coins des obstacles', () => {
    const { pf, w } = grid(['.#', '#.']);
    expect(pf.find(0, 0, 1, 1)).toBeNull();
    void w;
  });
  it('préfère les chemins (coût réduit)', () => {
    const { pf, w } = grid(['.......', '=======', '.......']);
    const p = pf.find(0, 1, 6, 1)!;
    expect(p.every((i) => Math.floor(i / w) === 1)).toBe(true);
  });
});
