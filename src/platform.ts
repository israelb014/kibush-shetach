// Platform detection, fullscreen, vibration and update checks (web / Electron / Android).
import { Capacitor } from '@capacitor/core';

declare const __APP_VERSION__: string;
export const VERSION: string = __APP_VERSION__;
export const REPO = 'israelb014/kibush-shetach';
export const APK_NAME = 'Kibush-Shetach.apk';

export interface DesktopBridge {
  platform: string;
  onUpdate(cb: (state: string, version: string) => void): void;
  installUpdate(): void;
  toggleFullscreen(): void;
  openExternal(url: string): void;
  quit(): void;
}
declare global { interface Window { desktop?: DesktopBridge } }

export type PlatformKind = 'web' | 'android' | 'desktop';
export function platform(): PlatformKind {
  if (window.desktop) return 'desktop';
  if (Capacitor.getPlatform() === 'android') return 'android';
  return 'web';
}

export function vibrate(ms: number | number[], enabled: boolean): void {
  if (!enabled) return;
  try { navigator.vibrate?.(ms); } catch { /* not supported */ }
}

let fsTried = false;
/** Web: go fullscreen (and lock landscape where allowed) on the first interaction. */
export function armFullscreen(): void {
  if (platform() !== 'web' || new URLSearchParams(location.search).has('nofs')) return;
  const go = () => {
    if (fsTried) return;
    fsTried = true;
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : (el.webkitRequestFullscreen?.(), undefined);
      Promise.resolve(p).then(() => {
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        o?.lock?.('landscape').catch(() => undefined);
      }).catch(() => undefined);
    } catch { /* ignore */ }
  };
  window.addEventListener('pointerdown', go, { once: true, capture: true });
  window.addEventListener('keydown', go, { once: true, capture: true });
}

export const cmpVersion = (a: string, b: string): number => {
  const p = (v: string) => String(v).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

export interface UpdateInfo { version: string; url: string }

/** Android: ask GitHub for the latest release; returns it if newer than this app. */
export async function checkAndroidUpdate(): Promise<UpdateInfo | null> {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const j = await r.json() as { tag_name?: string; assets?: Array<{ name: string; browser_download_url: string }> };
    if (!j.tag_name || cmpVersion(j.tag_name, VERSION) <= 0) return null;
    const apk = (j.assets ?? []).find((a) => a.name.endsWith('.apk'));
    return { version: j.tag_name.replace(/^v/, ''), url: apk?.browser_download_url ?? `https://github.com/${REPO}/releases/latest/download/${APK_NAME}` };
  } catch { return null; }
}

export function openExternal(url: string): void {
  const p = platform();
  if (p === 'desktop') window.desktop!.openExternal(url);
  else if (p === 'android') window.location.href = url; // Capacitor hands non-app URLs to the system (browser / download manager)
  else window.open(url, '_blank', 'noopener');
}
