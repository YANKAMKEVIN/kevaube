import { TECHS, TECH_IDS, type TechId } from '../data/techs';
import type { World } from './world';

export function available(w: World): TechId[] {
  const done = w.s.research.done;
  return TECH_IDS.filter((id) => !done.includes(id) && TECHS[id].requires.every((r) => done.includes(r)));
}

export function chooseResearch(w: World, id: TechId): boolean {
  if (!available(w).includes(id)) return false;
  const r = w.s.research;
  if (r.current !== id) {
    r.current = id;
    r.progress = 0;
  }
  // Le savoir accumulé sans projet est versé d'un coup.
  r.progress += w.s.knowledgeBank;
  w.s.knowledgeBank = 0;
  checkResearch(w);
  return true;
}

export function checkResearch(w: World): void {
  const r = w.s.research;
  if (!r.current) return;
  const def = TECHS[r.current];
  if (r.progress < def.cost) return;
  const extra = r.progress - def.cost;
  r.done.push(r.current);
  w.log(`Découverte : ${def.label}. ${def.desc}`, 'story');
  w.fx.push({ kind: 'tech', x: 0, y: 0 });
  r.current = null;
  r.progress = 0;
  w.s.knowledgeBank += extra;
}
