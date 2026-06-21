# Mental Math Gym

A focused, premium-feeling mental arithmetic trainer that runs entirely in
your browser. No backend, no build step, no frameworks — just HTML, CSS, and
vanilla JavaScript (ES modules), with all progress saved locally via
`localStorage`.

Mental Math Gym deliberately has **no automatic difficulty adjustment**.
Every practice session is configured by hand — operation, digit count,
question count, timer, negative numbers, and decimals are all yours to set.
The app observes your performance and offers insights, but it never changes
your settings for you.

---

## Features

- **Six practice modes** — Standard, Lightning, Accuracy, Memory Math,
  Endless, and Speed — each built on the same manual settings, with mode
  only adjusting sensible defaults (e.g. Lightning runs unlimited questions
  against a clock; Accuracy disables the timer entirely).
- **Full manual setup** before every session: operation (addition,
  subtraction, multiplication, division, mixed), digit count (1–5 or a
  custom value), question count (10/20/50/100/unlimited), timer
  (off/30s/60s/120s/custom), and toggles for negative numbers and decimals.
- **Memory Math flow**: numbers are shown briefly, hidden, and then you
  solve from memory, with a configurable reveal duration.
- **Instant feedback** on every answer: correct/incorrect color states,
  a shake animation for misses, a pulse for correct answers, and optional
  sound effects (generated on the fly with the Web Audio API — no audio
  files to download).
- **XP and levels**: every session earns XP based on correct answers,
  accuracy, streak performance, and response speed, feeding a gently
  escalating level curve shown on the Home screen and topbar.
- **Achievements**: eight unlockable milestones (first session, question
  count milestones, perfect accuracy, a 100-answer streak, speed, and
  reaching level 10), each with an unlock date.
- **Statistics dashboard**: lifetime totals, accuracy, response times,
  a progress-over-time chart, a per-operation breakdown chart, a recent
  session history table, and a plain-language weakness analysis
  (e.g. "Division has your lowest accuracy").
- **Light and dark themes**, five accent color options, and a toggle for
  reduced animation — all applied instantly and remembered.
- **Export / import progress** as a JSON file, and a one-click reset.
- **Keyboard-friendly**: Enter submits an answer, the answer field is
  auto-focused between questions, and every interactive element has a
  visible focus state.

---

## Getting started

There is no build step. Open `index.html` directly in a modern browser, or
serve the folder with any static file server, for example:

```bash
npx serve .
# or
python3 -m http.server 8000
```

Then visit the printed local URL.

---

## Architecture

The app is a single-page application built from ES modules, with a small
hash-free router that toggles `.screen` sections by simple show/hide rather
than full DOM teardown — this keeps screen state cheap to rebuild from the
central store on every navigation.

```
index.html          App shell: every screen's markup, loaded once
css/style.css        Full design system: tokens, components, animations
js/
  app.js             Entry point — router, screen rendering, event wiring
  state.js           Centralized in-memory store with pub/sub + persistence
  storage.js         The only module that touches localStorage directly
  questionGenerator.js  Turns setup settings into individual questions
  practice.js        Practice session state machine (timing, scoring, modes)
  xp.js              XP scoring formula and level progression curve
  achievements.js     Achievement definitions and unlock checking
  stats.js           Stats recording, aggregation, and canvas chart drawing
  settings.js         Theme/accent application, export/import helpers
  sound.js           Web Audio sound effects (no external audio files)
  utils.js           Small shared helpers (formatting, random numbers, etc.)
```

### Data flow

1. `storage.js` defines the data schema and is the sole reader/writer of
   `localStorage`. It merges any saved data with fresh defaults, so adding
   new fields later won't break existing saves.
2. `state.js` loads that data once into memory and exposes `getState()`,
   `update(mutator)`, and `subscribe(fn)`. Every screen reads from
   `getState()` and every write goes through `update()`, which persists
   (debounced) and notifies subscribers — `app.js` uses this to keep the
   topbar XP chip live-updated from anywhere in the app.
3. `practice.js` owns a single active session's timing and scoring logic.
   It knows nothing about storage or the DOM — `app.js` drives the practice
   screen from the session object's state and, once a session ends, hands
   the result to `stats.js`, `xp.js`, and `achievements.js` to persist.
4. Screens are rendered as plain functions (`renderHomeScreen`,
   `renderStatsScreen`, etc.) that read the current state and rewrite the
   relevant DOM — there's no virtual DOM or templating engine, just direct,
   targeted updates.

---

## LocalStorage usage

Everything persists under a single key, `mmg-data-v1`, as one JSON object:

```js
{
  version: 1,
  xp: { total },
  stats: {
    totalQuestions, correct, wrong, bestStreak, totalTimeMs,
    perOperation: { addition: { questions, correct, totalTimeMs, bestTimeMs }, ... },
    history: [ /* most recent first, capped at 200 entries */ ],
    dailyAggregates: [ /* oldest first, capped at 120 days, powers the chart */ ],
  },
  achievements: { unlocked: { [achievementId]: isoDateString } },
  settings: { theme, accent, sound, animations, defaultPractice },
}
```

History and daily-aggregate arrays are capped on every save so the app
can't silently grow past `localStorage`'s quota. Settings include a
`defaultPractice` object used to pre-fill the setup screen — you can save
your current setup as the new default from the Settings screen.

Export produces a pretty-printed copy of this exact object; import parses
and merges it the same way a normal load does, so partial or older files
still work.

---

## Statistics system

Every finished session is folded into lifetime stats by `stats.js`:
question and correctness counts, response times (both overall and per
operation), the best streak, and a session summary appended to history.
The Statistics screen derives everything else on demand — accuracy,
average and best response times, and two canvas charts (no charting
library): a combined accuracy-line / volume-bar chart over recent
sessions, and a grouped bar chart of volume and accuracy per operation.

Weakness analysis only activates once there's enough data (at least 5
questions for an operation) and surfaces the weakest and slowest
operations as plain sentences — purely observational, never adjusting any
setting automatically.

---

## Achievement system

Achievements are defined once in `achievements.js` as `{ id, title,
description, icon, check(context) }`. After every session, `checkAchievements`
runs each not-yet-unlocked achievement's `check` against the freshly
updated stats/XP (and the just-finished session's result, for
session-scoped achievements like Perfect Accuracy), records an unlock date
for any that pass, and returns the newly unlocked list so `app.js` can show
a toast and highlight them on the results screen.

---

## Future improvements

- Per-operation digit-count breakdowns (e.g. distinguishing 2-digit from
  4-digit multiplication accuracy) for finer-grained weakness analysis.
- A dedicated practice mode for fractions or percentages.
- Optional cloud sync, if a backend is ever introduced — the current
  export/import flow is the local-only stand-in for that.
- Configurable XP/level curve and achievement thresholds from Settings.
- Printable/shareable session summary cards.
