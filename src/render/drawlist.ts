import type { TreeSprite } from './art/nature';

/** Sortes d'éléments : sprite simple, appel libre, ou objet confié au peintre (bâtiment, habitant…). */
export const SPRITE = 0;
export const CALL = 1;

/** Élément à dessiner, trié par profondeur. Tous les champs sont recyclés d'une image à l'autre. */
export interface DrawItem {
  y: number;
  /** SPRITE, CALL, ou une sorte propre au peintre (≥ 2). */
  kind: number;
  fn: (() => void) | null;
  spr: TreeSprite | null;
  /** Objets de référence pour le peintre (bâtiment et son sprite, habitant et sa coiffe…). */
  ref: unknown;
  ref2: unknown;
  x: number;
  py: number;
  k: number;
  flag: boolean;
}

/** Dessine les éléments de sorte ≥ 2 : une seule fonction, créée une fois, pour toutes les images. */
export type Painter = (it: DrawItem) => void;

// Résultat entier (-1, 0, 1) : un écart flottant renvoyé au tri serait mis en boîte à chaque comparaison.
const byDepth = (a: DrawItem, b: DrawItem): number => (a.y < b.y ? -1 : a.y > b.y ? 1 : 0);

/**
 * Liste de dessin triée par profondeur, sans allocation par image une fois chauffée :
 * les éléments sont recyclés d'une image à l'autre, et ni les sprites simples
 * (arbres, buissons, rochers) ni les objets confiés au peintre (bâtiments, habitants, loups)
 * n'ont besoin de fermeture.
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
    const it = this.next(y, SPRITE);
    it.spr = spr;
    it.x = x;
    it.py = py;
    it.k = k;
  }

  /** Objet confié au peintre, sans fermeture : `kind` ≥ 2 dit comment le dessiner. */
  obj(y: number, kind: number, ref: unknown, ref2: unknown, x: number, py: number, k = 1, flag = false): void {
    const it = this.next(y, kind);
    it.ref = ref;
    it.ref2 = ref2;
    it.x = x;
    it.py = py;
    it.k = k;
    it.flag = flag;
  }

  /** Dessin libre par fermeture (cas rares ; le rendu courant passe par `obj`). */
  call(y: number, fn: () => void): void {
    this.next(y, CALL).fn = fn;
  }

  /** Trie, dessine tout, puis vide la liste (références relâchées). */
  flush(g: CanvasRenderingContext2D, paint?: Painter): void {
    const order = this.order;
    order.length = this.n;
    for (let i = 0; i < this.n; i++) order[i] = this.pool[i]!;
    order.sort(byDepth);
    for (let i = 0; i < order.length; i++) {
      const it = order[i]!;
      if (it.kind === SPRITE) {
        const s = it.spr!;
        const k = it.k;
        g.drawImage(s.canvas, it.x - s.ax * k, it.py - s.ay * k, (s.canvas.width as number) * k, (s.canvas.height as number) * k);
      } else if (it.kind === CALL) {
        it.fn!();
      } else if (paint) {
        paint(it);
      }
      it.fn = null;
      it.spr = null;
      it.ref = null;
      it.ref2 = null;
    }
    this.n = 0;
  }

  private next(y: number, kind: number): DrawItem {
    let it = this.pool[this.n];
    if (!it) {
      it = { y: 0, kind: SPRITE, fn: null, spr: null, ref: null, ref2: null, x: 0, py: 0, k: 1, flag: false };
      this.pool.push(it);
    }
    this.n++;
    it.y = y;
    it.kind = kind;
    return it;
  }
}
