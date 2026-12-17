import { GOAL } from './levels';

/** Points for one closure: bigger closures are worth more than linear. pct = percent of the arena captured by this closure. */
export function closurePoints(pct: number, level = 1): number {
  if (pct <= 0) return 0;
  const base = 10 * pct + 0.6 * pct * pct;
  return Math.round(base * (1 + (level - 1) * 0.02));
}

/** Time bonus at the end of a level (seconds played). */
export function timeBonus(seconds: number): number {
  return Math.max(0, Math.round((180 - seconds) * 10));
}

/** Extra points for every percent above the goal. */
export function overflowBonus(pct: number): number {
  return Math.max(0, Math.floor(pct - GOAL)) * 100;
}

/** 1 star on completion, 2 at 80%, 3 at 85% under 2:00. */
export function starsFor(pct: number, seconds: number, completed = true): number {
  if (!completed || pct < GOAL) return 0;
  if (pct >= 85 && seconds < 120) return 3;
  if (pct >= 80) return 2;
  return 1;
}

export const COMPLETION_COINS = 250;
export const COINS_PER_STAR = 10;
export function coinsFor(stars: number): number { return stars > 0 ? COMPLETION_COINS + stars * COINS_PER_STAR : 0; }
