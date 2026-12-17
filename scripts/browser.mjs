// Launch Chrome for tests. Headed on a real display when DISPLAY is set (headless missed real-GPU bugs before).
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
export async function launch({ headed = !!process.env.DISPLAY && !process.env.CI } = {}) {
  const args = ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--disable-gpu-vsync', '--disable-frame-rate-limit'];
  if (!headed) args.push('--use-angle=swiftshader');
  const exe = ['/usr/bin/google-chrome', '/opt/google/chrome/chrome'].find((p) => existsSync(p));
  return chromium.launch({ executablePath: exe, channel: exe ? undefined : 'chrome', headless: !headed, args });
}
