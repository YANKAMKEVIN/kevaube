import { BUILDINGS } from '../data/buildings';
import { RESOURCES } from '../data/resources';
import { calendar, daylight } from '../core/calendar';
import { isSite } from '../core/construction';
import { missingMaterials, siteCost, siteWork } from '../core/placement';
import { BUSH, TERRAIN, type Building, type Colonist } from '../core/state';
import type { World } from '../core/world';
import { buildingSprite, siteSprite, type Sprite } from './art/buildings';
import { ellipse, h01, rect } from './art/draw';
import { boulderSprite, bushSprite, drawFire, treeSprite, type TreeSprite } from './art/nature';
import { Camera } from './camera';
import { Lighting } from './lighting';
import { SEASONS, blendPalette, type SeasonPalette } from './palette';
import { JOB_HAT, drawCart, drawColonist, drawWolf } from './people';
import { CHUNK, TerrainLayer } from './terrain';
import { Weather } from './weather';
import { drawFields, drawRoads, drawSiteBar, drawWater } from './ground';
import { drawOverlay, type Overlay } from './overlay';

export type Quality = 'basse' | 'moyenne' | 'haute';

export type { Overlay } from './overlay';

const BUCKETS = [24, 32, 48, 64, 96];
const INSIDE = new Set(['sleep', 'warm', 'patient', 'leisure', 'study', 'convert', 'heal', 'serve']);

/** Dessine le monde sur un canevas 2D. Aucun état de jeu n'est modifié. */
export class Renderer {
  readonly cam: Camera;
  private g: CanvasRenderingContext2D;
  private terrain: TerrainLayer | null = null;
  private terrainSeed = -1;
  private palKey = '';
  private pal: SeasonPalette = SEASONS[0]!;
  private bSprites = new Map<string, Sprite>();
  private tSprites = new Map<string, TreeSprite>();
  private disp = new Map<number, { x: number; y: number; moving: boolean }>();
  private frame = 0;
  private lighting = new Lighting();
  private weather = new Weather();
  /** Conteneurs réutilisés d'une image à l'autre (pas d'allocation par frame). */
  private items: { y: number; fn: () => void }[] = [];
  private seen = new Set<number>();
  dpr = 1;
  quality: Quality = 'haute';
  /** Durée du dernier rendu (ms), pour l'ajustement automatique. */
  lastMs = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    this.cam = new Camera(72, 72);
  }

  resize(cssW: number, cssH: number, dpr: number): void {
    this.dpr = dpr;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.cam.resize(cssW, cssH);
  }

  reset(): void {
    this.terrain = null;
    this.terrainSeed = -1;
    this.bSprites.clear();
    this.tSprites.clear();
    this.disp.clear();
  }

  private ensureTerrain(w: World): TerrainLayer {
    const res = this.quality === 'basse' ? 14 : this.quality === 'moyenne' ? 20 : 28;
    if (!this.terrain || this.terrainSeed !== w.s.seed || this.terrain.res !== res) {
      this.terrain = new TerrainLayer(w.w, w.h, w.s.terrain, w.s.elevation, w.s.seed, res);
      this.terrainSeed = w.s.seed;
      this.palKey = '';
    }
    return this.terrain;
  }

  /** Palette du moment : fondu entre saisons, neige selon l'enneigement. */
  private palette(w: World): SeasonPalette {
    const c = calendar(w.s.tick);
    const into = (c.dayOfSeason - 1) / 12;
    let pal = SEASONS[c.season]!;
    if (into > 0.75) pal = blendPalette(pal, SEASONS[(c.season + 1) % 4]!, (into - 0.75) * 4 * 0.6);
    if (c.season === 3) pal = blendPalette(SEASONS[2]!, SEASONS[3]!, Math.min(1, w.s.snow * 1.2));
    else if (w.s.snow > 0.05) pal = blendPalette(pal, SEASONS[3]!, w.s.snow);
    const key = `${c.season}:${Math.round(into * 4)}:${Math.round(w.s.snow * 5)}`;
    if (key !== this.palKey) {
      this.palKey = key;
      this.pal = pal;
      this.terrain?.invalidateColors();
      this.tSprites.clear();
      this.bSprites.clear();
    }
    return this.pal;
  }

  private bucket(): number {
    const want = this.cam.scale * this.dpr * (this.quality === 'basse' ? 0.75 : 1);
    for (const b of BUCKETS) if (b >= want * 0.9) return b;
    return BUCKETS[BUCKETS.length - 1]!;
  }

  draw(w: World, time: number, dt: number, ov: Overlay): void {
    const t0 = performance.now();
    this.frame++;
    const g = this.g;
    const cam = this.cam;
    const dpr = this.dpr;
    const terrain = this.ensureTerrain(w);
    if (this.frame % 30 === 0) terrain.syncTerrain(w.s.terrain);
    const pal = this.palette(w);
    const S = cam.scale;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = true;
    g.fillStyle = '#1b1a22';
    g.fillRect(0, 0, cam.viewW, cam.viewH);

    // 1. Sol.
    const vis = cam.visible(1);
    const budget = { left: this.quality === 'basse' ? 1 : 2 };
    for (let cy = Math.floor(vis.y0 / CHUNK); cy <= Math.floor(vis.y1 / CHUNK); cy++) {
      for (let cx = Math.floor(vis.x0 / CHUNK); cx <= Math.floor(vis.x1 / CHUNK); cx++) {
        const img = terrain.chunk(cx, cy, pal, budget);
        if (!img) continue;
        const p = cam.toScreen(cx * CHUNK, cy * CHUNK);
        g.drawImage(img, p.x, p.y, CHUNK * S + 0.6, CHUNK * S + 0.6);
      }
    }
    drawWater(g, cam, w, time, vis);
    drawRoads(g, cam, w, vis);
    drawFields(g, cam, w, pal);

    // 2. Objets triés par profondeur.
    const items = this.items;
    items.length = 0;
    this.collectNature(w, vis, pal, items);
    this.collectBuildings(w, items, time);
    this.collectPeople(w, dt, time, items);
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.fn();
    items.length = 0;

    // 3. Météo, nuit, lumières.
    const cal = calendar(w.s.tick);
    this.weather.draw(g, cam, w, time, dt, this.quality);
    const light = daylight(cal.hour);
    this.lighting.draw(g, cam, w, light, time, (b) => this.spriteFor(b).lights, this.quality);

    // 4. Surimpressions d'interface.
    drawOverlay(g, cam, w, ov, this.disp);
    this.lastMs = performance.now() - t0;
  }

  private treeSpr(kind: 'leaf' | 'pine', size: 0 | 1 | 2, variant: number, pal: SeasonPalette): TreeSprite {
    const B = this.bucket();
    const winter = pal.snow > 0.5;
    const key = `${kind}${size}${variant}${B}`;
    let sp = this.tSprites.get(key);
    if (!sp) {
      sp = treeSprite(kind, size, variant, B, pal.canopy, winter && kind === 'leaf', pal.snow);
      this.tSprites.set(key, sp);
    }
    return sp;
  }

  private collectNature(w: World, vis: { x0: number; y0: number; x1: number; y1: number }, pal: SeasonPalette, items: { y: number; fn: () => void }[]): void {
    const g = this.g;
    const s = w.s;
    const S = this.cam.scale;
    const B = this.bucket();
    const k = S / B;
    for (let y = vis.y0; y <= vis.y1 + 1 && y < w.h; y++) {
      for (let x = vis.x0; x <= vis.x1; x++) {
        const i = w.idx(x, y);
        const tr = s.trees[i]!;
        if (tr > 0) {
          const kind: 'leaf' | 'pine' = h01(x, y, 1) < (s.elevation[i]! > 0.55 ? 0.7 : 0.35) ? 'pine' : 'leaf';
          const size: 0 | 1 | 2 = tr < 30 ? 0 : tr < 70 ? 1 : 2;
          const variant = Math.floor(h01(x, y, 2) * 4);
          const sp = this.treeSpr(kind, size, variant, pal);
          const jx = (h01(x, y, 3) - 0.5) * 0.4;
          const jy = (h01(x, y, 4) - 0.5) * 0.3;
          const p = this.cam.toScreen(x + 0.5 + jx, y + 0.75 + jy);
          items.push({ y: y + 0.75 + jy, fn: () => g.drawImage(sp.canvas, p.x - sp.ax * k, p.y - sp.ay * k, (sp.canvas.width as number) * k, (sp.canvas.height as number) * k) });
          continue;
        }
        const bt = s.bushType[i]!;
        if (bt !== BUSH.none) {
          const amt = s.bushAmt[i]!;
          const winter = pal.snow > 0.5;
          const key = `bush${bt}${Math.min(8, amt)}${winter ? 1 : 0}${B}`;
          let sp = this.tSprites.get(key);
          if (!sp) {
            sp = bushSprite(B, pal.bush, amt, bt === BUSH.herbs, winter);
            this.tSprites.set(key, sp);
          }
          const spr = sp;
          const p = this.cam.toScreen(x + 0.5, y + 0.7);
          items.push({ y: y + 0.7, fn: () => g.drawImage(spr.canvas, p.x - spr.ax * k, p.y - spr.ay * k, (spr.canvas.width as number) * k, (spr.canvas.height as number) * k) });
          continue;
        }
        const t = s.terrain[i];
        if ((t === TERRAIN.rock || t === TERRAIN.ore) && y + 1 < w.h) {
          const below = s.terrain[i + w.w];
          if (below !== TERRAIN.rock && below !== TERRAIN.ore && h01(x, y, 8) < 0.7) {
            const ore = t === TERRAIN.ore;
            const variant = Math.floor(h01(x, y, 9) * 5);
            const key = `rock${ore ? 1 : 0}${variant}${pal.snow > 0.5 ? 1 : 0}${B}`;
            let sp = this.tSprites.get(key);
            if (!sp) {
              sp = boulderSprite(B, variant, ore, pal.snow > 0.5);
              this.tSprites.set(key, sp);
            }
            const spr = sp;
            const p = this.cam.toScreen(x + 0.5, y + 0.95);
            items.push({ y: y + 0.95, fn: () => g.drawImage(spr.canvas, p.x - spr.ax * k, p.y - spr.ay * k, (spr.canvas.width as number) * k, (spr.canvas.height as number) * k) });
          }
        }
      }
    }
  }

  spriteFor(b: Building): Sprite {
    const B = this.bucket();
    const site = isSite(b) && !(b.type === 'lighthouse' && b.built);
    if (site) {
      const cost = siteCost(b);
      const total = Object.values(cost).reduce((a, q) => a + (q ?? 0), 0) || 1;
      const missing = missingMaterials(b).reduce((a, [, q]) => a + q, 0);
      const prog = Math.round((b.progress / siteWork(b)) * 6) / 6;
      const del = Math.round((1 - missing / total) * 3) / 3;
      const key = `site:${b.type}:${prog}:${del}:${B}`;
      let sp = this.bSprites.get(key);
      if (!sp) {
        sp = siteSprite(b.type, B, prog, del);
        this.bSprites.set(key, sp);
      }
      return sp;
    }
    const variant = b.id % 3;
    const snowy = this.pal.snow > 0.5;
    const key = `${b.type}:${variant}:${b.stage}:${snowy ? 1 : 0}:${B}`;
    let sp = this.bSprites.get(key);
    if (!sp) {
      sp = buildingSprite(b.type, B, b.id * 7 + 1, b.stage, snowy);
      this.bSprites.set(key, sp);
    }
    return sp;
  }

  private collectBuildings(w: World, items: { y: number; fn: () => void }[], time: number): void {
    const g = this.g;
    const S = this.cam.scale;
    const B = this.bucket();
    const k = S / B;
    for (const b of w.s.buildings) {
      if (b.type === 'field') continue;
      const d = BUILDINGS[b.type];
      const p = this.cam.toScreen(b.x, b.y);
      if (p.x > this.cam.viewW + S * 2 || p.y > this.cam.viewH + S * 5 || p.x + d.w * S < -S * 2 || p.y + d.h * S < -S * 2) continue;
      const by = b.y + d.h;
      if (b.type === 'camp') {
        items.push({ y: by, fn: () => this.drawCamp(w, b, time) });
        continue;
      }
      const sp = this.spriteFor(b);
      items.push({
        y: by - 0.01,
        fn: () => {
          g.drawImage(sp.canvas, p.x - sp.ox * k, p.y - sp.oy * k, (sp.canvas.width as number) * k, (sp.canvas.height as number) * k);
          if (b.fire > 0) {
            for (let f = 0; f < d.w; f++) drawFire(g, p.x + (f + 0.5) * S, p.y + S * 0.4, S, time + f, 1.4);
            this.weather.smoke(b.x + d.w / 2, b.y - 0.5, 3);
          }
          if (isSite(b)) drawSiteBar(g, S, b, p.x, p.y - S * 0.6, d.w * S);
          else if (d.housing && b.residents.length && this.weather.chimney(b, w)) this.weather.smoke(b.x + d.w * 0.75, b.y - 0.55, 1);
          else if ((b.type === 'bakery' || b.type === 'forge' || b.type === 'smokehouse') && b.workers.length) this.weather.smoke(b.x + d.w * 0.75, b.y - 0.55, 1);
        },
      });
    }
    const cv = w.s.caravan;
    const post = cv ? w.s.buildings.find((b) => b.type === 'tradepost') : undefined;
    if (cv && post) {
      const p = this.cam.toScreen(post.x + 4.2, post.y + 2.2);
      items.push({ y: post.y + 2.2, fn: () => drawCart(g, p.x, p.y, S, time) });
    }
  }

  private drawCamp(w: World, b: Building, time: number): void {
    const g = this.g;
    const S = this.cam.scale;
    const c = this.cam.toScreen(b.x + 1, b.y + 1.2);
    // Pierres du foyer.
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      ellipse(g, c.x + Math.cos(a) * S * 0.42, c.y + Math.sin(a) * S * 0.22, S * 0.11, S * 0.08, k % 2 ? '#8d8782' : '#a59f98');
    }
    ellipse(g, c.x, c.y, S * 0.3, S * 0.14, '#2a1d16');
    if (w.s.stock.wood > 0) drawFire(g, c.x, c.y, S, time, 1.6);
    // Charrette des fondateurs et rondins.
    drawCart(g, c.x - S * 1.2, c.y - S * 0.6, S * 0.8, 0);
    rect(g, c.x + S * 0.6, c.y + S * 0.35, S * 0.7, S * 0.14, '#7a5233');
    rect(g, c.x - S * 0.9, c.y + S * 0.45, S * 0.6, S * 0.14, '#7a5233');
    this.weather.smoke(b.x + 1, b.y + 0.7, 1);
  }

  private collectPeople(w: World, dt: number, time: number, items: { y: number; fn: () => void }[]): void {
    const g = this.g;
    const S = this.cam.scale;
    const seen = this.seen;
    seen.clear();
    const lerp = Math.min(1, dt * 14);
    for (const c of w.s.colonists) {
      seen.add(c.id);
      let d = this.disp.get(c.id);
      if (!d) {
        d = { x: c.x, y: c.y, moving: false };
        this.disp.set(c.id, d);
      }
      const jump = Math.abs(c.x - d.x) + Math.abs(c.y - d.y) > 3;
      d.moving = c.plan[0]?.k === 'go' && c.path.length > 0;
      d.x = jump ? c.x : d.x + (c.x - d.x) * lerp;
      d.y = jump ? c.y : d.y + (c.y - d.y) * lerp;
      const st = c.plan[0];
      if (st && st.k === 'work' && INSIDE.has(st.fx) && !d.moving) continue;
      const p = this.cam.toScreen(d.x + 0.5, d.y + 0.7);
      if (p.x < -S || p.y < -S || p.x > this.cam.viewW + S || p.y > this.cam.viewH + S) continue;
      const job = c.workId ? w.building(c.workId)?.type : undefined;
      const hat = job ? (JOB_HAT[job] ?? null) : null;
      const carry = c.carry[0] ? RESOURCES[c.carry[0][0]].color : null;
      const moving = d.moving;
      items.push({ y: d.y + 0.7, fn: () => drawColonist(g, p.x, p.y, S, c, time, moving, hat, carry, c.sick > 0) });
    }
    for (const id of this.disp.keys()) if (!seen.has(id)) this.disp.delete(id);
    for (const wolf of w.s.wolves) {
      const p = this.cam.toScreen(wolf.x + 0.5, wolf.y + 0.7);
      items.push({ y: wolf.y + 0.7, fn: () => drawWolf(g, p.x, p.y, S, wolf, time) });
    }
  }

  /** Objet sous le pointeur : habitant d'abord, puis bâtiment. */
  pick(w: World, sx: number, sy: number): { colonist?: Colonist; building?: Building } {
    const p = this.cam.toWorld(sx, sy);
    let best: Colonist | undefined;
    let bd = 0.6;
    for (const c of w.s.colonists) {
      const d = this.disp.get(c.id) ?? c;
      const st = c.plan[0];
      if (st && st.k === 'work' && INSIDE.has(st.fx)) continue;
      const dist = Math.hypot(d.x + 0.5 - p.x, d.y + 0.4 - p.y);
      if (dist < bd) {
        bd = dist;
        best = c;
      }
    }
    if (best) return { colonist: best };
    const tx = Math.floor(p.x);
    const ty = Math.floor(p.y);
    if (!w.inB(tx, ty)) return {};
    const id = w.occ[w.idx(tx, ty)]!;
    if (id) return { building: w.building(id) };
    // Le toit dépasse au-dessus de l'emprise : on regarde aussi une case plus bas.
    if (w.inB(tx, ty + 1)) {
      const id2 = w.occ[w.idx(tx, ty + 1)]!;
      const b = id2 ? w.building(id2) : undefined;
      if (b && b.type !== 'field') return { building: b };
    }
    return {};
  }
}
