/** Rythme du temps de jeu. Une « tick » est le pas fixe de la simulation. */
export const TICKS_PER_SECOND = 10;
export const TICKS_PER_DAY = 1200;
export const HOURS_PER_DAY = 24;
export const TICKS_PER_HOUR = TICKS_PER_DAY / HOURS_PER_DAY;
export const DAYS_PER_SEASON = 12;
export const SEASON_COUNT = 4;
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASON_COUNT;

/** Taille de la carte, en tuiles. */
export const MAP_W = 72;
export const MAP_H = 72;

/** Vieillissement : un an de jeu fait vieillir les habitants de deux ans. */
export const AGE_PER_YEAR = 2;
export const ADULT_AGE = 14;
export const ELDER_AGE = 60;

/** Vitesse de marche de base, en tuiles par tick. */
export const WALK_SPEED = 0.14;

/** Heures de la journée. */
export const WAKE_HOUR = 6;
export const SLEEP_HOUR = 21;
