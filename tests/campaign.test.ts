import { describe, expect, it } from 'vitest';
import { Bot } from '../src/core/bot';
import { CHAPTERS } from '../src/data/chapters';
import { deserialize, serialize } from '../src/core/save';
import { runDays, world } from './helpers';

/**
 * Campagne entière jouée par le bot avec les mêmes commandes que l'interface :
 * garantit que les douze chapitres sont atteignables et que la sauvegarde tient sur la durée.
 */
describe('campagne complète', () => {
  it(
    'le bot mène le Val d’Aube (Rude) jusqu’au Grand Phare',
    () => {
      let w = world({ seed: 42, mapId: 'val', difficulty: 'rude' });
      const bot = new Bot();
      const seenChapters = new Set<number>();
      for (let year = 0; year < 22 && !w.s.victory; year++) {
        runDays(w, 48, bot, (x) => x.s.victory || x.s.colonists.length === 0);
        seenChapters.add(w.s.chapter);
        expect(w.s.colonists.length).toBeGreaterThan(0);
        // Une sauvegarde par an, rechargée : la partie doit continuer sans accroc.
        w = deserialize(serialize(w));
      }
      expect(w.s.victory).toBe(true);
      expect(w.s.chapter).toBe(CHAPTERS.length);
      const years = Math.floor(w.s.tick / 1200 / 48);
      // Une campagne doit durer : plusieurs années de jeu (plusieurs heures réelles).
      expect(years).toBeGreaterThanOrEqual(5);
      expect(w.s.stats.maxPop).toBeGreaterThan(40);
      expect(w.s.stats.winters).toBeGreaterThanOrEqual(5);
      expect(w.s.buildings.some((b) => b.type === 'lighthouse' && b.stage >= 3)).toBe(true);
    },
    900_000,
  );
});
