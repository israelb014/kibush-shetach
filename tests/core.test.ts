import { describe, expect, it } from 'vitest';
import { CAPT, EMPTY, Grid, TRAIL, W, H, BLOCK } from '../src/core/grid';
import { levelConfig, LEVEL_COUNT, GOAL } from '../src/core/levels';
import { Sim, type Dir } from '../src/core/sim';
import { closurePoints, coinsFor, starsFor, timeBonus, overflowBonus } from '../src/core/scoring';

describe('grid', () => {
  it('starts with a 2-cell captured frame and 0%', () => {
    const g = new Grid();
    expect(g.get(0, 0)).toBe(CAPT);
    expect(g.get(1, 20)).toBe(CAPT);
    expect(g.get(2, 20)).toBe(EMPTY);
    expect(g.get(W - 2, 5)).toBe(CAPT);
    expect(g.interiorTotal).toBe((W - 4) * (H - 4));
    expect(g.percent()).toBe(0);
  });

  it('captures the side without a ball (flood fill)', () => {
    const g = new Grid();
    for (let y = 2; y < H - 2; y++) g.set(10, y, TRAIL); // vertical line at x=10
    const got = g.closeTrail([[40, 20]]);
    // trail + region x=2..9 captured
    expect(got.length).toBe((H - 4) * 9);
    expect(g.get(5, 10)).toBe(CAPT);
    expect(g.get(10, 10)).toBe(CAPT);
    expect(g.get(11, 10)).toBe(EMPTY);
    expect(g.percent()).toBeCloseTo((9 / 60) * 100, 5);
  });

  it('captures nothing but the line when balls are on both sides', () => {
    const g = new Grid();
    for (let y = 2; y < H - 2; y++) g.set(30, y, TRAIL);
    const got = g.closeTrail([[10, 10], [50, 10]]);
    expect(got.length).toBe(H - 4);
  });

  it('captures both sides when there are no balls', () => {
    const g = new Grid();
    for (let y = 2; y < H - 2; y++) g.set(30, y, TRAIL);
    g.closeTrail([]);
    expect(g.percent()).toBe(100);
  });

  it('blocks are not counted and stop the fill', () => {
    const g = new Grid(W, H, 2, [[20, 20, 2, 2]]);
    expect(g.get(20, 20)).toBe(BLOCK);
    expect(g.interiorTotal).toBe((W - 4) * (H - 4) - 4);
    expect(g.solid(21, 21)).toBe(true);
  });

  it('clearTrail erases an unfinished line', () => {
    const g = new Grid();
    g.set(5, 5, TRAIL); g.set(5, 6, TRAIL);
    g.clearTrail();
    expect(g.get(5, 5)).toBe(EMPTY);
  });
});

describe('levels', () => {
  it('has 50 levels, 2 balls at 1 and 7 at 50, speed rising', () => {
    expect(LEVEL_COUNT).toBe(50);
    expect(levelConfig(1).balls).toBe(2);
    expect(levelConfig(50).balls).toBe(7);
    for (let n = 2; n <= 50; n++) {
      expect(levelConfig(n).ballSpeed).toBeGreaterThan(levelConfig(n - 1).ballSpeed);
      expect(levelConfig(n).balls).toBeGreaterThanOrEqual(levelConfig(n - 1).balls);
    }
  });
  it('blocks from world 2, crawler from world 3', () => {
    expect(levelConfig(10).blocks.length).toBe(0);
    expect(levelConfig(11).blocks.length).toBeGreaterThan(0);
    expect(levelConfig(20).crawler).toBe(false);
    expect(levelConfig(21).crawler).toBe(true);
    expect(levelConfig(21).label).toBe('3-1');
  });
});

describe('scoring', () => {
  it('bigger closures are worth more than linear', () => {
    expect(closurePoints(20)).toBeGreaterThan(2 * closurePoints(10));
    expect(closurePoints(0)).toBe(0);
  });
  it('stars', () => {
    expect(starsFor(74, 50)).toBe(0);
    expect(starsFor(76, 50)).toBe(1);
    expect(starsFor(80, 200)).toBe(2);
    expect(starsFor(86, 200)).toBe(2);
    expect(starsFor(86, 119)).toBe(3);
    expect(starsFor(84.9, 60)).toBe(2);
  });
  it('coins and bonuses', () => {
    expect(coinsFor(0)).toBe(0);
    expect(coinsFor(1)).toBe(260);
    expect(coinsFor(3)).toBe(280);
    expect(timeBonus(200)).toBe(0);
    expect(timeBonus(100)).toBe(800);
    expect(overflowBonus(78.4)).toBe(300);
    expect(GOAL).toBe(75);
  });
});

function run(sim: Sim, dir: Dir | null, seconds: number) {
  sim.setInput(dir);
  for (let t = 0; t < seconds; t += 1 / 60) sim.step(1 / 60);
}

describe('sim', () => {
  it('drone draws a line and closes it to capture area', () => {
    const sim = new Sim(levelConfig(1));
    sim.balls.forEach((b) => { b.x = 50.5; b.y = 20.5; b.vx = 0; b.vy = 0; }); // park balls on the right
    // walk left along the bottom frame to x=8, then up across the arena
    run(sim, 3, 2.1);
    expect(sim.drone.cx).toBeLessThan(12);
    run(sim, 0, 4);
    const ev = sim.drainEvents();
    const cap = ev.find((e) => e.type === 'capture');
    expect(cap).toBeTruthy();
    expect(sim.percent()).toBeGreaterThan(5);
    expect(sim.score).toBeGreaterThan(0);
    expect(sim.grid.get(3, 20)).toBe(CAPT);
    expect(sim.grid.get(55, 20)).toBe(EMPTY);
  });

  it('ball touching the line costs a life and erases the line', () => {
    const sim = new Sim(levelConfig(1));
    sim.balls.forEach((b) => { b.x = 50.5; b.y = 20.5; b.vx = 0; b.vy = 0; });
    sim.setInput(0);
    for (let i = 0; i < 40; i++) sim.step(1 / 60); // a few cells into the arena
    expect(sim.drawing()).toBe(true);
    const [x, y] = sim.trail[0];
    sim.balls[0].x = x + 0.5; sim.balls[0].y = y + 0.5; sim.balls[0].vx = 0.01;
    sim.step(1 / 60);
    const ev = sim.drainEvents();
    expect(ev.some((e) => e.type === 'hit')).toBe(true);
    expect(sim.lives).toBe(2);
    expect(sim.drawing()).toBe(false);
    expect(sim.grid.get(x, y)).toBe(EMPTY);
  });

  it('balls bounce off captured area and stay in the open field', () => {
    const sim = new Sim(levelConfig(5));
    for (let i = 0; i < 60 * 30; i++) sim.step(1 / 60);
    for (const b of sim.balls) {
      expect(b.x).toBeGreaterThan(2);
      expect(b.x).toBeLessThan(W - 2);
      expect(b.y).toBeGreaterThan(2);
      expect(b.y).toBeLessThan(H - 2);
    }
  });

  it('shield prevents losing a life', () => {
    const sim = new Sim(levelConfig(1));
    sim.balls.forEach((b) => { b.x = 50.5; b.y = 20.5; b.vx = 0; b.vy = 0; });
    sim.shield = 5;
    run(sim, 0, 0.6);
    const [x, y] = sim.trail[0];
    sim.balls[0].x = x + 0.5; sim.balls[0].y = y + 0.5;
    sim.step(1 / 60);
    expect(sim.lives).toBe(3);
  });

  it('power-ups apply their effects', () => {
    const sim = new Sim(levelConfig(1));
    sim.balls.forEach((b) => { b.x = 50.5; b.y = 20.5; b.vx = 0; b.vy = 0; });
    const p = sim.spawnPower('life')!;
    p.x = sim.drone.cx; p.y = sim.drone.cy - 3;
    run(sim, 0, 0.4);
    expect(sim.lives).toBe(4);
    const s = sim.spawnPower('speed')!;
    expect(s).toBeTruthy();
    s.x = sim.drone.cx; s.y = sim.drone.cy - 1;
    run(sim, 0, 0.2);
    expect(sim.speed).toBeGreaterThan(5);
    expect(sim.droneSpeed()).toBeCloseTo(18);
  });

  it('crawler chases the drone on captured cells and costs a life', () => {
    const sim = new Sim(levelConfig(21));
    sim.balls.forEach((b) => { b.x = 32.5; b.y = 20.5; b.vx = 0; b.vy = 0; });
    expect(sim.crawler).toBeTruthy();
    let lost = false;
    for (let i = 0; i < 60 * 30 && !lost; i++) {
      sim.step(1 / 60);
      const c = sim.crawler!;
      expect(sim.grid.get(c.cx, c.cy)).toBe(CAPT);
      lost = sim.lives < 3;
    }
    expect(lost).toBe(true);
  });

  it('reaching 75% wins with stars', () => {
    const sim = new Sim(levelConfig(1));
    sim.balls.forEach((b, i) => { b.x = 55.5 + i; b.y = 20.5; b.vx = 0; b.vy = 0; });
    // line at x=50 from top to bottom: captures x=2..50 (49/60 = 81.7%)
    for (let y = 2; y < H - 2; y++) sim.grid.set(50, y, TRAIL);
    sim.trail = [[50, 2]];
    sim.trailStart = [50, 1];
    sim.drone.cx = 50; sim.drone.cy = H - 3; sim.drone.tx = 50; sim.drone.ty = H - 3; sim.drone.dir = 2;
    sim.setInput(2);
    for (let i = 0; i < 10; i++) sim.step(1 / 60);
    const ev = sim.drainEvents();
    const win = ev.find((e) => e.type === 'win');
    expect(win).toBeTruthy();
    expect(sim.state).toBe('won');
    if (win && win.type === 'win') expect(win.stars).toBe(2);
  });

  it('three hits lose the game', () => {
    const sim = new Sim(levelConfig(1));
    for (let i = 0; i < 3; i++) { sim.invuln = 0; sim.loseLife(0, 0, 'ball'); }
    expect(sim.state).toBe('lost');
  });
});
