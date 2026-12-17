// Spatial focus navigation for every menu: arrows / D-pad / TV remote move, Enter selects, Back goes back.
export type NavKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back';

export class Nav {
  root: HTMLElement | null = null;
  cur: HTMLElement | null = null;
  onBack: (() => void) | null = null;
  /** optional hook: return true to swallow a key (sliders etc.) */
  onKey: ((k: NavKey, el: HTMLElement | null) => boolean) | null = null;
  onMove: ((el: HTMLElement) => void) | null = null;
  onSound: (() => void) | null = null;

  set(root: HTMLElement | null, first?: HTMLElement | null, onBack: (() => void) | null = null): void {
    this.root = root;
    this.onBack = onBack;
    this.onKey = null;
    this.onMove = null;
    this.cur?.classList.remove('focus');
    this.cur = null;
    if (root) this.focus(first ?? this.items()[0] ?? null);
  }

  items(): HTMLElement[] {
    if (!this.root) return [];
    return Array.from(this.root.querySelectorAll<HTMLElement>('[data-nav]')).filter((e) => !e.hasAttribute('disabled') && e.offsetParent !== null);
  }

  focus(el: HTMLElement | null): void {
    if (this.cur === el) return;
    this.cur?.classList.remove('focus');
    this.cur = el;
    if (el) {
      el.classList.add('focus');
      try { el.focus({ preventScroll: true }); } catch { /* ignore */ }
      this.onMove?.(el);
    }
  }

  key(k: NavKey): void {
    if (!this.root) return;
    const kbd = document.body.classList.contains('kbd');
    document.body.classList.add('kbd');
    if (this.onKey?.(k, this.cur)) return;
    if (k === 'back') { this.onBack?.(); return; }
    if (!this.cur || !this.cur.isConnected || this.cur.offsetParent === null) { this.focus(this.items()[0] ?? null); if (k !== 'ok') return; }
    if (k === 'ok') { this.cur?.click(); return; }
    if (!kbd) return; // first key press only reveals the highlight
    const next = this.find(k);
    if (next) { this.focus(next); this.onSound?.(); }
  }

  private find(k: 'up' | 'down' | 'left' | 'right'): HTMLElement | null {
    const a = this.cur!.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best: HTMLElement | null = null, bs = Infinity;
    for (const el of this.items()) {
      if (el === this.cur) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      let main: number, side: number;
      if (k === 'left') { main = -dx; side = Math.abs(dy); }
      else if (k === 'right') { main = dx; side = Math.abs(dy); }
      else if (k === 'up') { main = -dy; side = Math.abs(dx); }
      else { main = dy; side = Math.abs(dx); }
      if (main <= 4) continue;
      const s = main + side * 2.2;
      if (s < bs) { bs = s; best = el; }
    }
    return best;
  }
}
