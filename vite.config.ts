import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function copyUnbundledSrcAssets() {
  return {
    name: 'copy-unbundled-src-assets',
    closeBundle() {
      const srcImages = path.resolve(__dirname, 'src/assets/images');
      const destImages = path.resolve(__dirname, 'dist/src/assets/images');
      if (fs.existsSync(srcImages)) {
        fs.mkdirSync(destImages, { recursive: true });
        fs.cpSync(srcImages, destImages, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), copyUnbundledSrcAssets()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    hmr: false,
    watch: {
      ignored: ['**/DRAFT_firestore.rules', '**/firestore.rules.test.ts'],
    },
  },
});
