import { calendar } from '../core/calendar';
import type { Building } from '../core/state';
import type { World } from '../core/world';
import { h01 } from './art/draw';
import type { Camera } from './camera';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: 0 | 1 | 2 | 3 | 4;
  size: number;
}

const SNOW = 0;
const RAIN = 1;
const LEAF = 2;
const FIREFLY = 3;
const SMOKE = 4;

/** Particules d'ambiance : neige, pluie, feuilles, lucioles, fumées. */
export class Weather {
  private ps: Particle[] = [];
  private screen: Particle[] = [];
  private smokeBudget = 0;

  smoke(tx: number, ty: number, n: number): void {
    if (this.smokeBudget <= 0 || this.ps.length > 260) return;
    if (Math.random() > 0.08 * n) return;
    this.smokeBudget--;
    this.ps.push({ x: tx + (Math.random() - 0.5) * 0.2, y: ty, vx: 0.15 + Math.random() * 0.1, vy: -0.35 - Math.random() * 0.2, life: 0, max: 3 + Math.random() * 2, kind: SMOKE, size: 0.12 + Math.random() * 0.08 });
  }

  chimney(b: Building, w: World): boolean {
    return b.heated && w.temperature() < 12;
  }

  draw(g: CanvasRenderingContext2D, cam: Camera, w: World, time: number, dt: number, quality: string): void {
    this.smokeBudget = quality === 'basse' ? 2 : 6;
    const cal = calendar(w.s.tick);
    const day = cal.day;
    const rainy = (cal.season === 0 || cal.season === 2) && h01(day, 77) < 0.28;
    const snowing = cal.season === 3 && (w.hasEvent('blizzard') || h01(day, 78) < 0.5);
    const max = quality === 'basse' ? 60 : quality === 'moyenne' ? 140 : 240;
    const target = snowing ? (w.hasEvent('blizzard') ? max : max * 0.5) : rainy ? max * 0.6 : cal.season === 2 ? 18 : cal.season === 1 && (cal.hour > 20 || cal.hour < 4) ? 30 : 0;
    const kind = snowing ? SNOW : rainy ? RAIN : cal.season === 2 ? LEAF : FIREFLY;
    const sp = this.screen;
    while (sp.length < target) {
      sp.push({
        x: Math.random() * cam.viewW,
        y: Math.random() * cam.viewH,
        vx: kind === SNOW ? (w.hasEvent('blizzard') ? 140 : 18) : kind === RAIN ? 40 : kind === LEAF ? 30 : 0,
        vy: kind === SNOW ? 40 + Math.random() * 30 : kind === RAIN ? 520 : kind === LEAF ? 35 : 0,
        life: Math.random() * 6,
        max: 8,
        kind,
        size: kind === SNOW ? 1 + Math.random() * 2 : kind === LEAF ? 3 : 1.5,
      });
    }
    if (sp.length > target) sp.length = Math.floor(target);
    for (const p of sp) {
      p.life += dt;
      const sway = Math.sin(time * 2 + p.size * 5 + p.y * 0.01);
      p.x += (p.vx + sway * (p.kind === LEAF ? 30 : p.kind === FIREFLY ? 12 : 8)) * dt;
      p.y += (p.vy + (p.kind === FIREFLY ? Math.cos(time * 1.5 + p.x) * 10 : 0)) * dt;
      if (p.y > cam.viewH + 10) p.y = -10;
      if (p.x > cam.viewW + 10) p.x = -10;
      if (p.kind === RAIN) {
        g.strokeStyle = 'rgba(190,210,235,0.45)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - 3, p.y - 12);
        g.stroke();
      } else if (p.kind === SNOW) {
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.fillRect(p.x, p.y, p.size, p.size);
      } else if (p.kind === LEAF) {
        g.fillStyle = sway > 0 ? '#d98a3a' : '#b5542a';
        g.fillRect(p.x, p.y, p.size, p.size * 0.6);
      } else {
        const a = 0.5 + Math.sin(time * 3 + p.x) * 0.5;
        g.fillStyle = `rgba(255,240,140,${a})`;
        g.fillRect(p.x, p.y, 2, 2);
      }
    }
    // Fumées dans le monde.
    const S = cam.scale;
    this.ps = this.ps.filter((p) => p.life < p.max);
    for (const p of this.ps) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const pt = cam.toScreen(p.x, p.y);
      const k = p.life / p.max;
      g.fillStyle = `rgba(210,205,200,${0.35 * (1 - k)})`;
      g.beginPath();
      g.arc(pt.x, pt.y, (p.size + k * 0.35) * S, 0, Math.PI * 2);
      g.fill();
    }
  }
}
