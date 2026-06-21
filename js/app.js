// app.js — application entry point. Wires together state, storage, the
// practice engine, stats, achievements, xp, and settings modules, and
// drives every screen's DOM rendering and event handling.

import { getState, subscribe, update, resetState, replaceState } from './state.js';
import { applyAppearance, watchSystemTheme, downloadExport, readImportFile } from './settings.js';
import { createPracticeSession } from './practice.js';
import {
  recordSession,
  computeOverallStats,
  computeWeaknessInsights,
  drawProgressChart,
  drawOperationChart,
} from './stats.js';
import { computeSessionXP, getLevelInfo } from './xp.js';
import { checkAchievements, ACHIEVEMENTS } from './achievements.js';
import { playCorrect, playIncorrect } from './sound.js';
import {
  formatDuration,
  formatPercent,
  formatClock,
  formatNumber,
  operationLabel,
} from './utils.js';
import { KNOWN_OPERATIONS } from './storage.js';

const FEEDBACK_DELAY_MS = 650;
const MODE_LABELS = {
  standard: 'Standard',
  lightning: 'Lightning',
  accuracy: 'Accuracy',
  memory: 'Memory Math',
  endless: 'Endless',
  speed: 'Speed',
};
const MODE_HINTS = {
  standard: 'Full manual control over every setting below.',
  lightning: 'Unlimited questions against the clock — the timer defaults to 60s if left off.',
  accuracy: 'The timer is disabled. Take your time and focus on getting every answer right.',
  memory: 'Numbers appear briefly, then hide. Answer from memory once they disappear.',
  endless: 'Runs until you press End Session — the question count is ignored.',
  speed: 'Same generation as Standard, with your results emphasizing response time.',
};

/* ============================================================================
   DOM cache
   ============================================================================ */

const dom = {};
function cacheDom() {
  const ids = [
    'topbar-level', 'topbar-xp-fill', 'theme-toggle-btn', 'brand-home-btn',
    'home-level', 'home-ring-fill', 'home-ring-num', 'home-xp-text', 'home-xp-total',
    'home-total-questions', 'home-accuracy', 'home-avg-time', 'home-best-streak',
    'home-start-btn', 'home-insight-card', 'home-insight-text',
    'setup-mode', 'setup-mode-hint', 'setup-operation', 'setup-digits', 'setup-digits-custom-row',
    'setup-digits-custom', 'setup-count', 'setup-timer', 'setup-timer-custom-row', 'setup-timer-custom',
    'setup-negatives', 'setup-decimals', 'setup-memory-duration-row', 'setup-memory-duration-value',
    'setup-memory-duration-minus', 'setup-memory-duration-plus', 'setup-begin-btn',
    'practice-pause-btn', 'practice-progress-fill', 'practice-progress-text', 'practice-end-btn',
    'practice-score', 'practice-streak', 'practice-timer-chip', 'practice-timer',
    'question-readout', 'question-mode-label', 'question-text',
    'answer-form', 'answer-input', 'answer-feedback', 'practice-submit-btn', 'practice-skip-btn',
    'pause-overlay', 'resume-btn', 'pause-end-btn',
    'results-icon', 'results-title', 'results-subtitle', 'results-grid',
    'results-xp-earned', 'results-xp-fill', 'results-level-label', 'results-xp-to-next',
    'results-achievements-card', 'results-achievements-row', 'results-again-btn', 'results-home-btn',
    'stats-summary-grid', 'stats-progress-chart', 'stats-operation-chart',
    'stats-insights-list', 'history-table',
    'achievements-progress-text', 'achievements-grid',
    'settings-theme', 'settings-accent', 'settings-animations', 'settings-sound',
    'settings-default-operation', 'settings-default-digits', 'settings-default-count',
    'settings-save-defaults-btn', 'settings-export-btn', 'settings-import-btn', 'settings-import-input',
    'settings-reset-btn',
    'confirm-overlay', 'confirm-title', 'confirm-body', 'confirm-yes-btn', 'confirm-no-btn',
    'toast-region',
  ];
  for (const id of ids) {
    const key = id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    dom[key] = document.getElementById(id);
  }
  dom.screens = Array.from(document.querySelectorAll('.screen'));
  dom.navLinks = Array.from(document.querySelectorAll('[data-route]'));
}

/* ============================================================================
   Router
   ============================================================================ */

let currentRoute = null;

function navigate(route) {
  if (currentRoute === 'practice' && route !== 'practice') {
    abandonSession();
    dom.pauseOverlay.hidden = true;
  }
  currentRoute = route;
  dom.screens.forEach((el) => el.classList.toggle('active', el.dataset.screen === route));
  dom.navLinks.forEach((el) => {
    if (el.dataset.route) el.classList.toggle('active', el.dataset.route === route);
  });
  window.scrollTo({ top: 0, behavior: 'auto' });

  if (route === 'home') renderHomeScreen();
  else if (route === 'practice-setup') renderSetupScreen();
  else if (route === 'stats') renderStatsScreen();
  else if (route === 'achievements') renderAchievementsScreen();
  else if (route === 'settings') renderSettingsScreen();
}

/* ============================================================================
   Toasts
   ============================================================================ */

function showToast({ icon = '✓', text }) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span class="toast-icon">${icon}</span><span>${text}</span>`;
  dom.toastRegion.appendChild(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 250);
  }, 3500);
}

function showAchievementToast(achievement) {
  showToast({ icon: achievement.icon, text: `Achievement unlocked: ${achievement.title}` });
}

/* ============================================================================
   Confirm dialog (generic, promise-based)
   ============================================================================ */

function showConfirm(title, body) {
  return new Promise((resolve) => {
    dom.confirmTitle.textContent = title;
    dom.confirmBody.textContent = body;
    dom.confirmOverlay.hidden = false;

    function cleanup(result) {
      dom.confirmOverlay.hidden = true;
      dom.confirmYesBtn.removeEventListener('click', onYes);
      dom.confirmNoBtn.removeEventListener('click', onNo);
      resolve(result);
    }
    function onYes() { cleanup(true); }
    function onNo() { cleanup(false); }
    dom.confirmYesBtn.addEventListener('click', onYes);
    dom.confirmNoBtn.addEventListener('click', onNo);
  });
}

/* ============================================================================
   Topbar
   ============================================================================ */

function updateTopbarXp(data) {
  const info = getLevelInfo(data.xp.total);
  dom.topbarLevel.textContent = `Lv ${info.level}`;
  dom.topbarXpFill.style.width = `${info.progress * 100}%`;
}

/* ============================================================================
   Home screen
   ============================================================================ */

function renderHomeScreen() {
  const data = getState();
  const { stats, xp } = data;
  const overall = computeOverallStats(stats);
  const levelInfo = getLevelInfo(xp.total);

  dom.homeLevel.textContent = levelInfo.level;
  dom.homeRingNum.textContent = levelInfo.level;
  dom.homeXpText.textContent = `${levelInfo.xpIntoLevel} / ${levelInfo.xpForNext} XP`;
  dom.homeXpTotal.textContent = `${xp.total} XP total`;

  const circumference = 2 * Math.PI * 27;
  dom.homeRingFill.style.strokeDasharray = `${circumference}`;
  dom.homeRingFill.style.strokeDashoffset = `${circumference * (1 - levelInfo.progress)}`;

  dom.homeTotalQuestions.textContent = stats.totalQuestions;
  dom.homeAccuracy.textContent = overall.accuracy != null ? formatPercent(overall.accuracy) : '—';
  dom.homeAvgTime.textContent = overall.avgTimeMs != null ? formatDuration(overall.avgTimeMs) : '—';
  dom.homeBestStreak.textContent = stats.bestStreak;

  const insight = computeWeaknessInsights(stats)[0];
  if (insight && stats.totalQuestions >= 5) {
    dom.homeInsightCard.hidden = false;
    dom.homeInsightText.textContent = insight.text;
  } else {
    dom.homeInsightCard.hidden = true;
  }
}

/* ============================================================================
   Practice setup screen
   ============================================================================ */

let setupState = {};

function initSetupState() {
  setupState = { ...getState().settings.defaultPractice };
}

function renderSetupScreen() {
  initSetupState();
  syncSetupUI();
}

function syncSetupUI() {
  setPillActive(dom.setupMode, setupState.mode);
  setPillActive(dom.setupOperation, setupState.operation);
  setPillActive(dom.setupDigits, setupState.digits);
  setPillActive(dom.setupCount, setupState.count);
  setPillActive(dom.setupTimer, setupState.timer);

  dom.setupModeHint.textContent = MODE_HINTS[setupState.mode] || '';

  dom.setupDigitsCustomRow.hidden = setupState.digits !== 'custom';
  dom.setupDigitsCustom.value = setupState.customDigits;

  dom.setupTimerCustomRow.hidden = setupState.timer !== 'custom';
  dom.setupTimerCustom.value = setupState.customTimer;

  dom.setupMemoryDurationRow.hidden = setupState.mode !== 'memory';
  dom.setupMemoryDurationValue.textContent = `${setupState.memoryDuration}s`;

  setToggle(dom.setupNegatives, setupState.negatives);
  setToggle(dom.setupDecimals, setupState.decimals);
}

function setPillActive(container, value) {
  if (!container) return;
  container.querySelectorAll('.pill').forEach((pill) => {
    pill.classList.toggle('active', pill.dataset.value === String(value));
  });
}

function setToggle(button, isOn) {
  if (!button) return;
  button.setAttribute('aria-checked', isOn ? 'true' : 'false');
}

function attachPillGroup(container) {
  if (!container) return;
  const key = container.dataset.key;
  container.addEventListener('click', (e) => {
    const pill = e.target.closest('.pill');
    if (!pill || !container.contains(pill)) return;
    setupState[key] = pill.dataset.value;
    syncSetupUI();
  });
}

function attachToggle(button) {
  if (!button) return;
  const key = button.dataset.key;
  button.addEventListener('click', () => {
    setupState[key] = !setupState[key];
    syncSetupUI();
  });
}

/* ============================================================================
   Practice session orchestration
   ============================================================================ */

let currentSession = null;

function startPracticeSession() {
  const settings = { ...setupState };
  currentSession = createPracticeSession(settings, {
    onTick: handleTick,
    onTimeUp: () => finalizeSession(),
    onMemoryPhase: () => renderQuestion(),
  });
  navigate('practice');
  dom.practiceScore.textContent = '0';
  dom.practiceStreak.textContent = '0';
  dom.practiceTimer.style.color = '';
  dom.practiceTimerChip.style.display = currentSession.effective.timerSeconds != null ? '' : 'none';
  currentSession.start();
  renderQuestion();
}

function handleTick(remainingMs) {
  if (!currentSession) return;
  dom.practiceTimer.textContent = formatClock(remainingMs / 1000);
  dom.practiceTimer.style.color = remainingMs < 10000 ? 'var(--error)' : '';
  updateProgressUI();
}

function renderQuestion() {
  const s = currentSession;
  if (!s || !s.currentQuestion) return;

  dom.questionModeLabel.textContent = MODE_LABELS[s.effective.mode] || 'Standard';
  dom.answerInput.classList.remove('correct', 'incorrect');
  dom.questionReadout.classList.remove('correct', 'incorrect');
  dom.answerFeedback.textContent = '';
  dom.answerFeedback.className = 'answer-feedback';

  if (s.effective.isMemory && s.phase === 'reveal') {
    dom.questionText.textContent = s.currentQuestion.text;
    dom.answerInput.value = '';
    dom.answerInput.disabled = true;
    dom.practiceSubmitBtn.disabled = true;
    dom.practiceSkipBtn.disabled = true;
  } else if (s.effective.isMemory && s.phase === 'answering') {
    dom.questionText.textContent = 'Solve from memory';
    dom.answerInput.disabled = false;
    dom.answerInput.value = '';
    dom.practiceSubmitBtn.disabled = false;
    dom.practiceSkipBtn.disabled = false;
    focusAnswerInput();
  } else {
    dom.questionText.textContent = s.currentQuestion.text;
    dom.answerInput.disabled = false;
    dom.answerInput.value = '';
    dom.practiceSubmitBtn.disabled = false;
    dom.practiceSkipBtn.disabled = false;
    focusAnswerInput();
  }

  updateProgressUI();
  updateMetaUI();
}

function focusAnswerInput() {
  setTimeout(() => dom.answerInput.focus(), 30);
}

function updateMetaUI() {
  if (!currentSession) return;
  dom.practiceScore.textContent = currentSession.correct;
  dom.practiceStreak.textContent = currentSession.streak;
}

function updateProgressUI() {
  if (!currentSession) return;
  const eff = currentSession.effective;

  if (eff.count !== Infinity) {
    const pct = Math.min(100, (currentSession.attempted / eff.count) * 100);
    dom.practiceProgressFill.style.width = `${pct}%`;
    dom.practiceProgressText.textContent = `Question ${Math.min(currentSession.index, eff.count)} of ${eff.count}`;
  } else if (eff.timerSeconds != null) {
    const totalMs = eff.timerSeconds * 1000;
    const remaining = currentSession.remainingMs ?? totalMs;
    const pct = Math.min(100, ((totalMs - remaining) / totalMs) * 100);
    dom.practiceProgressFill.style.width = `${pct}%`;
    dom.practiceProgressText.textContent = `Question ${currentSession.index}`;
  } else {
    dom.practiceProgressFill.style.width = '100%';
    dom.practiceProgressText.textContent = `Question ${currentSession.index} • Endless`;
  }
}

function handleSubmit() {
  if (!currentSession || currentSession.phase !== 'answering') return;
  const val = dom.answerInput.value;
  if (val.trim() === '') {
    dom.answerInput.classList.add('incorrect');
    setTimeout(() => dom.answerInput.classList.remove('incorrect'), 250);
    return;
  }
  const result = currentSession.submitAnswer(val);
  if (!result) return;
  applyFeedback(result);
}

function handleSkip() {
  if (!currentSession || currentSession.phase !== 'answering') return;
  const result = currentSession.skip();
  if (!result) return;
  applyFeedback(result);
}

function applyFeedback(result) {
  dom.answerInput.disabled = true;

  const settings = getState().settings;
  if (result.skipped) {
    dom.answerFeedback.textContent = `Skipped — answer was ${formatNumber(result.correctAnswer)}`;
    dom.answerFeedback.className = 'answer-feedback incorrect';
    dom.questionReadout.classList.add('incorrect');
    dom.answerInput.classList.add('incorrect');
    if (settings.sound) playIncorrect();
  } else if (result.correct) {
    dom.answerFeedback.textContent = 'Correct!';
    dom.answerFeedback.className = 'answer-feedback correct';
    dom.questionReadout.classList.add('correct');
    dom.answerInput.classList.add('correct');
    if (settings.sound) playCorrect();
  } else {
    dom.answerFeedback.textContent = `Not quite — answer was ${formatNumber(result.correctAnswer)}`;
    dom.answerFeedback.className = 'answer-feedback incorrect';
    dom.questionReadout.classList.add('incorrect');
    dom.answerInput.classList.add('incorrect');
    if (settings.sound) playIncorrect();
  }

  updateMetaUI();
  updateProgressUI();

  setTimeout(() => {
    if (!currentSession) return;
    if (currentSession.ended) {
      finalizeSession();
    } else {
      currentSession.nextQuestion();
      renderQuestion();
    }
  }, FEEDBACK_DELAY_MS);
}

function togglePause() {
  if (!currentSession || currentSession.ended) return;
  currentSession.pause();
  dom.pauseOverlay.hidden = false;
}

function resumeSession() {
  if (!currentSession) return;
  currentSession.resume();
  dom.pauseOverlay.hidden = true;
}

function endSessionManually() {
  if (!currentSession) return;
  dom.pauseOverlay.hidden = true;
  if (currentSession.attempted === 0) {
    abandonSession();
    navigate('home');
    return;
  }
  currentSession.finish('manual');
  finalizeSession();
}

function abandonSession() {
  if (currentSession) {
    currentSession.finish('manual');
    currentSession = null;
  }
}

function finalizeSession() {
  if (!currentSession || currentSession._finalized) return;
  currentSession._finalized = true;
  const result = currentSession.getResult();

  let xpEarned = 0;
  let levelBefore = 1;
  let levelAfter = 1;
  let newAchievements = [];

  update((data) => {
    recordSession(data, result);
    levelBefore = getLevelInfo(data.xp.total).level;
    const xpResult = computeSessionXP({
      correct: result.correct,
      accuracy: result.accuracy,
      bestStreak: result.bestStreak,
      avgTimeMs: result.avgTimeMs,
      completedFull: result.completedFull,
    });
    xpEarned = xpResult.total;
    data.xp.total += xpEarned;
    levelAfter = getLevelInfo(data.xp.total).level;
    newAchievements = checkAchievements(data, {
      attempted: result.attempted,
      correct: result.correct,
      accuracy: result.accuracy,
    });
  });

  renderResultsScreen(result, xpEarned, levelBefore, levelAfter, newAchievements);
  navigate('results');
  newAchievements.forEach((a) => showAchievementToast(a));
  currentSession = null;
}

/* ============================================================================
   Results screen
   ============================================================================ */

function renderResultsScreen(result, xpEarned, levelBefore, levelAfter, newAchievements) {
  const leveledUp = levelAfter > levelBefore;
  dom.resultsIcon.textContent = result.accuracy === 1 ? '✓' : leveledUp ? '★' : '➤';
  dom.resultsTitle.textContent = leveledUp ? `Level up! Now level ${levelAfter}` : 'Session complete';
  dom.resultsSubtitle.textContent = `${operationLabel(result.operation)} · ${MODE_LABELS[result.mode] || 'Standard'} · ${result.attempted} question${result.attempted === 1 ? '' : 's'}`;

  dom.resultsGrid.innerHTML = `
    <div class="results-stat"><div class="results-stat-label">Correct</div><div class="results-stat-value mono">${result.correct}</div></div>
    <div class="results-stat"><div class="results-stat-label">Wrong</div><div class="results-stat-value mono">${result.wrong}</div></div>
    <div class="results-stat"><div class="results-stat-label">Accuracy</div><div class="results-stat-value mono">${formatPercent(result.accuracy)}</div></div>
    <div class="results-stat"><div class="results-stat-label">Avg. time</div><div class="results-stat-value mono">${formatDuration(result.avgTimeMs)}</div></div>
    <div class="results-stat"><div class="results-stat-label">Best streak</div><div class="results-stat-value mono">${result.bestStreak}</div></div>
    <div class="results-stat"><div class="results-stat-label">Digits</div><div class="results-stat-value mono">${result.digits}</div></div>
  `;

  dom.resultsXpEarned.textContent = `+${xpEarned}`;
  const levelInfo = getLevelInfo(getState().xp.total);
  dom.resultsLevelLabel.textContent = `Level ${levelInfo.level}`;
  dom.resultsXpToNext.textContent = `${levelInfo.xpIntoLevel} / ${levelInfo.xpForNext} XP to next level`;
  dom.resultsXpFill.style.width = '0%';
  requestAnimationFrame(() => {
    dom.resultsXpFill.style.width = `${levelInfo.progress * 100}%`;
  });

  if (newAchievements.length > 0) {
    dom.resultsAchievementsCard.hidden = false;
    dom.resultsAchievementsRow.innerHTML = newAchievements
      .map((a) => `<div class="achievement-mini"><span class="achievement-mini-icon">${a.icon}</span><span>${a.title}</span></div>`)
      .join('');
  } else {
    dom.resultsAchievementsCard.hidden = true;
    dom.resultsAchievementsRow.innerHTML = '';
  }
}

/* ============================================================================
   Statistics screen
   ============================================================================ */

function renderStatsScreen() {
  const { stats } = getState();
  const overall = computeOverallStats(stats);

  let bestTimeMs = null;
  for (const op of KNOWN_OPERATIONS) {
    const t = stats.perOperation[op]?.bestTimeMs;
    if (t != null && (bestTimeMs == null || t < bestTimeMs)) bestTimeMs = t;
  }

  const tiles = [
    ['Total questions', stats.totalQuestions],
    ['Correct answers', stats.correct],
    ['Wrong answers', stats.wrong],
    ['Accuracy', overall.accuracy != null ? formatPercent(overall.accuracy) : '—'],
    ['Avg. response time', overall.avgTimeMs != null ? formatDuration(overall.avgTimeMs) : '—'],
    ['Best response time', bestTimeMs != null ? formatDuration(bestTimeMs) : '—'],
    ['Longest streak', stats.bestStreak],
    ['Sessions practiced', stats.history.length],
  ];
  dom.statsSummaryGrid.innerHTML = tiles
    .map(([label, value]) => `<div class="stat-card card"><div class="stat-card-label">${label}</div><div class="stat-card-value mono">${value}</div></div>`)
    .join('');

  drawProgressChart(dom.statsProgressChart, stats.history);
  drawOperationChart(dom.statsOperationChart, stats.perOperation);

  const insights = computeWeaknessInsights(stats);
  dom.statsInsightsList.innerHTML = insights.length
    ? insights.map((i) => `<div class="insight-row"><span class="insight-row-icon">${i.icon}</span><span>${i.text}</span></div>`).join('')
    : '<div class="insight-row"><span class="insight-row-icon">◆</span><span>Practice a bit more to unlock personalized insights.</span></div>';

  renderHistoryTable(stats.history);
}

function renderHistoryTable(history) {
  if (!history.length) {
    dom.historyTable.innerHTML = '<div class="history-empty">No sessions yet. Start practicing to build your history.</div>';
    return;
  }
  const header = `
    <div class="history-row header">
      <span>Date</span><span>Operation</span><span>Questions</span><span>Accuracy</span><span>Avg time</span>
    </div>`;
  const rows = history
    .slice(0, 25)
    .map(
      (h) => `
    <div class="history-row">
      <span>${h.date}</span>
      <span>${operationLabel(h.operation)}</span>
      <span>${h.attempted}</span>
      <span>${formatPercent(h.accuracy)}</span>
      <span>${formatDuration(h.avgTimeMs)}</span>
    </div>`
    )
    .join('');
  dom.historyTable.innerHTML = header + rows;
}

/* ============================================================================
   Achievements screen
   ============================================================================ */

function renderAchievementsScreen() {
  const { achievements } = getState();
  const unlockedIds = achievements.unlocked;
  const unlockedCount = Object.keys(unlockedIds).length;

  dom.achievementsProgressText.textContent = `${unlockedCount} of ${ACHIEVEMENTS.length} unlocked`;

  dom.achievementsGrid.innerHTML = ACHIEVEMENTS.map((a) => {
    const date = unlockedIds[a.id];
    const unlocked = !!date;
    return `
      <div class="achievement-card${unlocked ? ' unlocked' : ''}">
        <div class="achievement-icon">${a.icon}</div>
        <div>
          <div class="achievement-title">${a.title}</div>
          <div class="achievement-desc">${a.description}</div>
          ${unlocked ? `<div class="achievement-date">Unlocked ${date}</div>` : ''}
        </div>
      </div>`;
  }).join('');
}

/* ============================================================================
   Settings screen
   ============================================================================ */

function renderSettingsScreen() {
  const { settings } = getState();
  setPillActive(dom.settingsTheme, settings.theme);

  dom.settingsAccent.querySelectorAll('.accent-swatch').forEach((sw) => {
    sw.classList.toggle('active', sw.dataset.value === settings.accent);
  });

  setToggle(dom.settingsAnimations, settings.animations);
  setToggle(dom.settingsSound, settings.sound);

  const dp = settings.defaultPractice;
  dom.settingsDefaultOperation.textContent = operationLabel(dp.operation);
  dom.settingsDefaultDigits.textContent = dp.digits === 'custom' ? `${dp.customDigits} (custom)` : dp.digits;
  dom.settingsDefaultCount.textContent = dp.count === 'unlimited' ? 'Unlimited' : dp.count;
}

/* ============================================================================
   Static event wiring
   ============================================================================ */

function attachStaticListeners() {
  dom.navLinks.forEach((el) => {
    el.addEventListener('click', () => navigate(el.dataset.route));
  });
  dom.brandHomeBtn.addEventListener('click', () => navigate('home'));
  dom.homeStartBtn.addEventListener('click', () => navigate('practice-setup'));

  dom.themeToggleBtn.addEventListener('click', () => {
    update((data) => {
      const resolved = data.settings.theme === 'system'
        ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : data.settings.theme;
      data.settings.theme = resolved === 'dark' ? 'light' : 'dark';
    });
    applyAppearance(getState().settings);
    if (currentRoute === 'settings') renderSettingsScreen();
  });

  // Practice setup interactivity
  [dom.setupMode, dom.setupOperation, dom.setupDigits, dom.setupCount, dom.setupTimer].forEach(attachPillGroup);
  attachToggle(dom.setupNegatives);
  attachToggle(dom.setupDecimals);

  dom.setupDigitsCustom.addEventListener('change', () => {
    setupState.customDigits = Math.min(9, Math.max(1, Number(dom.setupDigitsCustom.value) || 1));
    syncSetupUI();
  });
  dom.setupTimerCustom.addEventListener('change', () => {
    setupState.customTimer = Math.min(3600, Math.max(5, Number(dom.setupTimerCustom.value) || 60));
    syncSetupUI();
  });
  dom.setupMemoryDurationMinus.addEventListener('click', () => {
    setupState.memoryDuration = Math.max(1, (Number(setupState.memoryDuration) || 3) - 1);
    syncSetupUI();
  });
  dom.setupMemoryDurationPlus.addEventListener('click', () => {
    setupState.memoryDuration = Math.min(10, (Number(setupState.memoryDuration) || 3) + 1);
    syncSetupUI();
  });
  dom.setupBeginBtn.addEventListener('click', startPracticeSession);

  // Practice screen
  dom.answerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleSubmit();
  });
  dom.practiceSubmitBtn.addEventListener('click', handleSubmit);
  dom.practiceSkipBtn.addEventListener('click', handleSkip);
  dom.practicePauseBtn.addEventListener('click', togglePause);
  dom.resumeBtn.addEventListener('click', resumeSession);
  dom.pauseEndBtn.addEventListener('click', endSessionManually);
  dom.practiceEndBtn.addEventListener('click', endSessionManually);

  // Results screen
  dom.resultsAgainBtn.addEventListener('click', () => navigate('practice-setup'));
  dom.resultsHomeBtn.addEventListener('click', () => navigate('home'));

  // Settings screen
  dom.settingsTheme.addEventListener('click', (e) => {
    const pill = e.target.closest('.pill');
    if (!pill) return;
    update((data) => { data.settings.theme = pill.dataset.value; });
    applyAppearance(getState().settings);
    renderSettingsScreen();
  });

  dom.settingsAccent.addEventListener('click', (e) => {
    const sw = e.target.closest('.accent-swatch');
    if (!sw) return;
    update((data) => { data.settings.accent = sw.dataset.value; });
    applyAppearance(getState().settings);
    renderSettingsScreen();
  });

  dom.settingsAnimations.addEventListener('click', () => {
    update((data) => { data.settings.animations = !data.settings.animations; });
    applyAppearance(getState().settings);
    renderSettingsScreen();
  });

  dom.settingsSound.addEventListener('click', () => {
    update((data) => { data.settings.sound = !data.settings.sound; });
    renderSettingsScreen();
  });

  dom.settingsSaveDefaultsBtn.addEventListener('click', () => {
    update((data) => { data.settings.defaultPractice = { ...setupState }; });
    renderSettingsScreen();
    showToast({ icon: '✓', text: 'Saved as your default practice setup.' });
  });

  dom.settingsExportBtn.addEventListener('click', () => {
    downloadExport(getState());
    showToast({ icon: '⬇︎', text: 'Progress exported.' });
  });

  dom.settingsImportBtn.addEventListener('click', () => dom.settingsImportInput.click());
  dom.settingsImportInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const merged = await readImportFile(file);
      replaceState(merged);
      applyAppearance(getState().settings);
      navigate('home');
      showToast({ icon: '✓', text: 'Progress imported.' });
    } catch (err) {
      console.error(err);
      showToast({ icon: '⚠️', text: 'That file could not be imported.' });
    }
    e.target.value = '';
  });

  dom.settingsResetBtn.addEventListener('click', async () => {
    const ok = await showConfirm('Reset all progress?', 'This clears your XP, statistics, achievements, and settings. This cannot be undone.');
    if (!ok) return;
    resetState();
    applyAppearance(getState().settings);
    navigate('home');
    showToast({ icon: '♻️', text: 'Progress reset.' });
  });
}

/* ============================================================================
   Init
   ============================================================================ */

function init() {
  cacheDom();
  applyAppearance(getState().settings);
  watchSystemTheme(() => getState().settings, () => applyAppearance(getState().settings));
  attachStaticListeners();
  subscribe(updateTopbarXp);
  updateTopbarXp(getState());
  navigate('home');
}

init();
