import { defineConfig } from 'vite';

// content scripts cannot be ES modules, so they are bundled separately as one IIFE
export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/content/index.ts', formats: ['iife'], name: 'formmateContent', fileName: () => 'content.js' },
  },
});
