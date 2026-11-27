/**
 * A* sur grille 8-connexe avec tampons réutilisés (aucune allocation par
 * recherche hormis le chemin renvoyé). Coût 0 = infranchissable.
 */
export class PathFinder {
  private readonly g: Float32Array;
  private readonly f: Float32Array;
  private readonly parent: Int32Array;
  private readonly seen: Uint32Array;
  private readonly closed: Uint32Array;
  private readonly heap: Int32Array;
  private heapLen = 0;
  private gen = 1;
  expanded = 0;

  constructor(
    readonly w: number,
    readonly h: number,
    readonly cost: Float32Array,
  ) {
    const n = w * h;
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.heap = new Int32Array(n * 2);
  }

  /**
   * Cherche un chemin de (sx,sy) vers (tx,ty). Si `adj`, il suffit d'arriver
   * sur une case voisine de la cible (utile pour la roche ou un bâtiment).
   * Renvoie la liste des tuiles à parcourir (départ exclu) ou null.
   */
  find(sx: number, sy: number, tx: number, ty: number, adj = false, maxNodes = 6000): number[] | null {
    const { w, h, cost } = this;
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return null;
    const start = sy * w + sx;
    const goal = ty * w + tx;
    const isGoal = (i: number): boolean => {
      if (i === goal) return cost[goal]! > 0 || adj;
      if (!adj) return false;
      const x = i % w;
      const y = (i / w) | 0;
      return Math.abs(x - tx) <= 1 && Math.abs(y - ty) <= 1;
    };
    if (isGoal(start)) return [];
    if (!adj && cost[goal] === 0) return null;
    this.gen++;
    if (this.gen === 0xffffffff) {
      this.seen.fill(0);
      this.closed.fill(0);
      this.gen = 1;
    }
    const gen = this.gen;
    this.heapLen = 0;
    this.g[start] = 0;
    this.f[start] = heur(sx, sy, tx, ty);
    this.parent[start] = -1;
    this.seen[start] = gen;
    this.push(start);
    this.expanded = 0;
    while (this.heapLen > 0) {
      const cur = this.pop();
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (isGoal(cur)) return this.rebuild(cur, start);
      if (++this.expanded > maxNodes) return null;
      const cx = cur % w;
      const cy = (cur / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          let c = cost[ni]!;
          if (c === 0) {
            // Une cible bloquante (arbre abattu, roche) reste visée en mode « adj ».
            continue;
          }
          if (dx !== 0 && dy !== 0) {
            if (cost[cy * w + nx] === 0 || cost[ny * w + cx] === 0) continue;
            c *= Math.SQRT2;
          }
          const ng = this.g[cur]! + c;
          if (this.seen[ni] === gen && ng >= this.g[ni]!) continue;
          this.seen[ni] = gen;
          this.g[ni] = ng;
          this.f[ni] = ng + heur(nx, ny, tx, ty);
          this.parent[ni] = cur;
          this.push(ni);
        }
      }
    }
    return null;
  }

  private rebuild(end: number, start: number): number[] {
    const out: number[] = [];
    let c = end;
    while (c !== start && c !== -1) {
      out.push(c);
      c = this.parent[c]!;
    }
    out.reverse();
    return out;
  }

  private push(i: number): void {
    const heap = this.heap;
    if (this.heapLen >= heap.length) return;
    let n = this.heapLen++;
    heap[n] = i;
    const fi = this.f[i]!;
    while (n > 0) {
      const p = (n - 1) >> 1;
      const pi = heap[p]!;
      if (this.f[pi]! <= fi) break;
      heap[n] = pi;
      heap[p] = i;
      n = p;
    }
  }

  private pop(): number {
    const heap = this.heap;
    const top = heap[0]!;
    const last = heap[--this.heapLen]!;
    if (this.heapLen > 0) {
      heap[0] = last;
      let n = 0;
      const fl = this.f[last]!;
      for (;;) {
        const l = n * 2 + 1;
        const r = l + 1;
        let m = n;
        let fm = fl;
        if (l < this.heapLen && this.f[heap[l]!]! < fm) {
          m = l;
          fm = this.f[heap[l]!]!;
        }
        if (r < this.heapLen && this.f[heap[r]!]! < fm) m = r;
        if (m === n) break;
        heap[n] = heap[m]!;
        heap[m] = last;
        n = m;
      }
    }
    return top;
  }
}

function heur(x: number, y: number, tx: number, ty: number): number {
  const dx = Math.abs(x - tx);
  const dy = Math.abs(y - ty);
  // Heuristique octile, pondérée par le coût minimal (route = 0.6).
  return 0.6 * (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy));
}
