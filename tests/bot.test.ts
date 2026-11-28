import { describe, expect, it } from 'vitest';
import { Bot, findSpot } from '../src/core/bot';
import { newBuilding } from '../src/core/placement';
import { world } from './helpers';

/** Un village avec un billot de chauffe achevé, des stocks choisis, puis une décision du bot. */
function choppers(stock: { wood: number; firewood: number }): number {
  const w = world();
  const spot = findSpot(w, 'chopper')!;
  const b = newBuilding(w, 'chopper', spot.x, spot.y, true);
  w.addBuilding(b);
  w.s.stock.wood = stock.wood;
  w.s.stock.firewood = stock.firewood;
  new Bot().think(w);
  return b.want;
}

describe('bot : chauffage', () => {
  it('sans bûches, le billot travaille même avec très peu de bois (pas de spirale du froid)', () => {
    // Régression : avec 0 bûche et moins de 8 rondins, le bot vidait le billot ; les maisons
    // brûlaient alors les rondins un à un et le bois n'atteignait jamais le seuil.
    expect(choppers({ wood: 5, firewood: 0 })).toBeGreaterThan(0);
  });
  it('avec assez de bûches, il garde le bois pour bâtir', () => {
    expect(choppers({ wood: 20, firewood: 500 })).toBe(0);
  });
});
