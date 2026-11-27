/**
 * Direction artistique : « conte nordique à l'aube ». Tons chauds d'ambre
 * pour la vie humaine, verts mousse et bleus froids pour la nature.
 */
export type RGB = [number, number, number];

export interface SeasonPalette {
  grass: RGB;
  grassDark: RGB;
  fertile: RGB;
  sand: RGB;
  rock: RGB;
  rockLight: RGB;
  ore: RGB;
  waterDeep: RGB;
  waterShallow: RGB;
  canopy: RGB[];
  bush: RGB;
  snow: number;
}

export const SEASONS: SeasonPalette[] = [
  {
    grass: [118, 160, 82], grassDark: [78, 122, 60], fertile: [104, 92, 58], sand: [214, 196, 150],
    rock: [124, 120, 118], rockLight: [176, 170, 160], ore: [96, 84, 110], waterDeep: [38, 84, 122], waterShallow: [76, 142, 168],
    canopy: [[64, 120, 62], [82, 140, 70], [96, 152, 82], [214, 170, 196]], bush: [70, 118, 60], snow: 0,
  },
  {
    grass: [128, 162, 72], grassDark: [86, 126, 54], fertile: [112, 96, 58], sand: [222, 204, 156],
    rock: [128, 122, 116], rockLight: [184, 176, 162], ore: [98, 86, 112], waterDeep: [34, 92, 128], waterShallow: [78, 152, 170],
    canopy: [[52, 108, 50], [66, 124, 56], [80, 136, 62], [58, 114, 54]], bush: [60, 106, 50], snow: 0,
  },
  {
    grass: [150, 150, 78], grassDark: [118, 112, 60], fertile: [110, 86, 54], sand: [214, 192, 146],
    rock: [122, 114, 108], rockLight: [176, 166, 152], ore: [94, 82, 106], waterDeep: [40, 78, 110], waterShallow: [84, 132, 150],
    canopy: [[196, 112, 46], [214, 150, 58], [168, 72, 40], [120, 120, 54]], bush: [148, 90, 46], snow: 0,
  },
  {
    grass: [214, 222, 230], grassDark: [176, 190, 208], fertile: [196, 200, 212], sand: [222, 226, 232],
    rock: [112, 116, 128], rockLight: [210, 218, 230], ore: [96, 92, 116], waterDeep: [58, 92, 124], waterShallow: [150, 188, 210],
    canopy: [[48, 84, 70], [60, 96, 80], [70, 104, 88], [52, 88, 74]], bush: [110, 120, 120], snow: 1,
  },
];

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function rgb(c: RGB, a = 1): string {
  return a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

/** Interpole deux palettes (transition douce entre saisons). */
export function blendPalette(a: SeasonPalette, b: SeasonPalette, t: number): SeasonPalette {
  const m = (x: RGB, y: RGB): RGB => mix(x, y, t);
  return {
    grass: m(a.grass, b.grass), grassDark: m(a.grassDark, b.grassDark), fertile: m(a.fertile, b.fertile), sand: m(a.sand, b.sand),
    rock: m(a.rock, b.rock), rockLight: m(a.rockLight, b.rockLight), ore: m(a.ore, b.ore),
    waterDeep: m(a.waterDeep, b.waterDeep), waterShallow: m(a.waterShallow, b.waterShallow),
    canopy: a.canopy.map((c, i) => m(c, b.canopy[i] ?? c)), bush: m(a.bush, b.bush), snow: a.snow + (b.snow - a.snow) * t,
  };
}

export const UI = {
  ink: '#2b1d14',
  parchment: '#f3e6c8',
  amber: '#f0a040',
  ember: '#e0662f',
  night: '#16203a',
  moss: '#5d7b45',
};
