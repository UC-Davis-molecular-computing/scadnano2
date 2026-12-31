import { execSync } from 'node:child_process';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

/** Which commit is built, for Help → About. */
const commit = () => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'unknown'; } };

export default defineConfig({
  plugins: [svelte()],
  // relative, because the app is served from https://scadnano.org/2/
  base: './',
  define: {
    'import.meta.env.VITE_VERSION': JSON.stringify(process.env.npm_package_version ?? '2'),
    'import.meta.env.VITE_COMMIT': JSON.stringify(commit()),
    'import.meta.env.VITE_BUILT': JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  // the licenses of the libraries go into one file, which Help → Licenses opens
  build: { target: 'es2023', license: { fileName: 'licenses.md' } },
  // Scripts leave many files in .tmp, and watching them can make pages very slow to load.
  server: { port: 5173, host: '127.0.0.1', watch: { ignored: ['**/.tmp/**', '**/prototypes/**'] } },
  preview: { port: 4173, host: '127.0.0.1' },
});
