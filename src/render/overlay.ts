import { BUILDINGS, type BuildingType } from '../data/buildings';
import type { World } from '../core/world';
import { line } from './art/draw';
import type { Camera } from './camera';
import type { G2 } from './ground';

export interface Overlay {
  ghost?: { type: BuildingType; x: number; y: number; ok: boolean } | null;
  roadGhost?: { x: number; y: number; ok: boolean }[];
  selectedBuilding?: number;
  selectedColonist?: number;
}

/** Surimpressions d'interface : sélection, aperçu de bâtiment, tracé de chemin. */
export function drawOverlay(g: G2, cam: Camera, w: World, ov: Overlay, disp: ReadonlyMap<number, { x: number; y: number }>): void {
  const S = cam.scale;
  if (ov.selectedBuilding) {
    const b = w.building(ov.selectedBuilding);
    if (b) {
      const d = BUILDINGS[b.type];
      const p = cam.toScreen(b.x, b.y);
      g.strokeStyle = 'rgba(255,215,120,0.95)';
      g.lineWidth = 2;
      g.strokeRect(p.x, p.y, d.w * S, d.h * S);
      if (d.radius) circle(g, cam, b.x + d.w / 2, b.y + d.h / 2, d.radius, 'rgba(255,215,120,0.6)');
    }
  }
  if (ov.selectedColonist) {
    const c = w.colonist(ov.selectedColonist);
    const d = c ? disp.get(c.id) : undefined;
    if (c && d) {
      const p = cam.toScreen(d.x + 0.5, d.y + 0.7);
      g.strokeStyle = 'rgba(255,215,120,0.95)';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(p.x, p.y, S * 0.3, S * 0.12, 0, 0, Math.PI * 2);
      g.stroke();
      const st = c.plan.find((x) => x.k === 'go');
      if (st && st.k === 'go') {
        const q = cam.toScreen(st.x + 0.5, st.y + 0.5);
        g.setLineDash([4, 4]);
        line(g, p.x, p.y, q.x, q.y, 'rgba(255,215,120,0.6)', 1.5);
        g.setLineDash([]);
      }
    }
  }
  if (ov.ghost) {
    const d = BUILDINGS[ov.ghost.type];
    const p = cam.toScreen(ov.ghost.x, ov.ghost.y);
    g.fillStyle = ov.ghost.ok ? 'rgba(120,220,120,0.32)' : 'rgba(230,80,60,0.38)';
    g.fillRect(p.x, p.y, d.w * S, d.h * S);
    g.strokeStyle = ov.ghost.ok ? 'rgba(170,255,170,0.95)' : 'rgba(255,120,100,0.95)';
    g.lineWidth = 2;
    // Jamais la couleur seule : un emplacement refusé est barré d'une croix et cerné de tirets.
    if (!ov.ghost.ok) g.setLineDash([7, 5]);
    g.strokeRect(p.x, p.y, d.w * S, d.h * S);
    g.setLineDash([]);
    if (!ov.ghost.ok) cross(g, p.x, p.y, d.w * S, d.h * S, 'rgba(255,120,100,0.95)', 3);
    if (!d.walkable) {
      const e = cam.toScreen(ov.ghost.x + (d.w >> 1), ov.ghost.y + d.h);
      g.fillStyle = 'rgba(255,240,200,0.5)';
      g.fillRect(e.x + S * 0.3, e.y + S * 0.1, S * 0.4, S * 0.4);
    }
    if (d.radius) circle(g, cam, ov.ghost.x + d.w / 2, ov.ghost.y + d.h / 2, d.radius, 'rgba(255,255,255,0.55)');
  }
  if (ov.roadGhost) {
    for (const r of ov.roadGhost) {
      const p = cam.toScreen(r.x, r.y);
      g.fillStyle = r.ok ? 'rgba(220,190,120,0.55)' : 'rgba(230,80,60,0.4)';
      g.fillRect(p.x + S * 0.15, p.y + S * 0.15, S * 0.7, S * 0.7);
      if (!r.ok) cross(g, p.x + S * 0.15, p.y + S * 0.15, S * 0.7, S * 0.7, 'rgba(255,225,215,0.9)', 2);
    }
  }
}

/** Croix dans un rectangle : marque un emplacement refusé. */
function cross(g: G2, x: number, y: number, w: number, h: number, color: string, width: number): void {
  const m = Math.min(w, h) * 0.22;
  line(g, x + m, y + m, x + w - m, y + h - m, color, width);
  line(g, x + w - m, y + m, x + m, y + h - m, color, width);
}

function circle(g: G2, cam: Camera, x: number, y: number, r: number, color: string): void {
  const p = cam.toScreen(x, y);
  g.setLineDash([6, 6]);
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(p.x, p.y, r * cam.scale, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
}
