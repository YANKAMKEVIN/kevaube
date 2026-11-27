import { BUILDINGS, type BuildingType } from '../data/buildings';
import { buildingSprite } from '../render/art/buildings';
import { drawFire } from '../render/art/nature';

const cache = new Map<string, string>();

/** Vignette d'un bâtiment (data URL mise en cache). */
export function thumb(type: BuildingType, size = 104): string {
  const key = `${type}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const d = BUILDINGS[type];
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const extentW = d.w + 1.2;
  const extentH = d.h + (type === 'lighthouse' ? 4.6 : type === 'watchtower' ? 2.6 : 1.6) + 0.6;
  const S = Math.floor(size / Math.max(extentW, extentH));
  if (type === 'field') {
    g.fillStyle = '#6e5134';
    g.fillRect(size * 0.1, size * 0.25, size * 0.8, size * 0.6);
    g.strokeStyle = '#e3c26a';
    g.lineWidth = 3;
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.moveTo(size * (0.15 + k * 0.13), size * 0.8);
      g.lineTo(size * (0.17 + k * 0.13), size * 0.35);
      g.stroke();
    }
  } else if (type === 'camp') {
    drawFire(g, size / 2, size * 0.7, size * 0.6, 1, 1.2);
  } else {
    const sp = buildingSprite(type, S, 7, 3);
    const cw = sp.canvas.width as number;
    const ch = sp.canvas.height as number;
    g.drawImage(sp.canvas as CanvasImageSource, (size - cw) / 2, (size - ch) / 2 + S * 0.2);
  }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
