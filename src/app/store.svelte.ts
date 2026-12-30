// The one place that holds the application state. The interface and the view read `app.state` and call
// `app.dispatch`, and never the reducers directly, so the store can change (e.g. to Redux Toolkit) without touching them.

import type { Action } from '../actions.ts';
import { appReducer } from '../reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../state/appState.ts';

type Listener = (state: AppState) => void;

class Store {
  /** Raw: the state is immutable, and is replaced as a whole. */
  state = $state.raw<AppState>(INITIAL_STATE);
  private listeners = new Set<Listener>();

  dispatch(action: Action) {
    const next = appReducer(this.state, action);
    if (next === this.state) return;
    this.state = next;
    for (const listener of this.listeners) listener(next);
  }

  /** Called after every change, outside of Svelte's effects. Returns a function that stops it. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export const app = new Store();
