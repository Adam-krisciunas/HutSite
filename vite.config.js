import { defineConfig } from 'vite';
import { embeddedContent } from './scripts/embedded-content.mjs';

export default defineConfig({
  base: './',
  plugins: [embeddedContent()],
  publicDir: 'public',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    // Keep the rarely changing renderer cacheable across journal and trail edits.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]build[\\/]/ }],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
});
