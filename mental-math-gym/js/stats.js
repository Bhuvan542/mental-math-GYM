// stats.js — records session results into persistent stats, computes
// derived aggregates (accuracy, weakest/strongest operation, etc.), and
// draws the two canvas charts used on the Statistics screen.

import { isoDate, roundTo, formatDuration, formatPercent, operationLabel } from './utils.js';
import { KNOWN_OPERATIONS } from './storage.js';

const MIN_SAMPLES_FOR_INSIGHT = 5;

/* ------------------------------------ Recording ------------------------------------ */

/**
 * Fold a finished session into lifetime stats.
 * sessionResult: {
 *   id, dateISO, mode, operation, digits, attempted, correct, wrong,
 *   accuracy, avgTimeMs, bestStreak, xpEarned,
 *   perQuestion: [{ operation, correct, timeMs }, ...]
 * }
 */
export function recordSession(data, sessionResult) {
  const s = data.stats;

  s.totalQuestions += sessionResult.attempted;
  s.correct += sessionResult.correct;
  s.wrong += sessionResult.wrong;
  s.bestStreak = Math.max(s.bestStreak, sessionResult.bestStreak);

  let sessionTimeMs = 0;
  for (const q of sessionResult.perQuestion) {
    const bucket = s.perOperation[q.operation] || (s.perOperation[q.operation] = { questions: 0, correct: 0, totalTimeMs: 0, bestTimeMs: null });
    bucket.questions += 1;
    if (q.correct) bucket.correct += 1;
    if (typeof q.timeMs === 'number') {
      bucket.totalTimeMs += q.timeMs;
      sessionTimeMs += q.timeMs;
      if (q.correct && (bucket.bestTimeMs == null || q.timeMs < bucket.bestTimeMs)) {
        bucket.bestTimeMs = q.timeMs;
      }
    }
  }
  s.totalTimeMs += sessionTimeMs;

  s.history.unshift({
    id: sessionResult.id,
    date: sessionResult.dateISO,
    mode: sessionResult.mode,
    operation: sessionResult.operation,
    digits: sessionResult.digits,
    attempted: sessionResult.attempted,
    correct: sessionResult.correct,
    wrong: sessionResult.wrong,
    accuracy: sessionResult.accuracy,
    avgTimeMs: sessionResult.avgTimeMs,
    bestStreak: sessionResult.bestStreak,
    xpEarned: sessionResult.xpEarned,
  });

  const today = isoDate();
  const lastDaily = s.dailyAggregates[s.dailyAggregates.length - 1];
  if (lastDaily && lastDaily.date === today) {
    lastDaily.questions += sessionResult.attempted;
    lastDaily.correct += sessionResult.correct;
    lastDaily.xp += sessionResult.xpEarned;
  } else {
    s.dailyAggregates.push({
      date: today,
      questions: sessionResult.attempted,
      correct: sessionResult.correct,
      xp: sessionResult.xpEarned,
    });
  }
}

/* ------------------------------------ Aggregates ------------------------------------ */

export function computeOverallStats(stats) {
  const accuracy = stats.totalQuestions > 0 ? stats.correct / stats.totalQuestions : null;
  const avgTimeMs = stats.totalQuestions > 0 ? stats.totalTimeMs / stats.totalQuestions : null;
  return { accuracy, avgTimeMs };
}

function operationAccuracy(bucket) {
  return bucket.questions > 0 ? bucket.correct / bucket.questions : null;
}
function operationAvgTime(bucket) {
  return bucket.questions > 0 ? bucket.totalTimeMs / bucket.questions : null;
}

/** Returns { weakest, strongest } operation ids by accuracy, or nulls if not enough data. */
export function findWeakestStrongestOperation(stats) {
  let weakest = null;
  let strongest = null;
  let minAcc = Infinity;
  let maxAcc = -Infinity;

  for (const op of KNOWN_OPERATIONS) {
    const bucket = stats.perOperation[op];
    if (!bucket || bucket.questions < MIN_SAMPLES_FOR_INSIGHT) continue;
    const acc = operationAccuracy(bucket);
    if (acc < minAcc) { minAcc = acc; weakest = op; }
    if (acc > maxAcc) { maxAcc = acc; strongest = op; }
  }

  return { weakest, strongest };
}

/** Returns the operation id with the highest average response time, or null if not enough data. */
export function findSlowestOperation(stats) {
  let slowest = null;
  let maxTime = -Infinity;
  for (const op of KNOWN_OPERATIONS) {
    const bucket = stats.perOperation[op];
    if (!bucket || bucket.questions < MIN_SAMPLES_FOR_INSIGHT) continue;
    const t = operationAvgTime(bucket);
    if (t > maxTime) { maxTime = t; slowest = op; }
  }
  return slowest;
}

/**
 * Build a list of plain-language insight rows for the Statistics screen and
 * the Home screen teaser. Purely observational — never alters settings.
 */
export function computeWeaknessInsights(stats) {
  const insights = [];
  if (stats.totalQuestions < MIN_SAMPLES_FOR_INSIGHT) {
    return insights;
  }

  const { weakest, strongest } = findWeakestStrongestOperation(stats);
  const slowest = findSlowestOperation(stats);

  if (weakest) {
    const bucket = stats.perOperation[weakest];
    insights.push({
      icon: '🎯',
      text: `${operationLabel(weakest)} has your lowest accuracy at ${formatPercent(operationAccuracy(bucket))}. A few extra sets here would help most.`,
    });
  }
  if (slowest) {
    const bucket = stats.perOperation[slowest];
    insights.push({
      icon: '⏱',
      text: `Your response times are slowest in ${operationLabel(slowest).toLowerCase()}, averaging ${formatDuration(operationAvgTime(bucket))} per question.`,
    });
  }
  if (strongest && strongest !== weakest) {
    const bucket = stats.perOperation[strongest];
    insights.push({
      icon: '✓',
      text: `${operationLabel(strongest)} is your strongest operation, with ${formatPercent(operationAccuracy(bucket))} accuracy.`,
    });
  }
  if (insights.length === 0) {
    insights.push({ icon: '◆', text: 'Keep practicing across operations to unlock personalized insights.' });
  }
  return insights;
}

/** One-line teaser for the Home screen insight card. */
export function computeHomeInsight(stats) {
  const all = computeWeaknessInsights(stats);
  return all.length ? all[0] : null;
}

/* ------------------------------------ Charts (Canvas) ------------------------------------ */

function setupCanvas(canvas, logicalHeight = 220) {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || canvas.parentElement.clientWidth || 600;
  canvas.width = width * dpr;
  canvas.height = logicalHeight * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${logicalHeight}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); // reset before scaling, so repeated calls don't compound
  ctx.scale(dpr, dpr);
  return { ctx, width, height: logicalHeight };
}

function readCssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Line + bar combo chart: accuracy % (line) and question volume (bars) across recent sessions. */
export function drawProgressChart(canvas, history) {
  const { ctx, width, height } = setupCanvas(canvas);
  ctx.clearRect(0, 0, width, height);

  const accent = readCssVar('--accent') || '#4F46E5';
  const border = readCssVar('--border') || '#e3e5f0';
  const textColor = readCssVar('--text-tertiary') || '#9296ac';
  const surface2 = readCssVar('--surface-2') || '#f0f1f8';

  const padding = { top: 16, right: 12, bottom: 24, left: 12 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const points = history.slice(0, 24).reverse(); // oldest -> newest, most recent 24 sessions
  if (points.length === 0) {
    ctx.fillStyle = textColor;
    ctx.font = '13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No sessions yet — your first practice will appear here.', width / 2, height / 2);
    return;
  }

  // Gridlines
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padding.top + (plotH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
  }

  const maxQuestions = Math.max(...points.map((p) => p.attempted), 1);
  const barWidth = Math.max(4, (plotW / points.length) * 0.5);

  // Volume bars
  points.forEach((p, i) => {
    const x = padding.left + (plotW / points.length) * (i + 0.5);
    const barH = (p.attempted / maxQuestions) * plotH * 0.9;
    ctx.fillStyle = surface2;
    ctx.fillRect(x - barWidth / 2, padding.top + plotH - barH, barWidth, barH);
  });

  // Accuracy line
  ctx.beginPath();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  points.forEach((p, i) => {
    const x = padding.left + (plotW / points.length) * (i + 0.5);
    const y = padding.top + plotH - (p.accuracy ?? 0) * plotH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Accuracy points
  points.forEach((p, i) => {
    const x = padding.left + (plotW / points.length) * (i + 0.5);
    const y = padding.top + plotH - (p.accuracy ?? 0) * plotH;
    ctx.beginPath();
    ctx.fillStyle = accent;
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // Axis labels (first/last date)
  ctx.fillStyle = textColor;
  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(points[0].date.slice(5), padding.left, height - 6);
  ctx.textAlign = 'right';
  ctx.fillText(points[points.length - 1].date.slice(5), width - padding.right, height - 6);
}

/** Grouped bar chart: questions practiced and accuracy per operation. */
export function drawOperationChart(canvas, perOperation) {
  const { ctx, width, height } = setupCanvas(canvas);
  ctx.clearRect(0, 0, width, height);

  const accent = readCssVar('--accent') || '#4F46E5';
  const accent2 = readCssVar('--accent-2') || '#3B82F6';
  const textColor = readCssVar('--text-secondary') || '#5c5f77';
  const tertiary = readCssVar('--text-tertiary') || '#9296ac';

  const padding = { top: 16, right: 12, bottom: 28, left: 12 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const ops = KNOWN_OPERATIONS;
  const maxQuestions = Math.max(...ops.map((op) => perOperation[op]?.questions || 0), 1);
  const groupW = plotW / ops.length;
  const barW = Math.min(36, groupW * 0.28);

  ops.forEach((op, i) => {
    const bucket = perOperation[op] || { questions: 0, correct: 0 };
    const accuracy = bucket.questions > 0 ? bucket.correct / bucket.questions : 0;
    const groupCenter = padding.left + groupW * (i + 0.5);

    const volH = (bucket.questions / maxQuestions) * plotH;
    const accH = accuracy * plotH;

    ctx.fillStyle = accent2;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(groupCenter - barW - 3, padding.top + plotH - volH, barW, volH);

    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.fillRect(groupCenter + 3, padding.top + plotH - accH, barW, accH);

    ctx.fillStyle = textColor;
    ctx.font = '12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(operationLabel(op), groupCenter, height - 8);
  });

  // Legend
  ctx.font = '11px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = accent2;
  ctx.fillRect(padding.left, 2, 9, 9);
  ctx.fillStyle = tertiary;
  ctx.fillText('Volume', padding.left + 13, 11);
  ctx.fillStyle = accent;
  ctx.fillRect(padding.left + 70, 2, 9, 9);
  ctx.fillStyle = tertiary;
  ctx.fillText('Accuracy', padding.left + 83, 11);
}

export { operationAccuracy, operationAvgTime, MIN_SAMPLES_FOR_INSIGHT };
