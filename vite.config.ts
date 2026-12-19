import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8'));

// One build for every target: relative paths work on GitHub Pages (/kibush-shetach/), in Electron (file://) and in Capacitor.
// *.glb?inline -> data URL, so GLTFLoader never fetches file:// URLs (Electron) or needs a server.
const glbInline = {
  name: 'glb-inline',
  enforce: 'pre' as const,
  resolveId(id: string, importer?: string) {
    if (id.endsWith('.glb?inline') && importer) return resolve(dirname(importer), id);
    return null;
  },
  load(id: string) {
    if (!id.endsWith('.glb?inline')) return null;
    const b = readFileSync(id.slice(0, -'?inline'.length));
    return `export default "data:model/gltf-binary;base64,${b.toString('base64')}";`;
  },
};

export default defineConfig({
  plugins: [glbInline],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 4341 },
  preview: { port: 4341 },
  build: {
    outDir: 'dist', target: 'es2020', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0,
    rollupOptions: { input: { index: resolve(__dirname, 'index.html'), download: resolve(__dirname, 'download.html') } },
  },
});
