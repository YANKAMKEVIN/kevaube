import { describe, expect, it } from 'vitest';
import { Controls, type ControlsHost } from '../src/game/controls';
import { findSpot } from '../src/core/bot';
import { BUILDINGS } from '../src/data/buildings';
import { Camera } from '../src/render/camera';
import type { Renderer } from '../src/render/renderer';
import type { Mode, Selection } from '../src/game/types';
import { world } from './helpers';

/** Jeu minimal pour piloter les commandes sans navigateur : vraie simulation, vraie caméra. */
function setup() {
  const w = world();
  const cam = new Camera(w.w, w.h);
  cam.resize(1200, 800);
  const hints: (string | null)[] = [];
  const host = {
    world: w,
    speed: 1,
    mode: { k: 'none' } as Mode,
    selection: null as Selection,
    renderer: { cam, pick: () => ({}) } as unknown as Renderer,
    hud: { hint: (t: string | null) => hints.push(t), toast: () => {}, closeDrawer: () => {} },
    options: { music: 0, sfx: 0, quality: 'auto', autosave: false, tutorial: false },
    inGame: () => true,
    modalOpen: () => false,
    togglePause: () => {},
    setSpeed: () => {},
    setMode(m: Mode) {
      host.mode = m;
      controls.resetGesture();
    },
    select(s: Selection) {
      host.selection = s;
    },
    focus: () => {},
    openModal: () => {},
    closeModal: () => {},
    saveTo: () => true,
    quitToTitle: () => {},
    sfx: () => {},
    setOptions: () => {},
  };
  const controls = new Controls(host as unknown as ControlsHost);
  const key = (k: string) => controls.onKey({ key: k, target: null, preventDefault() {} } as unknown as KeyboardEvent);
  return { w, cam, host, controls, key, hints };
}

describe('bâtir au clavier', () => {
  it('Entrée vise d’abord au centre de l’écran, puis pose le bâtiment sous l’aperçu', () => {
    const { w, cam, host, controls, key, hints } = setup();
    const spot = findSpot(w, 'hut')!;
    const d = BUILDINGS.hut;
    cam.centerOn(spot.x + d.w / 2, spot.y + d.h / 2);
    host.setMode({ k: 'build', type: 'hut' });
    const n = w.s.buildings.length;
    key('Enter');
    expect(controls.aimingWithKeys).toBe(true);
    expect(w.s.buildings.length).toBe(n);
    expect(hints.at(-1)).toMatch(/Entrée/);
    const ghost = controls.overlay().ghost!;
    expect({ x: ghost.x, y: ghost.y }).toEqual({ x: spot.x, y: spot.y });
    expect(ghost.ok).toBe(true);
    key('Enter');
    expect(w.s.buildings.length).toBe(n + 1);
    const b = w.s.buildings.at(-1)!;
    expect([b.type, b.x, b.y]).toEqual(['hut', spot.x, spot.y]);
  });

  it('l’aperçu suit la caméra déplacée au clavier', () => {
    const { cam, host, controls } = setup();
    host.setMode({ k: 'build', type: 'hut' });
    controls.aimWithKeys();
    const a = controls.overlay().ghost!;
    const ax = a.x;
    cam.pan(-cam.scale * 3, 0);
    const b = controls.overlay().ghost!;
    expect(b.x).toBe(ax + 3);
  });

  it('la souris reprend la main : la visée au clavier s’arrête', () => {
    const { host, controls } = setup();
    host.setMode({ k: 'build', type: 'hut' });
    controls.aimWithKeys();
    controls.onHover(10, 10);
    expect(controls.aimingWithKeys).toBe(false);
  });

  it('sans bâtiment en main, Entrée et les flèches ne posent rien', () => {
    const { w, controls, key } = setup();
    const n = w.s.buildings.length;
    controls.aimWithKeys();
    key('Enter');
    expect(controls.aimingWithKeys).toBe(false);
    expect(w.s.buildings.length).toBe(n);
  });

  it('changer d’outil oublie la visée au clavier', () => {
    const { host, controls } = setup();
    host.setMode({ k: 'build', type: 'hut' });
    controls.aimWithKeys();
    host.setMode({ k: 'build', type: 'woodcutter' });
    expect(controls.aimingWithKeys).toBe(false);
  });
});

describe('caméra', () => {
  it('centerOn centre la vue sans sortir de la carte', () => {
    const cam = new Camera(72, 72);
    cam.resize(800, 600);
    cam.centerOn(30, 40);
    expect([cam.x, cam.y]).toEqual([30, 40]);
    cam.centerOn(-50, 999);
    expect(cam.x).toBeGreaterThan(0);
    expect(cam.y).toBeLessThan(72);
  });
});
