// car.js — one race car: arcade physics with drift, and how it is drawn.
// Every car (player or AI) is the same physics object; the driver (human
// keys or the AI in ai.js) only supplies steer/throttle/brake each step.

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

// Top speed in world pixels per second; shown speed is speed * KMH_SCALE.
export const KMH_SCALE = 0.36;
export const MAX_SPEED = 640;

export function makeCar(opts) {
  return {
    name: opts.name,
    colour: opts.colour,
    accent: opts.accent,
    shape: opts.shape, // 'dart' | 'wedge' | 'box' | 'long' — silhouettes differ
    isPlayer: !!opts.isPlayer,
    x: opts.x,
    y: opts.y,
    angle: opts.angle,
    speed: 0,
    // Lateral slide velocity (drift): how far the car is sliding sideways.
    slide: 0,
    // Distance travelled along the track, in laps: lap * length + progress.
    totalDist: 0,
    lap: 1,
    sample: opts.sample || 0,
    offTrack: false,
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    bestLap: 0,
    lastLapMs: 0,
    // Skid marks the car leaves: short fading segments.
    skids: [],
    // Smoke puffs from drifting tyres.
    smoke: [],
  };
}

/**
 * One physics step. `drive` is { steer: -1..1, throttle: 0..1, brake: 0..1 }.
 * Returns true when the car is drifting hard enough to show smoke.
 */
export function stepCar(car, drive, track, dt) {
  const onGrass = car.offTrack;
  const grip = onGrass ? 0.45 : 1;
  const topSpeed = onGrass ? MAX_SPEED * 0.45 : MAX_SPEED;

  // Longitudinal: throttle pulls toward top speed, brake sheds it fast.
  if (drive.throttle > 0) {
    car.speed += 340 * drive.throttle * dt * (1 - car.speed / (topSpeed + 60));
  }
  if (drive.brake > 0) {
    car.speed -= 620 * drive.brake * dt;
  }
  // Drag and rolling resistance.
  car.speed -= car.speed * 0.12 * dt;
  if (car.speed < 0) car.speed = 0;
  if (car.speed > topSpeed) car.speed = Math.max(topSpeed, car.speed - 500 * dt);

  // Steering: sharper at low speed, and grip decides how much of the turn
  // becomes rotation vs sideways slide (drift).
  const steerAuthority = 2.35 * (1 - Math.min(1, car.speed / MAX_SPEED) * 0.55);
  const turn = drive.steer * steerAuthority * grip * dt * Math.min(1, 0.25 + car.speed / 220);
  const driftAmount = Math.abs(drive.steer) * Math.min(1, car.speed / 380);
  const drifting = driftAmount > 0.62 && car.speed > 260;
  car.angle += turn * (drifting ? 0.62 : 1);
  // Slide builds when drifting and bleeds away when the wheel straightens.
  const targetSlide = drifting ? drive.steer * 150 : 0;
  car.slide += (targetSlide - car.slide) * Math.min(1, (drifting ? 5 : 8) * dt);

  // Move: forward along the heading plus the sideways slide.
  const vx = Math.cos(car.angle) * car.speed - Math.sin(car.angle) * car.slide;
  const vy = Math.sin(car.angle) * car.speed + Math.cos(car.angle) * car.slide;
  car.x += vx * dt;
  car.y += vy * dt;

  // Track limits: find the nearest centreline point, measure the offset.
  const idx = nearestIndex(track, car.x, car.y, car.sample);
  car.sample = idx;
  const p = track.points[idx];
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  const lat = (car.x - p.x) * nx + (car.y - p.y) * ny;
  const half = 75; // TRACK_HALF, kept local so this file stands alone.
  car.offTrack = Math.abs(lat) > half;
  if (Math.abs(lat) > half + 34) {
    // Hard edge: push the car back onto the runoff and scrub speed while
    // it is pressed against the edge — but never pin it there: the car
    // keeps enough speed to steer back onto the road and recover.
    const excess = Math.abs(lat) - (half + 34);
    const sign = lat > 0 ? 1 : -1;
    car.x -= nx * excess * sign;
    car.y -= ny * excess * sign;
    if (car.speed > 150) car.speed = Math.max(150, car.speed - 500 * dt);
    car.slide *= 0.85;
  }

  // Lap / progress bookkeeping from the sample index.
  const prev = car._prevSample ?? idx;
  let delta = idx - prev;
  if (delta < -track.points.length / 2) delta += track.points.length;
  if (delta > track.points.length / 2) delta -= track.points.length;
  car._prevSample = idx;
  car._progress = (car._progress ?? 0) + delta;
  return drifting;
}

/** Small local nearest-sample search (same idea as track.js, kept tiny). */
function nearestIndex(track, x, y, hint) {
  const pts = track.points;
  const count = pts.length;
  let best = hint;
  let bestD = Infinity;
  for (let k = -40; k <= 40; k++) {
    const i = (((hint + k) % count) + count) % count;
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD > 75 * 75 * 4) {
    for (let i = 0; i < count; i += 3) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return best;
}

/** Car speed shown on the HUD, in km/h. */
export function kmh(car) {
  return Math.round(car.speed * KMH_SCALE);
}

/** Draw one car: body shape by silhouette, nose stripe, wing, number. */
export function drawCar(ctx, car, time) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();
  // Body, by silhouette.
  ctx.fillStyle = car.colour;
  ctx.beginPath();
  if (car.shape === 'dart') {
    // Long nose, swept tail.
    ctx.moveTo(CAR_LENGTH / 2, 0);
    ctx.lineTo(CAR_LENGTH / 2 - 14, -CAR_WIDTH / 2 + 2);
    ctx.lineTo(-CAR_LENGTH / 2 + 6, -CAR_WIDTH / 2 + 3);
    ctx.lineTo(-CAR_LENGTH / 2, 0);
    ctx.lineTo(-CAR_LENGTH / 2 + 6, CAR_WIDTH / 2 - 3);
    ctx.lineTo(CAR_LENGTH / 2 - 14, CAR_WIDTH / 2 - 2);
  } else if (car.shape === 'wedge') {
    ctx.moveTo(CAR_LENGTH / 2 - 4, -CAR_WIDTH / 2 + 4);
    ctx.lineTo(CAR_LENGTH / 2, 0);
    ctx.lineTo(CAR_LENGTH / 2 - 4, CAR_WIDTH / 2 - 4);
    ctx.lineTo(-CAR_LENGTH / 2 + 8, CAR_WIDTH / 2);
    ctx.lineTo(-CAR_LENGTH / 2, 0);
    ctx.lineTo(-CAR_LENGTH / 2 + 8, -CAR_WIDTH / 2);
  } else if (car.shape === 'long') {
    ctx.roundRect(-CAR_LENGTH / 2 - 4, -CAR_WIDTH / 2 + 3, CAR_LENGTH + 4, CAR_WIDTH - 6, 8);
  } else {
    // 'box': blunt touring-car nose.
    ctx.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 5);
  }
  ctx.closePath();
  ctx.fill();
  // Cockpit canopy.
  ctx.fillStyle = '#10151d';
  ctx.beginPath();
  ctx.ellipse(2, 0, 11, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Nose stripe in the accent colour.
  ctx.fillStyle = car.accent;
  ctx.fillRect(CAR_LENGTH / 2 - 12, -3, 10, 6);
  // Rear wing.
  ctx.fillStyle = '#14181f';
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 2, 5, CAR_WIDTH + 4);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 2, 5, 3);
  ctx.fillRect(-CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 1, 5, 3);
  // Headlights: two pale dots at the nose.
  ctx.fillStyle = '#fff8c8';
  ctx.beginPath();
  ctx.arc(CAR_LENGTH / 2 - 2, -6, 2, 0, Math.PI * 2);
  ctx.arc(CAR_LENGTH / 2 - 2, 6, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Player marker: a small white ring + name tag above the car.
  if (car.isPlayer) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(car.x, car.y, CAR_LENGTH / 2 + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Record a skid segment from the rear wheels while drifting. */
export function addSkid(car, drifting) {
  if (!drifting) return;
  const bx = car.x - Math.cos(car.angle) * (CAR_LENGTH / 2 - 4);
  const by = car.y - Math.sin(car.angle) * (CAR_LENGTH / 2 - 4);
  const px = -Math.sin(car.angle);
  const py = Math.cos(car.angle);
  for (const side of [-1, 1]) {
    car.skids.push({
      x: bx + px * 8 * side,
      y: by + py * 8 * side,
      a: 0.55,
    });
  }
  if (car.skids.length > 260) car.skids.splice(0, car.skids.length - 260);
}

/** Spawn a smoke puff at the rear wheels while drifting. */
export function addSmoke(car, drifting) {
  if (!drifting || Math.random() > 0.6) return;
  const bx = car.x - Math.cos(car.angle) * (CAR_LENGTH / 2);
  const by = car.y - Math.sin(car.angle) * (CAR_LENGTH / 2);
  car.smoke.push({
    x: bx + (Math.random() - 0.5) * 14,
    y: by + (Math.random() - 0.5) * 14,
    r: 5 + Math.random() * 5,
    a: 0.5,
  });
  if (car.smoke.length > 90) car.smoke.shift();
}

/** Draw skid marks and smoke for all cars, oldest first. */
export function drawSkidsAndSmoke(ctx, cars, dt) {
  for (const car of cars) {
    for (const s of car.skids) {
      ctx.fillStyle = `rgba(20,20,22,${s.a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      s.a -= dt * 0.08;
    }
    car.skids = car.skids.filter((s) => s.a > 0.02);
    for (const p of car.smoke) {
      ctx.fillStyle = `rgba(230,230,230,${p.a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      p.r += dt * 14;
      p.a -= dt * 0.55;
    }
    car.smoke = car.smoke.filter((p) => p.a > 0.02);
  }
}
