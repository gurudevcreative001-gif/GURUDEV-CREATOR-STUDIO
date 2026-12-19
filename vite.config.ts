import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function copyUnbundledSrcAssets() {
  return {
    name: 'copy-unbundled-src-assets',
    closeBundle() {
      const srcImages = path.resolve(rootDir, 'src/assets/images');
      const destImages = path.resolve(rootDir, 'dist/src/assets/images');
      if (fs.existsSync(srcImages)) {
        fs.mkdirSync(destImages, { recursive: true });
        fs.cpSync(srcImages, destImages, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react(), tailwindcss(), copyUnbundledSrcAssets()],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, '.'),
    },
  },
  server: {
    hmr: false,
    watch: {
      ignored: ['**/DRAFT_firestore.rules', '**/firestore.rules.test.ts'],
    },
  },
});
