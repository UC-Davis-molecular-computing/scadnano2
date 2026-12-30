import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte()],
  build: { target: 'es2023' },
  // Scripts leave many files in .tmp, and watching them can make pages very slow to load.
  server: { port: 5173, host: '127.0.0.1', watch: { ignored: ['**/.tmp/**', '**/prototypes/**'] } },
  preview: { port: 4173, host: '127.0.0.1' },
});
