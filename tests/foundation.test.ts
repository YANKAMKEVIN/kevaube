import { describe, expect, it } from 'vitest';
import { defaultFoundation } from '../src/ui/screens';
import { VILLAGE_NAMES } from '../src/data/names';

describe('fondation en un toucher (premier lancement)', () => {
  it('le Val d’Aube, la difficulté prévue et un nom de village', () => {
    const f = defaultFoundation('', () => 0.5);
    expect(f.mapId).toBe('val');
    expect(f.difficulty).toBe('rude');
    expect(VILLAGE_NAMES).toContain(f.villageName);
    expect(f.seed).toBe(2 ** 30);
  });
  it('?seed=… fixe la vallée et le nom, comme le formulaire', () => {
    const a = defaultFoundation('?seed=42', Math.random);
    const b = defaultFoundation('?seed=42', Math.random);
    expect(a).toEqual(b);
    expect(a.seed).toBe(42);
  });
  it('une graine invalide dans l’adresse est ignorée', () => {
    expect(defaultFoundation('?seed=abc', () => 0).seed).toBe(0);
  });
});
