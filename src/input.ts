// Gameplay input: keyboard (arrows / WASD), touch joystick, Gamepad API and the Android native pad bridge.
import type { Dir } from './core/sim';

const KEYDIR: Record<string, Dir> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start';

interface NativePad { dev: string; k?: number; down?: boolean; ax?: number[] }
declare global { interface Window { __ibpad?: (e: NativePad) => void } }

export class Input {
  private held: Dir[] = [];
  private touchDir: Dir | null = null;
  private padDir: Dir | null = null;
  private nativeAx = new Map<string, number[]>();
  private nativeDpad: Dir | null = null;
  private prevButtons = new Map<number, boolean[]>();
  private prevMenuDir: MenuKey | null = null;
  private repeatAt = 0;
  /** menu actions from gamepads (polled each frame) */
  onMenu: (k: MenuKey) => void = () => undefined;
  onPause: () => void = () => undefined;
  lastSource: 'keyboard' | 'touch' | 'gamepad' = 'keyboard';
  private joy: HTMLElement | null = null;
  private knob: HTMLElement | null = null;
  private joyId: number | null = null;
  private joyCenter = { x: 0, y: 0 };

  constructor() {
    window.addEventListener('keydown', (e) => {
      const d = KEYDIR[e.code];
      if (d !== undefined) {
        this.lastSource = 'keyboard';
        this.held = this.held.filter((x) => x !== d);
        this.held.push(d);
      }
    });
    window.addEventListener('keyup', (e) => {
      const d = KEYDIR[e.code];
      if (d !== undefined) this.held = this.held.filter((x) => x !== d);
    });
    window.addEventListener('blur', () => { this.held = []; });
    window.__ibpad = (e) => this.native(e);
  }

  /** Current wanted direction (latest key wins). */
  dir(): Dir | null {
    if (this.held.length) return this.held[this.held.length - 1];
    if (this.touchDir !== null) return this.touchDir;
    return this.padDir;
  }

  clear(): void { this.held = []; this.touchDir = null; this.padDir = null; this.resetKnob(); }

  // ---------- touch joystick ----------
  attachJoystick(base: HTMLElement, knob: HTMLElement, zone: HTMLElement): void {
    this.joy = base;
    this.knob = knob;
    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      if (this.joyId !== null) return;
      if (e.clientX > window.innerWidth * 0.55) return; // right side is free (pause etc.)
      this.joyId = e.pointerId;
      this.lastSource = 'touch';
      const r = base.getBoundingClientRect();
      // the joystick stays where it is drawn if the touch starts on it, else it jumps under the thumb
      const inside = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) < r.width * 0.75;
      this.joyCenter = inside ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: e.clientX, y: e.clientY };
      if (!inside) { base.style.left = `${e.clientX - r.width / 2}px`; base.style.top = `${e.clientY - r.height / 2}px`; base.style.bottom = 'auto'; }
      base.classList.add('active');
      this.joyMove(e.clientX, e.clientY);
      zone.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.joyId) this.joyMove(e.clientX, e.clientY); });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joyId) return;
      this.joyId = null;
      this.touchDir = null;
      this.resetKnob();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  private resetKnob(): void {
    if (this.knob) this.knob.style.transform = 'translate(-50%,-50%)';
    if (this.joy) { this.joy.classList.remove('active'); this.joy.style.left = ''; this.joy.style.top = ''; this.joy.style.bottom = ''; }
    this.joyId = null;
  }

  private joyMove(x: number, y: number): void {
    const dx = x - this.joyCenter.x, dy = y - this.joyCenter.y;
    const r = (this.joy?.getBoundingClientRect().width ?? 160) * 0.38;
    const l = Math.hypot(dx, dy);
    const k = l > r ? r / l : 1;
    if (this.knob) this.knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
    if (l < 14) { this.touchDir = null; return; }
    this.touchDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    this.joy?.setAttribute('data-dir', String(this.touchDir));
  }

  // ---------- gamepads ----------
  private native(e: NativePad): void {
    this.lastSource = 'gamepad';
    if (e.ax) { this.nativeAx.set(e.dev, e.ax); return; }
    if (e.k === undefined) return;
    if (e.k >= 19 && e.k <= 22) {
      const d = ({ 19: 0, 20: 2, 21: 3, 22: 1 } as Record<number, Dir>)[e.k];
      if (e.down) this.nativeDpad = d; else if (this.nativeDpad === d) this.nativeDpad = null;
      return;
    }
    if (!e.down) return;
    // Android key codes: A=96, B=97, X=99, Y=100, START=108, SELECT=109, BACK=4, DPAD 19..22
    const k = e.k;
    if (k === 96 || k === 99) this.onMenu('ok');
    else if (k === 97 || k === 4) this.onMenu('back');
    else if (k === 108) { this.onPause(); this.onMenu('start'); }
  }

  /** Poll every frame: updates the gameplay direction and fires menu actions. */
  poll(now: number): void {
    let dir: Dir | null = null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const b = (i: number) => !!p.buttons[i]?.pressed;
      const ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
      let d: Dir | null = null;
      if (b(12)) d = 0; else if (b(15)) d = 1; else if (b(13)) d = 2; else if (b(14)) d = 3;
      else if (Math.hypot(ax, ay) > 0.5) d = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? 1 : 3) : (ay > 0 ? 2 : 0);
      if (d !== null) dir = d;
      const prev = this.prevButtons.get(p.index) ?? [];
      const pressed = (i: number) => b(i) && !prev[i];
      if (pressed(0)) this.onMenu('ok');
      if (pressed(1)) this.onMenu('back');
      if (pressed(9)) { this.onPause(); this.onMenu('start'); }
      if (p.buttons.some((x) => x.pressed) || d !== null) this.lastSource = 'gamepad';
      this.prevButtons.set(p.index, p.buttons.map((x) => x.pressed));
    }
    for (const ax of this.nativeAx.values()) {
      const [x, y, hx, hy] = ax;
      if (Math.abs(hx) > 0.5 || Math.abs(hy) > 0.5) dir = Math.abs(hx) > Math.abs(hy) ? (hx > 0 ? 1 : 3) : (hy > 0 ? 2 : 0);
      else if (Math.hypot(x, y) > 0.5) dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : (y > 0 ? 2 : 0);
    }
    if (this.nativeDpad !== null) dir = this.nativeDpad;
    this.padDir = dir;
    // menu navigation with repeat
    const mk: MenuKey | null = dir === null ? null : (['up', 'right', 'down', 'left'] as MenuKey[])[dir];
    if (mk !== this.prevMenuDir) {
      this.prevMenuDir = mk;
      if (mk) { this.onMenu(mk); this.repeatAt = now + 400; }
    } else if (mk && now > this.repeatAt) { this.onMenu(mk); this.repeatAt = now + 140; }
  }
}
