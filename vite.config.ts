import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const base = process.env.VITE_BASE_PATH || '/woodtile_ec/';

export default defineConfig({
  base,
  plugins: [react()],
  build: {
    modulePreload: {
      polyfill: false,
    },
    rollupOptions: {
      input: {
        main: 'index.html',
        fab: 'fab/index.html',
      },
    },
  },
  server: {
    port: 5174,
  },
});
