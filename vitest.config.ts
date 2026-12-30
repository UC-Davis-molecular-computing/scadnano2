import { svelte } from '@sveltejs/vite-plugin-svelte';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Two kinds of tests:
// - test/**/*.test.ts run in Node: the design, edits, files, and view code that needs no DOM (picking, the mouse and
//   key handlers). The Svelte plugin compiles the runes in .svelte.ts modules such as the store.
// - test/**/*.browser.test.ts run in Chrome, through Playwright: drawing (it measures text with a canvas), the WebGL
//   canvas, Svelte components, and real clicks and keys. They use the installed Chrome, so no browser is downloaded.
export default defineConfig({
  plugins: [svelte()],
  test: {
    projects: [
      { extends: true, test: { name: 'node', include: ['test/**/*.test.ts'], exclude: ['test/**/*.browser.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['test/**/*.browser.test.ts'],
          // Bundled before the tests start: found during a run, Vite would bundle them then and reload the page, with a
          // second copy of Svelte.
          deps: { optimizer: { client: { include: ['bits-ui', 'three', 'vitest-browser-svelte'] } } },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ launchOptions: { channel: 'chrome' } }),
            instances: [{ browser: 'chromium', viewport: { width: 1200, height: 800 } }],
          },
        },
      },
    ],
  },
});
