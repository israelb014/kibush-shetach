// Renders app icons, Android launcher icons + TV banner, and the og image with Chrome. node scripts/icons.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { launch } from './browser.mjs';

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const b64 = (p) => readFileSync(resolve(root, p)).toString('base64');
const drone = `data:image/png;base64,${b64('design/assets/drone_basic.png')}`;
const font = b64('node_modules/@fontsource/heebo/files/heebo-hebrew-900-normal.woff2');
const css = `@font-face{font-family:Heebo;font-weight:900;src:url(data:font/woff2;base64,${font}) format('woff2')}html,body{margin:0;background:transparent}`;
const grid = (cell) => `linear-gradient(rgba(80,200,255,.25) 1px,transparent 1px) 0 0/${cell}px ${cell}px,linear-gradient(90deg,rgba(80,200,255,.25) 1px,transparent 1px) 0 0/${cell}px ${cell}px`;
const icon = (s, round) => `<div style="width:${s}px;height:${s}px;position:relative;overflow:hidden;border-radius:${round ? s * 0.22 : 0}px;background:${grid(s / 8)},radial-gradient(circle at 50% 40%,#123552,#06101a 75%)">
  <div style="position:absolute;left:0;bottom:0;width:58%;height:46%;background:${grid(s / 8)},linear-gradient(160deg,#4fc4ff,#1f7fd6);box-shadow:0 0 ${s / 12}px #3cc8ff;border-top-right-radius:${s / 40}px"></div>
  <div style="position:absolute;inset:${s * 0.045}px;border:${Math.max(1, s / 40)}px solid #6fe6ff;border-radius:${round ? s * 0.18 : s * 0.04}px;box-shadow:0 0 ${s / 16}px #3cc8ff, inset 0 0 ${s / 16}px #3cc8ff"></div>
  <img src="${drone}" style="position:absolute;left:12%;top:14%;width:76%;filter:drop-shadow(0 ${s / 30}px ${s / 20}px rgba(0,0,0,.6)) drop-shadow(0 0 ${s / 25}px #4fe3ff)"></div>`;

const browser = await launch({ headed: false });
const page = await browser.newPage();
async function render(w, h, html, out, transparent = true) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>${css}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(50);
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out, omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
}
for (const s of [32, 48, 72, 96, 144, 192, 256, 512]) await render(s, s, icon(s, true), resolve(root, `public/icons/icon-${s}.png`));
await render(512, 512, icon(512, false), resolve(root, 'public/icons/maskable-512.png'), false);
await render(1024, 1024, icon(1024, true), resolve(root, 'build/icon.png'));
await render(512, 512, icon(512, true), resolve(root, 'build/icons/512x512.png'));
await render(256, 256, icon(256, true), resolve(root, 'build/icons/256x256.png'));
const res = resolve(root, 'android/app/src/main/res');
if (existsSync(res)) {
  const dens = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  for (const [d, s] of Object.entries(dens)) {
    await render(s, s, icon(s, true), `${res}/mipmap-${d}/ic_launcher.png`);
    await render(s, s, `<div style="border-radius:50%;overflow:hidden;width:${s}px;height:${s}px">${icon(s, false)}</div>`, `${res}/mipmap-${d}/ic_launcher_round.png`);
    const f = Math.round(s * 2.25);
    await render(f, f, `<div style="width:${f}px;height:${f}px;display:grid;place-items:center"><div style="width:${f * 0.62}px;height:${f * 0.62}px">${icon(Math.round(f * 0.62), false)}</div></div>`, `${res}/mipmap-${d}/ic_launcher_foreground.png`);
  }
  writeFileSync(`${res}/values/ic_launcher_background.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#06101A</color>\n</resources>\n');
  // Android TV banner 320x180
  await render(320, 180, `<div dir="rtl" style="width:320px;height:180px;display:flex;align-items:center;justify-content:center;gap:10px;background:${grid(20)},radial-gradient(ellipse at 50% 40%,#123552,#06101a 80%);font-family:Heebo;font-weight:900">
    <img src="${drone}" style="width:110px;filter:drop-shadow(0 0 8px #4fe3ff)"><div style="font-size:44px;line-height:.95;color:#fff;-webkit-text-stroke:3px #123a5a;paint-order:stroke fill;text-shadow:0 0 14px #3cc8ff">כיבוש<br>שטח</div></div>`, `${res}/drawable-xhdpi/banner.png`, false);
}
// og image from a gameplay screenshot if there is one
const shot = resolve(root, 'shots/tour/04_capture.png');
if (existsSync(shot)) {
  await render(1200, 630, `<div style="width:1200px;height:630px;background:url(data:image/png;base64,${b64('shots/tour/04_capture.png')}) center/cover"></div>`, resolve(root, 'public/og.png'), false);
}
await browser.close();
console.log('icons done');
