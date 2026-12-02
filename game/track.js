// track.js — the Emberline Ring circuit: definition, sampling and rendering.
// The track is a closed Catmull-Rom spline through hand-placed control
// points. It is sampled once into a dense centreline so the cars, the AI
// and the renderer all share one source of truth for distance along the
// track, curvature and the nearest point to any car.

export const TRACK_WIDTH = 150;
export const TRACK_HALF = TRACK_WIDTH / 2;

// Control points of the circuit, in world pixels. The shape is the point:
// a long bottom straight, a tight hairpin at the right end, a fast
// left-right S through the top, and a sweeping left-hander back down.
// The first point is mid-straight, so the start/finish line — and the
// starting grid just behind it — sit on the straight, not in a corner.
const CONTROL_POINTS = [
  { x: 900, y: 1370 },
  { x: 1480, y: 1355 },
  { x: 1980, y: 1335 },
  { x: 2260, y: 1020 },
  { x: 2220, y: 740 },
  { x: 1930, y: 620 },
  { x: 1660, y: 800 },
  { x: 1380, y: 580 },
  { x: 1020, y: 440 },
  { x: 620, y: 490 },
  { x: 360, y: 720 },
  { x: 250, y: 1020 },
  { x: 320, y: 1330 },
];

/** One sampled centreline point: position, heading and distance from start. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Build the dense centreline: points, cumulative distance, total length. */
export function buildTrack() {
  const n = CONTROL_POINTS.length;
  const samples = [];
  const STEPS_PER_SEGMENT = 80;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < STEPS_PER_SEGMENT; s++) {
      samples.push(catmullRom(p0, p1, p2, p3, s / STEPS_PER_SEGMENT));
    }
  }
  // Cumulative distance and heading per sample.
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.heading = Math.atan2(b.y - a.y, b.x - a.x);
    a.dist = total;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  // Curvature per sample (how sharply the road turns here), smoothed.
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 6 + samples.length) % samples.length];
    const next = samples[(i + 6) % samples.length];
    let dh = next.heading - prev.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    samples[i].curve = dh;
  }
  return { points: samples, length: total };
}

/** Nearest centreline sample to (x, y); searches from a hint index first. */
export function nearestSample(track, x, y, hint = 0) {
  const pts = track.points;
  const count = pts.length;
  // Coarse sweep near the hint, then a full sweep only if far away.
  let best = hint;
  let bestD = Infinity;
  for (let k = -60; k <= 60; k++) {
    const i = (((hint + k) % count) + count) % count;
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD > TRACK_HALF * TRACK_HALF * 4) {
    for (let i = 0; i < count; i += 2) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return best;
}

/** Signed lateral offset of (x, y) from the centreline at sample i. */
export function lateralOffset(track, i, x, y) {
  const p = track.points[i];
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  return (x - p.x) * nx + (y - p.y) * ny;
}

/** Point on the centreline at a given distance along the track. */
export function pointAtDistance(track, dist) {
  const pts = track.points;
  const d = ((dist % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].dist <= d) lo = mid; else hi = mid - 1;
  }
  const a = pts[lo];
  const b = pts[(lo + 1) % pts.length];
  const span = (b.dist - a.dist + track.length) % track.length || 1;
  const t = Math.min(1, Math.max(0, (d - a.dist) / span));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    heading: a.heading,
    index: lo,
  };
}

/** Draw the whole circuit: grass, runoff, asphalt, kerbs, edges, start line. */
export function drawTrack(ctx, track, view) {
  const pts = track.points;
  const count = pts.length;

  // Grass base: the whole visible world is grass, with mown stripes.
  ctx.fillStyle = '#3f7a34';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  ctx.fillStyle = '#3a7030';
  const stripe = 180;
  const off = (Math.floor(view.x / stripe) * stripe);
  for (let x = off; x < view.x + view.w + stripe; x += stripe) {
    if (((x / stripe) | 0) % 2 === 0) ctx.fillRect(x, view.y, stripe, view.h);
  }
  // A few grass speckles for texture (deterministic, from a fixed grid).
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let gx = Math.floor(view.x / 90) * 90; gx < view.x + view.w; gx += 90) {
    for (let gy = Math.floor(view.y / 90) * 90; gy < view.y + view.h; gy += 90) {
      const h = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
      if (h % 3 === 0) ctx.fillRect(gx + (h % 50), gy + ((h >> 4) % 50), 5, 3);
    }
  }

  // Runoff: a pale gravel band just outside the asphalt.
  drawBand(ctx, pts, TRACK_HALF + 26, '#b9a06a');
  // Asphalt.
  drawBand(ctx, pts, TRACK_HALF, '#3c3f46');
  // Asphalt centre wear: a slightly lighter inner band.
  drawBand(ctx, pts, TRACK_HALF - 18, '#43464e');

  // Kerbs on the tight corners: red/white blocks where curvature is high.
  for (let i = 0; i < count; i += 2) {
    const p = pts[i];
    if (Math.abs(p.curve) < 0.055) continue;
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    const side = p.curve > 0 ? 1 : -1;
    const bx = p.x + nx * TRACK_HALF * side;
    const by = p.y + ny * TRACK_HALF * side;
    ctx.fillStyle = (Math.floor(i / 4) % 2 === 0) ? '#d23c2e' : '#f2ede2';
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(p.heading);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }

  // White edge lines.
  ctx.strokeStyle = '#e8e6df';
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= count; i++) {
      const p = pts[i % count];
      const nx = -Math.sin(p.heading);
      const ny = Math.cos(p.heading);
      const x = p.x + nx * (TRACK_HALF - 6) * side;
      const y = p.y + ny * (TRACK_HALF - 6) * side;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Dashed centre line.
  ctx.strokeStyle = 'rgba(232,230,223,0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  for (let i = 0; i <= count; i++) {
    const p = pts[i % count];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish line: checkered band across the road at sample 0.
  drawStartLine(ctx, pts[0]);
  ctx.restore();
}

/** Fill a closed band of half-width w around the centreline polyline. */
function drawBand(ctx, pts, w, colour) {
  const count = pts.length;
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const p = pts[i];
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    const x = p.x + nx * w;
    const y = p.y + ny * w;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = count - 1; i >= 0; i--) {
    const p = pts[i];
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    ctx.lineTo(p.x - nx * w, p.y - ny * w);
  }
  ctx.closePath();
  ctx.fill();
}

/** The checkered start/finish line across the track at the given sample. */
function drawStartLine(ctx, p) {
  const nx = -Math.sin(p.heading);
  const ny = Math.cos(p.heading);
  const rows = 2;
  const cols = 8;
  const cellW = (TRACK_WIDTH / cols);
  const cellH = 12;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.heading);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
      ctx.fillRect(-TRACK_HALF + c * cellW, -cellH + r * cellH, cellW, cellH);
    }
  }
  ctx.restore();
}

/** Draw a small minimap of the circuit into a rect, with car dots. */
export function drawMinimap(ctx, track, x, y, w, h, cars) {
  const pts = track.points;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = 14;
  const sx = (w - pad * 2) / (maxX - minX);
  const sy = (h - pad * 2) / (maxY - minY);
  const s = Math.min(sx, sy);
  const ox = x + pad + ((w - pad * 2) - (maxX - minX) * s) / 2;
  const oy = y + pad + ((h - pad * 2) - (maxY - minY) * s) / 2;
  const map = (px, py) => [ox + (px - minX) * s, oy + (py - minY) * s];
  ctx.fillStyle = 'rgba(10,14,20,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = '#cfd3da';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= pts.length; i += 4) {
    const p = pts[i % pts.length];
    const [mx, my] = map(p.x, p.y);
    if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  const [sx0, sy0] = map(pts[0].x, pts[0].y);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(sx0 - 4, sy0 - 4, 8, 8);
  for (const car of cars) {
    const [cx, cy] = map(car.x, car.y);
    ctx.fillStyle = car.colour;
    ctx.beginPath();
    ctx.arc(cx, cy, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
