// state.js — single source of truth for application data in memory.
// All screens read from getState() and write through the exported mutators,
// rather than touching storage.js or localStorage directly.

import { loadData, saveData, resetData, getDefaultData } from './storage.js';
import { createEmitter, debounce } from './utils.js';

let data = loadData();
const emitter = createEmitter();

const persistSoon = debounce(() => saveData(data), 150);

function notify() {
  emitter.emit(data);
  persistSoon();
}

/** Read-only snapshot of the current state. Treat as immutable from the outside. */
export function getState() {
  return data;
}

/** Subscribe to state changes. Returns an unsubscribe function. */
export function subscribe(fn) {
  return emitter.subscribe(fn);
}

/**
 * Apply a patch function that mutates `data` in place, then persist + notify.
 * Centralizing mutation here keeps every write path consistent.
 */
export function update(mutator) {
  mutator(data);
  notify();
}

/** Replace the entire data object (used for import). */
export function replaceState(newData) {
  data = newData;
  notify();
  saveData(data); // import should persist immediately, not debounced
}

/** Reset all progress back to defaults. */
export function resetState() {
  data = resetData();
  notify();
}

/** Convenience selectors used throughout the UI. */
export const selectors = {
  settings: () => data.settings,
  stats: () => data.stats,
  xp: () => data.xp,
  achievements: () => data.achievements,
};

export { getDefaultData };
