import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: { sidepanel: 'sidepanel.html', background: 'src/background/index.ts' },
      // the manifest needs a stable service worker filename
      output: { entryFileNames: '[name].js' },
    },
  },
});
