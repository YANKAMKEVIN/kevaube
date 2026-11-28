import { BUILDINGS } from '../data/buildings';
import { RESOURCES } from '../data/resources';
import { calendar, daylight } from '../core/calendar';
import { isSite } from '../core/construction';
import { BUSH, TERRAIN, type Building, type Colonist, type Wolf } from '../core/state';
import type { World } from '../core/world';
import type { Sprite } from './art/buildings';
import { ellipse, h01, rect } from './art/draw';
import { drawFire } from './art/nature';
import { Camera } from './camera';
import { Lighting } from './lighting';
import { SEASONS, blendPalette, type SeasonPalette } from './palette';
import { JOB_HAT, drawCart, drawColonist, drawWolf } from './people';
import { CHUNK, TerrainLayer } from './terrain';
import { Weather } from './weather';
import { drawFields, drawRoads, drawSiteBar, drawWater } from './ground';
import { drawOverlay, type Overlay } from './overlay';
import { DrawList, type DrawItem, type Painter } from './drawlist';
import { BUCKETS, SpriteCache } from './sprites';

export type Quality = 'basse' | 'moyenne' | 'haute';

export type { Overlay } from './overlay';

/** Sortes d'objets confiés au peintre de la liste de dessin (voir `paint`). */
const K_BUILDING = 2;
const K_CAMP = 3;
const K_CART = 4;
const K_COLONIST = 5;
const K_WOLF = 6;
const INSIDE = new Set(['sleep', 'warm', 'patient', 'leisure', 'study', 'convert', 'heal', 'serve']);

/** Dessine le monde sur un canevas 2D. Aucun état de jeu n'est modifié. */
export class Renderer {
  readonly cam: Camera;
  private g: CanvasRenderingContext2D;
  private terrain: TerrainLayer | null = null;
  private terrainSeed = -1;
  private palKey = '';
  private pal: SeasonPalette = SEASONS[0]!;
  private sprites = new SpriteCache();
  /** Position affichée de chaque habitant (lissée), marquée du numéro de la dernière image où il était là. */
  private disp = new Map<number, { x: number; y: number; moving: boolean; seen: number }>();
  private frame = 0;
  private lighting = new Lighting();
  private weather = new Weather();
  /** Conteneurs réutilisés d'une image à l'autre (pas d'allocation par frame). */
  private list = new DrawList();
  /** Monde et instant de l'image en cours, lus par le peintre. */
  private curWorld: World | null = null;
  private curTime = 0;
  /** Peintre unique, créé une fois : aucune fermeture par objet ni par image. */
  private readonly painter: Painter = (it) => this.paint(it);
  /** Oublie les habitants absents de l'image (fonction unique : ni fermeture ni paire [clé, valeur] par habitant). */
  private readonly pruneDisp = (d: { seen: number }, id: number): void => {
    if (d.seen !== this.frame) this.disp.delete(id);
  };
  private readonly lightsOf = (b: Building) => this.spriteFor(b).lights;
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
    this.sprites.clear();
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
      this.sprites.clear();
    }
    return this.pal;
  }

  /** Index du palier de sprites adapté au zoom et à la densité de pixels. */
  private bucketIndex(): number {
    const want = this.cam.scale * this.dpr * (this.quality === 'basse' ? 0.75 : 1);
    for (let i = 0; i < BUCKETS.length; i++) if (BUCKETS[i]! >= want * 0.9) return i;
    return BUCKETS.length - 1;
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
    this.sprites.bi = this.bucketIndex();
    this.curWorld = w;
    this.curTime = time;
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
        g.drawImage(img, cam.sx(cx * CHUNK), cam.sy(cy * CHUNK), CHUNK * S + 0.6, CHUNK * S + 0.6);
      }
    }
    drawWater(g, cam, w, time, vis);
    drawRoads(g, cam, w, vis);
    drawFields(g, cam, w, pal);

    // 2. Objets triés par profondeur.
    const list = this.list;
    list.clear();
    this.collectNature(w, vis, pal, list);
    this.collectBuildings(w, list);
    this.collectPeople(w, dt, list);
    list.flush(g, this.painter);

    // 3. Météo, nuit, lumières.
    const cal = calendar(w.s.tick);
    this.weather.draw(g, cam, w, time, dt, this.quality);
    const light = daylight(cal.hour);
    this.lighting.draw(g, cam, w, light, time, this.lightsOf, this.quality);

    // 4. Surimpressions d'interface.
    drawOverlay(g, cam, w, ov, this.disp);
    this.lastMs = performance.now() - t0;
  }

  private collectNature(w: World, vis: { x0: number; y0: number; x1: number; y1: number }, pal: SeasonPalette, list: DrawList): void {
    const s = w.s;
    const S = this.cam.scale;
    const sprites = this.sprites;
    const k = S / sprites.bucket;
    for (let y = vis.y0; y <= vis.y1 + 1 && y < w.h; y++) {
      for (let x = vis.x0; x <= vis.x1; x++) {
        const i = w.idx(x, y);
        const tr = s.trees[i]!;
        if (tr > 0) {
          const kind: 'leaf' | 'pine' = h01(x, y, 1) < (s.elevation[i]! > 0.55 ? 0.7 : 0.35) ? 'pine' : 'leaf';
          const size: 0 | 1 | 2 = tr < 30 ? 0 : tr < 70 ? 1 : 2;
          const variant = Math.floor(h01(x, y, 2) * 4);
          const sp = sprites.tree(kind, size, variant, pal);
          const jx = (h01(x, y, 3) - 0.5) * 0.4;
          const jy = (h01(x, y, 4) - 0.5) * 0.3;
          list.blit(y + 0.75 + jy, sp, this.cam.sx(x + 0.5 + jx), this.cam.sy(y + 0.75 + jy), k);
          continue;
        }
        const bt = s.bushType[i]!;
        if (bt !== BUSH.none) {
          const sp = sprites.bush(bt, s.bushAmt[i]!, pal);
          list.blit(y + 0.7, sp, this.cam.sx(x + 0.5), this.cam.sy(y + 0.7), k);
          continue;
        }
        const t = s.terrain[i];
        if ((t === TERRAIN.rock || t === TERRAIN.ore) && y + 1 < w.h) {
          const below = s.terrain[i + w.w];
          if (below !== TERRAIN.rock && below !== TERRAIN.ore && h01(x, y, 8) < 0.7) {
            const sp = sprites.rock(t === TERRAIN.ore, Math.floor(h01(x, y, 9) * 5), pal.snow > 0.5);
            list.blit(y + 0.95, sp, this.cam.sx(x + 0.5), this.cam.sy(y + 0.95), k);
          }
        }
      }
    }
  }

  spriteFor(b: Building): Sprite {
    return this.sprites.building(b, this.pal.snow > 0.5);
  }

  private collectBuildings(w: World, list: DrawList): void {
    const cam = this.cam;
    const S = cam.scale;
    const k = S / this.sprites.bucket;
    for (const b of w.s.buildings) {
      if (b.type === 'field') continue;
      const d = BUILDINGS[b.type];
      const px = cam.sx(b.x);
      const py = cam.sy(b.y);
      if (px > cam.viewW + S * 2 || py > cam.viewH + S * 5 || px + d.w * S < -S * 2 || py + d.h * S < -S * 2) continue;
      const by = b.y + d.h;
      if (b.type === 'camp') list.obj(by, K_CAMP, b, null, px, py);
      else list.obj(by - 0.01, K_BUILDING, b, this.spriteFor(b), px, py, k);
    }
    const cv = w.s.caravan;
    if (cv) {
      for (const post of w.s.buildings) {
        if (post.type !== 'tradepost') continue;
        list.obj(post.y + 2.2, K_CART, null, null, cam.sx(post.x + 4.2), cam.sy(post.y + 2.2));
        break;
      }
    }
  }

  /** Dessine un objet de la liste (appelé dans l'ordre de profondeur). */
  private paint(it: DrawItem): void {
    const g = this.g;
    const S = this.cam.scale;
    const time = this.curTime;
    switch (it.kind) {
      case K_BUILDING:
        this.paintBuilding(it.ref as Building, it.ref2 as Sprite, it.x, it.py, it.k);
        break;
      case K_CAMP:
        this.drawCamp(this.curWorld!, it.ref as Building, time);
        break;
      case K_CART:
        drawCart(g, it.x, it.py, S, time);
        break;
      case K_COLONIST: {
        const c = it.ref as Colonist;
        const carry = c.carry[0] ? RESOURCES[c.carry[0][0]].color : null;
        drawColonist(g, it.x, it.py, S, c, time, it.flag, it.ref2 as string | null, carry, c.sick > 0);
        break;
      }
      case K_WOLF:
        drawWolf(g, it.x, it.py, S, it.ref as Wolf, time);
        break;
    }
  }

  private paintBuilding(b: Building, sp: Sprite, px: number, py: number, k: number): void {
    const g = this.g;
    const S = this.cam.scale;
    const d = BUILDINGS[b.type];
    const w = this.curWorld!;
    const time = this.curTime;
    g.drawImage(sp.canvas, px - sp.ox * k, py - sp.oy * k, (sp.canvas.width as number) * k, (sp.canvas.height as number) * k);
    if (b.fire > 0) {
      for (let f = 0; f < d.w; f++) drawFire(g, px + (f + 0.5) * S, py + S * 0.4, S, time + f, 1.4);
      this.weather.smoke(b.x + d.w / 2, b.y - 0.5, 3);
    }
    if (isSite(b)) drawSiteBar(g, S, b, px, py - S * 0.6, d.w * S);
    else if (d.housing && b.residents.length && this.weather.chimney(b, w)) this.weather.smoke(b.x + d.w * 0.75, b.y - 0.55, 1);
    else if ((b.type === 'bakery' || b.type === 'forge' || b.type === 'smokehouse') && b.workers.length) this.weather.smoke(b.x + d.w * 0.75, b.y - 0.55, 1);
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

  private collectPeople(w: World, dt: number, list: DrawList): void {
    const cam = this.cam;
    const S = cam.scale;
    const frame = this.frame;
    const lerp = Math.min(1, dt * 14);
    for (const c of w.s.colonists) {
      let d = this.disp.get(c.id);
      if (!d) {
        d = { x: c.x, y: c.y, moving: false, seen: frame };
        this.disp.set(c.id, d);
      }
      d.seen = frame;
      const jump = Math.abs(c.x - d.x) + Math.abs(c.y - d.y) > 3;
      d.moving = c.plan[0]?.k === 'go' && c.path.length > 0;
      d.x = jump ? c.x : d.x + (c.x - d.x) * lerp;
      d.y = jump ? c.y : d.y + (c.y - d.y) * lerp;
      const st = c.plan[0];
      if (st && st.k === 'work' && INSIDE.has(st.fx) && !d.moving) continue;
      const px = cam.sx(d.x + 0.5);
      const py = cam.sy(d.y + 0.7);
      if (px < -S || py < -S || px > cam.viewW + S || py > cam.viewH + S) continue;
      const job = c.workId ? w.building(c.workId)?.type : undefined;
      const hat = job ? (JOB_HAT[job] ?? null) : null;
      list.obj(d.y + 0.7, K_COLONIST, c, hat, px, py, 1, d.moving);
    }
    this.disp.forEach(this.pruneDisp);
    for (const wolf of w.s.wolves) {
      list.obj(wolf.y + 0.7, K_WOLF, wolf, null, cam.sx(wolf.x + 0.5), cam.sy(wolf.y + 0.7));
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
