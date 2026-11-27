import { describe, expect, it } from 'vitest';
import { Rng, hashString, rngFromState } from '../src/core/rng';
import { ValueNoise } from '../src/core/noise';

describe('Rng', () => {
  it('est déterministe pour une graine donnée', () => {
    const a = new Rng(7);
    const b = new Rng(7);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it('produit des valeurs dans [0, 1[', () => {
    const r = new Rng(3);
    for (let i = 0; i < 2000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it('int respecte les bornes', () => {
    const r = new Rng(11);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(r.int(2, 6));
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });
  it('reprend exactement depuis un état sauvegardé', () => {
    const r = new Rng(99);
    for (let i = 0; i < 17; i++) r.next();
    const copy = rngFromState(r.getState());
    for (let i = 0; i < 50; i++) expect(copy.next()).toBe(r.next());
  });
  it('chance(0) est toujours faux et chance(1) toujours vrai', () => {
    const r = new Rng(5);
    for (let i = 0; i < 100; i++) {
      expect(r.chance(0)).toBe(false);
      expect(r.chance(1)).toBe(true);
    }
  });
  it('pick choisit dans le tableau', () => {
    const r = new Rng(1);
    for (let i = 0; i < 50; i++) expect(['a', 'b', 'c']).toContain(r.pick(['a', 'b', 'c']));
  });
});

describe('hashString', () => {
  it('est stable et sensible au contenu', () => {
    expect(hashString('kevaube')).toBe(hashString('kevaube'));
    expect(hashString('kevaube')).not.toBe(hashString('kevauBe'));
  });
});

describe('ValueNoise', () => {
  it('reste borné et continu', () => {
    const n = new ValueNoise(4);
    let prev = n.fbm(0, 0, 4);
    for (let i = 1; i < 200; i++) {
      const v = n.fbm(i * 0.01, 0.3, 4);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.1);
      prev = v;
    }
  });
});
