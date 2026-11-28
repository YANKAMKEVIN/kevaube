// Balayage de graines : le bot gagne-t-il partout ? Usage : npx tsx scripts/seeds.ts val rude 1400 1 2 3
// Code de sortie 1 si une graine échoue (utilisé par la CI).
import { Bot } from '../src/core/bot';
import { missingMaterials } from '../src/core/placement';
import { TICKS_PER_DAY } from '../src/core/constants';
import { chapterStatus } from '../src/core/objectives';
import { newGame, step } from '../src/core/sim';
import type { Difficulty, MapId } from '../src/core/state';

const [map = 'val', diff = 'rude', maxDays = '1400', ...seeds] = process.argv.slice(2);
let failed = 0;
for (const seed of seeds.map(Number)) {
  const t0 = performance.now();
  const w = newGame({ seed, mapId: map as MapId, difficulty: diff as Difficulty });
  const bot = new Bot();
  let d = 0;
  for (; d < Number(maxDays) && !w.s.victory && w.s.colonists.length > 0; d++) {
    for (let t = 0; t < TICKS_PER_DAY; t++) {
      bot.think(w);
      step(w);
    }
  }
  const s = (performance.now() - t0) / 1000;
  if (w.s.victory) console.log(`graine ${seed} : victoire jour ${d} (${s.toFixed(0)} s)`);
  else {
    failed++;
    const goals = chapterStatus(w).map((g) => `${g.label} ${g.cur}/${g.target}${g.done ? ' ✓' : ''}`).join(' ; ');
    const lh = w.s.buildings.find((b) => b.type === 'lighthouse');
    console.log(`graine ${seed} : ÉCHEC jour ${d}, chapitre ${w.s.chapter + 1}, pop ${w.s.colonists.length} | ${goals} | phare ${lh ? `étape ${lh.stage}, manque ${JSON.stringify(missingMaterials(lh))}` : 'absent'} | stock ${JSON.stringify(w.s.stock)}`);
  }
}
console.log(`${map} ${diff} : ${seeds.length - failed}/${seeds.length} graine(s) gagnée(s)`);
if (failed > 0) process.exitCode = 1;
