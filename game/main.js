// main.js — Emberline GP: the game loop, race states and input.
// States: title -> countdown -> race -> finished (plus paused).
// The camera follows the player car; the HUD sits on top; the track, the
// cars and the smoke are drawn in world space. Screenshot states
// (?shot=start|race|finish|overtake) set the race up deterministically so
// a screenshot is a real render of the game in that moment.

import { buildTrack, drawTrack, drawMinimap, pointAtDistance, TRACK_HALF } from './track.js';
import { makeCar, stepCar, drawCar, addSkid, addSmoke, drawSkidsAndSmoke, MAX_SPEED } from './car.js';
import { RIVALS, makeDriver, driveAI, driveAuto } from './ai.js';
import { ensureAudio, updateEngine, playScrape, playBeep, playFanfare, toggleMute, isMuted } from './audio.js';
import { drawHUD, drawCountdown, drawTitle, drawPaused, drawResults, TOTAL_LAPS } from './hud.js';

const W = 1280;
const H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const AUTODRIVE = params.get('autodrive') === '1' || SHOT === 'race' || SHOT === 'overtake';
const SEED = Number(params.get('seed') || '7');

// Seeded RNG (mulberry32) so shot setups are reproducible.
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(SEED);

const track = buildTrack();
const PLAYER = { name: 'You', colour: '#3b82f6', accent: '#ffd94d', shape: 'dart' };

let difficulty = 'normal';
let state = 'title';
let buttons = [];
let countdownStep = -1;
let countdownT = 0;
let raceClockMs = 0;
let raceTime = 0;
let camera = { x: 0, y: 0, scale: 0.8 };
let shake = 0;
let scrapeCooldown = 0;
let fanfarePlayed = false;

const keys = {};

// Difficulty scales the rivals' pace: cruise is gentle, Emberline is quick.
const DIFFICULTY_PACE = { easy: 0.9, normal: 1.0, hard: 1.06 };

let cars = [];
let drivers = [];
let results = [];

function gridSlot(i) {
  // Starting grid: two rows, just behind the start/finish line.
  const back = [30, 95, 160, 225][i];
  const side = i % 2 === 0 ? -34 : 34;
  const at = pointAtDistance(track, track.length - back);
  const nx = -Math.sin(at.heading);
  const ny = Math.cos(at.heading);
  return {
    x: at.x + nx * side,
    y: at.y + ny * side,
    angle: at.heading,
    sample: at.index,
  };
}

function setupRace() {
  cars = [];
  drivers = [];
  const pace = DIFFICULTY_PACE[difficulty] || 1;
  const grid = [PLAYER, ...RIVALS];
  // Player starts at the back of the grid (4th); the rivals ahead.
  const order = [RIVALS[0], RIVALS[1], RIVALS[2], PLAYER];
  for (let i = 0; i < 4; i++) {
    const spec = order[i];
    const slot = gridSlot(i);
    const car = makeCar({
      name: spec.name,
      colour: spec.colour,
      accent: spec.accent,
      shape: spec.shape,
      isPlayer: spec === PLAYER,
      x: slot.x,
      y: slot.y,
      angle: slot.angle,
      sample: slot.sample,
    });
    car._prevSample = slot.sample;
    car._progress = -[30, 95, 160, 225][i] / (track.length / track.points.length);
    cars.push(car);
    if (spec !== PLAYER) {
      const rival = RIVALS.find((r) => r.name === spec.name);
      drivers.push(makeDriver({ ...rival, pace: rival.pace * pace }, i + 1));
    } else {
      drivers.push(null);
    }
  }
  raceClockMs = 0;
  raceTime = 0;
  results = [];
  fanfarePlayed = false;
  const p = cars.find((c) => c.isPlayer);
  camera.x = p.x;
  camera.y = p.y;
  updatePositions();
}

function player() {
  return cars.find((c) => c.isPlayer);
}

/** Rank the cars by total distance travelled; returns the player's place. */
function updatePositions() {
  const step = track.length / track.points.length;
  for (const car of cars) {
    car.totalDist = (car._progress || 0) * step;
    const lapFloat = Math.floor((car._progress || 0) / track.points.length) + 1;
    const newLap = Math.max(1, lapFloat);
    if (!car.finished && newLap > car.lap && state === 'race') {
      const now = raceClockMs;
      const lapMs = now - car.lapStart;
      car.lapTimes.push(lapMs);
      car.lastLapMs = lapMs;
      if (!car.bestLap || lapMs < car.bestLap) car.bestLap = lapMs;
      car.lapStart = now;
    }
    car.lap = Math.min(newLap, TOTAL_LAPS + 1);
    if (!car.finished && car.lap > TOTAL_LAPS && state === 'race') {
      car.finished = true;
      car.finishTime = raceClockMs;
      if (car.isPlayer) finishRace();
    }
  }
  const sorted = [...cars].sort((a, b) => b.totalDist - a.totalDist);
  return sorted.indexOf(player()) + 1;
}

function finishRace() {
  state = 'finished';
  const p = player();
  // Rivals still racing get a projected finish from their gap to the line.
  results = [...cars]
    .map((car) => {
      let totalMs;
      if (car.finished) totalMs = car.finishTime;
      else {
        const remaining = TOTAL_LAPS * track.length - car.totalDist;
        const speed = Math.max(120, car.speed);
        totalMs = raceClockMs + (remaining / speed) * 1000;
      }
      return {
        name: car.name,
        colour: car.colour,
        totalMs: Math.round(totalMs),
        bestMs: car.bestLap || car.lastLapMs || 0,
        isPlayer: car.isPlayer,
      };
    })
    .sort((a, b) => a.totalMs - b.totalMs);
  if (!fanfarePlayed) {
    playFanfare();
    fanfarePlayed = true;
  }
}

/** Place the cars mid-race for a screenshot, then settle the physics. */
function setupShotRace(progress01, cluster) {
  setupRace();
  state = 'race';
  const step = track.length / track.points.length;
  const base = Math.floor(track.points.length * progress01);
  cars.forEach((car, i) => {
    const off = cluster ? (i - 1.5) * 90 : (i - 1.5) * 260;
    const idx = (base + Math.floor(off / step) + track.points.length) % track.points.length;
    const p = track.points[idx];
    const lat = cluster ? (i === 3 ? -28 : (i - 1) * 26) : (i - 1.5) * 30;
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    car.x = p.x + nx * lat;
    car.y = p.y + ny * lat;
    car.angle = p.heading;
    car.sample = idx;
    car._prevSample = idx;
    // One full lap already banked, so the HUD reads LAP 2/3 mid-race.
    car._progress = idx + track.points.length;
    car.speed = 430 + rng() * 90;
    car.lap = 2;
    car.lapStart = 0;
    car.lastLapMs = 41230 + Math.floor(rng() * 3000);
    car.bestLap = car.lastLapMs;
  });
  raceClockMs = 83250;
  raceTime = 83.25;
  // Settle: run the physics a few seconds so smoke, skids and spacing read.
  for (let s = 0; s < 150; s++) {
    stepRace(1 / 60, true);
  }
  raceClockMs = 83250 + 150 * (1000 / 60);
  const p = player();
  camera.x = p.x;
  camera.y = p.y;
  updatePositions();
}

function setupShotFinish() {
  setupRace();
  state = 'finished';
  results = [
    { name: 'You', colour: '#3b82f6', totalMs: 127430, bestMs: 39880, isPlayer: true },
    { name: 'Vex', colour: '#e8b10c', totalMs: 128910, bestMs: 40210, isPlayer: false },
    { name: 'Mara', colour: '#2e9e5b', totalMs: 131240, bestMs: 41150, isPlayer: false },
    { name: 'Juno', colour: '#c94f7c', totalMs: 134020, bestMs: 42040, isPlayer: false },
  ];
  const p = player();
  const at = pointAtDistance(track, 120);
  p.x = at.x;
  p.y = at.y;
  p.angle = at.heading;
  camera.x = p.x;
  camera.y = p.y;
}

function startCountdown() {
  state = 'countdown';
  countdownStep = 3;
  countdownT = 0;
  playBeep(false);
}

function startRace() {
  setupRace();
  startCountdown();
}

function stepRace(dt, shotMode) {
  const dtMs = dt * 1000;
  raceClockMs += dtMs;
  raceTime += dt;
  const p = player();
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car.finished) continue;
    let drive;
    if (car.isPlayer) {
      if (AUTODRIVE || shotMode) {
        drive = driveAuto(car, track, raceTime);
      } else {
        drive = readKeys();
      }
    } else {
      car._playerDist = p.totalDist;
      drive = driveAI(car, drivers[i], track, raceTime, track.length);
    }
    const drifting = stepCar(car, drive, track, dt);
    addSkid(car, drifting);
    addSmoke(car, drifting);
    if (car.isPlayer && car.offTrack && scrapeCooldown <= 0) {
      playScrape();
      scrapeCooldown = 0.6;
    }
  }
  scrapeCooldown -= dt;
  updatePositions();
}

function readKeys() {
  const up = keys['ArrowUp'] || keys['KeyW'];
  const down = keys['ArrowDown'] || keys['KeyS'];
  const left = keys['ArrowLeft'] || keys['KeyA'];
  const right = keys['ArrowRight'] || keys['KeyD'];
  return {
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
  };
}

function updateCamera(dt) {
  const p = player();
  if (!p) return;
  const look = 0.22;
  const tx = p.x + Math.cos(p.angle) * p.speed * look;
  const ty = p.y + Math.sin(p.angle) * p.speed * look;
  const k = Math.min(1, 5 * dt);
  camera.x += (tx - camera.x) * k;
  camera.y += (ty - camera.y) * k;
  // Speed feel: zoom out slightly as speed rises.
  const targetScale = 0.82 - Math.min(0.14, (p.speed / MAX_SPEED) * 0.14);
  camera.scale += (targetScale - camera.scale) * Math.min(1, 2 * dt);
}

function render() {
  const p = player();
  // Camera shake when off track at speed.
  let sx = 0;
  let sy = 0;
  if (p && p.offTrack && p.speed > 200) {
    shake = Math.min(6, p.speed / 90);
    sx = (Math.random() - 0.5) * shake;
    sy = (Math.random() - 0.5) * shake;
  }
  ctx.fillStyle = '#3f7a34';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  const scale = camera.scale;
  ctx.translate(W / 2 + sx, H / 2 + sy);
  ctx.scale(scale, scale);
  ctx.translate(-camera.x, -camera.y);
  const view = {
    x: camera.x - W / 2 / scale - 40,
    y: camera.y - H / 2 / scale - 40,
    w: W / scale + 80,
    h: H / scale + 80,
  };
  drawTrack(ctx, track, view);
  drawSkidsAndSmoke(ctx, cars, 1 / 60);
  for (const car of cars) drawCar(ctx, car, raceTime);
  ctx.restore();

  // HUD + overlays (screen space).
  if (state === 'race' || state === 'countdown' || state === 'paused') {
    drawHUD(ctx, { player: p, position: updatePositions(), clockMs: raceClockMs }, W, H);
    drawMinimap(ctx, track, W - 232, H - 158, 216, 142, cars);
  }
  if (state === 'countdown') drawCountdown(ctx, countdownStep, W, H);
  if (state === 'title') buttons = drawTitle(ctx, W, H, difficulty, isMuted());
  if (state === 'paused') buttons = drawPaused(ctx, W, H);
  if (state === 'finished') buttons = drawResults(ctx, results, W, H);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state === 'countdown') {
    countdownT += dt;
    const step = 3 - Math.floor(countdownT / 0.8);
    if (step !== countdownStep) {
      countdownStep = step;
      if (step > 0) playBeep(false);
      else if (step === 0) playBeep(true);
    }
    if (countdownT >= 2.4) {
      state = 'race';
      countdownStep = -1;
      for (const car of cars) car.lapStart = 0;
    }
  } else if (state === 'race') {
    stepRace(dt, false);
  }
  if (state === 'race' || state === 'countdown' || state === 'finished') updateCamera(dt);
  const p = player();
  if (p) updateEngine(p.speed / MAX_SPEED, Math.abs(p.slide) > 60, p.offTrack, state === 'race');
  render();
  requestAnimationFrame(frame);
}

function clickButton(id) {
  if (id === 'start') startRace();
  else if (id === 'restart') startRace();
  else if (id === 'resume') state = 'race';
  else if (id.startsWith('diff:')) difficulty = id.slice(5);
}

window.addEventListener('keydown', (e) => {
  ensureAudio();
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyR' && (state === 'race' || state === 'finished' || state === 'paused')) startRace();
  if (e.code === 'KeyP') {
    if (state === 'race') state = 'paused';
    else if (state === 'paused') state = 'race';
  }
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'Enter' && state === 'title') startRace();
  if (e.code === 'Enter' && state === 'finished') startRace();
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

canvas.addEventListener('mousedown', (e) => {
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * W;
  const y = ((e.clientY - rect.top) / rect.height) * H;
  for (const b of buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      clickButton(b.id);
      return;
    }
  }
});

// Test hook: the play-test script reads race state through this.
window.__emberline = {
  get state() { return state; },
  get cars() { return cars; },
  get raceClockMs() { return raceClockMs; },
  get position() { return updatePositions(); },
  startRace,
  setupRace,
};

// Boot: title screen, or a deterministic shot state.
setupRace();
if (SHOT === 'start') {
  state = 'title';
  const p = player();
  const at = pointAtDistance(track, track.length - 400);
  camera.x = at.x;
  camera.y = at.y;
  camera.scale = 0.62;
} else if (SHOT === 'race') {
  setupShotRace(0.36, false);
  camera.scale = 0.78;
} else if (SHOT === 'overtake') {
  setupShotRace(0.62, true);
  camera.scale = 0.72;
} else if (SHOT === 'finish') {
  setupShotFinish();
  camera.scale = 0.62;
}
requestAnimationFrame(frame);
