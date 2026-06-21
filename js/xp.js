// xp.js — turns session results into XP, and XP totals into level progress.
// The curve is intentionally gentle and predictable: no randomness, no
// adaptive scaling. Levels simply get a little more expensive each time.

import { clamp, roundTo } from './utils.js';

const XP_PER_CORRECT = 8;
const MAX_ACCURACY_BONUS = 30;
const STREAK_XP = 2;
const MAX_STREAK_BONUS = 40;
const MAX_SPEED_BONUS = 20;
const COMPLETION_BONUS = 15;

/** XP required to advance from `level` to `level + 1`. Grows smoothly, never resets. */
export function xpRequiredForLevel(level) {
  return Math.round(100 * Math.pow(Math.max(1, level), 1.12));
}

/** Derive { level, xpIntoLevel, xpForNext, progress } from a lifetime XP total. */
export function getLevelInfo(totalXp) {
  let level = 1;
  let remaining = Math.max(0, totalXp);
  let xpForNext = xpRequiredForLevel(level);

  // Bounded loop: xpForNext grows each iteration, so this always terminates quickly
  // even for very large totals.
  while (remaining >= xpForNext && level < 9999) {
    remaining -= xpForNext;
    level += 1;
    xpForNext = xpRequiredForLevel(level);
  }

  return {
    level,
    xpIntoLevel: Math.round(remaining),
    xpForNext,
    progress: clamp(remaining / xpForNext, 0, 1),
  };
}

/**
 * Compute XP earned for a completed (or ended-early) practice session.
 * sessionResult: { correct, wrong, accuracy (0-1), bestStreak, avgTimeMs, completedFull }
 */
export function computeSessionXP(sessionResult) {
  const { correct = 0, accuracy = 0, bestStreak = 0, avgTimeMs = null, completedFull = false } = sessionResult;

  const correctXp = correct * XP_PER_CORRECT;
  const accuracyBonus = Math.round(accuracy * MAX_ACCURACY_BONUS);
  const streakBonus = clamp(bestStreak * STREAK_XP, 0, MAX_STREAK_BONUS);

  let speedBonus = 0;
  if (avgTimeMs != null && avgTimeMs > 0) {
    const avgSeconds = avgTimeMs / 1000;
    speedBonus = clamp(Math.round(MAX_SPEED_BONUS - avgSeconds), 0, MAX_SPEED_BONUS);
  }

  const completionBonus = completedFull ? COMPLETION_BONUS : 0;

  const total = correctXp + accuracyBonus + streakBonus + speedBonus + completionBonus;
  return {
    total: Math.max(0, Math.round(total)),
    breakdown: { correctXp, accuracyBonus, streakBonus, speedBonus, completionBonus },
  };
}

export function formatXpProgress(totalXp) {
  const info = getLevelInfo(totalXp);
  return `${info.xpIntoLevel} / ${info.xpForNext} XP`;
}
