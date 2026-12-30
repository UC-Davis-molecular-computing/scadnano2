import { mount } from 'svelte';
import App from './App.svelte';
import { EXAMPLES } from './files.svelte.ts';
import { start } from './storage.svelte.ts';
import './style.css';

// ?example=<name> loads one of the examples, for links and testing, instead of the design that the browser saved.
const example = new URLSearchParams(location.search).get('example');
void start(EXAMPLES.find((name) => name === example));
mount(App, { target: document.body });


// For trying things out in the browser's console while developing.
if (import.meta.env.DEV) {
  const [{ app }, { settings }, { loadText }] = await Promise.all([import('./store.svelte.ts'), import('../view/settings.svelte.ts'), import('./files.svelte.ts')]);
  Object.assign(window, { scadnano: { app, settings, loadText } });
}
