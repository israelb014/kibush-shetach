import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8'));

// One build for every target: relative paths work on GitHub Pages (/kibush-shetach/), in Electron (file://) and in Capacitor.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 4341 },
  preview: { port: 4341 },
  build: {
    outDir: 'dist', target: 'es2020', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0,
    rollupOptions: { input: { index: resolve(__dirname, 'index.html'), download: resolve(__dirname, 'download.html') } },
  },
});
