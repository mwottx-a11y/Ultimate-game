import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Dev/build entry is dev.html. `npm run deploy` writes the single-file build to index.html at the repo
// root, which is what GitHub Pages serves.
export default defineConfig({
  base: './',
  plugins: process.env.SINGLE ? [viteSingleFile()] : [],
  build: {
    outDir: process.env.SINGLE ? 'dist-single' : 'dist',
    emptyOutDir: true,
    rollupOptions: { input: 'dev.html' },
    chunkSizeWarningLimit: 6000,
  },
});
