import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import path from 'node:path';
const src = (p: string) => path.resolve(import.meta.dirname, 'src', p);
export default defineConfig({
  main: { build: { rollupOptions: { input: src('main/index.ts'), external: ['node-pty'] } } },
  // Con sandbox, el preload debe ser CommonJS.
  preload: { build: { rollupOptions: { input: src('preload/index.ts'), output: { format: 'cjs', entryFileNames: 'index.cjs' } } } },
  renderer: { root: src('renderer'), plugins: [react()], build: { rollupOptions: { input: src('renderer/index.html') } } },
});
