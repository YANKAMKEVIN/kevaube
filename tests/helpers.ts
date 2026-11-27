import { Bot } from '../src/core/bot';
import { TICKS_PER_DAY } from '../src/core/constants';
import { newGame, step, type NewGameOptions } from '../src/core/sim';
import type { World } from '../src/core/world';

export function world(opts: NewGameOptions = {}): World {
  return newGame({ seed: 42, mapId: 'val', difficulty: 'rude', villageName: 'Test', ...opts });
}

/** Avance de n jours, éventuellement avec le bot aux commandes. */
export function runDays(w: World, days: number, bot: Bot | null = null, stop?: (w: World) => boolean): void {
  for (let d = 0; d < days; d++) {
    for (let t = 0; t < TICKS_PER_DAY; t++) {
      bot?.think(w);
      step(w);
    }
    if (stop?.(w)) return;
  }
  w.syncRng();
}

export function memStore(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}
