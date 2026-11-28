import type { TreeSprite } from './art/nature';

/** Élément à dessiner, trié par profondeur : un simple sprite (arbre, buisson, rocher) ou un appel. */
export interface DrawItem {
  y: number;
  fn: (() => void) | null;
  spr: TreeSprite | null;
  x: number;
  py: number;
  k: number;
}

const byDepth = (a: DrawItem, b: DrawItem): number => a.y - b.y;

/**
 * Liste de dessin triée par profondeur, sans allocation par image une fois chauffée :
 * les éléments sont recyclés d'une image à l'autre, et les sprites simples
 * (les plus nombreux : arbres, buissons, rochers) n'ont pas besoin de fermeture.
 */
export class DrawList {
  private pool: DrawItem[] = [];
  private order: DrawItem[] = [];
  private n = 0;

  get size(): number {
    return this.n;
  }

  clear(): void {
    this.n = 0;
  }

  /** Sprite dont le point d'ancrage (ax, ay) tombe en (x, py) écran, à l'échelle k. */
  blit(y: number, spr: TreeSprite, x: number, py: number, k: number): void {
    const it = this.next();
    it.y = y;
    it.fn = null;
    it.spr = spr;
    it.x = x;
    it.py = py;
    it.k = k;
  }

  /** Dessin libre (bâtiment, habitant…). */
  call(y: number, fn: () => void): void {
    const it = this.next();
    it.y = y;
    it.fn = fn;
    it.spr = null;
  }

  /** Trie, dessine tout, puis vide la liste (les fermetures sont relâchées). */
  flush(g: CanvasRenderingContext2D): void {
    const order = this.order;
    order.length = this.n;
    for (let i = 0; i < this.n; i++) order[i] = this.pool[i]!;
    order.sort(byDepth);
    for (let i = 0; i < order.length; i++) {
      const it = order[i]!;
      if (it.fn) {
        it.fn();
        it.fn = null;
      } else if (it.spr) {
        const s = it.spr;
        const k = it.k;
        g.drawImage(s.canvas, it.x - s.ax * k, it.py - s.ay * k, (s.canvas.width as number) * k, (s.canvas.height as number) * k);
      }
    }
    this.n = 0;
  }

  private next(): DrawItem {
    let it = this.pool[this.n];
    if (!it) {
      it = { y: 0, fn: null, spr: null, x: 0, py: 0, k: 1 };
      this.pool.push(it);
    }
    this.n++;
    return it;
  }
}
