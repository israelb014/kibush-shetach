// Logical arena: a W x H cell grid. Pure logic, no rendering.
export const W = 64;
export const H = 40;
export const FRAME = 2;

export const EMPTY = 0;
export const CAPT = 1;
export const TRAIL = 2;
export const BLOCK = 3;

export class Grid {
  readonly w: number;
  readonly h: number;
  readonly cells: Uint8Array;
  /** cells that count toward the percentage (inside the frame, not blocks) */
  interiorTotal = 0;
  interiorCaptured = 0;

  constructor(w = W, h = H, frame = FRAME, blocks: ReadonlyArray<readonly [number, number, number, number]> = []) {
    this.w = w;
    this.h = h;
    this.cells = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x < frame || y < frame || x >= w - frame || y >= h - frame) this.cells[y * w + x] = CAPT;
    }
    for (const [bx, by, bw, bh] of blocks) {
      for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) {
        if (this.inside(x, y) && this.cells[y * w + x] === EMPTY) this.cells[y * w + x] = BLOCK;
      }
    }
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === EMPTY) this.interiorTotal++;
  }

  inside(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  idx(x: number, y: number): number { return y * this.w + x; }
  get(x: number, y: number): number { return this.inside(x, y) ? this.cells[y * this.w + x] : BLOCK; }
  set(x: number, y: number, v: number): void { if (this.inside(x, y)) this.cells[y * this.w + x] = v; }
  /** Balls bounce off captured cells, blocks and the outside. */
  solid(x: number, y: number): boolean { const v = this.get(x, y); return v === CAPT || v === BLOCK; }
  percent(): number { return this.interiorTotal ? (this.interiorCaptured / this.interiorTotal) * 100 : 0; }

  /** Erase an unfinished line. */
  clearTrail(): void { for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === TRAIL) this.cells[i] = EMPTY; }

  /** Nearest empty cell to (x,y) within radius r (for balls sitting on a boundary). */
  nearestEmpty(x: number, y: number, r = 2): number {
    if (this.get(x, y) === EMPTY) return this.idx(x, y);
    let best = -1, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (this.get(x + dx, y + dy) !== EMPTY) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = this.idx(x + dx, y + dy); }
    }
    return best;
  }

  /**
   * Close the line: the trail becomes captured, then flood fill from every ball;
   * every empty cell no ball can reach is captured. Returns the newly captured cell indexes.
   */
  closeTrail(ballCells: ReadonlyArray<readonly [number, number]>): number[] {
    const out: number[] = [];
    const c = this.cells;
    for (let i = 0; i < c.length; i++) if (c[i] === TRAIL) { c[i] = CAPT; out.push(i); }
    const seen = new Uint8Array(c.length);
    const stack: number[] = [];
    for (const [bx, by] of ballCells) {
      const s = this.nearestEmpty(bx, by);
      if (s >= 0 && !seen[s]) { seen[s] = 1; stack.push(s); }
    }
    const w = this.w, h = this.h;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      if (x > 0) { const j = i - 1; if (!seen[j] && c[j] === EMPTY) { seen[j] = 1; stack.push(j); } }
      if (x < w - 1) { const j = i + 1; if (!seen[j] && c[j] === EMPTY) { seen[j] = 1; stack.push(j); } }
      if (y > 0) { const j = i - w; if (!seen[j] && c[j] === EMPTY) { seen[j] = 1; stack.push(j); } }
      if (y < h - 1) { const j = i + w; if (!seen[j] && c[j] === EMPTY) { seen[j] = 1; stack.push(j); } }
    }
    for (let i = 0; i < c.length; i++) if (c[i] === EMPTY && !seen[i]) { c[i] = CAPT; out.push(i); }
    this.interiorCaptured += out.length;
    return out;
  }
}
