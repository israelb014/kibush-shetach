import { FRAME, H, W } from './grid';
import { rng } from './rng';

export const LEVELS_PER_WORLD = 10;
export const WORLD_COUNT = 5;
export const LEVEL_COUNT = LEVELS_PER_WORLD * WORLD_COUNT;
export const GOAL = 75;

export interface WorldDef {
  id: 'lab' | 'factory' | 'space' | 'ice' | 'fire';
  name: string;
  color: string;      // main neon color
  accent: string;     // secondary
  ball: string;       // ball core color
  ballGlow: string;
  surface: 'lab' | 'space' | 'fire';
  tint: string | null; // recolor the lab surface for worlds without their own texture
}

export const WORLDS: WorldDef[] = [
  { id: 'lab', name: 'מעבדה כחולה', color: '#3cc8ff', accent: '#9be9ff', ball: '#ffb347', ballGlow: '#ff8a1e', surface: 'lab', tint: '#2f9bff' },
  { id: 'factory', name: 'מפעל כתום', color: '#ff9a2e', accent: '#ffd08a', ball: '#7fe3ff', ballGlow: '#2fb8ff', surface: 'lab', tint: '#ff9a2e' },
  { id: 'space', name: 'חלל סגול', color: '#b45cff', accent: '#e2b6ff', ball: '#d58bff', ballGlow: '#a63cff', surface: 'space', tint: null },
  { id: 'ice', name: 'קרח טורקיז', color: '#3ff0d6', accent: '#b8fff4', ball: '#ff9f5a', ballGlow: '#ff6a2a', surface: 'lab', tint: '#35e8d0' },
  { id: 'fire', name: 'אש אדומה', color: '#ff4a2a', accent: '#ffb070', ball: '#ffb347', ballGlow: '#ff4a12', surface: 'fire', tint: null },
];

export type Rect = readonly [number, number, number, number];

export interface LevelConfig {
  n: number;          // 1..50
  world: number;      // 0..4
  idx: number;        // 1..10 inside the world
  label: string;      // "3-1" (world-level) as shown in the HUD
  balls: number;
  ballSpeed: number;  // cells / s
  droneSpeed: number; // cells / s
  blocks: Rect[];
  crawler: boolean;
  crawlerSpeed: number;
  seed: number;
}

export function levelConfig(n: number): LevelConfig {
  n = Math.max(1, Math.min(LEVEL_COUNT, Math.floor(n)));
  const world = Math.floor((n - 1) / LEVELS_PER_WORLD);
  const idx = ((n - 1) % LEVELS_PER_WORLD) + 1;
  const balls = 2 + Math.floor(((n - 1) * 5) / (LEVEL_COUNT - 1));
  const ballSpeed = +(5.2 + (n - 1) * 0.085).toFixed(3);
  const crawler = world >= 2;
  const seed = 1000 + n * 7919;
  return {
    n, world, idx, label: `${world + 1}-${idx}`,
    balls, ballSpeed, droneSpeed: 12,
    blocks: world >= 1 ? makeBlocks(n, world, idx, seed) : [],
    crawler, crawlerSpeed: crawler ? 4.6 + (n - 21) * 0.05 : 0,
    seed,
  };
}

/** Wall-block obstacles: 2x2 cells, spread out, away from the frame. */
function makeBlocks(_n: number, world: number, idx: number, seed: number): Rect[] {
  const r = rng(seed);
  const count = Math.min(7, 2 + Math.floor(idx / 4) + (world - 1));
  const out: Rect[] = [];
  let tries = 0;
  while (out.length < count && tries++ < 500) {
    const x = FRAME + 5 + Math.floor(r() * (W - 2 * FRAME - 12));
    const y = FRAME + 5 + Math.floor(r() * (H - 2 * FRAME - 12));
    if (out.some(([bx, by]) => Math.abs(bx - x) < 9 && Math.abs(by - y) < 7)) continue;
    out.push([x, y, 2, 2]);
  }
  return out;
}

export function worldOf(n: number): WorldDef { return WORLDS[levelConfig(n).world]; }
