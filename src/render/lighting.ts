import { BUILDINGS } from '../data/buildings';
import { calendar } from '../core/calendar';
import type { Building } from '../core/state';
import type { World } from '../core/world';
import type { Light } from './art/buildings';
import type { Camera } from './camera';

type Ctx = CanvasRenderingContext2D;

/** Nuit bleutée, fenêtres dorées et feux qui percent l'obscurité. */
export class Lighting {
  private canvas: HTMLCanvasElement | null = null;
  private lg: Ctx | null = null;

  draw(g: Ctx, cam: Camera, w: World, daylight: number, time: number, lightsOf: (b: Building) => Light[], quality: string): void {
    const cal = calendar(w.s.tick);
    const h = cal.hour;
    // Teinte dorée de l'aube et du crépuscule.
    const dusk = h > 16.5 && h < 21 ? Math.sin(((h - 16.5) / 4.5) * Math.PI) : h > 5 && h < 8.5 ? Math.sin(((h - 5) / 3.5) * Math.PI) * 0.7 : 0;
    if (dusk > 0.01) {
      g.fillStyle = `rgba(255,140,60,${0.13 * dusk})`;
      g.fillRect(0, 0, cam.viewW, cam.viewH);
    }
    if (w.hasEvent('blizzard')) {
      g.fillStyle = 'rgba(225,235,250,0.18)';
      g.fillRect(0, 0, cam.viewW, cam.viewH);
    }
    const dark = (1 - daylight) * 0.74;
    if (dark < 0.02) return;
    const scale = quality === 'basse' ? 0.33 : 0.5;
    const W = Math.ceil(cam.viewW * scale);
    const H = Math.ceil(cam.viewH * scale);
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.lg = this.canvas.getContext('2d');
    }
    const lc = this.canvas;
    const lg = this.lg!;
    if (lc.width !== W || lc.height !== H) {
      lc.width = W;
      lc.height = H;
    }
    lg.globalCompositeOperation = 'source-over';
    lg.clearRect(0, 0, W, H);
    lg.fillStyle = `rgba(10,16,42,${dark})`;
    lg.fillRect(0, 0, W, H);
    lg.globalCompositeOperation = 'destination-out';
    const S = cam.scale;
    const glows: { x: number; y: number; r: number; a: number }[] = [];
    const hole = (tx: number, ty: number, r: number, strength: number): void => {
      const p = cam.toScreen(tx, ty);
      if (p.x < -r * S || p.y < -r * S || p.x > cam.viewW + r * S || p.y > cam.viewH + r * S) return;
      const x = p.x * scale;
      const y = p.y * scale;
      const rr = r * S * scale;
      const gr = lg.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(0,0,0,${strength})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = gr;
      lg.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      glows.push({ x: p.x, y: p.y, r: r * S, a: strength });
    };
    const flicker = 0.9 + Math.sin(time * 11) * 0.05 + Math.sin(time * 7.3) * 0.05;
    for (const b of w.s.buildings) {
      if (!b.built) continue;
      const d = BUILDINGS[b.type];
      if (b.type === 'camp') {
        if (w.s.stock.wood > 0) hole(b.x + 1, b.y + 1.2, 4.2 * flicker, 0.95);
        continue;
      }
      if (b.fire > 0) hole(b.x + d.w / 2, b.y + d.h / 2, 5, 1);
      const lit = (d.housing && b.residents.length > 0) || b.workers.length > 0 || b.type === 'shrine' || b.type === 'lighthouse' || b.type === 'tavern';
      if (!lit) continue;
      for (const l of lightsOf(b)) {
        const r = l.kind === 'beacon' ? 7 : l.kind === 'forge' ? 1.8 : l.kind === 'fire' ? 2.2 : 1.5;
        hole(b.x + l.x, b.y + l.y, r * (l.kind === 'fire' ? flicker : 1), l.kind === 'window' ? 0.75 : 0.95);
      }
    }
    lg.globalCompositeOperation = 'source-over';
    g.drawImage(lc, 0, 0, cam.viewW, cam.viewH);
    // Halo chaud additif.
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const gl of glows) {
      const gr = g.createRadialGradient(gl.x, gl.y, 0, gl.x, gl.y, gl.r * 0.7);
      gr.addColorStop(0, `rgba(255,170,80,${0.32 * dark * gl.a})`);
      gr.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = gr;
      g.fillRect(gl.x - gl.r, gl.y - gl.r, gl.r * 2, gl.r * 2);
    }
    // Faisceau du Grand Phare.
    const ph = w.s.buildings.find((b) => b.type === 'lighthouse' && b.stage >= 3);
    if (ph) {
      const p = cam.toScreen(ph.x + 1.5, ph.y - 2.6);
      const a = time * 0.6;
      const len = S * 30;
      g.fillStyle = `rgba(255,230,160,${0.18 * dark})`;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x + Math.cos(a - 0.12) * len, p.y + Math.sin(a - 0.12) * len * 0.6);
      g.lineTo(p.x + Math.cos(a + 0.12) * len, p.y + Math.sin(a + 0.12) * len * 0.6);
      g.closePath();
      g.fill();
    }
    g.restore();
    if (cal.season === 3 && w.hasEvent('aurora')) {
      const gr = g.createLinearGradient(0, 0, 0, cam.viewH * 0.5);
      gr.addColorStop(0, `rgba(80,255,180,${0.18 * dark})`);
      gr.addColorStop(1, 'rgba(80,255,180,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, cam.viewW, cam.viewH * 0.5);
    }
  }
}
