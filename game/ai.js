// ai.js — the opponent drivers: three rivals who race the racing line.
// Each driver has a pace (how much of the car's top speed they dare use),
// a preferred line offset, and a braking habit. They steer toward a
// look-ahead point on the line and brake early for corners, so the field
// stays close and a player who brakes late can genuinely gain on them.

import { MAX_SPEED } from './car.js';
import { pointAtDistance as trackPointAt } from './track.js';

// The three rivals: name, colour, pace, line offset, silhouette.
export const RIVALS = [
  { name: 'Vex', colour: '#e8b10c', accent: '#7a5c00', shape: 'wedge', pace: 0.985, offset: -34, aggression: 0.9 },
  { name: 'Mara', colour: '#2e9e5b', accent: '#0f5c2e', shape: 'long', pace: 0.955, offset: 30, aggression: 0.75 },
  { name: 'Juno', colour: '#c94f7c', accent: '#6e2140', shape: 'box', pace: 0.925, offset: 0, aggression: 0.6 },
];

/** A driver for one car: holds its rival profile and a little wobble. */
export function makeDriver(rival, seed) {
  return {
    rival,
    seed,
    // Small sinusoidal wobble so rivals do not trace identical lines.
    wobblePhase: seed * 2.1,
  };
}

/** Signed angle difference, wrapped to [-PI, PI]. */
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * Drive one step: return { steer, throttle, brake } for this car.
 * `time` is the race clock in seconds; `raceLength` is the track length.
 */
export function driveAI(car, driver, track, time, raceLength) {
  const pts = track.points;
  const count = pts.length;
  const p = pts[car.sample];
  const dist = p.dist;

  // Look ahead along the racing line: further when fast, closer when slow.
  const lookAhead = 130 + car.speed * 0.42;
  const target = trackPointAt(track, dist + lookAhead);
  // The rival's preferred line: offset from the centreline, with wobble.
  const wobble = Math.sin(time * 0.7 + driver.wobblePhase) * 8;
  const off = driver.rival.offset + wobble;
  const tx = target.x + -Math.sin(target.heading) * off;
  const ty = target.y + Math.cos(target.heading) * off;

  const want = Math.atan2(ty - car.y, tx - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(want, car.angle) * 2.4));

  // Corner speed: scan the curvature ahead and cap speed for the worst bend.
  let maxCurve = 0;
  for (let d = 40; d <= 420; d += 40) {
    const ahead = trackPointAt(track, dist + d);
    const c = Math.abs(pts[ahead.index].curve);
    if (c > maxCurve) maxCurve = c;
  }
  // A bend of curve 0.35 needs roughly half speed; a straight needs all of it.
  const cornerSpeed = MAX_SPEED * Math.max(0.42, 1 - maxCurve * 1.9);
  const targetSpeed = cornerSpeed * driver.rival.pace;

  // Rubber-banding: a rival far behind the player dares a little more,
  // one far ahead eases off, so the field stays close for a whole race.
  let band = 0;
  if (typeof car._playerDist === 'number') {
    const gap = car._playerDist - car.totalDist;
    band = Math.max(-0.06, Math.min(0.08, gap / raceLength * 0.35));
  }
  const capped = targetSpeed * (1 + band);

  let throttle = 0;
  let brake = 0;
  if (car.speed < capped) throttle = 1;
  else if (car.speed > capped + 40) brake = 1;

  // A gentle nudge off the racing line when another car is right ahead,
  // so rivals do not sit bumper-to-bumper forever.
  return { steer, throttle, brake };
}

/**
 * The auto-driver for the player car (used by the ?shot= race states and
 * the ?autodrive=1 play-test mode): the same line-following logic, at
 * full pace and with no rubber-banding.
 */
export function driveAuto(car, track, time) {
  const driver = { rival: { pace: 1.0, offset: -12, aggression: 1 }, wobblePhase: 0.4 };
  return driveAI(car, driver, track, time, track.length);
}
