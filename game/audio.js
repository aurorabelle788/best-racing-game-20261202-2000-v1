// audio.js — the engine sound: one WebAudio oscillator rig, no audio files.
// The engine is a sawtooth whose pitch follows speed plus a low rumble
// oscillator; a short filtered noise burst plays when the car scrapes the
// edge or drifts. Everything is created lazily on the first user gesture,
// so the game never tries to play sound before the browser allows it.

let ctx = null;
let engineOsc = null;
let engineOsc2 = null;
let engineGain = null;
let rumbleOsc = null;
let rumbleGain = null;
let muted = false;
let started = false;

/** Create the audio graph on the first gesture (key or click). Safe to call often. */
export function ensureAudio() {
  if (started) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 28;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    rumbleOsc = ctx.createOscillator();
    rumbleOsc.type = 'sine';
    rumbleOsc.frequency.value = 42;
    rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumbleOsc.connect(rumbleGain);
    rumbleGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    rumbleOsc.start();
    started = true;
  } catch (e) {
    // No audio on this browser: the game plays on silently.
    started = false;
  }
}

/** Update the engine note from the player car's speed and state. */
export function updateEngine(speed01, drifting, offTrack, racing) {
  if (!started || !ctx) return;
  const t = ctx.currentTime;
  const vol = muted || !racing ? 0 : 0.05 + speed01 * 0.05;
  engineGain.gain.setTargetAtTime(vol, t, 0.08);
  const freq = 52 + speed01 * 165 + (drifting ? 18 : 0);
  engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
  engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 4, t, 0.06);
  rumbleGain.gain.setTargetAtTime(muted || !racing ? 0 : (offTrack ? 0.09 : 0.015), t, 0.05);
  rumbleOsc.frequency.setTargetAtTime(offTrack ? 58 : 42, t, 0.05);
}

/** A short scrape burst (edge hit or hard drift). */
export function playScrape() {
  if (!started || !ctx || muted) return;
  try {
    const dur = 0.18;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    const gain = ctx.createGain();
    gain.gain.value = 0.12;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  } catch (e) {
    // Silence is fine.
  }
}

/** A two-note beep for the countdown lights and the GO. */
export function playBeep(high) {
  if (!started || !ctx || muted) return;
  try {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = high ? 880 : 440;
    const gain = ctx.createGain();
    gain.gain.value = 0.15;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch (e) {
    // Silence is fine.
  }
}

/** A short fanfare arpeggio for the finish. */
export function playFanfare() {
  if (!started || !ctx || muted) return;
  try {
    [523, 659, 784, 1047].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  } catch (e) {
    // Silence is fine.
  }
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}
