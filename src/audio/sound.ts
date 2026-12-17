// All sound is synthesized with WebAudio: background music sequencer and effects.
let ctx: AudioContext | null = null;
let master: GainNode, musicBus: GainNode, sfxBus: GainNode;
let noiseBuf: AudioBuffer;
let musicOn = true, sfxOn = true, musicVol = 0.7;
let seqTimer = 0;
let step = 0;
let nextTime = 0;
let theme = 0;
let playing = false;

export function initAudio(): void {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => undefined); return; }
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp); comp.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
  if (playing) startLoop();
}

function applyVolumes(): void {
  if (!ctx) return;
  musicBus.gain.setTargetAtTime(musicOn ? 0.32 * musicVol : 0, ctx.currentTime, 0.1);
  sfxBus.gain.setTargetAtTime(sfxOn ? 0.9 : 0, ctx.currentTime, 0.05);
}

export function setAudio(o: { music: boolean; musicVol: number; sfx: boolean }): void {
  musicOn = o.music; musicVol = o.musicVol; sfxOn = o.sfx;
  applyVolumes();
}

export function suspendAudio(s: boolean): void {
  if (!ctx) return;
  if (s) ctx.suspend().catch(() => undefined); else ctx.resume().catch(() => undefined);
}

function tone(type: OscillatorType, f: number, t: number, dur: number, vol: number, bus: GainNode, f2?: number, attack = 0.005): void {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus);
  o.start(t); o.stop(t + dur + 0.05);
}

function noise(t: number, dur: number, vol: number, bus: GainNode, freq = 6000, type: BiquadFilterType = 'highpass'): void {
  if (!ctx) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}

// ---------------- music ----------------
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
// chord roots + minor/major flavour for each theme (menu, then 5 worlds)
const THEMES: Array<{ bpm: number; prog: number[][]; lead: number }> = [
  { bpm: 104, prog: [[45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 55], [40, 43, 47, 52]], lead: 0 },
  { bpm: 118, prog: [[45, 48, 52, 57], [41, 45, 48, 53], [48, 52, 55, 60], [43, 47, 50, 55]], lead: 1 },
  { bpm: 122, prog: [[40, 43, 47, 52], [36, 40, 43, 48], [38, 42, 45, 50], [35, 38, 42, 47]], lead: 2 },
  { bpm: 112, prog: [[42, 45, 49, 54], [38, 42, 45, 50], [40, 44, 47, 52], [37, 40, 44, 49]], lead: 0 },
  { bpm: 116, prog: [[44, 47, 51, 56], [40, 44, 47, 52], [42, 45, 49, 54], [39, 42, 46, 51]], lead: 1 },
  { bpm: 128, prog: [[38, 41, 45, 50], [34, 38, 41, 46], [36, 40, 43, 48], [33, 36, 40, 45]], lead: 2 },
];

export function playMusic(t: number): void {
  theme = t;
  playing = true;
  if (ctx) startLoop();
}
export function stopMusic(): void { playing = false; if (seqTimer) { clearInterval(seqTimer); seqTimer = 0; } }

function startLoop(): void {
  if (!ctx) return;
  if (seqTimer) clearInterval(seqTimer);
  step = 0;
  nextTime = ctx.currentTime + 0.1;
  seqTimer = window.setInterval(schedule, 50);
}

function schedule(): void {
  if (!ctx || !playing) return;
  const th = THEMES[theme] ?? THEMES[0];
  const s16 = 60 / th.bpm / 4;
  while (nextTime < ctx.currentTime + 0.2) {
    const bar = Math.floor(step / 16) % 4;
    const st = step % 16;
    const ch = th.prog[bar];
    const t = nextTime;
    // kick + hat
    if (st % 4 === 0) { tone('sine', 120, t, 0.22, 0.55, musicBus, 42); }
    if (st % 4 === 2) noise(t, 0.04, 0.12, musicBus, 8000);
    if (st === 4 || st === 12) noise(t, 0.14, 0.18, musicBus, 1800, 'bandpass');
    // bass
    if (st % 2 === 0) tone('sawtooth', midi(ch[0] - 12), t, s16 * 1.6, st % 4 === 0 ? 0.16 : 0.1, musicBus);
    // arpeggio
    const arp = [0, 1, 2, 3, 2, 1, 3, 2][st % 8];
    const leadType: OscillatorType = th.lead === 0 ? 'triangle' : th.lead === 1 ? 'square' : 'sawtooth';
    tone(leadType, midi(ch[arp] + 12), t, s16 * 0.9, th.lead === 0 ? 0.08 : 0.035, musicBus);
    // pad at bar start
    if (st === 0) for (const n of ch) tone('triangle', midi(n + 12), t, s16 * 15, 0.03, musicBus, undefined, 0.3);
    nextTime += s16;
    step++;
  }
}

// ---------------- effects ----------------
const now = () => (ctx ? ctx.currentTime : 0);
let lineNote = 0;
export const sfx = {
  click(): void { if (!ctx) return; tone('triangle', 880, now(), 0.06, 0.12, sfxBus, 1320); },
  move(): void { if (!ctx) return; tone('sine', 660, now(), 0.05, 0.05, sfxBus, 990); },
  lineStart(): void { lineNote = 0; if (!ctx) return; tone('sawtooth', 220, now(), 0.15, 0.06, sfxBus, 440); },
  lineStep(): void {
    if (!ctx) return;
    lineNote = (lineNote + 1) % 24;
    tone('square', 300 + lineNote * 18, now(), 0.04, 0.025, sfxBus);
  },
  capture(pct: number): void {
    if (!ctx) return;
    const t = now();
    const big = Math.min(1, pct / 20);
    tone('sawtooth', 200, t, 0.5, 0.12, sfxBus, 1200 + big * 800);
    [0, 4, 7, 12].forEach((n, i) => tone('triangle', midi(72 + n), t + 0.05 + i * 0.05, 0.5, 0.1, sfxBus));
    noise(t, 0.5, 0.15, sfxBus, 3000);
  },
  hit(): void {
    if (!ctx) return;
    const t = now();
    noise(t, 0.45, 0.5, sfxBus, 900, 'lowpass');
    tone('square', 300, t, 0.5, 0.2, sfxBus, 50);
  },
  power(): void {
    if (!ctx) return;
    const t = now();
    [0, 4, 7, 11, 14].forEach((n, i) => tone('square', midi(76 + n), t + i * 0.045, 0.12, 0.06, sfxBus));
  },
  powerSpawn(): void { if (!ctx) return; tone('sine', 1200, now(), 0.2, 0.05, sfxBus, 1800); },
  win(): void {
    if (!ctx) return;
    const t = now();
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone('triangle', midi(67 + n), t + i * 0.09, 0.4, 0.14, sfxBus));
    [0, 4, 7].forEach((n) => tone('sawtooth', midi(55 + n), t + 0.7, 1.2, 0.05, sfxBus, undefined, 0.05));
  },
  lose(): void {
    if (!ctx) return;
    const t = now();
    [7, 5, 3, 0].forEach((n, i) => tone('sawtooth', midi(60 + n), t + i * 0.18, 0.35, 0.1, sfxBus));
    tone('sine', 110, t + 0.7, 1, 0.2, sfxBus, 40);
  },
  coin(): void { if (!ctx) return; const t = now(); tone('square', 1320, t, 0.08, 0.06, sfxBus); tone('square', 1760, t + 0.07, 0.15, 0.06, sfxBus); },
  deny(): void { if (!ctx) return; tone('square', 200, now(), 0.15, 0.08, sfxBus, 150); },
};
