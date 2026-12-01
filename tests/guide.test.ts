// Premier geste guidé : ce que la main désigne selon l'état, et le drapeau qui l'empêche de revenir.
import { describe, expect, it } from 'vitest';
import { findSpot } from '../src/core/bot';
import { Commands } from '../src/core/commands';
import { saveToSlot } from '../src/core/save';
import { BUILDINGS } from '../src/data/buildings';
import { COMFORT, FIRST_BUILDING, HAND_PATH, HAND_REACH, cameraFor, guideAnchor, guideCaption, guideDone, guideStep, guideTarget, inComfortZone, type GuideInput } from '../src/game/guide-step';
import { PROFILE_KEY, loadProfile, saveProfile } from '../src/game/profile';
import { memStore, world } from './helpers';

const base: GuideInput = { done: false, enabled: true, placed: 0, modal: false, drawerOpen: false, tab: 'habitat', mode: { k: 'none' }, ghost: null, spot: { x: 30, y: 30 }, coarse: true };
const at = (o: Partial<GuideInput>) => guideStep({ ...base, ...o });

describe('premier geste : ce que la main désigne', () => {
  it('une étape à la fois : « Bâtir », la cabane, la clairière, puis l’aperçu', () => {
    expect(at({})).toEqual({ kind: 'outil' });
    expect(at({ drawerOpen: true })).toEqual({ kind: 'fiche', type: 'hut' });
    expect(at({ mode: { k: 'build', type: 'hut' } })).toEqual({ kind: 'viser', x: 31, y: 31 });
    expect(at({ mode: { k: 'build', type: 'hut' }, ghost: { x: 40, y: 20, ok: true } })).toEqual({ kind: 'poser', x: 41, y: 21 });
  });

  it('le tiroir ouvert sur une autre famille : la main ramène à l’onglet de la cabane', () => {
    expect(at({ drawerOpen: true, tab: 'vivres' })).toEqual({ kind: 'onglet', tab: BUILDINGS[FIRST_BUILDING].group });
    expect(guideTarget({ kind: 'onglet', tab: 'habitat' })).toBe('[data-testid="tab-habitat"]');
  });

  it('un aperçu mal placé (rouge) ne se confirme pas : la main remontre la clairière', () => {
    expect(at({ mode: { k: 'build', type: 'hut' }, ghost: { x: 40, y: 20, ok: false } })).toEqual({ kind: 'viser', x: 31, y: 31 });
  });

  it('à la souris, un clic bâtit tout de suite : pas d’étape « aperçu »', () => {
    expect(at({ coarse: false, mode: { k: 'build', type: 'hut' }, ghost: { x: 40, y: 20, ok: true } })).toEqual({ kind: 'viser', x: 31, y: 31 });
  });

  it('un autre bâtiment choisi : la main l’accompagne jusqu’à la pose, sans imposer d’endroit', () => {
    expect(at({ mode: { k: 'build', type: 'woodcutter' } })).toBeNull();
    const d = BUILDINGS.woodcutter;
    expect(at({ mode: { k: 'build', type: 'woodcutter' }, ghost: { x: 10, y: 10, ok: true } })).toEqual({ kind: 'poser', x: 10 + d.w / 2, y: 10 + d.h / 2 });
  });

  it('la main se tait : geste déjà fait, premier bâtiment posé, conseils coupés, fenêtre ouverte, autre outil en main', () => {
    expect(at({ done: true })).toBeNull();
    expect(at({ placed: 1 })).toBeNull();
    expect(at({ enabled: false })).toBeNull();
    expect(at({ modal: true })).toBeNull();
    expect(at({ mode: { k: 'road' } })).toBeNull();
    expect(at({ mode: { k: 'demolish' } })).toBeNull();
    expect(at({ mode: { k: 'build', type: 'hut' }, spot: null })).toBeNull();
    expect(guideDone(0)).toBe(false);
    expect(guideDone(1)).toBe(true);
  });

  it('cibles et consignes : des boutons qui existent, une seule consigne écrite (« Bâtir »)', () => {
    expect(guideTarget({ kind: 'outil' })).toBe('[data-testid="tool-build"]');
    expect(guideTarget({ kind: 'fiche', type: 'hut' })).toBe('[data-testid="bcard-hut"]');
    expect(guideTarget({ kind: 'viser', x: 1, y: 1 })).toBeNull();
    expect(guideTarget({ kind: 'poser', x: 1, y: 1 })).toBeNull();
    expect(guideCaption({ kind: 'outil' })).toContain('« Bâtir »');
    expect(guideCaption({ kind: 'fiche', type: 'hut' })).toBeNull();
    expect(guideCaption({ kind: 'viser', x: 1, y: 1 })).toBeNull();
    expect(HAND_PATH.startsWith('M')).toBe(true);
    for (const s of [{ kind: 'outil' }, { kind: 'fiche', type: 'hut' }] as const) {
      const a = guideAnchor(s);
      expect(a.fx).toBeGreaterThan(0);
      expect(a.fx).toBeLessThan(1);
      expect(a.fy).toBeGreaterThan(0);
      expect(a.fy).toBeLessThan(1);
    }
    expect(HAND_REACH).toBeGreaterThanOrEqual(52);
  });

  it('une vraie vallée offre un emplacement où la première cabane se pose, et le chapitre 1 la demande', () => {
    for (const mapId of ['val', 'lac', 'plateaux'] as const) {
      const w = world({ mapId, seed: 7 });
      const spot = findSpot(w, FIRST_BUILDING);
      expect(spot, mapId).not.toBeNull();
      expect(Commands.canBuild(w, FIRST_BUILDING, spot!.x, spot!.y).ok, mapId).toBe(true);
      expect(w.has(BUILDINGS[FIRST_BUILDING].cost), 'de quoi payer la première cabane').toBe(true);
      expect(Commands.build(w, FIRST_BUILDING, spot!.x, spot!.y)).toBeTruthy();
      expect(guideDone(w.s.buildings.filter((b) => b.type !== 'camp').length)).toBe(true);
    }
  });

  it('l’emplacement conseillé est ramené dans la zone libre d’interface d’un téléphone', () => {
    expect(inComfortZone({ x: 206, y: 500 }, 412, 915)).toBe(true);
    expect(inComfortZone({ x: 206, y: 150 }, 412, 915)).toBe(false); // sous le chapitre
    expect(inComfortZone({ x: 206, y: 850 }, 412, 915)).toBe(false); // sous la barre d'outils
    expect(inComfortZone({ x: 10, y: 500 }, 412, 915)).toBe(false);
    const scale = 40;
    const c = cameraFor({ x: 30, y: 30 }, 412, 915, scale);
    // Projection de la caméra : écran = (monde - centre) × échelle + moitié de la vue.
    const sx = (30 - c.x) * scale + 412 / 2;
    const sy = (30 - c.y) * scale + 915 / 2;
    expect(sx).toBeCloseTo(412 * COMFORT.cx);
    expect(sy).toBeCloseTo(915 * COMFORT.cy);
    expect(inComfortZone({ x: sx, y: sy }, 412, 915)).toBe(true);
  });
});

describe('profil du joueur : la main ne revient pas', () => {
  it('appareil neuf : le premier geste reste à faire ; une fois fait, il est retenu', () => {
    const store = memStore();
    expect(loadProfile(store)).toEqual({ v: 1, premierGeste: false });
    expect(saveProfile(store, { v: 1, premierGeste: true })).toBe(true);
    expect(JSON.parse(store.data.get(PROFILE_KEY)!)).toEqual({ v: 1, premierGeste: true });
    expect(loadProfile(store).premierGeste).toBe(true);
  });

  it('migration : un appareil d’avant la 1.2.0 qui garde une partie ou un conseil lu ne revoit pas la main', () => {
    const withSave = memStore();
    saveToSlot(withSave, '2', world());
    expect(loadProfile(withSave)).toEqual({ v: 1, premierGeste: true });
    const withTips = memStore();
    withTips.setItem('kevaube.tips', '["start"]');
    expect(loadProfile(withTips).premierGeste).toBe(true);
    const emptyTips = memStore();
    emptyTips.setItem('kevaube.tips', '[]');
    expect(loadProfile(emptyTips).premierGeste).toBe(false);
  });

  it('profil illisible, vide ou venu d’une version plus récente : jamais d’erreur', () => {
    const store = memStore();
    store.setItem(PROFILE_KEY, '{pas du json');
    expect(loadProfile(store)).toEqual({ v: 1, premierGeste: false });
    store.setItem(PROFILE_KEY, 'null');
    expect(loadProfile(store).premierGeste).toBe(false);
    store.setItem(PROFILE_KEY, '{"v":0,"premierGeste":true}');
    expect(loadProfile(store).premierGeste).toBe(false);
    store.setItem(PROFILE_KEY, '{"v":3,"premierGeste":true,"autre":1}');
    expect(loadProfile(store)).toEqual({ v: 1, premierGeste: true });
    store.setItem('kevaube.tips', '{cassé');
    store.removeItem(PROFILE_KEY);
    expect(loadProfile(store).premierGeste).toBe(false);
  });

  it('stockage plein ou bloqué : l’écriture échoue sans bruit', () => {
    const store = memStore();
    store.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(saveProfile(store, { v: 1, premierGeste: true })).toBe(false);
  });
});
