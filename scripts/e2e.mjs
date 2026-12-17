// End-to-end test of the built game (dist/) in Chrome: menus, keyboard navigation, a full level played by a bot,
// pause, game over, garage purchase, settings persistence, level lock, download page. Screenshots in shots/e2e.
import { mkdirSync, readFileSync } from 'node:fs';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';

const out = 'shots/e2e';
mkdirSync(out, { recursive: true });
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const { srv, url } = await serve('dist');
const browser = await launch();
const CI = !!process.env.CI;
const page = await browser.newPage({ viewport: CI ? { width: 960, height: 540 } : { width: 1280, height: 720 } });
const QS = CI ? '?nofs&quality=low&res=0.5&render=lazy' : '?nofs';
await page.addInitScript((f) => { window.CI_FAST = f; }, CI);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.addInitScript(readFileSync(new URL('./bot.js', import.meta.url), 'utf8'));
let step = 0;
const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log(`  ok ${++step} ${msg}`); };
const shot = (n) => page.screenshot({ path: `${out}/${n}.png`, timeout: 90000 }).catch((e) => console.log('  (screenshot skipped: ' + e.message.split('\n')[0] + ')'));
const screen = () => page.evaluate(() => window.game.screen);
const key = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await page.waitForTimeout(90); } };

try {
  await page.goto(url + 'index.html' + QS);
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  ok(await screen() === 'title', 'title screen shown');
  ok((await page.textContent('.title .ver')).includes(pkg.version), `version ${pkg.version} on title`);
  await shot('01_title');

  // the 3D view really draws something (not a black canvas)
  const variance = await page.evaluate(() => {
    const w = window.game.world;
    w.render();
    const gl = w.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const px = new Uint8Array(4 * 64);
    let sum = 0, sum2 = 0, n = 0;
    for (let i = 0; i < 64; i++) {
      gl.readPixels(Math.floor(((i % 8) + 0.5) * W / 8), Math.floor((Math.floor(i / 8) + 0.5) * H / 8), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(i * 4, i * 4 + 4));
      const l = px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
      sum += l; sum2 += l * l; n++;
    }
    return { mean: sum / n, var: sum2 / n - (sum / n) ** 2 };
  });
  ok(variance.mean > 8 && variance.var > 20, `3D scene rendered (mean ${variance.mean.toFixed(1)}, var ${variance.var.toFixed(0)})`);

  // keyboard navigation: the play button has focus, Down moves to the row, Enter opens a screen
  await key('ArrowDown');
  await key('ArrowDown');
  const focused = await page.evaluate(() => document.querySelector('.focus')?.textContent?.trim());
  ok(!!focused, `arrow keys move the focus (now on "${focused}")`);
  await key('Escape');
  ok(await screen() === 'title', 'Back on the title stays on title');

  // level select: world 2 is locked
  await page.evaluate(() => window.game.showLevels());
  await page.waitForTimeout(1500);
  ok(await page.locator('.wcard').count() === 5, '5 worlds on the level select');
  ok(await page.locator('.node').count() === 50, '50 level nodes');
  await page.click('[data-level="12"]', { force: true });
  ok(await screen() === 'levels', 'locked level does not start');
  await shot('02_levels');
  await key('Escape');
  ok(await screen() === 'title', 'Escape goes back to the title');

  // play level 1 with the keyboard: Enter on "play"
  await page.evaluate(() => { document.body.classList.remove('kbd'); window.game.nav.focus(document.querySelector('.playbtn')); });
  await key('Enter');
  ok(await screen() === 'game', 'Enter on play starts the game');
  ok((await page.textContent('#hud .lvl')).includes('1-1'), 'HUD shows level 1-1');
  // real keyboard input moves the drone
  await page.waitForFunction(() => window.game.readyT <= 0 && window.game.sim.time > 0, null, { timeout: 60000 });
  const x0 = await page.evaluate(() => window.game.sim.drone.cx);
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction((x) => window.game.sim.drone.cx < x - 2, x0, { timeout: 60000 }).catch(() => undefined);
  await page.keyboard.up('ArrowLeft');
  const x1 = await page.evaluate(() => window.game.sim.drone.cx);
  ok(x1 < x0 - 2, `arrow key moves the drone (${x0} -> ${x1})`);
  // pause / resume
  await key('Escape');
  ok(await screen() === 'pause', 'Escape pauses');
  await shot('03_pause');
  await key('Escape');
  ok(await screen() === 'game', 'Back resumes');
  // the bot plays the level (balls slowed so the run is short and stable)
  await page.evaluate(() => { const g = window.game; g.sim.balls.forEach((b) => { b.vx *= 0.35; b.vy *= 0.35; }); g.sim.lives = 99; g.autoplay = window.__bot; g.timeScale = CI_FAST ? 8 : 3; });
  await page.waitForFunction(() => window.game.sim.percent() > 30, null, { timeout: 90000 });
  await shot('04_gameplay');
  const drawn = await page.evaluate(() => { const g = window.game; return g.sim.balls.length === 2 && document.querySelector('.ring .pct').textContent; });
  ok(!!drawn && drawn !== '0%', `percentage ring updates (${drawn})`);
  await page.waitForFunction(() => window.game.screen === 'win', null, { timeout: 300000 });
  await page.waitForTimeout(1500);
  await shot('05_win');
  const save1 = await page.evaluate(() => JSON.parse(localStorage.getItem('kibush-shetach-save-v1')));
  ok(save1.unlocked === 2 && save1.stars[0] >= 1 && save1.coins >= 260, `win saved (stars ${save1.stars[0]}, coins ${save1.coins}, unlocked ${save1.unlocked})`);

  // next level, then lose all lives
  await page.click('[data-a="next"]');
  ok(await screen() === 'game' && (await page.textContent('#hud .lvl')).includes('1-2'), 'next level starts');
  await page.evaluate(() => { const s = window.game.sim; for (let i = 0; i < 3; i++) { s.invuln = 0; s.loseLife(30, 20, 'ball'); } window.game.handle(s.drainEvents()); });
  await page.waitForFunction(() => window.game.screen === 'lose', null, { timeout: 10000 });
  ok(true, 'game over screen after 3 lives');
  await shot('06_lose');

  // garage: buy the fast drone
  await page.evaluate(() => { window.game.data.coins = 2000; });
  await page.click('[data-a="garage"]');
  ok(await screen() === 'garage', 'drone shop opens from game over');
  await page.click('[data-drone="fast"]');
  const save2 = await page.evaluate(() => JSON.parse(localStorage.getItem('kibush-shetach-save-v1')));
  ok(save2.owned.includes('fast') && save2.drone === 'fast' && save2.coins === 800, 'bought and selected the fast drone (1,200 coins)');
  await page.click('[data-drone="gold"]');
  const save3 = await page.evaluate(() => JSON.parse(localStorage.getItem('kibush-shetach-save-v1')));
  ok(!save3.owned.includes('gold'), 'cannot buy without enough coins');
  await page.waitForTimeout(600);
  await shot('07_garage');
  await key('Escape');

  // settings persist
  await page.evaluate(() => window.game.showSettings('title'));
  ok((await page.textContent('.settings .ver')).includes(pkg.version), 'version shown in settings');
  await page.click('[data-seg="quality"] [data-v="low"]');
  await page.click('[data-t="vibe"]');
  await shot('08_settings');
  await page.click('[data-a="save"]');
  const save4 = await page.evaluate(() => JSON.parse(localStorage.getItem('kibush-shetach-save-v1')));
  ok(save4.settings.quality === 'low' && save4.settings.vibe === false, 'settings saved');
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  ok(await page.evaluate(() => window.game.data.settings.quality === 'low' && window.game.data.unlocked === 2), 'progress and settings survive a reload');

  // no emoji anywhere in the UI text
  const emoji = await page.evaluate(() => /\p{Extended_Pictographic}/u.test(document.body.innerText));
  ok(!emoji, 'no emoji in the UI');

  // download page
  await page.goto(url + 'download.html');
  await page.waitForFunction(() => document.body.dataset.resolved, null, { timeout: 20000 });
  const links = await page.evaluate(() => ['dl-win', 'dl-linux', 'dl-android'].map((id) => document.getElementById(id).href));
  ok(/\.exe$/.test(links[0]) && /\.AppImage$/.test(links[1]) && /\.apk$/.test(links[2]), 'download links point to exe / AppImage / apk');
  ok((await page.getAttribute('#play', 'href')).includes('index.html'), 'play-in-browser button');
  await shot('09_download');

  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  console.log('E2E PASSED');
} catch (e) {
  console.error(e.message);
  await shot('zz_failure').catch(() => undefined);
  if (errors.length) console.error('page errors:', errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  srv.close();
}
