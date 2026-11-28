import { describe, expect, it } from 'vitest';
import { DrawList } from '../src/render/drawlist';

function fakeCtx(): { calls: number[][]; g: CanvasRenderingContext2D } {
  const calls: number[][] = [];
  const g = { drawImage: (_c: unknown, x: number, y: number, w: number, h: number) => calls.push([x, y, w, h]) } as unknown as CanvasRenderingContext2D;
  return { calls, g };
}

const spr = (id: number) => ({ canvas: { width: 10, height: 20, id } as unknown as HTMLCanvasElement, ax: 5, ay: 20 });

describe('liste de dessin', () => {
  it('dessine du plus lointain au plus proche', () => {
    const list = new DrawList();
    const { g } = fakeCtx();
    const seen: number[] = [];
    list.call(3, () => seen.push(3));
    list.call(1, () => seen.push(1));
    list.call(2, () => seen.push(2));
    list.flush(g);
    expect(seen).toEqual([1, 2, 3]);
  });
  it('place un sprite par son ancre, à l’échelle', () => {
    const list = new DrawList();
    const { g, calls } = fakeCtx();
    list.blit(0, spr(1), 100, 200, 2);
    list.flush(g);
    expect(calls).toEqual([[90, 160, 20, 40]]);
  });
  it('mélange sprites et appels dans le bon ordre', () => {
    const list = new DrawList();
    const { g, calls } = fakeCtx();
    const order: string[] = [];
    list.blit(2, spr(1), 0, 0, 1);
    list.call(1, () => order.push(`appel après ${calls.length} sprite(s)`));
    list.flush(g);
    expect(order).toEqual(['appel après 0 sprite(s)']);
    expect(calls).toHaveLength(1);
  });
  it('se vide après chaque image et recycle ses éléments', () => {
    const list = new DrawList();
    const { g, calls } = fakeCtx();
    for (let frame = 0; frame < 3; frame++) {
      for (let i = 0; i < 50; i++) list.blit(i, spr(i), i, i, 1);
      expect(list.size).toBe(50);
      list.flush(g);
      expect(list.size).toBe(0);
    }
    expect(calls).toHaveLength(150);
  });
});
