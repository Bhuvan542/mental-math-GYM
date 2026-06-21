// settings.js — applies appearance settings to the document, and provides
// the export / import / reset data operations used by the Settings screen.

import { exportDataAsJSON, importDataFromJSON } from './storage.js';

/** Apply theme + accent to the <html> element. Theme 'system' follows the OS preference. */
export function applyAppearance(settings) {
  const root = document.documentElement;

  let resolvedTheme = settings.theme;
  if (resolvedTheme === 'system') {
    resolvedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  root.setAttribute('data-theme', resolvedTheme);
  root.setAttribute('data-accent', settings.accent || 'indigo');

  document.body.classList.toggle('no-animations', settings.animations === false);
}

/** Listen for OS theme changes while the user's preference is 'system'. */
export function watchSystemTheme(getSettings, onChange) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = () => {
    if (getSettings().theme === 'system') onChange();
  };
  mq.addEventListener('change', handler);
  return () => mq.removeEventListener('change', handler);
}

/** Trigger a browser download of the current progress as a JSON file. */
export function downloadExport(data) {
  const json = exportDataAsJSON(data);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `mental-math-gym-progress-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Read a File (from an <input type="file">) and resolve to a merged, valid data object. */
export function readImportFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(importDataFromJSON(reader.result));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}
