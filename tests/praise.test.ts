// Fin de partie : titres qui varient, phrase qui nomme l'exploit ou la cause de l'échec, suite annoncée en dernier.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFEAT_KICKER, FILE_STEP_S, WIN_KICKERS, deathCauses, mainCause, nextReward, performanceLine, verdictKicker, verdictStats, verdictTitle, type Verdict } from '../src/game/praise';
import { kill } from '../src/core/population';
import { world } from './helpers';

const stats = { births: 12, deaths: 5, arrivals: 6, departures: 0, trades: 4, healed: 3, toolsMade: 20, grainHarvested: 300, maxPop: 41, winters: 9, wolvesRepelled: 2, generations: 2 };
const won: Verdict = { won: true, village: 'Clairval', seed: 42, mapId: 'val', difficulty: 'rude', years: 9, stats, causes: [] };
const lost: Verdict = { ...won, won: false, years: 1, stats: { ...stats, births: 0, trades: 0, wolvesRepelled: 0, maxPop: 8, winters: 1 }, causes: ['grand âge', 'la faim', 'le froid', 'la faim'] };

describe('victoire', () => {
  it('6 à 8 surtitres distincts, qui changent d’une partie à l’autre', () => {
    expect(WIN_KICKERS.length).toBeGreaterThanOrEqual(6);
    expect(WIN_KICKERS.length).toBeLessThanOrEqual(8);
    expect(new Set(WIN_KICKERS).size).toBe(WIN_KICKERS.length);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) seen.add(verdictKicker({ ...won, seed }));
    expect(seen.size).toBe(WIN_KICKERS.length);
    // Même partie, même surtitre (l'écran peut être redessiné).
    expect(verdictKicker(won)).toBe(verdictKicker({ ...won }));
    expect(verdictTitle(won)).toBe('L’Aube de Clairval');
  });

  it('la phrase nomme ce que le joueur a accompli, avec ses chiffres', () => {
    expect(performanceLine(won)).toBe('9 hivers traversés, 12 naissances, jusqu’à 41 habitants sous votre garde.');
    expect(performanceLine({ ...won, years: 3 })).toContain('Phare allumé en 3 ans à peine');
    expect(performanceLine({ ...won, years: 0 })).not.toContain('Phare allumé');
    expect(performanceLine({ ...won, stats: { ...stats, generations: 4 } })).toBe('4 générations ont porté le chantier à travers 9 hivers.');
    expect(performanceLine({ ...won, stats: { ...stats, wolvesRepelled: 7 } })).toContain('7 loups repoussés');
    expect(performanceLine({ ...won, stats: { ...stats, trades: 12 } })).toContain('12 échanges conclus');
    expect(performanceLine({ ...won, stats: { ...stats, winters: 1, births: 1 } })).toBe('1 hiver traversé, 1 naissance, jusqu’à 41 habitants sous votre garde.');
  });

  it('la suite annonce le prochain défi : difficulté, puis vallée, puis mode libre', () => {
    expect(nextReward({ ...won, difficulty: 'douce' })).toContain('Rude');
    expect(nextReward(won)).toContain('Implacable');
    expect(nextReward({ ...won, difficulty: 'implacable' })).toContain('Lac des Brumes');
    expect(nextReward({ ...won, difficulty: 'implacable', mapId: 'lac' })).toContain('Hauts Plateaux');
    expect(nextReward({ ...won, difficulty: 'implacable', mapId: 'plateaux' })).toContain('mode libre');
  });

  it('cinq chiffres à la victoire', () => {
    expect(verdictStats(won).map(([k]) => k)).toEqual(['Population maximale', 'Naissances', 'Hivers', 'Échanges', 'Loups repoussés']);
  });
});

describe('échec', () => {
  it('court, et il dit pourquoi : la cause qui a le plus tué parmi les derniers décès', () => {
    expect(verdictKicker(lost)).toBe(DEFEAT_KICKER);
    expect(verdictTitle(lost)).toBe('Clairval n’est plus');
    expect(mainCause(lost.causes)).toBe('la faim');
    expect(performanceLine(lost)).toBe('La faim a emporté les derniers habitants : les réserves de vivres étaient vides. Clairval aura tenu 1 an.');
    expect(performanceLine({ ...lost, causes: ['le froid'], years: 0 })).toBe('Le froid a emporté les derniers habitants : ni toits ni bûches en suffisance. Clairval aura tenu moins d’un an.');
    expect(performanceLine({ ...lost, causes: [] })).toContain('Le dernier habitant s’en est allé.');
    expect(performanceLine(lost).length).toBeLessThan(140);
  });

  it('à égalité, la cause la plus récente l’emporte', () => {
    expect(mainCause(['la faim', 'le froid'])).toBe('le froid');
    expect(mainCause([])).toBeNull();
  });

  it('la suite donne un conseil lié à la cause, et l’écran n’aligne pas de zéros', () => {
    expect(nextReward(lost)).toContain('hutte de cueillette');
    expect(nextReward({ ...lost, causes: ['le froid'] })).toContain('billot de chauffe');
    expect(nextReward({ ...lost, causes: [] })).toContain('rallumez le feu');
    expect(verdictStats(lost)).toEqual([['Population maximale', 8], ['Hivers', 1]]);
  });

  it('chaque cause de décès du jeu a son explication et son conseil', () => {
    for (const cause of ['la faim', 'le froid', 'la fièvre', 'ses blessures', 'grand âge']) {
      expect(performanceLine({ ...lost, causes: [cause] }), cause).not.toContain('Le dernier habitant s’en est allé.');
      expect(nextReward({ ...lost, causes: [cause] }), cause).not.toContain('rallumez le feu');
    }
    // Les causes écrites par la simulation sont bien celles que l'on explique.
    const needs = readFileSync(new URL('../src/core/needs.ts', import.meta.url), 'utf8');
    for (const cause of ['la faim', 'le froid', 'la fièvre', 'ses blessures']) expect(needs).toContain(`return '${cause}'`);
    expect(readFileSync(new URL('../src/core/population.ts', import.meta.url), 'utf8')).toContain("kill(w, c, 'grand âge')");
  });

  it('les causes sont lues dans la chronique que la simulation écrit vraiment', () => {
    const w = world();
    w.log('Une caravane approche.', 'good');
    w.log('Le toit de la cabane fuit — rien de grave.', 'bad');
    const [a, b, c] = w.s.colonists;
    kill(w, a!, 'la faim');
    kill(w, b!, 'le froid');
    kill(w, c!, 'la faim');
    expect(deathCauses(w.s.log)).toEqual(['la faim', 'le froid', 'la faim']);
    expect(deathCauses(w.s.log, 2)).toEqual(['le froid', 'la faim']);
  });
});

describe('file d’arrivée', () => {
  it('une ligne toutes les 300 ms, la suite en dernier, rien en mouvement réduit', () => {
    expect(FILE_STEP_S).toBe(0.3);
    const css = readFileSync(new URL('../src/grille.css', import.meta.url), 'utf8');
    expect(css).toContain('animation-delay: calc(var(--i) * var(--file-step, 0.3s))');
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[^}]*\{[\s\S]*\.file \[style\*='--i'\] \{ animation: none; animation-delay: 0s; \}/);
    const ui = readFileSync(new URL('../src/ui/verdict.ts', import.meta.url), 'utf8');
    const order = ["testid: 'surtitre'", "testid: 'exploit'", "class: 'tally'", "testid: 'suite'", "class: 'actions'"].map((k) => ui.indexOf(k));
    expect(order.every((n) => n > 0)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
    // Les boutons ne sont pas dans la file : la célébration ne retient pas la main.
    expect(ui.slice(ui.indexOf("class: 'actions'"))).not.toContain('queued(');
  });
});
