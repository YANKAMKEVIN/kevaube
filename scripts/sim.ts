import { Bot } from '../src/core/bot';
import { calendar, formatDate } from '../src/core/calendar';
import { TICKS_PER_DAY } from '../src/core/constants';
import { newGame, step } from '../src/core/sim';
import { averageMood, housingCapacity } from '../src/core/population';
import { CHAPTERS } from '../src/data/chapters';

const seed = Number(process.argv[2] ?? 42);
const days = Number(process.argv[3] ?? 200);
const map = (process.argv[4] ?? 'val') as 'val';
const w = newGame({ seed, mapId: map, difficulty: (process.argv[5] ?? 'rude') as 'rude' });
const bot = new Bot();
const t0 = performance.now();
for (let d = 0; d < days; d++) {
  for (let t = 0; t < TICKS_PER_DAY; t++) {
    bot.think(w);
    step(w);
  }
  const c = calendar(w.s.tick);
  if (d % 6 === 0 || w.s.colonists.length === 0) {
    const st = w.s.stock;
    console.log(`${formatDate(c)} | pop ${w.s.colonists.length} log ${housingCapacity(w)} | ch${w.s.chapter} ${CHAPTERS[w.s.chapter]?.title ?? 'FIN'} | food ${Math.round(w.foodTotal())} wood ${Math.round(st.wood)} fire ${Math.round(st.firewood)} stone ${Math.round(st.stone)} tools ${Math.round(st.tools)} grain ${Math.round(st.grain)} | mood ${Math.round(averageMood(w))} | techs ${w.s.research.done.length} | T ${Math.round(w.temperature())} | bld ${w.s.buildings.filter(b=>b.built).length}/${w.s.buildings.length}`);
  }
  if (w.s.colonists.length === 0) { console.log('PERDU'); break; }
  if (w.s.victory) { console.log('VICTOIRE jour', d); break; }
}
console.log('temps', ((performance.now() - t0) / 1000).toFixed(1), 's');
console.log(w.s.log.slice(-25).map((l) => l.text).join('\n'));
console.log(w.s.stats);
