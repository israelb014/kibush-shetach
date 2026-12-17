// Download page: links are resolved at runtime from the latest GitHub release (fallback: fixed asset names).
import '@fontsource/heebo/400.css';
import '@fontsource/heebo/700.css';
import '@fontsource/heebo/900.css';
import './ui/style.css';
import './download.css';
import { I } from './ui/icons';

const REPO = 'israelb014/kibush-shetach';
const WANT: Record<string, RegExp> = { 'dl-win': /\.exe$/i, 'dl-linux': /\.AppImage$/i, 'dl-android': /\.apk$/i };
const OS_ICON: Record<string, string> = {
  'dl-win': '<svg viewBox="0 0 24 24" fill="currentColor" class="ico svg"><path d="M3 5.5 10 4.5v7H3zM11 4.3 21 3v8.5H11zM3 12.5h7v7l-7-1zM11 12.5h10V21l-10-1.4z"/></svg>',
  'dl-linux': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="ico svg"><ellipse cx="12" cy="13" rx="6" ry="8"/><circle cx="10" cy="9" r="1" fill="currentColor"/><circle cx="14" cy="9" r="1" fill="currentColor"/><path d="M10 12h4l-2 2z" fill="currentColor"/></svg>',
  'dl-android': '<svg viewBox="0 0 24 24" fill="currentColor" class="ico svg"><path d="M6 9h12v8a1.5 1.5 0 0 1-1.5 1.5H16V21a1.2 1.2 0 0 1-2.4 0v-2.5h-3.2V21A1.2 1.2 0 0 1 8 21v-2.5h-.5A1.5 1.5 0 0 1 6 17zM4 9.5a1.2 1.2 0 0 1 2.4 0v5a1.2 1.2 0 0 1-2.4 0zM17.6 9.5a1.2 1.2 0 0 1 2.4 0v5a1.2 1.2 0 0 1-2.4 0zM6.2 8a6 6 0 0 1 11.6 0zM8.5 4 7.5 2.3M15.5 4l1-1.7" /></svg>',
};

document.getElementById('play')!.querySelector('.pi')!.innerHTML = I.play;
for (const id of Object.keys(WANT)) document.getElementById(id)!.insertAdjacentHTML('afterbegin', OS_ICON[id]);

async function resolveLinks(): Promise<void> {
  const ver = document.getElementById('ver')!;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json() as { tag_name: string; published_at: string; assets: Array<{ name: string; browser_download_url: string; size: number }> };
    for (const [id, re] of Object.entries(WANT)) {
      const a = j.assets.find((x) => re.test(x.name));
      const el = document.getElementById(id) as HTMLAnchorElement;
      if (a) {
        el.href = a.browser_download_url;
        el.dataset.resolved = '1';
        const small = el.querySelector('small')!;
        small.textContent = `${small.textContent} · ${Math.round(a.size / 1048576)}MB`;
      }
    }
    ver.textContent = `גרסה ${j.tag_name.replace(/^v/, '')} · ${new Date(j.published_at).toLocaleDateString('he-IL')}`;
    document.body.dataset.resolved = '1';
  } catch {
    ver.textContent = 'הקישורים מובילים לגרסה האחרונה';
    document.body.dataset.resolved = 'fallback';
  }
}
resolveLinks();
