// utils.js — small, dependency-free helper functions shared across modules.

/** Random integer between min and max, inclusive. */
export function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Random float between min and max, rounded to `decimals` places. */
export function randFloat(min, max, decimals = 2) {
  const value = Math.random() * (max - min) + min;
  return roundTo(value, decimals);
}

/** Round a number to a fixed number of decimal places, returned as a number (not a string). */
export function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** Pick a random element from an array. */
export function pickRandom(arr) {
  return arr[randInt(0, arr.length - 1)];
}

/** Clamp a number between min and max. */
export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/** Format milliseconds as a friendly "Xs" / "X.Xs" string. */
export function formatDuration(ms) {
  if (ms == null || Number.isNaN(ms)) return '—';
  const seconds = ms / 1000;
  if (seconds < 10) return `${seconds.toFixed(2)}s`;
  return `${seconds.toFixed(1)}s`;
}

/** Format a count of seconds as M:SS for session timers. */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/** Format a number for display, stripping unnecessary trailing zeros for decimals. */
export function formatNumber(n) {
  if (Number.isInteger(n)) return String(n);
  return String(roundTo(n, 2));
}

/** Format a percentage from a 0-1 or raw fraction, one decimal place. */
export function formatPercent(value) {
  if (value == null || Number.isNaN(value)) return '—';
  return `${roundTo(value * 100, 1)}%`;
}

/** Returns a short ISO date string, e.g. "2026-06-21", for the given Date (defaults to now). */
export function isoDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/** Generate a reasonably unique id (not cryptographically secure, fine for local records). */
export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Simple pub/sub event emitter used by the central state store. */
export function createEmitter() {
  const listeners = new Set();
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(payload) {
      for (const fn of listeners) fn(payload);
    },
  };
}

/** Debounce helper — used for persisting state without writing localStorage on every keystroke. */
export function debounce(fn, wait = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/** Capitalize the first letter of a string. */
export function capitalize(str) {
  if (!str) return str;
  return str[0].toUpperCase() + str.slice(1);
}

/** Human-readable operation label. */
export function operationLabel(op) {
  const map = {
    addition: 'Addition',
    subtraction: 'Subtraction',
    multiplication: 'Multiplication',
    division: 'Division',
    mixed: 'Mixed',
  };
  return map[op] || capitalize(op);
}

/** Operator symbol for a given operation. */
export function operationSymbol(op) {
  const map = { addition: '+', subtraction: '−', multiplication: '×', division: '÷' };
  return map[op] || '?';
}
