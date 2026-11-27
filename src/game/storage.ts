import type { SlotStore } from '../core/save';
import { DEFAULT_OPTIONS, type Options } from './types';

/** localStorage protégé : bascule en mémoire si le stockage est bloqué (navigation privée, quota). */
export class SafeStore implements SlotStore {
  private mem = new Map<string, string>();
  private ok: boolean;

  constructor(private ls: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null) {
    this.ok = false;
    try {
      if (this.ls) {
        this.ls.setItem('kevaube.probe', '1');
        this.ls.removeItem('kevaube.probe');
        this.ok = true;
      }
    } catch {
      this.ok = false;
    }
  }

  get persistent(): boolean {
    return this.ok;
  }

  getItem(k: string): string | null {
    if (this.ok) {
      try {
        return this.ls!.getItem(k);
      } catch {
        /* repli mémoire */
      }
    }
    return this.mem.get(k) ?? null;
  }

  setItem(k: string, v: string): void {
    if (this.ok) {
      try {
        this.ls!.setItem(k, v);
        return;
      } catch (e) {
        // Quota dépassé : on remonte l'erreur pour prévenir le joueur.
        throw e instanceof Error ? e : new Error(String(e));
      }
    }
    this.mem.set(k, v);
  }

  removeItem(k: string): void {
    try {
      if (this.ok) this.ls!.removeItem(k);
    } catch {
      /* rien */
    }
    this.mem.delete(k);
  }
}

const OPT_KEY = 'kevaube.options';

export function loadOptions(store: SlotStore): Options {
  try {
    const raw = store.getItem(OPT_KEY);
    if (!raw) return { ...DEFAULT_OPTIONS };
    const o = JSON.parse(raw) as Partial<Options>;
    const num = (v: unknown, d: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
    return {
      music: num(o.music, DEFAULT_OPTIONS.music),
      sfx: num(o.sfx, DEFAULT_OPTIONS.sfx),
      quality: o.quality && ['auto', 'basse', 'moyenne', 'haute'].includes(o.quality) ? o.quality : 'auto',
      autosave: typeof o.autosave === 'boolean' ? o.autosave : true,
      tutorial: typeof o.tutorial === 'boolean' ? o.tutorial : true,
    };
  } catch {
    return { ...DEFAULT_OPTIONS };
  }
}

export function saveOptions(store: SlotStore, o: Options): void {
  try {
    store.setItem(OPT_KEY, JSON.stringify(o));
  } catch {
    /* sans gravité */
  }
}

const TIP_KEY = 'kevaube.tips';

export function loadSeenTips(store: SlotStore): Set<string> {
  try {
    return new Set(JSON.parse(store.getItem(TIP_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function saveSeenTips(store: SlotStore, s: Set<string>): void {
  try {
    store.setItem(TIP_KEY, JSON.stringify([...s]));
  } catch {
    /* sans gravité */
  }
}
