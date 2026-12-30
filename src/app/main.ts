import { mount } from 'svelte';
import App from './App.svelte';
import { EXAMPLES, loadExample } from './files.svelte.ts';
import './style.css';

mount(App, { target: document.body });

// ?example=<name> loads one of the examples, for links and testing.
const example = new URLSearchParams(location.search).get('example');
if (example && (EXAMPLES as readonly string[]).includes(example)) void loadExample(example);

// For trying things out in the browser's console while developing.
if (import.meta.env.DEV) {
  const [{ app }, { settings }, { loadText }] = await Promise.all([import('./store.svelte.ts'), import('../view/settings.svelte.ts'), import('./files.svelte.ts')]);
  Object.assign(window, { scadnano: { app, settings, loadText } });
}
