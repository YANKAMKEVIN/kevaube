import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/core/constants';
import { CHAPTERS } from '../src/data/chapters';
import { Milestones } from '../src/game/milestones';
import { world } from './helpers';

describe('jalons de partie', () => {
  it('rien à signaler au départ', () => {
    const w = world();
    const m = new Milestones();
    m.reset(w);
    const ev = m.check(w);
    expect(ev.banner).toBeNull();
    expect(ev.dawn).toBe(false);
    expect(ev.end).toBeNull();
  });
  it('annonce le chapitre suivant', () => {
    const w = world();
    const m = new Milestones();
    m.reset(w);
    w.s.chapter = 1;
    const ev = m.check(w);
    expect(ev.banner).toEqual({ title: 'Chapitre 2', subtitle: CHAPTERS[1]!.title });
    expect(m.check(w).banner).toBeNull();
  });
  it('annonce « Accompli » après le dernier chapitre', () => {
    const w = world();
    w.s.chapter = CHAPTERS.length - 1;
    const m = new Milestones();
    m.reset(w);
    w.s.chapter = CHAPTERS.length;
    expect(m.check(w).banner).toEqual({ title: 'Accompli', subtitle: CHAPTERS[CHAPTERS.length - 1]!.title });
  });
  it('signale chaque nouvelle aube une seule fois', () => {
    const w = world();
    const m = new Milestones();
    m.reset(w);
    w.s.tick += TICKS_PER_DAY;
    expect(m.check(w).dawn).toBe(true);
    expect(m.check(w).dawn).toBe(false);
  });
  it('la victoire n’est montrée qu’une fois', () => {
    const w = world();
    const m = new Milestones();
    m.reset(w);
    w.s.victory = true;
    expect(m.check(w).end).toBe('won');
    expect(m.check(w).end).toBeNull();
  });
  it('une partie déjà gagnée (chargée) ne remontre pas la victoire', () => {
    const w = world();
    w.s.victory = true;
    const m = new Milestones();
    m.reset(w);
    expect(m.check(w).end).toBeNull();
  });
  it('un village éteint, c’est la défaite', () => {
    const w = world();
    const m = new Milestones();
    m.reset(w);
    w.s.colonists = [];
    expect(m.check(w).end).toBe('lost');
  });
});
