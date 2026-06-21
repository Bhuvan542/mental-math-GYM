// achievements.js — static achievement definitions plus the logic that checks
// them against current stats. Achievements only ever observe state; they
// never modify practice settings or difficulty.

import { isoDate } from './utils.js';
import { getLevelInfo } from './xp.js';

export const ACHIEVEMENTS = [
  {
    id: 'first_session',
    title: 'First Session',
    description: 'Complete your first practice session.',
    icon: '🏁',
    check: ({ stats }) => stats.history.length >= 1,
  },
  {
    id: 'questions_100',
    title: '100 Questions Answered',
    description: 'Answer 100 questions in total.',
    icon: '💯',
    check: ({ stats }) => stats.totalQuestions >= 100,
  },
  {
    id: 'questions_500',
    title: '500 Questions Answered',
    description: 'Answer 500 questions in total.',
    icon: '🧮',
    check: ({ stats }) => stats.totalQuestions >= 500,
  },
  {
    id: 'questions_1000',
    title: '1000 Questions Answered',
    description: 'Answer 1,000 questions in total.',
    icon: '🏆',
    check: ({ stats }) => stats.totalQuestions >= 1000,
  },
  {
    id: 'perfect_accuracy',
    title: 'Perfect Accuracy',
    description: 'Finish a session of at least 10 questions with 100% accuracy.',
    icon: '🎯',
    check: ({ sessionResult }) =>
      !!sessionResult && sessionResult.attempted >= 10 && sessionResult.accuracy === 1,
  },
  {
    id: 'streak_100',
    title: '100 Correct In A Row',
    description: 'Reach a streak of 100 correct answers.',
    icon: '🔥',
    check: ({ stats }) => stats.bestStreak >= 100,
  },
  {
    id: 'speed_demon',
    title: 'Speed Demon',
    description: 'Maintain an average response time under 3 seconds over 50+ questions.',
    icon: '⚡',
    check: ({ stats }) =>
      stats.totalQuestions >= 50 && stats.totalTimeMs / stats.totalQuestions <= 3000,
  },
  {
    id: 'math_master',
    title: 'Math Master',
    description: 'Reach level 10.',
    icon: '🧠',
    check: ({ xp }) => getLevelInfo(xp.total).level >= 10,
  },
];

const ACHIEVEMENT_MAP = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

export function getAchievementDef(id) {
  return ACHIEVEMENT_MAP[id];
}

/**
 * Run every not-yet-unlocked achievement's check against current data.
 * `sessionResult` (optional) carries info specific to the session that just ended,
 * for achievements that care about a single session rather than lifetime totals.
 * Mutates data.achievements.unlocked in place and returns the list of newly unlocked defs.
 */
export function checkAchievements(data, sessionResult = null) {
  const ctx = { stats: data.stats, xp: data.xp, sessionResult };
  const newlyUnlocked = [];

  for (const achievement of ACHIEVEMENTS) {
    if (data.achievements.unlocked[achievement.id]) continue;
    if (achievement.check(ctx)) {
      data.achievements.unlocked[achievement.id] = isoDate();
      newlyUnlocked.push(achievement);
    }
  }

  return newlyUnlocked;
}
