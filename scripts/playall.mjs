// Bot plays the first and last level of every world and reports result, fps and console errors.
// Usage: DISPLAY=:0 node scripts/playall.mjs   (or CI=1 for headless)
import { readFileSync } from 'node:fs';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';

const { srv, url } = await serve('dist');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1344, height: 756 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(readFileSync(new URL('./bot.js', import.meta.url), 'utf8'));
await page.goto(url + 'index.html?nofs' + (process.env.CI ? '&quality=low&res=0.5' : ''));
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 30000 });
let fail = 0;
for (const lvl of [1, 10, 11, 20, 21, 30, 31, 40, 41, 50]) {
  await page.evaluate((l) => {
    const g = window.game; g.data.unlocked = 50; g.startLevel(l); g.autoplay = window.__bot; g.timeScale = 2;
    g.sim.balls.forEach((b) => { b.vx *= 0.35; b.vy *= 0.35; }); g.sim.lives = 9;
  }, lvl);
  const r = await page.waitForFunction(() => { const s = window.game.sim; return s && (s.state === 'won' || s.state === 'lost') ? s.state : false; }, null, { timeout: 120000, polling: 250 })
    .then((h) => h.jsonValue()).catch(() => 'timeout');
  const info = await page.evaluate(() => ({ pct: Math.round(window.game.sim.percent()), fps: Math.round(window.game.fps()) }));
  console.log(`level ${lvl}: ${r} (${info.pct}%, ${info.fps} fps)`);
  if (r !== 'won') fail++;
  await page.waitForTimeout(1500);
}
// fps per quality on a busy level (blocks, crawler, 6+ balls)
if (!process.env.CI) {
  for (const q of ['high', 'medium', 'low']) {
    await page.evaluate((qq) => { const g = window.game; g.world.setQuality(qq); g.startLevel(45); g.autoplay = window.__bot; g.timeScale = 1; g.sim.lives = 9; }, q);
    await page.waitForTimeout(5000);
    console.log(`quality ${q}: ${Math.round(await page.evaluate(() => window.game.fps()))} fps`);
  }
}
console.log(errs.length ? 'console errors:\n' + errs.join('\n') : 'no console errors');
await browser.close();
srv.close();
process.exit(fail || errs.length ? 1 : 0);
