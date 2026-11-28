import type { Colonist, Wolf } from '../core/state';
import { ellipse, h01, line, quad, tri, type G } from './art/draw';

const SKIN = ['#f1c9a5', '#e0ac85', '#c98e64', '#a86e4a', '#7d4e33'];
const HAIR = ['#2e2018', '#5a3b22', '#8a5a2b', '#c8a060', '#d8d0c0', '#7a2e1e'];
const TUNIC = ['#7a8f5a', '#8a5a44', '#5f6fa8', '#a8783e', '#6d5a8a', '#4f7a7a', '#9a4a3a'];

/** Couleur de coiffe selon le métier (lisible de loin). */
export const JOB_HAT: Record<string, string> = {
  woodcutter: '#c0392b',
  forester: '#3f7a3a',
  gatherer: '#d98aa0',
  hunter: '#6b4a2b',
  fishery: '#2f6f9a',
  field: '#e0c060',
  quarry: '#9aa0a6',
  mine: '#555a66',
  chopper: '#d9813b',
  bakery: '#f3efe5',
  smokehouse: '#5b4434',
  forge: '#2b2b2b',
  tailor: '#8e5aa8',
  school: '#4a3a8a',
  infirmary: '#5d9a4a',
  tavern: '#a8783e',
  watchtower: '#7a3f2a',
};

export function drawColonist(g: G, x: number, y: number, s: number, c: Colonist, t: number, moving: boolean, hat: string | null, carry: string | null, sick: boolean): void {
  const child = c.age < 14;
  const k = child ? 0.7 : c.age > 60 ? 0.95 : 1;
  const u = s * 0.34 * k;
  const seed = c.id;
  const skin = SKIN[Math.floor(h01(seed, 1) * SKIN.length)]!;
  const hair = c.age > 58 ? '#d8d4cc' : HAIR[Math.floor(h01(seed, 2) * HAIR.length)]!;
  const tunic = TUNIC[Math.floor(h01(seed, 3) * TUNIC.length)]!;
  const bob = moving ? Math.abs(Math.sin(t * 10 + seed)) * u * 0.12 : 0;
  ellipse(g, x, y, u * 0.55, u * 0.2, 'rgba(20,20,30,0.32)');
  // Jambes.
  const sw = moving ? Math.sin(t * 10 + seed) * u * 0.22 : 0;
  line(g, x - u * 0.15, y - u * 0.55, x - u * 0.15 + sw, y - u * 0.05, '#3b2a20', Math.max(1, u * 0.18));
  line(g, x + u * 0.15, y - u * 0.55, x + u * 0.15 - sw, y - u * 0.05, '#3b2a20', Math.max(1, u * 0.18));
  // Corps (robe ou tunique).
  const by = y - u * 0.5 - bob;
  if (c.sex === 'f') quad(g, x - u * 0.42, by + u * 0.15, x - u * 0.25, by - u * 0.75, x + u * 0.25, by - u * 0.75, x + u * 0.42, by + u * 0.15, tunic);
  else quad(g, x - u * 0.34, by, x - u * 0.3, by - u * 0.75, x + u * 0.3, by - u * 0.75, x + u * 0.34, by, tunic);
  // Manteau d'hiver.
  if (c.coat > 0) quad(g, x - u * 0.38, by - u * 0.1, x - u * 0.3, by - u * 0.78, x - u * 0.05, by - u * 0.78, x - u * 0.12, by - u * 0.1, '#5f6fa8');
  // Tête.
  const hy = by - u * 0.98;
  ellipse(g, x, hy, u * 0.27, u * 0.27, sick ? '#b8c89a' : skin);
  if (hat) {
    tri(g, x - u * 0.3, hy - u * 0.05, x, hy - u * 0.45, x + u * 0.3, hy - u * 0.05, hat);
  } else {
    ellipse(g, x, hy - u * 0.13, u * 0.28, u * 0.16, hair);
    if (c.sex === 'f') ellipse(g, x + u * 0.22, hy + u * 0.08, u * 0.1, u * 0.18, hair);
  }
  if (carry) {
    ellipse(g, x + u * 0.38, by - u * 0.55, u * 0.22, u * 0.18, carry);
  }
}

export function drawWolf(g: G, x: number, y: number, s: number, wolf: Wolf, t: number): void {
  const u = s * 0.4;
  const run = Math.sin(t * 14 + wolf.id) * u * 0.12;
  ellipse(g, x, y, u * 0.8, u * 0.22, 'rgba(20,20,30,0.35)');
  line(g, x - u * 0.45, y - u * 0.35, x - u * 0.5 + run, y, '#3d3b40', Math.max(1, u * 0.14));
  line(g, x + u * 0.4, y - u * 0.35, x + u * 0.45 - run, y, '#3d3b40', Math.max(1, u * 0.14));
  ellipse(g, x, y - u * 0.5, u * 0.62, u * 0.27, '#5d5a62');
  ellipse(g, x - u * 0.05, y - u * 0.62, u * 0.45, u * 0.12, '#77737c');
  tri(g, x + u * 0.5, y - u * 0.65, x + u * 0.95, y - u * 0.55, x + u * 0.55, y - u * 0.35, '#5d5a62');
  tri(g, x + u * 0.55, y - u * 0.7, x + u * 0.62, y - u * 0.92, x + u * 0.7, y - u * 0.66, '#4a474f');
  line(g, x - u * 0.6, y - u * 0.55, x - u * 1.0, y - u * 0.7 + run, '#5d5a62', Math.max(1, u * 0.16));
  ellipse(g, x + u * 0.72, y - u * 0.6, u * 0.05, u * 0.04, '#f0d060');
}

/** Charrette de caravane, garée près du comptoir. */
export function drawCart(g: G, x: number, y: number, s: number, t: number): void {
  const u = s;
  ellipse(g, x + u * 0.2, y + u * 0.05, u * 0.9, u * 0.2, 'rgba(20,20,30,0.3)');
  quad(g, x - u * 0.7, y - u * 0.25, x + u * 0.6, y - u * 0.25, x + u * 0.6, y - u * 0.55, x - u * 0.7, y - u * 0.55, '#8b5a33');
  g.beginPath();
  g.ellipse(x - u * 0.05, y - u * 0.55, u * 0.62, u * 0.42, 0, Math.PI, 0);
  g.fillStyle = '#efe2c4';
  g.fill();
  for (let k = 0; k < 3; k++) line(g, x - u * 0.45 + k * u * 0.4, y - u * 0.55, x - u * 0.45 + k * u * 0.4, y - u * 0.92, '#c8b890', Math.max(1, u * 0.03));
  for (let wi = 0; wi < 2; wi++) {
    const wx = wi === 0 ? -0.45 : 0.35;
    ellipse(g, x + wx * u, y - u * 0.18, u * 0.18, u * 0.18, '#4a2f1d');
    ellipse(g, x + wx * u, y - u * 0.18, u * 0.1, u * 0.1, '#8b5a33');
  }
  // Âne.
  const b = Math.sin(t * 2) * u * 0.02;
  ellipse(g, x + u * 1.05, y - u * 0.42 + b, u * 0.3, u * 0.17, '#8d8278');
  tri(g, x + u * 1.25, y - u * 0.5, x + u * 1.5, y - u * 0.62, x + u * 1.42, y - u * 0.4, '#8d8278');
  line(g, x + u * 0.9, y - u * 0.3, x + u * 0.9, y, '#6d645c', Math.max(1, u * 0.06));
  line(g, x + u * 1.2, y - u * 0.3, x + u * 1.2, y, '#6d645c', Math.max(1, u * 0.06));
}
