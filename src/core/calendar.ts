import { DAYS_PER_SEASON, DAYS_PER_YEAR, HOURS_PER_DAY, SLEEP_HOUR, TICKS_PER_DAY, WAKE_HOUR } from './constants';

export type Season = 0 | 1 | 2 | 3;
export const SEASON_NAMES = ['Printemps', 'Été', 'Automne', 'Hiver'] as const;

export interface CalendarInfo {
  day: number;
  year: number;
  season: Season;
  dayOfSeason: number;
  hour: number;
  /** 0..1 avancée dans la journée. */
  dayFrac: number;
  /** 0..1 avancée dans l'année. */
  yearFrac: number;
}

export function calendar(tick: number): CalendarInfo {
  const day = Math.floor(tick / TICKS_PER_DAY);
  const dayFrac = (tick % TICKS_PER_DAY) / TICKS_PER_DAY;
  const year = Math.floor(day / DAYS_PER_YEAR) + 1;
  const dayOfYear = day % DAYS_PER_YEAR;
  const season = Math.floor(dayOfYear / DAYS_PER_SEASON) as Season;
  return {
    day,
    year,
    season,
    dayOfSeason: (dayOfYear % DAYS_PER_SEASON) + 1,
    hour: dayFrac * HOURS_PER_DAY,
    dayFrac,
    yearFrac: (dayOfYear + dayFrac) / DAYS_PER_YEAR,
  };
}

/** Température de base (°C) selon le moment de l'année, lissée entre saisons. */
export function baseTemperature(yearFrac: number): number {
  // Minimum au cœur de l'hiver (yearFrac ≈ 0.875), maximum en plein été (≈ 0.375).
  const phase = (yearFrac - 0.375) * Math.PI * 2;
  return 10 + 13 * Math.cos(phase);
}

export function dailySwing(dayFrac: number): number {
  return -4 * Math.cos((dayFrac - 0.1) * Math.PI * 2);
}

export function isNight(hour: number): boolean {
  return hour >= SLEEP_HOUR || hour < WAKE_HOUR;
}

/** Lumière ambiante 0 (nuit noire) .. 1 (plein jour). */
export function daylight(hour: number): number {
  if (hour < 5 || hour > 22) return 0;
  if (hour < 8) return (hour - 5) / 3;
  if (hour > 18) return Math.max(0, (22 - hour) / 4);
  return 1;
}

export function formatDate(c: CalendarInfo): string {
  return `${SEASON_NAMES[c.season]}, jour ${c.dayOfSeason} — An ${c.year}`;
}

export function formatHour(c: CalendarInfo): string {
  const h = Math.floor(c.hour);
  const m = Math.floor((c.hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m - (m % 10)).padStart(2, '0')}`;
}

export function ticksUntilHour(tick: number, hour: number): number {
  const dayStart = tick - (tick % TICKS_PER_DAY);
  let target = dayStart + Math.round((hour / HOURS_PER_DAY) * TICKS_PER_DAY);
  if (target <= tick) target += TICKS_PER_DAY;
  return target - tick;
}
