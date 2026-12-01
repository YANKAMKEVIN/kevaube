import type { Difficulty, LogEntry, MapId, Stats } from '../core/state';

/** Ce que l'écran de fin sait de la partie (module pur : aucun accès au monde ni au DOM). */
export interface Verdict {
  won: boolean;
  village: string;
  seed: number;
  mapId: MapId;
  difficulty: Difficulty;
  /** Années entières écoulées depuis la fondation. */
  years: number;
  stats: Stats;
  /** Causes des derniers décès, de la plus ancienne à la plus récente (voir `deathCauses`). */
  causes: string[];
}

/** Surtitres de victoire : ils changent d'une partie à l'autre. */
export const WIN_KICKERS = [
  'Le Grand Phare brille',
  'La nuit recule',
  'Une lumière sur le Val',
  'Le rêve des fondateurs',
  'Promesse tenue',
  'Le Val a son étoile',
  'Les voyageurs ont un cap',
  'L’aube est gagnée',
] as const;
export const DEFEAT_KICKER = 'Le dernier feu s’éteint';

export function verdictKicker(v: Verdict): string {
  if (!v.won) return DEFEAT_KICKER;
  return WIN_KICKERS[Math.abs(v.seed + v.stats.winters * 7 + v.stats.maxPop) % WIN_KICKERS.length]!;
}

export function verdictTitle(v: Verdict): string {
  return v.won ? `L’Aube de ${v.village}` : `${v.village} n’est plus`;
}

const pl = (n: number, one: string, many: string): string => `${n} ${n > 1 ? many : one}`;
const ans = (n: number): string => pl(n, 'an', 'ans');
const hivers = (n: number): string => pl(n, 'hiver', 'hivers');
const traverses = (n: number): string => `${hivers(n)} ${n > 1 ? 'traversés' : 'traversé'}`;

/** Causes de décès lues dans la chronique (« Aline (34 ans) est morte — la faim. »), dans l'ordre. */
export function deathCauses(log: readonly Pick<LogEntry, 'text' | 'tone'>[], last = 8): string[] {
  const out: string[] = [];
  for (const e of log) {
    if (e.tone !== 'bad') continue;
    const m = /est morte? — (.+)\.$/.exec(e.text);
    if (m) out.push(m[1]!);
  }
  return out.slice(-last);
}

/** La cause qui a le plus tué parmi les derniers décès (à égalité, la plus récente). */
export function mainCause(causes: readonly string[]): string | null {
  const n = new Map<string, number>();
  let best: string | null = null;
  for (const c of causes) {
    n.set(c, (n.get(c) ?? 0) + 1);
    if (best === null || n.get(c)! >= n.get(best)!) best = c;
  }
  return best;
}

const WHY: Record<string, string> = {
  'la faim': 'La faim a emporté les derniers habitants : les réserves de vivres étaient vides.',
  'le froid': 'Le froid a emporté les derniers habitants : ni toits ni bûches en suffisance.',
  'la fièvre': 'La fièvre a emporté les derniers habitants, faute d’herbes et de soins.',
  'ses blessures': 'Les derniers habitants ont succombé à leurs blessures.',
  'grand âge': 'Les derniers anciens se sont éteints sans qu’aucun enfant prenne la relève.',
};
const ADVICE: Record<string, string> = {
  'la faim': 'Au prochain village : une hutte de cueillette et un ponton de pêche dès les premiers jours.',
  'le froid': 'Au prochain village : des cabanes pour tous et un billot de chauffe avant l’automne.',
  'la fièvre': 'Au prochain village : cueillez des herbes et bâtissez une infirmerie.',
  'ses blessures': 'Au prochain village : une tour de guet tient les loups à distance.',
  'grand âge': 'Au prochain village : des foyers heureux et bien logés voient naître des enfants.',
};

/** Une phrase qui nomme ce que le joueur a accompli, ou pourquoi le village s'est éteint. */
export function performanceLine(v: Verdict): string {
  const st = v.stats;
  if (!v.won) {
    const cause = mainCause(v.causes);
    const why = (cause && WHY[cause]) ?? 'Le dernier habitant s’en est allé.';
    return `${why} ${v.village} aura tenu ${v.years > 0 ? ans(v.years) : 'moins d’un an'}.`;
  }
  if (v.years >= 1 && v.years <= 4) return `Phare allumé en ${ans(v.years)} à peine : une fondation menée tambour battant.`;
  if (st.generations >= 3) return `${st.generations} générations ont porté le chantier à travers ${hivers(st.winters)}.`;
  if (st.wolvesRepelled >= 6) return `${traverses(st.winters)} et ${st.wolvesRepelled} loups repoussés : le Val est bien gardé.`;
  if (st.trades >= 10) return `${traverses(st.winters)} et ${st.trades} échanges conclus : les caravanes connaissent la route.`;
  return `${traverses(st.winters)}, ${pl(st.births, 'naissance', 'naissances')}, jusqu’à ${st.maxPop} habitants sous votre garde.`;
}

/** Chiffres de la partie, dans l'ordre où ils arrivent à l'écran. */
export function verdictStats(v: Verdict): [string, number][] {
  const st = v.stats;
  const rows: [string, number][] = [
    ['Population maximale', st.maxPop],
    ['Naissances', st.births],
    ['Hivers', st.winters],
    ['Échanges', st.trades],
    ['Loups repoussés', st.wolvesRepelled],
  ];
  // Un village éteint tôt n'aligne pas une colonne de zéros : on garde ce qui dit quelque chose.
  return v.won ? rows : rows.filter(([, n], i) => i === 0 || n > 0).slice(0, 3);
}

const NEXT_DIFFICULTY: Record<Difficulty, string | null> = {
  douce: 'Prochain défi : la difficulté Rude, où chaque hiver se prépare.',
  rude: 'Prochain défi : la difficulté Implacable, froid mordant et loups affamés.',
  implacable: null,
};
const NEXT_MAP: Record<MapId, string | null> = {
  val: 'Prochain défi : le Lac des Brumes en Implacable, aux hivers plus mordants.',
  lac: 'Prochain défi : les Hauts Plateaux en Implacable, vent froid et terre maigre.',
  plateaux: null,
};

/** Ce qui attend le joueur : affiché en dernier. */
export function nextReward(v: Verdict): string {
  if (!v.won) {
    const cause = mainCause(v.causes);
    return (cause && ADVICE[cause]) ?? 'Le Val attend d’autres fondateurs : rallumez le feu.';
  }
  return NEXT_DIFFICULTY[v.difficulty] ?? NEXT_MAP[v.mapId] ?? 'Les trois vallées n’ont plus de secret pour vous : le mode libre est à vous.';
}

/** Délai d'arrivée du i-ème élément de la file (un toutes les 300 ms). */
export const FILE_STEP_S = 0.3;
