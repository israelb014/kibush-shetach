// Simple strip-cutting bot used by the e2e test and the screenshot tour (runs inside the page).
window.__bot = function (s) {
  const g = s.grid, W = g.w, H = g.h, d = s.drone;
  if (s.drawing()) { s.setInput(0); return; }      // keep flying up until the line closes
  if (d.cy < H - 2) { s.setInput(2); return; }      // back down to the bottom frame
  let first = -1;
  for (let x = 2; x < W - 2 && first < 0; x++) for (let y = 2; y < H - 2; y++) if (g.get(x, y) === 0) { first = x; break; }
  let tx = -1;
  for (let x = Math.min(W - 3, first + 9); x < W - 2; x++) if (g.get(x, H - 3) === 0) { tx = x; break; }
  if (tx < 0) for (let x = W - 3; x >= 2; x--) if (g.get(x, H - 3) === 0) { tx = x; break; }
  if (tx < 0) tx = Math.max(2, first);
  if (d.cx < tx) s.setInput(1); else if (d.cx > tx) s.setInput(3); else s.setInput(0);
};
