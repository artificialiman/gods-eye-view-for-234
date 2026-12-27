import { defineConfig } from 'vite';

// Relative base: the same build works at a domain root and on GitHub Pages.
export default defineConfig({
  base: './',
  root: import.meta.dirname,
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
});
