// Screenshot tour of every screen: node scripts/shots.mjs [outDir] [w] [h]
import { mkdirSync, readFileSync } from 'node:fs';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';

const out = process.argv[2] ?? 'shots/tour';
const W = Number(process.argv[3] ?? 1344), H = Number(process.argv[4] ?? 756);
mkdirSync(out, { recursive: true });
const { srv, url } = await serve('dist');
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: !!process.env.TOUCH });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.addInitScript(readFileSync(new URL('./bot.js', import.meta.url), 'utf8'));
await page.addInitScript(() => localStorage.setItem('kibush-shetach-save-v1', JSON.stringify({ unlocked: 24, coins: 3450, owned: ['basic', 'fast'], drone: 'basic', stars: [3, 2, 2, 3, 2, 1, 2, 3, 3, 2, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1], highScore: 4820 })));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
await page.goto(url + 'index.html?nofs');
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 30000 });
await wait(1200);
await shot('01_title');
await page.evaluate(() => window.game.showLevels());
await wait(2500);
await shot('02_levels');
// gameplay in three worlds
for (const [n, name, lvl] of [[3, 'gameplay_lab', 3], ['5a', 'gameplay_factory', 14], [5, 'gameplay_space', 24], ['5b', 'gameplay_ice', 34], [6, 'gameplay_fire', 42]]) {
  await page.evaluate((l) => { const g = window.game; g.data.unlocked = 50; g.startLevel(l); g.autoplay = window.__bot; g.sim.balls.forEach((b) => { b.vx *= 0.4; b.vy *= 0.4; }); }, lvl);
  await wait(n === 3 ? 7000 : 6000);
  if (n === 6) await page.evaluate(() => { const s = window.game.sim; for (const k of ['shield', 'slow', 'life']) { const p = s.spawnPower(k); } });
  await wait(600);
  await shot(`0${n}_${name}`);
}
// capture moment
await page.evaluate(() => { const g = window.game; g.startLevel(3); g.autoplay = window.__bot; g.sim.balls.forEach((b) => { b.vx *= 0.3; b.vy *= 0.3; }); g.sim.lives = 5; });
await page.waitForFunction(() => window.game.sim && window.game.sim.percent() > 25, null, { timeout: 60000 }).catch(() => console.log('bot slow'));
const p0 = await page.evaluate(() => window.game.sim.percent());
await page.waitForFunction((p) => window.game.sim.percent() > p + 1, p0, { timeout: 30000 }).catch(() => console.log('no capture'));
await wait(250);
await shot('04_capture');
await page.evaluate(() => window.game.pause());
await wait(400);
await shot('07_pause');
// win
await page.evaluate(() => {
  const g = window.game; g.startLevel(3); g.autoplay = null;
  const s = g.sim; s.time = 98;
  s.balls.forEach((b, i) => { b.x = 56.5; b.y = 6.5 + i * 8; b.vx = 0; b.vy = 0; });
  for (let y = 2; y < 38; y++) s.grid.set(50, y, 2);
  s.trail = [[50, 2]]; s.trailStart = [50, 1];
  Object.assign(s.drone, { cx: 50, cy: 37, tx: 50, ty: 37, dir: 2 }); s.setInput(2);
  g.readyT = 0;
});
await wait(3200);
await shot('08_win');
// lose
await page.evaluate(() => { const g = window.game; g.startLevel(3); g.readyT = 0; const s = g.sim; s.lives = 1; s.score = 2140; s.grid.interiorCaptured = Math.round(s.grid.interiorTotal * 0.58); s.invuln = 0; s.loseLife(30, 20, 'ball'); });
await wait(2500);
await shot('09_lose');
await page.evaluate(() => window.game.showGarage());
await wait(1500);
await shot('10_garage');
await page.evaluate(() => window.game.showSettings('title'));
await wait(800);
await shot('11_settings');
await page.goto(url + 'download.html');
await wait(2500);
await shot('12_download');
console.log(logs.join('\n') || 'no console errors');
await browser.close();
srv.close();
