import { BUILDINGS } from '../data/buildings';
import { CHAPTERS, type Goal } from '../data/chapters';
import { RESOURCES } from '../data/resources';
import { SEASON_NAMES } from './calendar';
import { makeColonist } from './colonists';
import { DAYS_PER_SEASON, DAYS_PER_YEAR } from './constants';
import { averageMood, housingCapacity } from './population';
import { TECHS } from '../data/techs';
import type { World } from './world';

export interface GoalStatus {
  label: string;
  cur: number;
  target: number;
  done: boolean;
}

export function goalStatus(w: World, g: Goal): GoalStatus {
  const s = w.s;
  switch (g.kind) {
    case 'build': {
      const cur = w.countBuilt(g.type);
      const lbl = BUILDINGS[g.type].label;
      return { label: g.n > 1 ? `Bâtir ${g.n} × ${lbl}` : `Bâtir : ${lbl}`, cur, target: g.n, done: cur >= g.n };
    }
    case 'pop':
      return { label: `Atteindre ${g.n} habitants`, cur: s.colonists.length, target: g.n, done: s.colonists.length >= g.n };
    case 'housing': {
      const cur = housingCapacity(w);
      return { label: `Loger ${g.n} personnes`, cur, target: g.n, done: cur >= g.n };
    }
    case 'stock': {
      const cur = Math.floor(s.stock[g.res!] ?? 0);
      return { label: `Réserve de ${RESOURCES[g.res!].label.toLowerCase()}`, cur, target: g.n, done: cur >= g.n };
    }
    case 'survive': {
      const target = (g.year - 1) * DAYS_PER_YEAR + g.season * DAYS_PER_SEASON;
      const day = w.cal().day;
      const done = day >= target && s.colonists.length >= g.minPop;
      return {
        label: `Tenir jusqu’au ${SEASON_NAMES[g.season].toLowerCase()} de l’an ${g.year} (au moins ${g.minPop} survivants)`,
        cur: Math.min(day, target),
        target,
        done,
      };
    }
    case 'techs':
      return { label: `Maîtriser ${g.n} techniques`, cur: s.research.done.length, target: g.n, done: s.research.done.length >= g.n };
    case 'tech': {
      const d = s.research.done.includes(g.id);
      return { label: `Découvrir : ${TECHS[g.id].label}`, cur: d ? 1 : 0, target: 1, done: d };
    }
    case 'stat': {
      const labels = { trades: 'Échanges avec les caravanes', healed: 'Malades guéris', toolsMade: 'Outils forgés', grainHarvested: 'Grain récolté', births: 'Naissances' };
      const cur = s.stats[g.stat];
      return { label: labels[g.stat], cur, target: g.n, done: cur >= g.n };
    }
    case 'food': {
      const cur = Math.floor(w.foodTotal());
      return { label: `Réserve de vivres`, cur, target: g.n, done: cur >= g.n };
    }
    case 'mood': {
      const cur = Math.round(averageMood(w));
      return { label: `Humeur moyenne d’au moins ${g.n}`, cur, target: g.n, done: cur >= g.n };
    }
    case 'lighthouse': {
      const b = s.buildings.find((x) => x.type === 'lighthouse');
      const cur = b?.stage ?? 0;
      return { label: g.stage === 1 ? 'Poser le premier étage du Grand Phare' : `Grand Phare : étape ${g.stage} sur 3`, cur, target: g.stage, done: cur >= g.stage };
    }
  }
}

export function chapterStatus(w: World): GoalStatus[] {
  const ch = CHAPTERS[w.s.chapter];
  return ch ? ch.goals.map((g) => goalStatus(w, g)) : [];
}

/** Vérifie le chapitre courant ; renvoie true si un chapitre vient d'être bouclé. */
export function checkChapter(w: World): boolean {
  const s = w.s;
  const ch = CHAPTERS[s.chapter];
  if (!ch) return false;
  if (!chapterStatus(w).every((g) => g.done)) return false;
  for (const [r, q] of Object.entries(ch.reward)) w.addStock(r as keyof typeof RESOURCES, q ?? 0);
  if (ch.migrants) {
    const camp = s.buildings.find((b) => b.type === 'camp');
    const e = camp ? w.entry(camp) : { x: w.w >> 1, y: w.h >> 1 };
    for (let k = 0; k < ch.migrants; k++) w.addColonist(makeColonist(w, { x: e.x, y: e.y, age: w.rng.range(17, 34) }));
    s.stats.arrivals += ch.migrants;
  }
  w.log(`Chapitre ${s.chapter + 1} accompli : « ${ch.title} ». Récompense : ${ch.rewardText}.`, 'story');
  w.fx.push({ kind: 'chapter', x: 0, y: 0 });
  s.chapter++;
  if (s.chapter >= CHAPTERS.length) {
    s.victory = true;
    w.log('Le Val d’Aube est devenu une légende. La partie continue en mode libre.', 'story');
  }
  return true;
}
