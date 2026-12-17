// Icons: cut-out PNGs from design/assets where they exist, small inline SVGs for the rest (no emoji).
import { A } from '../assets';

export const img = (src: string, cls = 'ico', alt = '') => `<img class="${cls}" src="${src}" alt="${alt}" draggable="false">`;

const svg = (body: string, vb = '0 0 24 24') => `<svg class="ico svg" viewBox="${vb}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const I = {
  play: img(A.icon.play),
  pause: img(A.icon.pause),
  settings: img(A.icon.settings),
  garage: img(A.icon.garage, 'ico wide'),
  map: img(A.icon.map),
  coin: img(A.icon.coin, 'ico coin'),
  trophy: img(A.icon.trophy),
  controls: img(A.icon.controls),
  back: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  restart: svg('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>'),
  home: svg('<path d="M3 11 12 3l9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>'),
  check: svg('<path d="M4 12.5 9.5 18 20 6"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  arrowR: svg('<path d="M4 12h15"/><path d="m13 5 7 7-7 7"/>'),
  speaker: svg('<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>'),
  mute: svg('<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="m17 9 5 6M22 9l-5 6"/>'),
  wave: svg('<path d="M3 12h1M6 8v8M9 5v14M12 9v6M15 6v12M18 8v8M21 12h0"/>'),
  vibe: svg('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 8v8M21 8v8"/>'),
  monitor: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
  warning: svg('<path d="M12 3 2 20h20z"/><path d="M12 9v5M12 17.5v.5"/>'),
  download: svg('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 20h16"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  phone: svg('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'),
};

export const star = (on: boolean, cls = 'star') => `<svg class="${cls} ${on ? 'on' : 'off'}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg>`;

export const heart = (on: boolean) => `<i class="heart ${on ? 'on' : 'off'}" style="--m:url(${A.icon.heart})"></i>`;
