import { describe, expect, it } from 'vitest';
import { SafeStore, loadOptions, loadSeenTips, saveOptions, saveSeenTips } from '../src/game/storage';
import { DEFAULT_OPTIONS } from '../src/game/types';
import { saveToSlot, loadFromSlot } from '../src/core/save';
import { world } from './helpers';

class FakeStorage {
  data = new Map<string, string>();
  quota = Infinity;
  broken = false;
  get length(): number {
    return this.data.size;
  }
  key(i: number): string | null {
    return [...this.data.keys()][i] ?? null;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(k: string): string | null {
    if (this.broken) throw new Error('SecurityError');
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.broken) throw new Error('SecurityError');
    const size = [...this.data.values()].reduce((n, s) => n + s.length, 0) + v.length;
    if (size > this.quota) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

describe('SafeStore', () => {
  it('utilise le localStorage quand il marche', () => {
    const fake = new FakeStorage();
    const st = new SafeStore(fake as unknown as Storage);
    expect(st.persistent).toBe(true);
    st.setItem('a', '1');
    expect(fake.data.get('a')).toBe('1');
  });
  it('bascule en mémoire si le stockage est bloqué (navigation privée)', () => {
    const fake = new FakeStorage();
    fake.broken = true;
    const st = new SafeStore(fake as unknown as Storage);
    expect(st.persistent).toBe(false);
    st.setItem('a', '1');
    expect(st.getItem('a')).toBe('1');
    const w = world();
    saveToSlot(st, '1', w);
    expect(loadFromSlot(st, '1')!.world.s.villageName).toBe('Test');
  });
  it('signale un quota dépassé au lieu de perdre la partie en silence', () => {
    const fake = new FakeStorage();
    const st = new SafeStore(fake as unknown as Storage);
    fake.quota = 1000;
    expect(() => saveToSlot(st, '1', world())).toThrow();
  });
  it('fonctionne sans localStorage du tout', () => {
    const st = new SafeStore(null);
    st.setItem('x', 'y');
    expect(st.getItem('x')).toBe('y');
    st.removeItem('x');
    expect(st.getItem('x')).toBeNull();
  });
});

describe('options', () => {
  it('valeurs par défaut puis aller-retour', () => {
    const st = new SafeStore(null);
    expect(loadOptions(st)).toEqual(DEFAULT_OPTIONS);
    saveOptions(st, { ...DEFAULT_OPTIONS, music: 0.2, quality: 'basse' });
    expect(loadOptions(st).music).toBe(0.2);
    expect(loadOptions(st).quality).toBe('basse');
  });
  it('ignore les valeurs absurdes', () => {
    const st = new SafeStore(null);
    st.setItem('kevaube.options', JSON.stringify({ music: 7, sfx: 'fort', quality: 'ultra', autosave: 'oui' }));
    expect(loadOptions(st)).toEqual(DEFAULT_OPTIONS);
    st.setItem('kevaube.options', '{cassé');
    expect(loadOptions(st)).toEqual(DEFAULT_OPTIONS);
  });
  it('mémorise les conseils déjà lus', () => {
    const st = new SafeStore(null);
    saveSeenTips(st, new Set(['start', 'food']));
    expect([...loadSeenTips(st)].sort()).toEqual(['food', 'start']);
  });
});
