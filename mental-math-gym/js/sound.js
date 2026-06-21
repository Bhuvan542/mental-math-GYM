// sound.js — tiny WebAudio-based sound effects. No external audio files,
// so the app stays a pure static bundle. All sounds respect the user's
// sound-effects setting, checked by the caller before invoking these.

let ctx = null;

function getContext() {
  if (!ctx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    ctx = new AudioContextClass();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ freq, duration, type = 'sine', gain = 0.08, delay = 0 }) {
  const audioCtx = getContext();
  if (!audioCtx) return;

  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;

  const startTime = audioCtx.currentTime + delay;
  gainNode.gain.setValueAtTime(0, startTime);
  gainNode.gain.linearRampToValueAtTime(gain, startTime + 0.01);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

export function playCorrect() {
  tone({ freq: 660, duration: 0.1, type: 'sine', gain: 0.07 });
  tone({ freq: 880, duration: 0.14, type: 'sine', gain: 0.07, delay: 0.07 });
}

export function playIncorrect() {
  tone({ freq: 200, duration: 0.18, type: 'sawtooth', gain: 0.05 });
}

export function playAchievement() {
  tone({ freq: 523.25, duration: 0.12, type: 'triangle', gain: 0.07 });
  tone({ freq: 659.25, duration: 0.12, type: 'triangle', gain: 0.07, delay: 0.1 });
  tone({ freq: 783.99, duration: 0.22, type: 'triangle', gain: 0.08, delay: 0.2 });
}

export function playClick() {
  tone({ freq: 440, duration: 0.05, type: 'sine', gain: 0.04 });
}
