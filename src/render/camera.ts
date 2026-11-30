/** Caméra 2D : position du centre (en tuiles) et zoom (pixels CSS par tuile). */
export const TILE = 32;

export class Camera {
  x = 36;
  y = 36;
  zoom = 1.2;
  minZoom = 0.45;
  maxZoom = 3;
  viewW = 800;
  viewH = 600;

  constructor(
    public mapW: number,
    public mapH: number,
  ) {}

  get scale(): number {
    return TILE * this.zoom;
  }

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
    this.clamp();
  }

  toScreen(tx: number, ty: number): { x: number; y: number } {
    return { x: (tx - this.x) * this.scale + this.viewW / 2, y: (ty - this.y) * this.scale + this.viewH / 2 };
  }

  /** Abscisse écran d'une abscisse monde, sans allocation (boucles par tuile). */
  sx(tx: number): number {
    return (tx - this.x) * this.scale + this.viewW / 2;
  }

  /** Ordonnée écran d'une ordonnée monde, sans allocation. */
  sy(ty: number): number {
    return (ty - this.y) * this.scale + this.viewH / 2;
  }

  toWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.viewW / 2) / this.scale + this.x, y: (sy - this.viewH / 2) / this.scale + this.y };
  }

  /** Centre la vue sur un point du monde (en tuiles), sans sortir de la carte. */
  centerOn(tx: number, ty: number): void {
    this.x = tx;
    this.y = ty;
    this.clamp();
  }

  pan(dxPx: number, dyPx: number): void {
    this.x -= dxPx / this.scale;
    this.y -= dyPx / this.scale;
    this.clamp();
  }

  zoomAt(factor: number, sx: number, sy: number): void {
    const before = this.toWorld(sx, sy);
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    const after = this.toWorld(sx, sy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
    this.clamp();
  }

  clamp(): void {
    const halfW = this.viewW / 2 / this.scale;
    const halfH = this.viewH / 2 / this.scale;
    const m = 2;
    this.x = halfW * 2 >= this.mapW + m * 2 ? this.mapW / 2 : Math.max(halfW - m, Math.min(this.mapW + m - halfW, this.x));
    this.y = halfH * 2 >= this.mapH + m * 2 ? this.mapH / 2 : Math.max(halfH - m, Math.min(this.mapH + m - halfH, this.y));
  }

  /** Rectangle de tuiles visibles (avec marge). */
  visible(margin = 2): { x0: number; y0: number; x1: number; y1: number } {
    const a = this.toWorld(0, 0);
    const b = this.toWorld(this.viewW, this.viewH);
    return {
      x0: Math.max(0, Math.floor(a.x) - margin),
      y0: Math.max(0, Math.floor(a.y) - margin),
      x1: Math.min(this.mapW - 1, Math.ceil(b.x) + margin),
      y1: Math.min(this.mapH - 1, Math.ceil(b.y) + margin),
    };
  }
}
