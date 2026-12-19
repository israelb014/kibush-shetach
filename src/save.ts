// Progress, coins, drones and settings, saved in localStorage.
import { LEVEL_COUNT } from './core/levels';
import type { DroneId } from './render/models';
import type { Quality } from './render/world3d';

export type ControlType = 'gamepad' | 'touch' | 'keyboard';
export interface Settings { music: boolean; musicVol: number; sfx: boolean; vibe: boolean; control: ControlType; quality: Quality; /** true until the player picks a quality by hand */ qualityAuto: boolean }
export interface SaveData {
  unlocked: number;          // highest playable level (1-based)
  stars: number[];           // per level, 0..3
  best: number[];            // best score per level
  bestPct: number[];         // best area per level
  highScore: number;
  coins: number;
  owned: DroneId[];
  drone: DroneId;
  settings: Settings;
}

export const DRONES: Array<{ id: DroneId; name: string; price: number }> = [
  { id: 'basic', name: 'בסיסי', price: 0 },
  { id: 'fast', name: 'מהיר', price: 1200 },
  { id: 'armored', name: 'משוריין', price: 2500 },
  { id: 'gold', name: 'זהב', price: 5000 },
  { id: 'neon', name: 'ניאון', price: 3500 },
  { id: 'ufo', name: 'עב"ם', price: 4500 },
];

const KEY = 'kibush-shetach-save-v1';

const touchFirst = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);
const lowEnd = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent);

export function defaults(): SaveData {
  return {
    unlocked: 1,
    stars: new Array(LEVEL_COUNT).fill(0),
    best: new Array(LEVEL_COUNT).fill(0),
    bestPct: new Array(LEVEL_COUNT).fill(0),
    highScore: 0,
    coins: 0,
    owned: ['basic'],
    drone: 'basic',
    settings: { music: true, musicVol: 0.7, sfx: true, vibe: true, control: touchFirst() ? 'touch' : 'keyboard', quality: lowEnd() ? 'medium' : 'high', qualityAuto: true },
  };
}

export function load(): SaveData {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const j = JSON.parse(raw) as Partial<SaveData>;
    const arr = (a: unknown, n: number) => (Array.isArray(a) ? Array.from({ length: n }, (_, i) => Number(a[i]) || 0) : new Array(n).fill(0));
    return {
      unlocked: Math.max(1, Math.min(LEVEL_COUNT, Number(j.unlocked) || 1)),
      stars: arr(j.stars, LEVEL_COUNT),
      best: arr(j.best, LEVEL_COUNT),
      bestPct: arr(j.bestPct, LEVEL_COUNT),
      highScore: Number(j.highScore) || 0,
      coins: Math.max(0, Number(j.coins) || 0),
      owned: Array.isArray(j.owned) && j.owned.length ? (j.owned.filter((x) => DRONES.some((dr) => dr.id === x)) as DroneId[]) : ['basic'],
      drone: DRONES.some((dr) => dr.id === j.drone) ? (j.drone as DroneId) : 'basic',
      settings: { ...d.settings, ...(j.settings ?? {}) },
    };
  } catch { return d; }
}

export function save(s: SaveData): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

/** Record a finished level. Returns the coins earned. */
export function recordWin(s: SaveData, level: number, stars: number, score: number, pct: number, coins: number): void {
  const i = level - 1;
  s.stars[i] = Math.max(s.stars[i], stars);
  s.best[i] = Math.max(s.best[i], score);
  s.bestPct[i] = Math.max(s.bestPct[i], pct);
  s.highScore = Math.max(s.highScore, score);
  s.coins += coins;
  if (level < LEVEL_COUNT) s.unlocked = Math.max(s.unlocked, level + 1);
  save(s);
}
