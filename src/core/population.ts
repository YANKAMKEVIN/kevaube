import { BUILDINGS } from '../data/buildings';
import { addMemory, isAdult, makeColonist } from './colonists';
import { ADULT_AGE, AGE_PER_YEAR, DAYS_PER_YEAR, ELDER_AGE } from './constants';
import { clamp, colonyMoodBonus, moodTarget } from './needs';
import { dropPlan } from './steps';
import type { Building, Colonist } from './state';
import type { World } from './world';

export function kill(w: World, c: Colonist, cause: string): void {
  const s = w.s;
  w.log(`${c.name} (${Math.floor(c.age)} ans) ${c.sex === 'f' ? 'est morte' : 'est mort'} — ${cause}.`, 'bad');
  s.stats.deaths++;
  const shrine = s.buildings.some((b) => b.type === 'shrine' && b.built);
  for (const o of s.colonists) {
    if (o.id === c.id) continue;
    if (o.id === c.partnerId) {
      addMemory(w, o, 'widow', `Pleure ${c.name}`, shrine ? -14 : -24, shrine ? 8 : 14);
      o.partnerId = 0;
    } else if (o.parents.includes(c.id) || c.parents.includes(o.id)) {
      addMemory(w, o, `grief${c.id}`, `Deuil de ${c.name}`, shrine ? -10 : -18, shrine ? 6 : 10);
    } else {
      addMemory(w, o, 'death', 'Un deuil au village', shrine ? -3 : -6, 4);
    }
  }
  dropPlan(w, c);
  for (const b of s.buildings) {
    b.workers = b.workers.filter((id) => id !== c.id);
    b.residents = b.residents.filter((id) => id !== c.id);
  }
  w.removeColonist(c);
}

function leave(w: World, c: Colonist): void {
  w.log(`${c.name}, trop ${c.sex === 'f' ? 'malheureuse' : 'malheureux'}, a quitté le Val.`, 'bad');
  w.s.stats.departures++;
  const partner = c.partnerId ? w.colonist(c.partnerId) : undefined;
  if (partner) partner.partnerId = 0;
  dropPlan(w, c);
  for (const b of w.s.buildings) {
    b.workers = b.workers.filter((id) => id !== c.id);
    b.residents = b.residents.filter((id) => id !== c.id);
  }
  w.removeColonist(c);
}

/** Mise à jour quotidienne de la population. */
export function dailyPopulation(w: World): void {
  const s = w.s;
  const bonus = colonyMoodBonus(w);
  for (const c of [...s.colonists]) {
    const wasChild = !isAdult(c);
    c.age += AGE_PER_YEAR / DAYS_PER_YEAR;
    if (wasChild && isAdult(c)) {
      w.log(`${c.name} est désormais adulte et ${c.sex === 'f' ? 'prête' : 'prêt'} à aider.`, 'good');
      s.stats.generations = Math.max(s.stats.generations, 2);
    }
    c.memories = c.memories.filter((m) => m.until > s.tick);
    c.needs.mood = clamp(c.needs.mood + (moodTarget(w, c, bonus) - c.needs.mood) * 0.5);
    if (c.age > ELDER_AGE && w.rng.chance((c.age - ELDER_AGE + 2) * 0.0016)) {
      kill(w, c, 'grand âge');
      continue;
    }
    c.gloom = c.needs.mood < 14 ? c.gloom + 1 : 0;
    if (c.gloom >= 4 && isAdult(c) && s.colonists.length > 3) leave(w, c);
  }
  pairUp(w);
  births(w);
  assignHomes(w);
  s.stats.maxPop = Math.max(s.stats.maxPop, s.colonists.length);
}

function pairUp(w: World): void {
  const singles = w.s.colonists.filter((c) => c.partnerId === 0 && c.age >= 16 && c.age < 55);
  for (const a of singles) {
    if (a.partnerId || a.sex !== 'f') continue;
    if (!w.rng.chance(0.12 + a.needs.mood / 600)) continue;
    const b = singles.find(
      (o) => o.sex === 'm' && o.partnerId === 0 && Math.abs(o.age - a.age) < 14 && !o.parents.includes(a.parents[0]) && !(a.parents[0] && a.parents[0] === o.parents[0]),
    );
    if (!b) continue;
    a.partnerId = b.id;
    b.partnerId = a.id;
    addMemory(w, a, 'love', `Unie à ${b.name}`, 8, 6);
    addMemory(w, b, 'love', `Uni à ${a.name}`, 8, 6);
    w.log(`${a.name} et ${b.name} unissent leurs destins.`, 'story');
    // Le couple partage un foyer si possible.
    const ha = a.homeId ? w.building(a.homeId) : undefined;
    const hb = b.homeId ? w.building(b.homeId) : undefined;
    if (ha && hasRoom(ha)) moveIn(w, b, ha);
    else if (hb && hasRoom(hb)) moveIn(w, a, hb);
  }
}

function births(w: World): void {
  const s = w.s;
  for (const mother of [...s.colonists]) {
    if (mother.sex !== 'f' || !mother.partnerId || mother.age < 16 || mother.age > 44) continue;
    const father = w.colonist(mother.partnerId);
    if (!father || mother.homeId === 0 || mother.homeId !== father.homeId) continue;
    const house = w.building(mother.homeId);
    if (!house || !hasRoom(house)) continue;
    const p = 0.03 * (0.4 + mother.needs.mood / 80) * (w.foodTotal() > s.colonists.length * 4 ? 1 : 0.3);
    if (!w.rng.chance(p)) continue;
    const e = w.entry(house);
    const baby = makeColonist(w, { x: e.x, y: e.y, age: 0, parents: [mother.id, father.id] });
    baby.needs.food = 90;
    baby.homeId = house.id;
    house.residents.push(baby.id);
    w.addColonist(baby);
    s.stats.births++;
    s.stats.generations = Math.max(s.stats.generations, 2);
    for (const par of [mother, father]) addMemory(w, par, 'birth', `Naissance de ${baby.name}`, 12, 8);
    for (const o of s.colonists) if (o !== mother && o !== father && o !== baby) addMemory(w, o, 'villagebirth', 'Un nouveau-né au village', 3, 3);
    w.log(`${mother.name} et ${father.name} accueillent ${baby.name} !`, 'good');
    w.fx.push({ kind: 'birth', x: e.x, y: e.y });
  }
}

export function capacityOf(b: Building): number {
  return b.built ? (BUILDINGS[b.type].housing ?? 0) : 0;
}

function hasRoom(b: Building): boolean {
  return b.residents.length < capacityOf(b);
}

function moveIn(w: World, c: Colonist, b: Building): void {
  if (c.homeId) {
    const old = w.building(c.homeId);
    if (old) old.residents = old.residents.filter((id) => id !== c.id);
  }
  c.homeId = b.id;
  b.residents.push(c.id);
}

/** Relogement : familles ensemble, sans-abri dans les maisons libres. */
export function assignHomes(w: World): void {
  const s = w.s;
  const houses = s.buildings.filter((b) => capacityOf(b) > 0);
  for (const h of houses) h.residents = h.residents.filter((id) => w.colonist(id)?.homeId === h.id);
  for (const c of s.colonists) {
    if (c.homeId && !w.building(c.homeId)) c.homeId = 0;
  }
  // Les enfants suivent leurs parents.
  for (const c of s.colonists) {
    if (isAdult(c) || c.homeId) continue;
    const par = c.parents.map((id) => w.colonist(id)).find((p) => p?.homeId);
    const h = par ? w.building(par.homeId) : undefined;
    if (h && hasRoom(h)) moveIn(w, c, h);
  }
  // Les couples séparés se réunissent dès qu'une maison a de la place.
  for (const c of s.colonists) {
    const p = c.partnerId ? w.colonist(c.partnerId) : undefined;
    if (!p || !c.homeId || c.homeId === p.homeId || c.id > p.id) continue;
    const hc = w.building(c.homeId);
    const hp = p.homeId ? w.building(p.homeId) : undefined;
    if (hp && hasRoom(hp)) moveIn(w, c, hp);
    else if (hc && hasRoom(hc)) moveIn(w, p, hc);
    else {
      const both = houses.find((b) => capacityOf(b) - b.residents.length >= 2);
      if (both) {
        moveIn(w, c, both);
        moveIn(w, p, both);
      }
    }
  }
  const homeless = s.colonists.filter((c) => !c.homeId).sort((a, b) => b.age - a.age);
  for (const c of homeless) {
    if (c.homeId) continue;
    const partner = c.partnerId ? w.colonist(c.partnerId) : undefined;
    const ph = partner?.homeId ? w.building(partner.homeId) : undefined;
    if (ph && hasRoom(ph)) {
      moveIn(w, c, ph);
      continue;
    }
    const needed = partner && !partner.homeId ? 2 : 1;
    const h = houses.find((b) => capacityOf(b) - b.residents.length >= needed) ?? houses.find((b) => hasRoom(b));
    if (!h) continue;
    moveIn(w, c, h);
    if (partner && !partner.homeId && hasRoom(h)) moveIn(w, partner, h);
  }
}

export function housingCapacity(w: World): number {
  let n = 0;
  for (const b of w.s.buildings) n += capacityOf(b);
  return n;
}

export function averageMood(w: World): number {
  const cs = w.s.colonists;
  if (cs.length === 0) return 0;
  return cs.reduce((a, c) => a + c.needs.mood, 0) / cs.length;
}

export function adultCount(w: World): number {
  return w.s.colonists.filter((c) => c.age >= ADULT_AGE).length;
}
