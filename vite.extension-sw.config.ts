import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist-extension',
    emptyOutDir: false,
    lib: {
      entry: resolve(process.cwd(), 'src/extension/background.ts'),
      formats: ['es'],
      fileName: () => 'background.js',
    },
  },
});
