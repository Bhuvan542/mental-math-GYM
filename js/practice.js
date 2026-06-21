// practice.js — the practice session engine. Owns question sequencing,
// scoring, streaks, and timers for a single session. Knows nothing about
// localStorage or the DOM; app.js drives the UI from the state this exposes
// and persists the final result through stats.js / xp.js / achievements.js.

import { generateQuestion, checkAnswer } from './questionGenerator.js';
import { uid, isoDate } from './utils.js';

const TICK_MS = 200;

/** Resolve the timer's total seconds (or null for "off") from setup settings. */
export function resolveTimerSeconds(settings) {
  if (settings.timer === 'off') return null;
  if (settings.timer === 'custom') return Math.max(5, Number(settings.customTimer) || 60);
  return Number(settings.timer);
}

/** Apply mode-specific overrides on top of the user's manual settings. */
function deriveEffectiveConfig(settings) {
  const mode = settings.mode || 'standard';
  let count = settings.count === 'unlimited' ? Infinity : Number(settings.count) || 10;
  let timerSeconds = resolveTimerSeconds(settings);

  if (mode === 'lightning') {
    count = Infinity;
    if (timerSeconds == null) timerSeconds = 60;
  } else if (mode === 'accuracy') {
    timerSeconds = null;
  } else if (mode === 'endless') {
    count = Infinity;
  }

  return { mode, count, timerSeconds, isMemory: mode === 'memory' };
}

/**
 * Create a new practice session controller.
 * callbacks: {
 *   onTick(remainingMs|null),
 *   onTimeUp(),
 *   onMemoryPhase('reveal'|'answer'),
 * }
 */
export function createPracticeSession(settings, callbacks = {}) {
  const effective = deriveEffectiveConfig(settings);

  const session = {
    id: uid('session'),
    dateISO: isoDate(),
    settings,
    effective,

    index: 0,
    attempted: 0,
    correct: 0,
    wrong: 0,
    streak: 0,
    bestStreak: 0,
    perQuestion: [],
    currentQuestion: null,
    phase: 'idle', // 'idle' | 'reveal' | 'answering' | 'ended'

    sessionStartedAt: null,
    questionStartedAt: null,
    paused: false,
    pausedAt: null,
    pausedTotalMs: 0,

    remainingMs: effective.timerSeconds != null ? effective.timerSeconds * 1000 : null,
    ended: false,
    endReason: null, // 'completed' | 'timeUp' | 'manual'

    _timerHandle: null,
    _memoryHandle: null,
  };

  function now() {
    return performance.now();
  }

  function startTimerLoop() {
    if (session.effective.timerSeconds == null) return;
    session._timerHandle = setInterval(() => {
      if (session.paused) return;
      const elapsed = now() - session.sessionStartedAt - session.pausedTotalMs;
      session.remainingMs = Math.max(0, session.effective.timerSeconds * 1000 - elapsed);
      callbacks.onTick?.(session.remainingMs);
      if (session.remainingMs <= 0) {
        clearInterval(session._timerHandle);
        session.finish('timeUp');
        callbacks.onTimeUp?.();
      }
    }, TICK_MS);
  }

  /** Begin the session: starts the clock and generates the first question. */
  session.start = function start() {
    session.sessionStartedAt = now();
    startTimerLoop();
    session.nextQuestion();
  };

  /** Generate and present the next question, handling the Memory Math reveal/hide flow. */
  session.nextQuestion = function nextQuestion() {
    if (session.ended) return;

    const q = generateQuestion(session.settings);
    session.currentQuestion = q;
    session.index += 1;

    if (session.effective.isMemory) {
      session.phase = 'reveal';
      callbacks.onMemoryPhase?.('reveal', q);
      const revealMs = Math.max(500, (Number(session.settings.memoryDuration) || 3) * 1000);
      clearTimeout(session._memoryHandle);
      session._memoryHandle = setTimeout(() => {
        if (session.ended) return;
        session.phase = 'answering';
        session.questionStartedAt = now();
        callbacks.onMemoryPhase?.('answer', q);
      }, revealMs);
    } else {
      session.phase = 'answering';
      session.questionStartedAt = now();
    }
  };

  /** Submit a raw text answer for the current question. Returns the outcome. */
  session.submitAnswer = function submitAnswer(rawValue) {
    if (session.ended || !session.currentQuestion || session.phase !== 'answering') return null;
    return finishQuestion(rawValue, false);
  };

  /** Skip the current question without answering. Counts as an attempt, breaks the streak. */
  session.skip = function skip() {
    if (session.ended || !session.currentQuestion || session.phase !== 'answering') return null;
    return finishQuestion(null, true);
  };

  function finishQuestion(rawValue, wasSkipped) {
    const q = session.currentQuestion;
    const timeMs = Math.max(0, now() - session.questionStartedAt);
    const isCorrect = !wasSkipped && checkAnswer(rawValue, q.answer);

    session.attempted += 1;
    if (isCorrect) {
      session.correct += 1;
      session.streak += 1;
      session.bestStreak = Math.max(session.bestStreak, session.streak);
    } else {
      session.wrong += 1;
      session.streak = 0;
    }

    session.perQuestion.push({ operation: q.operation, correct: isCorrect, timeMs });

    const hasMoreByCount = session.attempted < session.effective.count;
    if (!hasMoreByCount) {
      session.finish('completed');
    }

    return { correct: isCorrect, correctAnswer: q.answer, timeMs, skipped: wasSkipped };
  }

  /** Pause the session clock (and question timer) without losing progress. */
  session.pause = function pause() {
    if (session.ended || session.paused) return;
    session.paused = true;
    session.pausedAt = now();
  };

  /** Resume after a pause, excluding the paused duration from all timing. */
  session.resume = function resume() {
    if (session.ended || !session.paused) return;
    const pausedDuration = now() - session.pausedAt;
    session.pausedTotalMs += pausedDuration;
    if (session.questionStartedAt != null) session.questionStartedAt += pausedDuration;
    session.paused = false;
    session.pausedAt = null;
  };

  /** End the session, whatever the reason, and stop all timers. */
  session.finish = function finish(reason) {
    if (session.ended) return;
    session.ended = true;
    session.endReason = reason;
    session.phase = 'ended';
    clearInterval(session._timerHandle);
    clearTimeout(session._memoryHandle);
  };

  /** Build the final summary object consumed by stats.js / xp.js / achievements.js. */
  session.getResult = function getResult() {
    const totalTimeMs = session.perQuestion.reduce((sum, q) => sum + (q.timeMs || 0), 0);
    const avgTimeMs = session.attempted > 0 ? totalTimeMs / session.attempted : null;
    const accuracy = session.attempted > 0 ? session.correct / session.attempted : 0;
    const operationLabel = session.settings.operation;

    return {
      id: session.id,
      dateISO: session.dateISO,
      mode: session.effective.mode,
      operation: operationLabel,
      digits: session.settings.digits === 'custom' ? session.settings.customDigits : session.settings.digits,
      attempted: session.attempted,
      correct: session.correct,
      wrong: session.wrong,
      accuracy,
      avgTimeMs,
      bestStreak: session.bestStreak,
      perQuestion: session.perQuestion,
      completedFull: session.endReason === 'completed' || session.endReason === 'timeUp',
      endReason: session.endReason,
    };
  };

  return session;
}
