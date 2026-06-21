// questionGenerator.js — turns a practice-setup configuration into individual
// arithmetic questions, following the generation rules from the spec exactly.
// No difficulty adaptation happens here or anywhere else: every value comes
// straight from the user's chosen settings.

import { randInt, randFloat, roundTo, pickRandom, uid, operationSymbol } from './utils.js';

const OPERATIONS = ['addition', 'subtraction', 'multiplication', 'division'];

/** Resolve the effective digit count from setup settings (handles the "custom" option). */
export function resolveDigitCount(settings) {
  if (settings.digits === 'custom') {
    return Math.min(9, Math.max(1, Number(settings.customDigits) || 1));
  }
  return Math.min(9, Math.max(1, Number(settings.digits) || 1));
}

/** Inclusive [low, high] range of integers that have exactly `d` digits. */
function digitRange(d, { allowZero = true } = {}) {
  if (d <= 1) return allowZero ? [0, 9] : [1, 9];
  return [10 ** (d - 1), 10 ** d - 1];
}

function randomFromDigitRange(d, opts) {
  const [low, high] = digitRange(d, opts);
  return randInt(low, high);
}

function maybeAddDecimal(n) {
  return roundTo(n + randFloat(0, 0.99, 2), 2);
}

function buildText(a, b, operation) {
  return `${formatOperand(a)} ${operationSymbol(operation)} ${formatOperand(b)}`;
}

function formatOperand(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/* ---------------------------------- Operation generators --------------------------------- */

function genAddition(digits, decimals) {
  let a = randomFromDigitRange(digits);
  let b = randomFromDigitRange(digits);
  if (decimals) { a = maybeAddDecimal(a); b = maybeAddDecimal(b); }
  const answer = roundTo(a + b, 2);
  return { a, b, answer };
}

function genSubtraction(digits, decimals, allowNegative) {
  let a = randomFromDigitRange(digits);
  let b = randomFromDigitRange(digits);
  if (decimals) { a = maybeAddDecimal(a); b = maybeAddDecimal(b); }

  if (!allowNegative && a < b) {
    [a, b] = [b, a];
  }
  const answer = roundTo(a - b, 2);
  return { a, b, answer };
}

function genMultiplication(digits, decimals) {
  let a = randomFromDigitRange(digits, { allowZero: false });
  let b = randomFromDigitRange(digits, { allowZero: false });
  // Keep complexity sane: at most one operand carries a decimal component.
  if (decimals && Math.random() < 0.7) {
    if (Math.random() < 0.5) a = maybeAddDecimal(a);
    else b = maybeAddDecimal(b);
  }
  const answer = roundTo(a * b, 2);
  return { a, b, answer };
}

function genDivision(digits, decimals) {
  const divisor = randomFromDigitRange(digits, { allowZero: false }) || 1;

  let answer;
  if (decimals) {
    const [, high] = digitRange(digits, { allowZero: false });
    answer = randFloat(1, Math.max(2, high), 2);
  } else {
    answer = randomFromDigitRange(digits, { allowZero: false });
  }

  const dividend = roundTo(divisor * answer, 2);
  return { a: dividend, b: divisor, answer: roundTo(answer, 2) };
}

const GENERATORS = {
  addition: (digits, decimals) => genAddition(digits, decimals),
  subtraction: (digits, decimals, negatives) => genSubtraction(digits, decimals, negatives),
  multiplication: (digits, decimals) => genMultiplication(digits, decimals),
  division: (digits, decimals) => genDivision(digits, decimals),
};

/**
 * Generate a single question from practice-setup settings.
 * settings: { operation, digits, customDigits, negatives, decimals }
 */
export function generateQuestion(settings) {
  const digits = resolveDigitCount(settings);
  const operation = settings.operation === 'mixed' ? pickRandom(OPERATIONS) : settings.operation;
  const generator = GENERATORS[operation] || GENERATORS.addition;

  const { a, b, answer } = generator(digits, settings.decimals, settings.negatives);

  return {
    id: uid('q'),
    operation,
    a,
    b,
    answer,
    isDecimal: !Number.isInteger(answer),
    text: buildText(a, b, operation),
  };
}

/**
 * Check a user's raw text input against the correct answer.
 * Accepts integer or decimal strings, tolerant of stray whitespace and a
 * small floating point epsilon for decimal questions.
 */
export function checkAnswer(rawInput, correctAnswer) {
  if (rawInput == null) return false;
  const cleaned = String(rawInput).trim().replace(',', '.');
  if (cleaned === '') return false;
  const value = Number(cleaned);
  if (Number.isNaN(value)) return false;
  return Math.abs(roundTo(value, 2) - roundTo(correctAnswer, 2)) < 0.005;
}
