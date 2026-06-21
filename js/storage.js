// storage.js — the only module that talks to localStorage directly.
// Everything else reads/writes through state.js, which delegates here.

const STORAGE_KEY = 'mmg-data-v1';
const SCHEMA_VERSION = 1;

const MAX_HISTORY_ENTRIES = 200;   // cap raw session history to avoid localStorage overflow
const MAX_DAILY_POINTS = 120;      // cap daily aggregate points used for the progress chart

const OPERATIONS = ['addition', 'subtraction', 'multiplication', 'division'];

function emptyOperationStats() {
  return { questions: 0, correct: 0, totalTimeMs: 0, bestTimeMs: null };
}

/** Returns a brand-new default data object (used on first run and on reset). */
export function getDefaultData() {
  const perOperation = {};
  for (const op of OPERATIONS) perOperation[op] = emptyOperationStats();

  return {
    version: SCHEMA_VERSION,
    xp: {
      total: 0,
    },
    stats: {
      totalQuestions: 0,
      correct: 0,
      wrong: 0,
      bestStreak: 0,
      totalTimeMs: 0,
      perOperation,
      history: [],        // array of session summary objects, most recent first
      dailyAggregates: [], // array of { date, questions, correct, xp }, oldest first
    },
    achievements: {
      unlocked: {}, // { [achievementId]: isoDateString }
    },
    settings: {
      theme: 'dark',        // 'light' | 'dark' | 'system'
      accent: 'indigo',     // 'indigo' | 'blue' | 'violet' | 'teal' | 'rose'
      sound: true,
      animations: true,
      defaultPractice: {
        mode: 'standard',
        operation: 'addition',
        digits: '2',
        customDigits: 6,
        count: '20',
        timer: 'off',
        customTimer: 90,
        negatives: false,
        decimals: false,
        memoryDuration: 3,
      },
    },
  };
}

/** Deep-merge defaults with whatever was loaded, so new fields introduced later don't crash old saves. */
function mergeWithDefaults(loaded) {
  const def = getDefaultData();
  if (!loaded || typeof loaded !== 'object') return def;

  const merged = {
    ...def,
    ...loaded,
    xp: { ...def.xp, ...(loaded.xp || {}) },
    stats: {
      ...def.stats,
      ...(loaded.stats || {}),
      perOperation: { ...def.stats.perOperation, ...(loaded.stats?.perOperation || {}) },
      history: Array.isArray(loaded.stats?.history) ? loaded.stats.history : [],
      dailyAggregates: Array.isArray(loaded.stats?.dailyAggregates) ? loaded.stats.dailyAggregates : [],
    },
    achievements: {
      ...def.achievements,
      ...(loaded.achievements || {}),
      unlocked: { ...(loaded.achievements?.unlocked || {}) },
    },
    settings: {
      ...def.settings,
      ...(loaded.settings || {}),
      defaultPractice: { ...def.settings.defaultPractice, ...(loaded.settings?.defaultPractice || {}) },
    },
  };

  // Ensure every known operation has a stats bucket, even if added after a user's first save.
  for (const op of OPERATIONS) {
    merged.stats.perOperation[op] = { ...emptyOperationStats(), ...(merged.stats.perOperation[op] || {}) };
  }

  return merged;
}

/** Load persisted data from localStorage, falling back to defaults on absence or corruption. */
export function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultData();
    const parsed = JSON.parse(raw);
    return mergeWithDefaults(parsed);
  } catch (err) {
    console.warn('Mental Math Gym: failed to load saved data, starting fresh.', err);
    return getDefaultData();
  }
}

/** Persist data to localStorage. Trims history/daily aggregates to bounded length first. */
export function saveData(data) {
  try {
    const toSave = {
      ...data,
      stats: {
        ...data.stats,
        history: data.stats.history.slice(0, MAX_HISTORY_ENTRIES),
        dailyAggregates: data.stats.dailyAggregates.slice(-MAX_DAILY_POINTS),
      },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    return true;
  } catch (err) {
    console.error('Mental Math Gym: failed to save data (storage may be full).', err);
    return false;
  }
}

/** Wipe all progress and return fresh defaults. */
export function resetData() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Mental Math Gym: failed to clear storage.', err);
  }
  return getDefaultData();
}

/** Serialize current data to a downloadable JSON string. */
export function exportDataAsJSON(data) {
  return JSON.stringify(data, null, 2);
}

/** Parse an imported JSON string back into a valid, merged data object. */
export function importDataFromJSON(jsonString) {
  const parsed = JSON.parse(jsonString);
  return mergeWithDefaults(parsed);
}

export const STORAGE_LIMITS = { MAX_HISTORY_ENTRIES, MAX_DAILY_POINTS };
export const KNOWN_OPERATIONS = OPERATIONS;
