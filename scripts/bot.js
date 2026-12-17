// Simple strip-cutting bot used by the e2e test and the screenshot tour (runs inside the page).
window.__bot = function (s) {
  const g = s.grid, W = g.w, H = g.h, d = s.drone;
  let tx = 61;
  for (let x = 2; x < W - 2; x++) { let empty = false; for (let y = 2; y < H - 2; y++) if (g.get(x, y) === 0) { empty = true; break; } if (empty) { tx = Math.min(W - 3, x + 6); break; } }
  if (s.drawing()) { s.setInput(0); return; }
  if (d.cy < H - 2) { s.setInput(2); return; }
  if (d.cx < tx) s.setInput(1); else if (d.cx > tx) s.setInput(3); else s.setInput(0);
};
