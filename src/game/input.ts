import type { Camera } from '../render/camera';

export interface InputHandlers {
  tap(sx: number, sy: number, touch: boolean): void;
  hover(sx: number, sy: number): void;
  /** Glisser avec l'outil chemin : renvoie vrai si le glisser est consommé (pas de déplacement de caméra). */
  dragStart(sx: number, sy: number): boolean;
  dragMove(sx: number, sy: number): void;
  dragEnd(): void;
  key(e: KeyboardEvent): void;
  /** Faux quand une fenêtre a la main : les flèches ne déplacent plus la carte derrière elle. */
  canPan(): boolean;
  /** La carte vient de défiler au clavier. */
  panned?(): void;
}

interface Ptr {
  touch: boolean;
  x: number;
  y: number;
  sx: number;
  sy: number;
}

/** Souris, toucher et clavier : déplacement, zoom pincé, toucher pour agir. */
export class Input {
  private ptrs = new Map<number, Ptr>();
  private moved = false;
  private dragging = false;
  private pinchDist = 0;
  private pinchMid = { x: 0, y: 0 };
  private keysDown = new Set<string>();
  private disposers: (() => void)[] = [];

  constructor(
    private el: HTMLElement,
    private cam: () => Camera,
    private hd: InputHandlers,
  ) {
    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void => {
      el.addEventListener(t, f as EventListener, opts);
      this.disposers.push(() => el.removeEventListener(t, f as EventListener));
    };
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e, true));
    on('wheel', (e) => this.wheel(e), { passive: false });
    on('contextmenu', (e) => e.preventDefault());
    const kd = (e: KeyboardEvent): void => {
      // Champ de saisie, curseur ou case à cocher : seule Échap (fermer la fenêtre) lui échappe.
      if ((e.target as HTMLElement)?.tagName === 'INPUT' && e.key !== 'Escape') return;
      if (hd.canPan()) this.keysDown.add(e.key.toLowerCase());
      hd.key(e);
    };
    const ku = (e: KeyboardEvent): void => void this.keysDown.delete(e.key.toLowerCase());
    // Fenêtre quittée (Alt+Tab, onglet caché) touche enfoncée : son relâchement n'arrivera jamais ici.
    const forget = (): void => this.keysDown.clear();
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', forget);
    document.addEventListener('visibilitychange', forget);
    this.disposers.push(
      () => window.removeEventListener('keydown', kd),
      () => window.removeEventListener('keyup', ku),
      () => window.removeEventListener('blur', forget),
      () => document.removeEventListener('visibilitychange', forget),
    );
  }

  dispose(): void {
    for (const d of this.disposers) d();
  }

  /** Déplacement continu au clavier (flèches / ZQSD). */
  tick(dt: number): void {
    const k = this.keysDown;
    if (k.size === 0) return;
    if (!this.hd.canPan()) {
      k.clear();
      return;
    }
    let dx = 0;
    let dy = 0;
    if (k.has('arrowleft') || k.has('q') || k.has('a')) dx -= 1;
    if (k.has('arrowright') || k.has('d')) dx += 1;
    if (k.has('arrowup') || k.has('z') || k.has('w')) dy -= 1;
    if (k.has('arrowdown') || k.has('s')) dy += 1;
    if (dx || dy) {
      this.cam().pan(-dx * 700 * dt, -dy * 700 * dt);
      this.hd.panned?.();
    }
  }

  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent): void {
    const p = this.local(e);
    this.el.setPointerCapture?.(e.pointerId);
    this.ptrs.set(e.pointerId, { touch: e.pointerType !== 'mouse', x: p.x, y: p.y, sx: p.x, sy: p.y });
    if (this.ptrs.size === 1) {
      this.moved = false;
      this.dragging = false;
    } else if (this.ptrs.size === 2) {
      if (this.dragging) this.hd.dragEnd();
      this.dragging = false;
      this.moved = true;
      const [a, b] = [...this.ptrs.values()] as [Ptr, Ptr];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }

  private move(e: PointerEvent): void {
    const p = this.local(e);
    const ptr = this.ptrs.get(e.pointerId);
    if (!ptr) {
      if (e.pointerType === 'mouse') this.hd.hover(p.x, p.y);
      return;
    }
    const dx = p.x - ptr.x;
    const dy = p.y - ptr.y;
    ptr.x = p.x;
    ptr.y = p.y;
    if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()] as [Ptr, Ptr];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const cam = this.cam();
      if (this.pinchDist > 0) cam.zoomAt(dist / this.pinchDist, mid.x, mid.y);
      cam.pan(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y);
      this.pinchDist = dist;
      this.pinchMid = mid;
      return;
    }
    if (!this.moved && Math.hypot(p.x - ptr.sx, p.y - ptr.sy) > 7) {
      this.moved = true;
      this.dragging = this.hd.dragStart(ptr.sx, ptr.sy);
    }
    if (this.dragging) this.hd.dragMove(p.x, p.y);
    else if (this.moved) this.cam().pan(dx, dy);
    if (e.pointerType === 'mouse') this.hd.hover(p.x, p.y);
  }

  private up(e: PointerEvent, cancel = false): void {
    const ptr = this.ptrs.get(e.pointerId);
    this.ptrs.delete(e.pointerId);
    if (!ptr) return;
    if (this.dragging && this.ptrs.size === 0) {
      this.dragging = false;
      this.hd.dragEnd();
      return;
    }
    if (!cancel && !this.moved && this.ptrs.size === 0) this.hd.tap(ptr.x, ptr.y, ptr.touch);
    if (this.ptrs.size < 2) this.pinchDist = 0;
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.local(e);
    this.cam().zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  }
}
