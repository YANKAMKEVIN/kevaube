import { Bot } from '../src/core/bot';
import { newGame, step } from '../src/core/sim';
const w = newGame({ seed: 42 });
const bot = new Bot();
const name = process.argv[2] ?? 'Capucine';
for (let t = 0; t < 600 * 12; t++) {
  bot.think(w);
  step(w);
  const c = w.s.colonists.find((c) => c.name === name);
  if (!c) break;
  if (t % 50 === 0 && t > 600 * 9) {
    const st = c.plan[0];
    console.log(t, w.cal().hour.toFixed(1), `pos ${c.x.toFixed(1)},${c.y.toFixed(1)}`, `f${Math.round(c.needs.food)} r${Math.round(c.needs.rest)} h${Math.round(c.needs.health)}`, JSON.stringify(st), 'plan', c.plan.length, 'path', c.path.length, 'home', c.homeId, 'work', c.workId);
  }
}
