import { describe, expect, it } from 'vitest';
import { FixedStep, FrameBudget, MAX_FRAME_DT, MAX_STEPS_PER_FRAME, TICKS_PER_SECOND, dprCap, effectiveDpr, initialQuality } from '../src/game/clock';

describe('pas fixe', () => {
  it('joue 10 tics par seconde à vitesse ×1', () => {
    const c = new FixedStep();
    let n = 0;
    for (let i = 0; i < 600; i++) n += c.advance(1 / 60, 1);
    // À l'arrondi flottant près (le reste est conservé pour l'image suivante).
    expect(Math.abs(n - TICKS_PER_SECOND * 10)).toBeLessThanOrEqual(1);
  });
  it('la vitesse multiplie le rythme', () => {
    const a = new FixedStep();
    const b = new FixedStep();
    let na = 0;
    let nb = 0;
    for (let i = 0; i < 120; i++) {
      na += a.advance(1 / 60, 1);
      nb += b.advance(1 / 60, 8);
    }
    expect(Math.abs(nb - na * 8)).toBeLessThanOrEqual(8);
  });
  it('en pause, rien ne bouge et rien ne s’accumule', () => {
    const c = new FixedStep();
    expect(c.advance(5, 0)).toBe(0);
    expect(c.advance(1 / 60, 1)).toBe(0);
  });
  it('un gros trou (retour d’onglet) ne déclenche pas de rattrapage', () => {
    const c = new FixedStep();
    expect(c.advance(3600, 1)).toBe(Math.floor(MAX_FRAME_DT * TICKS_PER_SECOND));
  });
  it('plafonne le nombre de tics par image', () => {
    const c = new FixedStep();
    for (let i = 0; i < 100; i++) expect(c.advance(MAX_FRAME_DT, 1000)).toBeLessThanOrEqual(MAX_STEPS_PER_FRAME);
  });
  it('ignore les durées négatives ou invalides', () => {
    const c = new FixedStep();
    expect(c.advance(-1, 1)).toBe(0);
    expect(c.advance(Number.NaN, 1)).toBe(0);
  });
  it('reset efface l’accumulé', () => {
    const c = new FixedStep();
    c.advance(0.09, 1);
    c.reset();
    expect(c.advance(0.01, 1)).toBe(0);
  });
});

describe('densité de pixels', () => {
  it('est plafonnée selon la qualité', () => {
    expect(dprCap('basse')).toBe(1);
    expect(dprCap('moyenne')).toBe(1.5);
    expect(dprCap('haute')).toBe(2);
    expect(effectiveDpr('haute', 3)).toBe(2);
    expect(effectiveDpr('moyenne', 3)).toBe(1.5);
    expect(effectiveDpr('haute', 1)).toBe(1);
    expect(effectiveDpr('haute', 0)).toBe(1);
  });
});

describe('qualité', () => {
  it('auto choisit moyenne sur un petit appareil modeste', () => {
    expect(initialQuality('auto', 4, 390)).toBe('moyenne');
    expect(initialQuality('auto', 8, 390)).toBe('haute');
    expect(initialQuality('auto', 4, 1366)).toBe('haute');
    expect(initialQuality('basse', 16, 2000)).toBe('basse');
  });
  it('baisse d’un cran quand le rendu est trop lent, jamais sous basse', () => {
    const b = new FrameBudget(14, 10);
    let q: 'haute' | 'moyenne' | 'basse' = 'haute';
    const feed = (ms: number): void => {
      for (let i = 0; i < 10; i++) {
        const r = b.add(ms, q);
        if (r) q = r;
      }
    };
    feed(5);
    expect(q).toBe('haute');
    feed(20);
    expect(q).toBe('moyenne');
    feed(20);
    expect(q).toBe('basse');
    feed(40);
    expect(q).toBe('basse');
  });
  it('ne décide qu’au bout de la fenêtre', () => {
    const b = new FrameBudget(14, 90);
    for (let i = 0; i < 89; i++) expect(b.add(100, 'haute')).toBeNull();
    expect(b.add(100, 'haute')).toBe('moyenne');
  });
});
