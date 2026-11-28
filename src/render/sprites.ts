import { BUILDING_TYPES, type BuildingType } from '../data/buildings';
import { isSite } from '../core/construction';
import { missingMaterials, siteCost, siteWork } from '../core/placement';
import { BUSH, type Building } from '../core/state';
import { buildingSprite, siteSprite, type Sprite } from './art/buildings';
import { boulderSprite, bushSprite, treeSprite, type TreeSprite } from './art/nature';
import type { SeasonPalette } from './palette';

/** Paliers de taille des sprites (px par case), choisis selon le zoom. */
export const BUCKETS = [24, 32, 48, 64, 96] as const;

const TYPE_INDEX = new Map<BuildingType, number>(BUILDING_TYPES.map((t, i) => [t, i]));
const NB = BUCKETS.length;

/**
 * Caches de sprites à clés numériques : chercher le sprite d'un arbre ou d'une maison
 * à chaque image ne fabrique aucune chaîne. Vidés à chaque changement de palette.
 */
export class SpriteCache {
  private nature = new Map<number, TreeSprite>();
  private buildings = new Map<number, Sprite>();
  /** Index du palier courant (0..4), fixé par le moteur avant chaque image. */
  bi = 0;

  clear(): void {
    this.nature.clear();
    this.buildings.clear();
  }

  get bucket(): number {
    return BUCKETS[this.bi]!;
  }

  tree(kind: 'leaf' | 'pine', size: 0 | 1 | 2, variant: number, pal: SeasonPalette): TreeSprite {
    const key = (((kind === 'pine' ? 1 : 0) * 3 + size) * 4 + variant) * NB + this.bi;
    let sp = this.nature.get(key);
    if (!sp) {
      sp = treeSprite(kind, size, variant, this.bucket, pal.canopy, pal.snow > 0.5 && kind === 'leaf', pal.snow);
      this.nature.set(key, sp);
    }
    return sp;
  }

  bush(bt: number, amt: number, pal: SeasonPalette): TreeSprite {
    const winter = pal.snow > 0.5;
    const a = Math.min(8, amt);
    const key = 1_000 + ((bt * 9 + a) * 2 + (winter ? 1 : 0)) * NB + this.bi;
    let sp = this.nature.get(key);
    if (!sp) {
      sp = bushSprite(this.bucket, pal.bush, a, bt === BUSH.herbs, winter);
      this.nature.set(key, sp);
    }
    return sp;
  }

  rock(ore: boolean, variant: number, snow: boolean): TreeSprite {
    const key = 100_000 + (((ore ? 1 : 0) * 5 + variant) * 2 + (snow ? 1 : 0)) * NB + this.bi;
    let sp = this.nature.get(key);
    if (!sp) {
      sp = boulderSprite(this.bucket, variant, ore, snow);
      this.nature.set(key, sp);
    }
    return sp;
  }

  /** Sprite d'un bâtiment (ou de son chantier) au palier courant. */
  building(b: Building, snowy: boolean): Sprite {
    const ti = TYPE_INDEX.get(b.type) ?? 0;
    if (isSite(b) && !(b.type === 'lighthouse' && b.built)) {
      const cost = siteCost(b);
      let total = 0;
      for (const q of Object.values(cost)) total += q ?? 0;
      total ||= 1;
      let missing = 0;
      for (const [, q] of missingMaterials(b)) missing += q;
      const prog = Math.min(6, Math.max(0, Math.round((b.progress / siteWork(b)) * 6)));
      const del = Math.min(3, Math.max(0, Math.round((1 - missing / total) * 3)));
      const key = -1 - (((ti * 7 + prog) * 4 + del) * NB + this.bi);
      let sp = this.buildings.get(key);
      if (!sp) {
        sp = siteSprite(b.type, this.bucket, prog / 6, del / 3);
        this.buildings.set(key, sp);
      }
      return sp;
    }
    const variant = b.id % 3;
    const key = (((ti * 3 + variant) * 4 + Math.min(3, b.stage)) * 2 + (snowy ? 1 : 0)) * NB + this.bi;
    let sp = this.buildings.get(key);
    if (!sp) {
      sp = buildingSprite(b.type, this.bucket, b.id * 7 + 1, b.stage, snowy);
      this.buildings.set(key, sp);
    }
    return sp;
  }
}
