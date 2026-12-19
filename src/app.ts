// The game shell: screens, HUD, game loop, input routing, saving.
import { App as CapApp } from '@capacitor/app';
import { GOAL, LEVEL_COUNT, LEVELS_PER_WORLD, WORLDS, levelConfig } from './core/levels';
import { Sim, type SimEvent } from './core/sim';
import { coinsFor } from './core/scoring';
import { World3D, detectQuality } from './render/world3d';
import { POWER_COLORS, POWER_NAMES, type DroneId } from './render/models';
import { Input } from './input';
import { Nav, type NavKey } from './ui/nav';
import { I, heart, star } from './ui/icons';
import { A } from './assets';
import { DRONES, load, recordWin, save, type SaveData } from './save';
import { initAudio, playMusic, setAudio, sfx, suspendAudio } from './audio/sound';
import { VERSION, checkAndroidUpdate, openExternal, platform, vibrate } from './platform';

type ScreenName = 'title' | 'levels' | 'garage' | 'settings' | 'game' | 'pause' | 'win' | 'lose';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const fmtTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const h = (html: string): HTMLElement => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };

export class Game {
  readonly world: World3D;
  readonly input = new Input();
  readonly nav = new Nav();
  data: SaveData = load();
  screen: ScreenName = 'title';
  private screenEl: HTMLElement | null = null;
  private layer: HTMLElement;
  private hud: HTMLElement;
  private floaters: HTMLElement;
  sim: Sim | null = null;
  level = 1;
  private paused = false;
  private readyT = 0;
  private last = 0;
  private thumbs: string[] = [];
  private settingsFrom: ScreenName = 'title';
  private endTimer = 0;
  private hudCache = { pct: -1, score: -1, lives: -1, time: -1, powers: '' };
  private plabels = new Map<number, HTMLElement>();
  private fpsAcc = { t: 0, n: 0, fps: 60 };
  /** for tests: a bot instead of the player, and faster game time on slow (software-rendered) browsers */
  autoplay: null | ((sim: Sim) => void) = null;
  timeScale = 1;
  /** test hook (?render=lazy): draw only every 20th frame, for software-rendered CI browsers */
  private lazy = new URLSearchParams(location.search).get('render') === 'lazy';
  private frameNo = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.world = new World3D(canvas);
    this.layer = document.getElementById('screens')!;
    this.hud = document.getElementById('hud')!;
    this.floaters = document.getElementById('floaters')!;
    this.nav.onSound = () => sfx.move();
    this.input.onMenu = (k) => this.menuKey(k === 'start' ? 'ok' : k);
    this.input.onPause = () => { if (this.screen === 'game') this.pause(); };
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button === 0) document.body.classList.remove('kbd'); initAudio(); }, true);
    window.addEventListener('keydown', () => initAudio(), true);
    window.addEventListener('resize', () => { this.world.resize(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.screen === 'game') this.pause(); suspendAudio(true); } else suspendAudio(false);
    });
    if (platform() === 'android') {
      CapApp.addListener('backButton', () => this.menuKey('back')).catch(() => undefined);
    }
    this.buildHud();
  }

  async start(): Promise<void> {
    await this.world.load();
    const qp = new URLSearchParams(location.search).get('quality');
    if (this.data.settings.qualityAuto) this.data.settings.quality = detectQuality(this.world.renderer);
    this.world.setQuality(qp === 'low' || qp === 'medium' || qp === 'high' ? qp : this.data.settings.quality);
    this.forcedQuality = !!qp;
    this.world.setDrone(this.data.drone);
    setAudio(this.data.settings);
    this.showTitle();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    if (platform() === 'android') setTimeout(() => this.androidUpdate(), 2500);
    if (platform() === 'desktop') window.desktop!.onUpdate((state, v) => { if (state === 'downloaded') this.desktopUpdate(v); });
  }

  // ---------------- input routing ----------------
  private onKey(e: KeyboardEvent): void {
    const map: Record<string, NavKey> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', NumpadEnter: 'ok', Escape: 'back', Backspace: 'back', GoBack: 'back', BrowserBack: 'back' };
    if (this.screen === 'game' && !this.paused) {
      if (e.code === 'Escape' || e.code === 'KeyP' || e.key === 'GoBack' || e.code === 'Backspace') { e.preventDefault(); this.pause(); }
      else if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      return;
    }
    const k = map[e.key] ?? map[e.code] ?? (e.code === 'Space' ? 'ok' : undefined);
    if (k) { e.preventDefault(); this.menuKey(k); }
  }

  private menuKey(k: NavKey): void {
    if (document.querySelector('.modal')) {
      const m = document.querySelector('.modal') as HTMLElement;
      if (this.nav.root !== m) this.nav.set(m, m.querySelector<HTMLElement>('[data-nav]'), () => m.querySelector<HTMLElement>('[data-close]')?.click());
      this.nav.key(k);
      return;
    }
    if (this.screen === 'game') {
      if (k === 'back') this.pause();
      return;
    }
    this.nav.key(k);
  }

  // ---------------- screens ----------------
  private setScreen(name: ScreenName, el: HTMLElement | null, first: HTMLElement | null, back: (() => void) | null): void {
    this.screen = name;
    // exit animation: the old screen fades out as an inert ghost, the new one pops in
    const old = this.screenEl;
    if (old && old !== el && old.isConnected) {
      old.inert = true;
      old.classList.add('leaving');
      setTimeout(() => old.remove(), 190);
    }
    this.screenEl = el;
    if (el) { el.classList.add('entering'); this.layer.append(el); setTimeout(() => el.classList.remove('entering'), 700); }
    this.hud.classList.toggle('hidden', !(name === 'game' || name === 'pause'));
    this.nav.set(el, first, back);
    document.body.dataset.screen = name;
  }

  private setColors(worldIdx: number): void {
    const w = WORLDS[worldIdx];
    document.documentElement.style.setProperty('--c', w.color);
    document.documentElement.style.setProperty('--c2', w.accent);
  }

  showTitle(): void {
    this.stopGame();
    this.world.setDrone(this.data.drone);
    this.world.showMenu(0);
    this.setColors(0);
    playMusic(0);
    const circuit = (cls: string) => `<svg class="circuit ${cls}" viewBox="0 0 170 160" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.6"><path d="M0 34h58l18-18h50"/><path d="M0 62h96l14-14h30"/><path d="M0 92h140"/><path d="M0 122h58l18 18h50"/></g><g fill="currentColor"><circle cx="130" cy="16" r="5"/><circle cx="144" cy="48" r="5"/><circle cx="146" cy="92" r="5"/><circle cx="130" cy="140" r="5"/></g></svg>`;
    const el = h(`<div class="screen title">
      <div class="corner"><button class="btn icon" data-nav data-a="snd" aria-label="צלילים">${this.data.settings.music || this.data.settings.sfx ? I.speaker : I.mute}</button><button class="btn icon" data-nav data-a="set2" aria-label="הגדרות">${I.settings}</button></div>
      <div class="logo">${circuit('l')}<span class="w">כיבוש</span><span class="w">שטח</span>${circuit('r')}</div>
      <button class="btn playbtn" data-nav data-a="play">${I.play}<span>שחק</span></button>
      <div class="row"><button class="btn" data-nav data-a="levels">${I.map}<span>שלבים</span></button><button class="btn" data-nav data-a="garage">${I.garage}<span>מוסך</span></button><button class="btn" data-nav data-a="settings">${I.settings}<span>הגדרות</span></button></div>
      <div class="ver">גרסה ${VERSION}</div>
    </div>`);
    // the row is visually right-to-left: הגדרות on the right, שלבים on the left (as in the mockup)
    const row = el.querySelector('.row')!;
    row.append(...Array.from(row.children).reverse());
    el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
      if (!a) return;
      sfx.click();
      if (a === 'play') this.startLevel(this.nextLevel());
      else if (a === 'levels') this.showLevels();
      else if (a === 'garage') this.showGarage();
      else if (a === 'settings' || a === 'set2') this.showSettings('title');
      else if (a === 'snd') {
        const on = !(this.data.settings.music || this.data.settings.sfx);
        this.data.settings.music = on; this.data.settings.sfx = on;
        save(this.data); setAudio(this.data.settings);
        (e.target as HTMLElement).closest('button')!.innerHTML = on ? I.speaker : I.mute;
      }
    });
    this.setScreen('title', el, el.querySelector('.playbtn'), () => { if (platform() === 'android') CapApp.exitApp().catch(() => undefined); else if (platform() === 'desktop') window.desktop?.quit(); });
  }

  /** First level without stars that is unlocked (or the last one). */
  nextLevel(): number {
    for (let n = 1; n <= this.data.unlocked; n++) if (!this.data.stars[n - 1]) return n;
    return this.data.unlocked;
  }

  private coinsHtml(): string { return `<div class="coins">${I.coin}<span class="lbl">מטבעות:</span><b class="num">${fmt(this.data.coins)}</b></div>`; }

  async showLevels(focusLevel?: number): Promise<void> {
    this.stopGame();
    this.world.showMenu(0);
    this.setColors(0);
    playMusic(0);
    const el = h(`<div class="screen levels bgtech">
      <div class="topbar"><button class="backbtn" data-nav data-a="back">${I.back}<span>חזרה</span></button><h1>${I.map}<span>בחירת שלב</span></h1>${this.coinsHtml()}</div>
      <div class="worlds"></div></div>`);
    const grid = el.querySelector('.worlds')!;
    let focusEl: HTMLElement | null = null;
    const target = focusLevel ?? this.nextLevel();
    WORLDS.forEach((w, wi) => {
      const first = wi * LEVELS_PER_WORLD + 1;
      const locked = first > this.data.unlocked;
      const card = h(`<div class="wcard${locked ? ' locked' : ''}" style="--wc:${w.color}"><div class="thumb"></div><div class="wt">${w.name}</div><div class="path"></div></div>`);
      const path = card.querySelector('.path')!;
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < LEVELS_PER_WORLD; i++) pts.push([3 + (i * 94) / 9, 12 + Math.sin((Math.PI * i) / 9) * 46]);
      path.innerHTML = `<svg class="link" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts.map(([x, y]) => `${x},${y}`).join(' ')}" fill="none" stroke="${w.color}" stroke-opacity=".6" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>`;
      pts.forEach(([x, y], i) => {
        const n = first + i;
        const st = this.data.stars[n - 1];
        const lk = n > this.data.unlocked;
        const node = h(`<button class="node${lk ? ' locked' : ''}${st ? ' done' : ''}${n === this.nextLevel() && !lk ? ' next' : ''}" data-nav data-level="${n}" style="left:${x}%;top:${y}%" aria-label="שלב ${n}">${lk ? I.lock : `<span class="num">${i + 1}</span>`}${lk ? (locked ? '<span class="lk">נעול</span>' : '') : `<span class="stars">${[0, 1, 2].map((k) => star(k < st)).join('')}</span>`}</button>`);
        if (lk) node.setAttribute('aria-disabled', 'true');
        if (n === target) focusEl = node;
        path.append(node);
      });
      grid.append(card);
    });
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-a="back"]')) { sfx.click(); this.showTitle(); return; }
      const node = t.closest<HTMLElement>('[data-level]');
      if (!node) return;
      const n = Number(node.dataset.level);
      if (n > this.data.unlocked) { sfx.deny(); this.toast('השלב נעול. סיים את השלב הקודם'); return; }
      sfx.click();
      this.startLevel(n);
    });
    this.setScreen('levels', el, focusEl, () => this.showTitle());
    // world previews rendered from the real 3D arenas (once)
    if (!this.thumbs.length) {
      await new Promise((r) => setTimeout(r, 30));
      for (let i = 0; i < WORLDS.length; i++) this.thumbs.push(await this.world.thumbnail(i));
      this.world.showMenu(0);
    }
    el.querySelectorAll<HTMLElement>('.thumb').forEach((t, i) => { t.style.backgroundImage = `url(${this.thumbs[i]})`; });
  }

  showGarage(): void {
    this.stopGame();
    this.setColors(0);
    playMusic(0);
    const el = h(`<div class="screen garage">
      <div class="topbar"><button class="backbtn" data-nav data-a="back">${I.back}<span>חזרה</span></button><h1 class="cyan">מוסך רחפנים</h1>${this.coinsHtml()}</div>
      <div class="grid"></div><div class="gname"></div>
      <div class="gstats"></div></div>`);
    const grid = el.querySelector('.grid')!;
    const render = () => {
      grid.innerHTML = '';
      for (const d of DRONES) {
        const owned = this.data.owned.includes(d.id);
        const sel = this.data.drone === d.id;
        const poor = !owned && this.data.coins < d.price;
        const status = sel ? `<div class="st sel">${I.check}<span>נבחר</span></div>` : owned ? '<div class="st own">בבעלותך</div>' : `<div class="st buy${poor ? ' poor' : ''}"><span class="num">${fmt(d.price)}</span> מטבעות</div>`;
        const price = owned && d.price > 0 && !sel ? `<span class="num">${fmt(d.price)}</span> מטבעות` : '';
        grid.append(h(`<button class="dcard${sel ? ' sel' : ''}" data-nav data-drone="${d.id}"><img src="${A.drone[d.id]}" alt="" draggable="false"><div class="nm">${d.name}</div><div class="pr">${price}</div>${status}</button>`));
      }
      const stars = this.data.stars.reduce((a, b) => a + b, 0);
      const done = this.data.stars.filter((s) => s > 0).length;
      el.querySelector('.gstats')!.innerHTML = `${I.trophy}<span>שיא אישי: <b class="num">${fmt(this.data.highScore)}</b></span> | <span>כוכבים: <b class="num">${stars}/${LEVEL_COUNT * 3}</b></span> | <span>שלבים: <b class="num">${done}/${LEVEL_COUNT}</b></span>`;
      el.querySelector('.coins b')!.textContent = fmt(this.data.coins);
    };
    render();
    const preview = (id: DroneId) => {
      this.world.showGarage(id);
      el.querySelector('.gname')!.textContent = `רחפן ${DRONES.find((d) => d.id === id)!.name}`;
    };
    preview(this.data.drone);
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-a="back"]')) { sfx.click(); this.showTitle(); return; }
      const card = t.closest<HTMLElement>('[data-drone]');
      if (!card) return;
      const id = card.dataset.drone as DroneId;
      const d = DRONES.find((x) => x.id === id)!;
      if (this.data.owned.includes(id)) { this.data.drone = id; sfx.click(); }
      else if (this.data.coins >= d.price) { this.data.coins -= d.price; this.data.owned.push(id); this.data.drone = id; sfx.coin(); this.toast(`רחפן ${d.name} נקנה!`); }
      else { sfx.deny(); card.classList.add('shake'); setTimeout(() => card.classList.remove('shake'), 400); this.toast(`חסרים ${fmt(d.price - this.data.coins)} מטבעות`); preview(id); return; }
      save(this.data);
      this.world.setDrone(this.data.drone);
      render();
      preview(id);
      this.nav.focus(el.querySelector<HTMLElement>(`[data-drone="${id}"]`));
    });
    el.addEventListener('pointerover', (e) => { const c = (e.target as HTMLElement).closest<HTMLElement>('[data-drone]'); if (c) preview(c.dataset.drone as DroneId); });
    this.setScreen('garage', el, el.querySelector(`[data-drone="${this.data.drone}"]`), () => this.showTitle());
    this.nav.onMove = (f) => { if (f.dataset.drone) preview(f.dataset.drone as DroneId); };
  }

  showSettings(from: ScreenName): void {
    this.settingsFrom = from;
    const s = { ...this.data.settings };
    const orig = { ...this.data.settings };
    const el = h(`<div class="screen settings dim"><div class="frame"><div class="panel">
      <h2>${I.settings}<span>הגדרות</span></h2>
      <div class="srow"><div class="lab">${I.speaker}<span>מוזיקה</span></div><div class="ctl"><span class="state" data-st="music"></span><button class="slider" data-nav data-slider aria-label="עוצמת מוזיקה"><i class="tr"></i><i class="fl"></i><i class="th"></i></button><button class="toggle" data-nav data-t="music" aria-label="מוזיקה"></button></div></div>
      <div class="srow"><div class="lab">${I.wave}<span>צלילים</span></div><div class="ctl"><span class="state" data-st="sfx"></span><button class="toggle" data-nav data-t="sfx" aria-label="צלילים"></button></div></div>
      <div class="srow"><div class="lab">${I.vibe}<span>רטט</span></div><div class="ctl"><span class="state" data-st="vibe"></span><button class="toggle" data-nav data-t="vibe" aria-label="רטט"></button></div></div>
      <div class="srow"><div class="lab">${I.controls}<span>סוג בקרה</span></div><div class="ctl seg" data-seg="control"><button data-nav data-v="keyboard">מקלדת</button><button data-nav data-v="touch">מגע</button><button data-nav data-v="gamepad">שלט</button></div></div>
      <div class="srow"><div class="lab">${I.monitor}<span>איכות גרפיקה</span></div><div class="ctl seg" data-seg="quality"><button data-nav data-v="high">גבוהה</button><button data-nav data-v="medium">בינונית</button><button data-nav data-v="low">נמוכה</button></div></div>
      <div class="srow"><div class="lab">${I.globe}<span>שפה</span></div><div class="ctl"><span class="state" style="font-size:1em">עברית</span></div></div>
      <div class="btns"><button class="btn grey" data-nav data-a="back">חזרה</button><button class="btn green" data-nav data-a="save">${I.check}<span>שמור</span></button></div>
      <div class="ver">גרסה ${VERSION}</div>
    </div></div></div>`);
    const sync = () => {
      for (const k of ['music', 'sfx', 'vibe'] as const) {
        el.querySelector(`[data-t="${k}"]`)!.classList.toggle('on', s[k]);
        el.querySelector(`[data-st="${k}"]`)!.textContent = s[k] ? 'פעיל' : 'כבוי';
      }
      const pct = `${Math.round(s.musicVol * 100)}%`;
      (el.querySelector('.slider .fl') as HTMLElement).style.width = pct;
      (el.querySelector('.slider .th') as HTMLElement).style.left = pct;
      el.querySelectorAll<HTMLElement>('[data-seg] button').forEach((b) => {
        const seg = b.parentElement!.dataset.seg as 'control' | 'quality';
        b.classList.toggle('on', s[seg] === b.dataset.v);
      });
      setAudio(s);
    };
    sync();
    const close = (keep: boolean) => {
      if (keep) {
        const qChanged = s.quality !== this.data.settings.quality;
        this.data.settings = { ...s };
        save(this.data);
        if (qChanged) this.world.setQuality(s.quality);
      } else this.data.settings = orig;
      setAudio(this.data.settings);
      sfx.click();
      if (this.settingsFrom === 'pause') { this.screenEl?.remove(); this.screenEl = null; this.pause(true); }
      else this.showTitle();
    };
    const slider = el.querySelector<HTMLElement>('.slider')!;
    const setVol = (clientX: number) => {
      const r = slider.getBoundingClientRect();
      s.musicVol = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      if (s.musicVol > 0) s.music = true;
      sync();
    };
    slider.addEventListener('pointerdown', (e) => { setVol(e.clientX); slider.setPointerCapture(e.pointerId); });
    slider.addEventListener('pointermove', (e) => { if (e.buttons) setVol(e.clientX); });
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const tg = t.closest<HTMLElement>('[data-t]');
      if (tg) { const k = tg.dataset.t as 'music' | 'sfx' | 'vibe'; s[k] = !s[k]; sync(); sfx.click(); if (k === 'vibe') vibrate(40, s.vibe); return; }
      const sb = t.closest<HTMLElement>('[data-seg] button');
      if (sb) { const seg = sb.parentElement!.dataset.seg!; (s as unknown as Record<string, string>)[seg] = sb.dataset.v!; if (seg === 'quality') s.qualityAuto = false; sync(); sfx.click(); return; }
      const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
      if (a === 'save') close(true);
      else if (a === 'back') close(false);
    });
    if (from !== 'pause') { this.stopGame(); this.world.showMenu(0); this.setColors(0); }
    this.setScreen('settings', el, el.querySelector('[data-t="music"]'), () => close(false));
    this.nav.onKey = (k, cur) => {
      if (cur?.hasAttribute('data-slider') && (k === 'left' || k === 'right')) {
        s.musicVol = Math.max(0, Math.min(1, s.musicVol + (k === 'right' ? 0.1 : -0.1)));
        s.music = s.musicVol > 0; sync(); return true;
      }
      if (cur?.hasAttribute('data-slider') && k === 'ok') { s.music = !s.music; sync(); return true; }
      return false;
    };
    if (from === 'pause') this.hud.classList.remove('hidden');
  }

  // ---------------- game ----------------
  startLevel(n: number): void {
    n = Math.max(1, Math.min(this.data.unlocked, n));
    this.level = n;
    const cfg = levelConfig(n);
    this.sim = new Sim(cfg, cfg.seed + Math.floor(Math.random() * 100000));
    this.world.setDrone(this.data.drone);
    this.world.startLevel(this.sim);
    this.setColors(cfg.world);
    this.paused = false;
    this.readyT = 1.0;
    clearTimeout(this.endTimer);
    this.input.clear();
    this.hudCache = { pct: -1, score: -1, lives: -1, time: -1, powers: '' };
    for (const l of this.plabels.values()) l.remove();
    this.plabels.clear();
    this.floaters.innerHTML = '';
    this.hud.querySelector('.lvl')!.textContent = `שלב ${cfg.label}`;
    this.setScreen('game', null, null, null);
    this.banner(`שלב ${cfg.label}`);
    playMusic(cfg.world + 1);
    this.updateJoystick();
  }

  private stopGame(): void {
    this.sim = null;
    this.paused = false;
    clearTimeout(this.endTimer);
    for (const l of this.plabels.values()) l.remove();
    this.plabels.clear();
    this.floaters.innerHTML = '';
  }

  pause(fromSettings = false): void {
    if (!this.sim || (this.screen !== 'game' && !fromSettings)) return;
    if (this.sim.state !== 'play') return;
    this.paused = true;
    this.input.clear();
    if (!fromSettings) sfx.click();
    const pct = Math.floor(this.sim.percent());
    const el = h(`<div class="screen pause dim">
      <div class="pausebar">כיבוש שטח</div>
      <div class="frame"><div class="panel dlg"><i class="deco top"></i>
        <h2>${I.pause}<span>המשחק מושהה</span></h2>
        <div class="sub">שלב <span class="num">${this.sim.cfg.label}</span> &nbsp;|&nbsp; שטח נכבש: <span class="num">${pct}%</span></div>
        <button class="btn primary" data-nav data-a="resume">${I.play}<span>המשך</span></button>
        <button class="btn" data-nav data-a="restart">${I.restart}<span>התחל מחדש</span></button>
        <button class="btn" data-nav data-a="settings">${I.settings}<span>הגדרות</span></button>
        <button class="btn red" data-nav data-a="exit">${I.home}<span>יציאה לתפריט</span></button>
      <i class="deco bottom"></i></div></div></div>`);
    el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
      if (!a) return;
      sfx.click();
      if (a === 'resume') this.resume();
      else if (a === 'restart') this.startLevel(this.level);
      else if (a === 'settings') this.showSettings('pause');
      else if (a === 'exit') this.showTitle();
    });
    this.setScreen('pause', el, el.querySelector('[data-a="resume"]'), () => this.resume());
  }

  resume(): void {
    if (!this.sim) return;
    this.paused = false;
    this.readyT = Math.max(this.readyT, 0.35);
    this.setScreen('game', null, null, null);
    this.updateJoystick();
  }

  private updateJoystick(): void {
    const touch = this.data.settings.control === 'touch' || this.input.lastSource === 'touch';
    document.getElementById('joy')!.classList.toggle('hidden', !touch);
  }

  private buildHud(): void {
    this.hud.innerHTML = `
      <div id="touchzone"></div>
      <div class="tl"><div class="lvl">שלב 1-1</div><div class="lives"><span>חיים:</span><span class="hearts"></span></div><div class="score">ניקוד: <span class="num">0</span></div></div>
      <div class="ring"><svg viewBox="0 0 120 120"><circle class="outer" cx="60" cy="60" r="58"/><circle class="bg" cx="60" cy="60" r="50"/><circle class="prog" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>
        <div class="txt"><span class="lbl">שטח נכבש</span><span class="pct num">0%</span><span class="goal-t num">/ ${GOAL}%</span></div></div>
      <div class="tr"><div class="time">זמן: <span class="num">00:00</span></div><button class="btn pausebtn" aria-label="השהיה"><span>השהיה</span>${I.pause}</button></div>
      <div class="powers"></div>
      <div id="joy" class="hidden"><i class="ar u"></i><i class="ar d"></i><i class="ar l"></i><i class="ar r"></i><div class="knob"></div></div>`;
    this.hud.querySelector('.pausebtn')!.addEventListener('click', () => this.pause());
    this.input.attachJoystick(document.getElementById('joy')!, this.hud.querySelector('#joy .knob')!, document.getElementById('touchzone')!);
    document.getElementById('touchzone')!.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') this.updateJoystick(); });
  }

  private updateHud(): void {
    const s = this.sim!;
    const c = this.hudCache;
    const pct = Math.floor(s.percent());
    if (pct !== c.pct) {
      (this.hud.querySelector('.prog') as SVGCircleElement).setAttribute('stroke-dashoffset', String(100 - Math.min(100, s.percent())));
      this.hud.querySelector('.ring .pct')!.textContent = `${pct}%`;
      if (c.pct >= 0) { const r = this.hud.querySelector('.ring')!; r.classList.remove('bump'); void (r as HTMLElement).offsetWidth; r.classList.add('bump'); }
      c.pct = pct;
    }
    if (s.score !== c.score) { this.hud.querySelector('.score .num')!.textContent = fmt(s.score); c.score = s.score; }
    if (s.lives !== c.lives) {
      const n = Math.max(3, s.lives);
      this.hud.querySelector('.hearts')!.innerHTML = Array.from({ length: n }, (_, i) => heart(i < s.lives)).join('');
      if (c.lives >= 0 && s.lives > c.lives) this.hud.querySelectorAll('.heart.on')[s.lives - 1]?.classList.add('pop');
      c.lives = s.lives;
    }
    const tt = Math.floor(s.time);
    if (tt !== c.time) { this.hud.querySelector('.time .num')!.textContent = fmtTime(s.time); c.time = tt; }
    const act: Array<[string, number, number, string]> = [];
    if (s.speed > 0) act.push(['speed', s.speed, 6, POWER_COLORS.speed]);
    if (s.shield > 0) act.push(['shield', s.shield, 5, POWER_COLORS.shield]);
    if (s.slow > 0) act.push(['slow', s.slow, 6, POWER_COLORS.slow]);
    const key = act.map((a) => a[0]).join(',');
    const box = this.hud.querySelector('.powers')!;
    if (key !== c.powers) {
      box.innerHTML = act.map(([k, , , col]) => `<div class="pchip" data-p="${k}" style="--pc:${col}"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" pathLength="100" stroke-dasharray="100"/></svg><span>${POWER_NAMES[k as 'speed']}</span></div>`).join('');
      c.powers = key;
    }
    for (const [k, v, max] of act) box.querySelector(`[data-p="${k}"] circle`)?.setAttribute('stroke-dashoffset', String(100 - (v / max) * 100));
    // labels under power-up capsules
    const alive = new Set<number>();
    for (const p of s.powers) {
      alive.add(p.id);
      let l = this.plabels.get(p.id);
      if (!l) { l = h(`<div class="plabel" style="--pc:${POWER_COLORS[p.kind]}">${POWER_NAMES[p.kind]}</div>`); this.floaters.append(l); this.plabels.set(p.id, l); }
      const sp = this.world.cellToScreen(p.x + 0.5, p.y + 1.3, 0);
      l.style.left = `${sp.x}px`; l.style.top = `${sp.y}px`;
    }
    for (const [id, l] of this.plabels) if (!alive.has(id)) { l.remove(); this.plabels.delete(id); }
  }

  private float(text: string, cls: string, x: number, y: number, delay = 0): void {
    const f = h(`<div class="floater ${cls}" style="left:${x}px;top:${y}px;animation-delay:${delay}s">${text}</div>`);
    this.floaters.append(f);
    setTimeout(() => f.remove(), 1700 + delay * 1000);
  }

  private banner(text: string): void {
    const b = h(`<div class="banner">${text}</div>`);
    this.floaters.append(b);
    setTimeout(() => b.remove(), 1500);
  }

  toast(text: string): void {
    document.querySelector('.toast')?.remove();
    const t = h(`<div class="toast">${text}</div>`);
    document.body.append(t);
    setTimeout(() => t.remove(), 2700);
  }

  private handle(evts: SimEvent[]): void {
    const s = this.sim!;
    this.world.onEvents(evts, s);
    const vib = this.data.settings.vibe;
    for (const e of evts) {
      if (e.type === 'capture') {
        sfx.capture(e.pct);
        vibrate(25, vib);
        if (e.pct >= 0.5) {
          const p = this.world.cellToScreen(e.cx, e.cy, 1);
          this.float(`<span class="num">+${Math.round(e.pct)}%</span>`, 'big', p.x, p.y);
          this.float(`<span class="num">+${fmt(e.points)}</span> נקודות`, 'pts', p.x + 40, p.y - window.innerHeight * 0.09, 0.15);
        }
      } else if (e.type === 'hit') {
        sfx.hit();
        vibrate([70, 40, 90], vib);
        const f = document.getElementById('flash')!;
        f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 60);
        const p = this.world.cellToScreen(e.x, e.y, 1);
        if (e.lives > 0) this.float(e.cause === 'crawler' ? 'הזוחל תפס אותך!' : 'הקו נחתך!', 'warn', p.x, p.y);
      } else if (e.type === 'power') {
        sfx.power();
        vibrate(20, vib);
        const p = this.world.cellToScreen(e.x + 0.5, e.y + 0.5, 2);
        this.float(`+${POWER_NAMES[e.kind]}`, 'pts', p.x, p.y);
      } else if (e.type === 'powerSpawn') sfx.powerSpawn();
      else if (e.type === 'trailStart') sfx.lineStart();
      else if (e.type === 'step') sfx.lineStep();
      else if (e.type === 'win') {
        sfx.win();
        const coins = coinsFor(e.stars);
        recordWin(this.data, this.level, e.stars, e.score, e.pct, coins);
        this.endTimer = window.setTimeout(() => this.showWin(e.pct, e.seconds, e.score, e.stars, coins), 1300);
      } else if (e.type === 'lose') {
        sfx.lose();
        const i = this.level - 1;
        this.data.highScore = Math.max(this.data.highScore, e.score);
        this.data.best[i] = Math.max(this.data.best[i], e.score);
        save(this.data);
        this.endTimer = window.setTimeout(() => this.showLose(e.pct, e.score), 1100);
      }
    }
  }

  private showWin(pct: number, seconds: number, score: number, stars: number, coins: number): void {
    const next = this.level < LEVEL_COUNT;
    const el = h(`<div class="screen win dim">
      <svg width="0" height="0" style="position:absolute"><defs><linearGradient id="gstar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffc828"/><stop offset="1" stop-color="#d98a10"/></linearGradient></defs></svg>
      <div class="frame gold"><div class="panel">
        <h2>השטח נכבש!</h2>
        <div class="stars3">${[0, 1, 2].map((k) => star(k < stars)).join('')}</div>
        <div class="stat">שטח סופי: <b class="g num">${Math.floor(pct)}%</b> <span class="m">(מטרה: <span class="num">${GOAL}%</span>)</span></div>
        <div class="stat">זמן: <b class="v num">${fmtTime(seconds)}</b></div>
        <div class="stat">ניקוד: <b class="v num">${fmt(score)}</b></div>
        <div class="stat">בונוס: <b class="g num">+${fmt(coins)}</b> <b class="g">מטבעות</b> ${I.coin}</div>
        <div class="btns"><button class="btn icon" data-nav data-a="home" aria-label="תפריט">${I.home}</button><button class="btn grey" data-nav data-a="retry">${I.restart}<span>שוב</span></button>${next ? `<button class="btn green" data-nav data-a="next">${I.arrowR}<span>שלב הבא</span></button>` : `<button class="btn green" data-nav data-a="levels">${I.map}<span>שלבים</span></button>`}</div>
      </div></div></div>`);
    el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
      if (!a) return;
      sfx.click();
      if (a === 'next') this.startLevel(this.level + 1);
      else if (a === 'retry') this.startLevel(this.level);
      else if (a === 'levels') this.showLevels();
      else this.showTitle();
    });
    this.setScreen('win', el, el.querySelector<HTMLElement>('[data-a="next"],[data-a="levels"]'), () => this.showTitle());
    el.querySelectorAll('.stars3 .star').forEach((s, i) => setTimeout(() => { s.classList.add('show'); if (s.classList.contains('on')) sfx.coin(); }, 250 + i * 280));
    this.celebrate(el);
  }

  private celebrate(el: HTMLElement): void {
    const cols = ['#ffd24a', '#5fe0ff', '#ff6ad5', '#7dff8a', '#ff8a3a', '#ffffff'];
    for (let i = 0; i < 70; i++) {
      const c = h(`<i class="confetti" style="left:${Math.random() * 100}vw;background:${cols[i % cols.length]};animation-duration:${2.5 + Math.random() * 2.5}s;animation-delay:${Math.random() * 1.5}s;transform:rotate(${Math.random() * 360}deg)"></i>`);
      el.append(c);
    }
    const burst = (x: number, y: number, col: string) => {
      for (let k = 0; k < 26; k++) {
        const a = (k / 26) * Math.PI * 2, r = 70 + Math.random() * 60;
        el.append(h(`<i class="firework" style="left:${x}vw;top:${y}vh;background:${col};box-shadow:0 0 8px ${col};--dx:${Math.cos(a) * r}px;--dy:${Math.sin(a) * r}px"></i>`));
      }
    };
    [[14, 30, '#5fe0ff'], [84, 22, '#ffd24a'], [20, 62, '#ffd24a'], [80, 55, '#ff8a3a']].forEach(([x, y, c], i) => setTimeout(() => el.isConnected && burst(x as number, y as number, c as string), 300 + i * 450));
  }

  private showLose(pct: number, score: number): void {
    const el = h(`<div class="screen lose dim"><div class="holder"><div class="frame redf"><div class="panel">
        <h2>הקו נחתך!</h2><div class="sub">הרחפן הושמד</div>
        <div class="warnico"><svg viewBox="0 0 300 110" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M40 30h50M30 55h95M40 80h50M210 30h50M175 55h95M210 80h50" stroke-width="2" opacity=".6"/><path d="M150 10 105 95h90z" fill="rgba(255,80,50,.15)"/><path d="M150 40v28M150 80v3"/><path d="M120 55h-12M180 55h12M186 50l8 10" stroke-width="3"/></svg></div>
        <div class="boxes"><div class="box"><div class="k">שטח שנכבש:</div><div class="v num">${Math.floor(pct)}%</div><div class="m">(מטרה: <span class="num">${GOAL}%</span>)</div></div><div class="box"><div class="k">ניקוד סופי:</div><div class="v num">${fmt(score)}</div></div><div class="box"><div class="k">שיא אישי:</div><div class="v num">${fmt(this.data.highScore)}</div></div></div>
        <div class="btns"><button class="btn grey" data-nav data-a="home">${I.home}<span>תפריט</span></button><button class="btn orange" data-nav data-a="retry">${I.restart}<span>נסה שוב</span></button></div>
      </div></div><button class="btn grey shop" data-nav data-a="garage">חנות רחפנים</button></div></div>`);
    el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
      if (!a) return;
      sfx.click();
      if (a === 'retry') this.startLevel(this.level);
      else if (a === 'garage') this.showGarage();
      else this.showTitle();
    });
    // drifting embers behind the panel, like the game-over mockup
    for (let i = 0; i < 36; i++) el.prepend(h(`<i class="ember" style="left:${Math.random() * 100}vw;animation-duration:${3 + Math.random() * 4}s;animation-delay:${-Math.random() * 6}s;--dx:${(Math.random() - 0.5) * 120}px;scale:${0.5 + Math.random()}"></i>`));
    this.setScreen('lose', el, el.querySelector('[data-a="retry"]'), () => this.showTitle());
  }

  // ---------------- updates ----------------
  private modal(title: string, text: string, ok: string, act: () => void): void {
    document.querySelector('.modal')?.remove();
    const m = h(`<div class="modal"><div class="frame"><div class="panel dlg"><h2>${I.download}<span>${title}</span></h2><p>${text}</p><div class="row2"><button class="btn grey" data-nav data-close>אחר כך</button><button class="btn green" data-nav data-ok>${ok}</button></div></div></div></div>`);
    const back = this.nav.onBack, onKey = this.nav.onKey;
    const done = () => { m.remove(); this.nav.set(this.screenEl, null, back); this.nav.onKey = onKey; };
    m.querySelector('[data-close]')!.addEventListener('click', done);
    m.querySelector('[data-ok]')!.addEventListener('click', () => { act(); done(); });
    document.body.append(m);
    this.nav.set(m, m.querySelector<HTMLElement>('[data-ok]'), done);
  }

  private async androidUpdate(): Promise<void> {
    const u = await checkAndroidUpdate();
    if (!u) return;
    this.modal('יש גרסה חדשה', `גרסה <span class="num">${u.version}</span> זמינה להורדה (הגרסה שלך: <span class="num">${VERSION}</span>)`, 'הורד עכשיו', () => openExternal(u.url));
  }

  private desktopUpdate(v: string): void {
    this.modal('יש גרסה חדשה', `גרסה <span class="num">${v}</span> הורדה ומוכנה להתקנה`, 'הפעל מחדש ועדכן', () => window.desktop!.installUpdate());
  }

  // ---------------- loop ----------------
  private frame(_ts: number): void {
    requestAnimationFrame((n) => this.frame(n));
    // one clock for everything: performance.now (rAF timestamps can lag behind real time in some browsers)
    const t = performance.now();
    let dt = (t - this.last) / 1000;
    this.last = t;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    this.input.poll(t);
    this.frameNo++;
    const draw = !this.lazy || this.frameNo % 20 === 0;
    this.fpsAcc.t += dt; this.fpsAcc.n++;
    if (this.fpsAcc.t > 1) { this.fpsAcc.fps = this.fpsAcc.n / this.fpsAcc.t; this.fpsAcc.t = 0; this.fpsAcc.n = 0; this.autoQuality(); }
    if (this.screen === 'garage') { this.world.updateGarage(dt); if (draw) this.world.render(); return; }
    if (this.screen === 'levels') { return; }
    const s = this.sim;
    if (s && (this.screen === 'game' || this.screen === 'win' || this.screen === 'lose')) {
      if (this.screen === 'game' && !this.paused) {
        if (this.readyT > 0) this.readyT -= dt;
        else {
          if (!this.autoplay) s.setInput(this.input.dir());
          let left = dt * this.timeScale;
          while (left > 1e-6) { if (this.autoplay) this.autoplay(s); const st = Math.min(left, 1 / 120); s.step(st); left -= st; }
          const ev = s.drainEvents();
          if (ev.length) this.handle(ev);
        }
        this.updateHud();
      }
      if (!this.paused) this.world.update(dt, s);
      if (draw) this.world.render();
      return;
    }
    if (this.screen === 'pause' || (this.screen === 'settings' && this.settingsFrom === 'pause')) { if (draw) this.world.render(); return; }
    this.world.update(dt, null);
    if (draw) this.world.render();
  }

  fps(): number { return this.fpsAcc.fps; }

  /** Auto quality: while playing, step down one level after ~4 s below 45 fps (only if the player never chose a level). */
  private slowSecs = 0;
  private forcedQuality = false;
  private autoQuality(): void {
    const st = this.data.settings;
    if (!st.qualityAuto || this.forcedQuality || this.lazy || this.screen !== 'game' || this.paused || document.hidden) { this.slowSecs = 0; return; }
    this.slowSecs = this.fpsAcc.fps < 45 ? this.slowSecs + 1 : 0;
    if (this.slowSecs >= 4 && st.quality !== 'low') {
      st.quality = st.quality === 'high' ? 'medium' : 'low';
      this.world.setQuality(st.quality);
      save(this.data);
      this.slowSecs = 0;
    }
  }
}
