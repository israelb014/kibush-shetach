// Game simulation: drone, line, balls, crawler, power-ups, lives, score. Pure logic (no DOM, no Three.js).
import { BLOCK, CAPT, EMPTY, Grid, H, TRAIL, W } from './grid';
import { GOAL, type LevelConfig } from './levels';
import { rng } from './rng';
import { closurePoints, overflowBonus, starsFor, timeBonus } from './scoring';

export type Dir = 0 | 1 | 2 | 3; // up(-y) right(+x) down(+y) left(-x)
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
const opposite = (d: Dir) => ((d + 2) % 4) as Dir;

export type PowerKind = 'shield' | 'slow' | 'life' | 'speed';
export const POWER_KINDS: PowerKind[] = ['shield', 'slow', 'life', 'speed'];
export const POWER_LIFETIME = 8;
export const SHIELD_TIME = 5;
export const SLOW_TIME = 6;
export const SPEED_TIME = 6;
export const MAX_LIVES = 5;
export const BALL_R = 0.65;
export const DRONE_R = 0.42;

export interface Ball { x: number; y: number; vx: number; vy: number; r: number }
export interface Power { kind: PowerKind; x: number; y: number; age: number; id: number }
export interface Mover { cx: number; cy: number; tx: number; ty: number; t: number; moving: boolean; dir: Dir }

export type SimEvent =
  | { type: 'capture'; cells: number[]; pct: number; points: number; cx: number; cy: number; total: number }
  | { type: 'hit'; x: number; y: number; cause: 'ball' | 'crawler'; lives: number }
  | { type: 'power'; kind: PowerKind; x: number; y: number }
  | { type: 'powerSpawn'; kind: PowerKind; x: number; y: number }
  | { type: 'trailStart' }
  | { type: 'step' }
  | { type: 'bounce'; x: number; y: number }
  | { type: 'win'; pct: number; seconds: number; score: number; stars: number; bonus: number }
  | { type: 'lose'; pct: number; score: number };

export class Sim {
  readonly cfg: LevelConfig;
  readonly grid: Grid;
  readonly rand: () => number;
  drone: Mover;
  balls: Ball[] = [];
  crawler: (Mover & { path: Array<[number, number]> }) | null = null;
  powers: Power[] = [];
  trail: Array<[number, number]> = [];
  trailStart: [number, number] | null = null;
  lives = 3;
  score = 0;
  time = 0;
  state: 'play' | 'won' | 'lost' = 'play';
  shield = 0;
  slow = 0;
  speed = 0;
  invuln = 0;
  events: SimEvent[] = [];
  private nextPower = 6;
  private powerId = 0;
  private wanted: Dir | null = null;

  constructor(cfg: LevelConfig, seed = cfg.seed) {
    this.cfg = cfg;
    this.rand = rng(seed);
    this.grid = new Grid(W, H, 2, cfg.blocks);
    const sx = Math.floor(W / 2), sy = H - 1;
    this.drone = { cx: sx, cy: sy, tx: sx, ty: sy, t: 0, moving: false, dir: 0 };
    for (let i = 0; i < cfg.balls; i++) this.balls.push(this.spawnBall(cfg.ballSpeed));
    if (cfg.crawler) { this.crawler = { cx: 0, cy: 0, tx: 0, ty: 0, t: 0, moving: false, dir: 1, path: [] }; this.placeCrawlerFar(); }
    this.nextPower = 5 + this.rand() * 5;
  }

  private spawnBall(speed: number): Ball {
    const g = this.grid;
    for (let k = 0; k < 400; k++) {
      const x = 6 + Math.floor(this.rand() * (W - 12));
      const y = 6 + Math.floor(this.rand() * (H - 14));
      if (g.get(x, y) !== EMPTY) continue;
      if (this.balls.some((b) => Math.hypot(b.x - x, b.y - y) < 6)) continue;
      const q = Math.floor(this.rand() * 4);
      const a = (q * Math.PI) / 2 + (0.35 + this.rand() * 0.85) * 1; // 20..70 degrees inside each quadrant
      return { x: x + 0.5, y: y + 0.5, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: BALL_R };
    }
    return { x: W / 2, y: H / 2, vx: speed * 0.7, vy: speed * 0.7, r: BALL_R };
  }

  /** Continuous drone position in cell units (cell centers at i+0.5). */
  dronePos(): [number, number] {
    const d = this.drone;
    return [d.cx + (d.tx - d.cx) * d.t + 0.5, d.cy + (d.ty - d.cy) * d.t + 0.5];
  }
  moverPos(m: Mover): [number, number] { return [m.cx + (m.tx - m.cx) * m.t + 0.5, m.cy + (m.ty - m.cy) * m.t + 0.5]; }
  drawing(): boolean { return this.trail.length > 0; }
  percent(): number { return this.grid.percent(); }
  droneSpeed(): number { return this.cfg.droneSpeed * (this.speed > 0 ? 1.5 : 1); }

  /** Desired direction from input (null = no key held). */
  setInput(d: Dir | null): void { this.wanted = d; }

  step(dt: number): void {
    if (this.state !== 'play') return;
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.shield = Math.max(0, this.shield - dt);
    this.slow = Math.max(0, this.slow - dt);
    this.speed = Math.max(0, this.speed - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.stepDrone(dt);
    if (this.state !== 'play') return;
    const n = Math.max(1, Math.ceil((this.cfg.ballSpeed * dt) / 0.2));
    for (let i = 0; i < n && this.state === 'play'; i++) this.stepBalls(dt / n);
    if (this.state !== 'play') return;
    if (this.crawler) this.stepCrawler(dt);
    this.stepPowers(dt);
  }

  // ---------- drone ----------
  private stepDrone(dt: number): void {
    const d = this.drone;
    let dist = this.droneSpeed() * dt;
    let guard = 0;
    while (guard++ < 8) {
      if (!d.moving) {
        if (!this.startMove()) return;
      }
      const need = 1 - d.t;
      if (dist < need) { d.t += dist; return; }
      dist -= need;
      d.cx = d.tx; d.cy = d.ty; d.t = 0; d.moving = false;
      this.arrive();
      if (this.state !== 'play') return;
    }
  }

  /** Pick the next cell. Returns false if the drone stays put. */
  private startMove(): boolean {
    const d = this.drone;
    const g = this.grid;
    const drawing = this.drawing();
    let dir: Dir | null = this.wanted;
    if (drawing) {
      if (dir === null || dir === opposite(d.dir)) dir = d.dir; // keeps flying while outside; no U-turn into the line
    }
    if (dir === null) return false;
    let nx = d.cx + DX[dir], ny = d.cy + DY[dir];
    let v = g.get(nx, ny);
    if ((v === BLOCK || v === TRAIL || !g.inside(nx, ny)) && drawing && dir !== d.dir && this.wanted !== null) {
      // wanted turn is blocked: keep going straight
      dir = d.dir; nx = d.cx + DX[dir]; ny = d.cy + DY[dir]; v = g.get(nx, ny);
    }
    if (!g.inside(nx, ny) || v === BLOCK || v === TRAIL) return false;
    d.dir = dir;
    d.tx = nx; d.ty = ny; d.t = 0; d.moving = true;
    if (v === EMPTY) {
      if (!drawing) { this.trailStart = [d.cx, d.cy]; this.events.push({ type: 'trailStart' }); }
      g.set(nx, ny, TRAIL);
      this.trail.push([nx, ny]);
    }
    return true;
  }

  private arrive(): void {
    const d = this.drone;
    const v = this.grid.get(d.cx, d.cy);
    this.collectPowerAt(d.cx, d.cy);
    if (v === CAPT && this.trail.length > 0) this.close();
    else if (v === TRAIL) this.events.push({ type: 'step' });
  }

  private close(): void {
    const before = this.grid.percent();
    const ballCells = this.balls.map((b) => [Math.floor(b.x), Math.floor(b.y)] as [number, number]);
    const cells = this.grid.closeTrail(ballCells);
    this.trail = [];
    this.trailStart = null;
    const pct = this.grid.percent() - before;
    const points = closurePoints(pct, this.cfg.n);
    this.score += points;
    let sx = 0, sy = 0;
    for (const i of cells) { sx += i % W; sy += Math.floor(i / W); }
    const cx = cells.length ? sx / cells.length + 0.5 : 0, cy = cells.length ? sy / cells.length + 0.5 : 0;
    this.events.push({ type: 'capture', cells, pct, points, cx, cy, total: this.grid.percent() });
    // power-ups swallowed by the capture are collected
    for (const p of [...this.powers]) if (this.grid.get(p.x, p.y) === CAPT) this.takePower(p);
    // balls stuck inside captured cells (should not happen) are moved out
    for (const b of this.balls) this.unstick(b);
    const total = this.grid.percent();
    if (total >= GOAL) {
      this.state = 'won';
      const bonus = timeBonus(this.time) + overflowBonus(total);
      this.score += bonus;
      this.events.push({ type: 'win', pct: total, seconds: this.time, score: this.score, stars: starsFor(total, this.time), bonus });
    }
  }

  private unstick(b: Ball): void {
    const cx = Math.floor(b.x), cy = Math.floor(b.y);
    if (this.grid.get(cx, cy) === EMPTY) return;
    const i = this.grid.nearestEmpty(cx, cy, 6);
    if (i >= 0) { b.x = (i % W) + 0.5; b.y = Math.floor(i / W) + 0.5; }
  }

  // ---------- balls ----------
  private stepBalls(dt: number): void {
    const g = this.grid;
    const k = this.slow > 0 ? 0.5 : 1;
    for (const b of this.balls) {
      const sx = Math.sign(b.vx), sy = Math.sign(b.vy);
      let bounced = false;
      const nx = b.x + b.vx * dt * k;
      if (g.solid(Math.floor(nx + sx * b.r), Math.floor(b.y))) { b.vx = -b.vx; bounced = true; } else b.x = nx;
      const ny = b.y + b.vy * dt * k;
      if (g.solid(Math.floor(b.x), Math.floor(ny + sy * b.r))) { b.vy = -b.vy; bounced = true; } else b.y = ny;
      if (!bounced && g.solid(Math.floor(b.x + sx * b.r), Math.floor(b.y + sy * b.r))) {
        // corner: reflect both
        b.vx = -b.vx; b.vy = -b.vy; bounced = true;
      }
      if (bounced) this.events.push({ type: 'bounce', x: b.x, y: b.y });
      if (this.hitTest(b)) { this.loseLife(b.x, b.y, 'ball'); return; }
    }
  }

  /** Does this ball touch the line, or the drone while it is outside? */
  hitTest(b: Ball): boolean {
    if (!this.drawing() || this.shield > 0 || this.invuln > 0) return false;
    const g = this.grid;
    const x0 = Math.floor(b.x - b.r), x1 = Math.floor(b.x + b.r);
    const y0 = Math.floor(b.y - b.r), y1 = Math.floor(b.y + b.r);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (g.get(x, y) !== TRAIL) continue;
      // the cell the drone is still entering only counts for the part already drawn
      const qx = Math.max(x, Math.min(b.x, x + 1)), qy = Math.max(y, Math.min(b.y, y + 1));
      if ((qx - b.x) ** 2 + (qy - b.y) ** 2 < b.r * b.r * 0.85) return true;
    }
    const [dx, dy] = this.dronePos();
    return Math.hypot(dx - b.x, dy - b.y) < b.r + DRONE_R;
  }

  loseLife(x: number, y: number, cause: 'ball' | 'crawler'): void {
    this.lives--;
    this.grid.clearTrail();
    const back = this.trailStart;
    this.trail = [];
    this.trailStart = null;
    const d = this.drone;
    if (back) { d.cx = back[0]; d.cy = back[1]; }
    d.tx = d.cx; d.ty = d.cy; d.t = 0; d.moving = false;
    this.invuln = 2;
    this.events.push({ type: 'hit', x, y, cause, lives: this.lives });
    if (cause === 'crawler' && this.crawler) this.placeCrawlerFar();
    if (this.lives <= 0) {
      this.state = 'lost';
      this.events.push({ type: 'lose', pct: this.grid.percent(), score: this.score });
    }
  }

  // ---------- crawler ----------
  private placeCrawlerFar(): void {
    const c = this.crawler!;
    const [dx, dy] = this.dronePos();
    const corners: Array<[number, number]> = [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]];
    corners.sort((a, b) => Math.hypot(b[0] - dx, b[1] - dy) - Math.hypot(a[0] - dx, a[1] - dy));
    const [x, y] = corners[0];
    c.cx = c.tx = x; c.cy = c.ty = y; c.t = 0; c.moving = false;
    c.path = [];
  }

  private stepCrawler(dt: number): void {
    const c = this.crawler!;
    let dist = this.cfg.crawlerSpeed * (this.slow > 0 ? 0.5 : 1) * dt;
    let guard = 0;
    while (dist > 0 && guard++ < 6) {
      if (!c.moving) {
        const n = this.crawlerNext();
        if (!n) break;
        c.tx = n[0]; c.ty = n[1]; c.t = 0; c.moving = true;
        c.dir = (n[0] > c.cx ? 1 : n[0] < c.cx ? 3 : n[1] > c.cy ? 2 : 0) as Dir;
      }
      const need = 1 - c.t;
      if (dist < need) { c.t += dist; dist = 0; break; }
      dist -= need;
      c.path.unshift([c.cx, c.cy]);
      if (c.path.length > 12) c.path.length = 12;
      c.cx = c.tx; c.cy = c.ty; c.t = 0; c.moving = false;
    }
    if (this.invuln > 0 || this.shield > 0) return;
    const [ax, ay] = this.moverPos(c);
    const [dx, dy] = this.dronePos();
    if (Math.hypot(ax - dx, ay - dy) < 0.9) this.loseLife(dx, dy, 'crawler');
  }

  /** BFS over captured cells toward the drone (or the point where its line started). */
  crawlerNext(): [number, number] | null {
    const c = this.crawler!;
    const g = this.grid;
    const goal = this.drawing() && this.trailStart ? this.trailStart : [this.drone.cx, this.drone.cy];
    if (g.get(goal[0], goal[1]) !== CAPT) return this.wander(c);
    const start = g.idx(goal[0], goal[1]);
    const me = g.idx(c.cx, c.cy);
    if (start === me) return this.wander(c);
    const seen = new Int32Array(W * H).fill(-1);
    const q = [start];
    seen[start] = start;
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      const x = i % W, y = (i - x) / W;
      for (let k = 0; k < 4; k++) {
        const nx = x + DX[k], ny = y + DY[k];
        if (g.get(nx, ny) !== CAPT) continue;
        const j = g.idx(nx, ny);
        if (seen[j] >= 0) continue;
        seen[j] = i;
        if (j === me) return [x, y];
        q.push(j);
      }
    }
    return this.wander(c);
  }

  private wander(c: Mover): [number, number] | null {
    const g = this.grid;
    const opts: Array<[number, number]> = [];
    for (let k = 0; k < 4; k++) {
      const nx = c.cx + DX[k], ny = c.cy + DY[k];
      if (g.get(nx, ny) === CAPT && k !== opposite(c.dir)) opts.push([nx, ny]);
    }
    if (!opts.length) {
      const k = opposite(c.dir);
      const nx = c.cx + DX[k], ny = c.cy + DY[k];
      return g.get(nx, ny) === CAPT ? [nx, ny] : null;
    }
    return opts[Math.floor(this.rand() * opts.length)];
  }

  // ---------- power-ups ----------
  private stepPowers(dt: number): void {
    for (const p of this.powers) p.age += dt;
    this.powers = this.powers.filter((p) => p.age < POWER_LIFETIME);
    this.nextPower -= dt;
    if (this.nextPower <= 0) {
      this.nextPower = 9 + this.rand() * 7;
      if (this.powers.length < 2) this.spawnPower();
    }
  }

  spawnPower(kind?: PowerKind): Power | null {
    const g = this.grid;
    const k: PowerKind = kind ?? (this.lives >= MAX_LIVES ? (['shield', 'slow', 'speed'] as PowerKind[])[Math.floor(this.rand() * 3)] : POWER_KINDS[Math.floor(this.rand() * 4)]);
    for (let t = 0; t < 300; t++) {
      const x = 3 + Math.floor(this.rand() * (W - 6));
      const y = 3 + Math.floor(this.rand() * (H - 6));
      if (g.get(x, y) !== EMPTY) continue;
      if (this.balls.some((b) => Math.hypot(b.x - x, b.y - y) < 4)) continue;
      const p: Power = { kind: k, x, y, age: 0, id: ++this.powerId };
      this.powers.push(p);
      this.events.push({ type: 'powerSpawn', kind: k, x, y });
      return p;
    }
    return null;
  }

  private collectPowerAt(x: number, y: number): void {
    const p = this.powers.find((q) => q.x === x && q.y === y);
    if (p) this.takePower(p);
  }

  private takePower(p: Power): void {
    this.powers = this.powers.filter((q) => q !== p);
    if (p.kind === 'shield') this.shield = SHIELD_TIME;
    else if (p.kind === 'slow') this.slow = SLOW_TIME;
    else if (p.kind === 'speed') this.speed = SPEED_TIME;
    else this.lives = Math.min(MAX_LIVES, this.lives + 1);
    this.events.push({ type: 'power', kind: p.kind, x: p.x, y: p.y });
  }

  drainEvents(): SimEvent[] { const e = this.events; this.events = []; return e; }
}
