import { Bot } from '../src/core/bot';
import { calendar, formatDate } from '../src/core/calendar';
import { TICKS_PER_DAY } from '../src/core/constants';
import { newGame, step } from '../src/core/sim';
import { jobLabel } from '../src/core/colonists';

const seed = Number(process.argv[2] ?? 42);
const days = Number(process.argv[3] ?? 30);
const w = newGame({ seed, difficulty: (process.argv[4] ?? "rude") as "rude" });
const bot = new Bot();
const act: Record<string, number> = {};
const jobs: Record<string, number> = {};
let prevStock = { ...w.s.stock };
for (let d = 0; d < days; d++) {
  for (let t = 0; t < TICKS_PER_DAY; t++) {
    bot.think(w);
    step(w);
    for (const c of w.s.colonists) {
      const st = c.plan[0];
      const k = !st ? 'none' : st.k === 'work' ? st.fx : st.k;
      act[k] = (act[k] ?? 0) + 1;
    }
  }
  for (const c of w.s.colonists) jobs[jobLabel(w, c)] = (jobs[jobLabel(w, c)] ?? 0) + 1;
  if (d % 5 === 4) {
    const c = calendar(w.s.tick);
    const delta: Record<string, number> = {};
    for (const k of Object.keys(w.s.stock)) delta[k] = Math.round((w.s.stock as Record<string, number>)[k]! - (prevStock as Record<string, number>)[k]!);
    prevStock = { ...w.s.stock };
    const tot = Object.values(act).reduce((a, b) => a + b, 0);
    console.log(formatDate(c), 'pop', w.s.colonists.length, JSON.stringify(delta));
    console.log('  act%', Object.entries(act).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${Math.round((v / tot) * 100)}`).join(' '));
    console.log('  jobs', JSON.stringify(jobs));
    for (const k in act) delete act[k];
    for (const k in jobs) delete jobs[k];
    console.log('  needs', w.s.colonists.slice(0, 5).map((c) => `${c.name}:f${Math.round(c.needs.food)} r${Math.round(c.needs.rest)} w${Math.round(c.needs.warmth)} h${Math.round(c.needs.health)}`).join(' '));
  }
}
console.log(w.s.buildings.map((b) => `${b.type}${b.built ? '' : '*'}(${b.workers.length}/${b.want})`).join(' '));
const workerDays: Record<string, number> = {};
console.log(Object.entries(w.produced).sort().map(([k, v]) => `${k}=${v}`).join(' '));
void workerDays;
