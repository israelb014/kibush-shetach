import '@fontsource/heebo/400.css';
import '@fontsource/heebo/500.css';
import '@fontsource/heebo/700.css';
import '@fontsource/heebo/800.css';
import '@fontsource/heebo/900.css';
import './ui/style.css';
import { Game } from './app';
import { armFullscreen } from './platform';
import { I } from './ui/icons';

declare global { interface Window { game?: Game } }

async function boot(): Promise<void> {
  document.getElementById('rotate')!.innerHTML = `${I.phone}<div>סובב את המכשיר לרוחב כדי לשחק</div>`;
  armFullscreen();
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const game = new Game(canvas);
  window.game = game;
  try { await document.fonts.load('900 40px Heebo'); } catch { /* ignore */ }
  await game.start();
  const l = document.getElementById('loading')!;
  l.style.opacity = '0';
  setTimeout(() => l.remove(), 450);
}
boot().catch((e) => {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) l.innerHTML = '<div>שגיאה בטעינת המשחק</div><div style="font-size:16px;font-weight:400">ייתכן שהדפדפן לא תומך ב-WebGL2</div>';
});
