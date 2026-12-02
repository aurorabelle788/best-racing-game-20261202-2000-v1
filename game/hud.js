// hud.js — everything drawn on top of the race: the HUD, the countdown,
// the menus and the results screen. All of it sits at the screen edges,
// off the road, in big type that stays legible when the screenshot is
// shrunk to a contact-sheet cell.

export const TOTAL_LAPS = 3;

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,12,18,0.78)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function fmtTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const mm = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(mm).padStart(3, '0')}`;
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

/**
 * The in-race HUD. `race` carries the player car, position, race clock and
 * lap times; `w`/`h` are the canvas size in CSS pixels.
 */
export function drawHUD(ctx, race, w, h) {
  const car = race.player;
  const speed = Math.round(car.speed * 0.36);

  // Top left: position (huge) + lap counter.
  panel(ctx, 16, 14, 218, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = race.position === 1 ? '#ffd94d' : '#ffffff';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText(ordinal(race.position), 34, 60);
  ctx.fillStyle = '#ffd94d';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(car.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 34, 94);

  // Top right: speed (huge) + race timer.
  panel(ctx, w - 234, 14, 218, 96);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText(`${speed}`, w - 108, 60);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('km/h', w - 34, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText(fmtTime(race.clockMs), w - 34, 94);

  // Bottom left: last lap + best lap.
  panel(ctx, 16, h - 76, 300, 60);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#c8d4de';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText(`LAST  ${fmtTime(car.lastLapMs)}`, 32, h - 50);
  ctx.fillText(`BEST  ${fmtTime(car.bestLap)}`, 32, h - 26);

  // Off-track warning, centre-bottom, only while on the grass.
  if (car.offTrack) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb02e';
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText('OFF TRACK — SLOWING', w / 2, h - 96);
  }

  // Speed lines at high speed: short streaks at the screen edges.
  if (speed > 170) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    const n = Math.min(14, Math.floor((speed - 170) / 6));
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0;
      const y = 120 + ((i * 137) % (h - 260));
      const x = side ? 8 : w - 8;
      const len = 26 + ((i * 53) % 40);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(side ? x + len : x - len, y);
      ctx.stroke();
    }
  }
}

/** The 3-2-1-GO countdown lights, drawn centre-screen. */
export function drawCountdown(ctx, step, w, h) {
  // step: 3, 2, 1, 0 (GO), or -1 (hidden).
  if (step < 0) return;
  const cx = w / 2;
  const cy = h / 2 - 40;
  panel(ctx, cx - 190, cy - 84, 380, 168);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(step === 0 ? 'GO!' : 'GET READY', cx, cy - 44);
  for (let i = 0; i < 3; i++) {
    const lx = cx - 64 + i * 64;
    const lit = step === 0 || i < 3 - step;
    ctx.fillStyle = lit ? '#ff3b30' : '#3a2020';
    ctx.beginPath();
    ctx.arc(lx, cy + 8, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (step === 0) {
    ctx.fillStyle = '#37d67a';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText('GO!', cx, cy + 66);
  }
}

/**
 * Title screen. Returns the clickable buttons (rects with ids) so main.js
 * can hit-test mouse clicks.
 */
export function drawTitle(ctx, w, h, difficulty, muted) {
  ctx.fillStyle = 'rgba(6,10,16,0.62)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('EMBERLINE GP', w / 2, 150);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText('Three laps. Four cars. One hairpin that bites.', w / 2, 196);
  ctx.fillStyle = '#c8d4de';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText('Emberline Ring — 3 laps against Vex, Mara and Juno', w / 2, 228);
  ctx.fillText('Brake early for the hairpin. Drift the S-curves. Win the straight.', w / 2, 256);

  const buttons = [];
  // Difficulty buttons.
  const diffs = [
    { id: 'easy', label: 'CRUISE' },
    { id: 'normal', label: 'GRAND PRIX' },
    { id: 'hard', label: 'EMBERLINE' },
  ];
  diffs.forEach((d, i) => {
    const bx = w / 2 - 330 + i * 230;
    const by = 310;
    const selected = difficulty === d.id;
    ctx.fillStyle = selected ? '#ffd94d' : 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(bx, by, 200, 56, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd94d' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = selected ? '#111111' : '#ffffff';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(d.label, bx + 100, by + 36);
    buttons.push({ id: `diff:${d.id}`, x: bx, y: by, w: 200, h: 56 });
  });

  // Start button.
  ctx.fillStyle = '#37d67a';
  ctx.beginPath();
  ctx.roundRect(w / 2 - 150, 400, 300, 68, 14);
  ctx.fill();
  ctx.fillStyle = '#06210f';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText('START RACE', w / 2, 444);
  buttons.push({ id: 'start', x: w / 2 - 150, y: 400, w: 300, h: 68 });

  ctx.fillStyle = '#c8d4de';
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('WASD / Arrows — drive    R — restart    P — pause    M — mute', w / 2, 516);
  ctx.fillText('Mouse — click the buttons. Sound: engine hum + scrape (M to mute).', w / 2, 544);
  ctx.fillStyle = muted ? '#ffb02e' : '#8fa3b5';
  ctx.fillText(muted ? 'Sound: MUTED (M to unmute)' : 'Sound: ON (M to mute)', w / 2, 580);
  return buttons;
}

/** Pause overlay. Returns its buttons. */
export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,10,16,0.6)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText('PAUSED', w / 2, h / 2 - 30);
  ctx.fillStyle = '#c8d4de';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('P to resume — R to restart', w / 2, h / 2 + 12);
  const bx = w / 2 - 110;
  ctx.fillStyle = '#37d67a';
  ctx.beginPath();
  ctx.roundRect(bx, h / 2 + 40, 220, 56, 12);
  ctx.fill();
  ctx.fillStyle = '#06210f';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('RESUME', w / 2, h / 2 + 76);
  return [{ id: 'resume', x: bx, y: h / 2 + 40, w: 220, h: 56 }];
}

/**
 * Results screen after the finish. `results` is an array of
 * { name, colour, totalMs, bestMs, isPlayer } in finishing order.
 */
export function drawResults(ctx, results, w, h) {
  ctx.fillStyle = 'rgba(6,10,16,0.72)';
  ctx.fillRect(0, 0, w, h);
  const me = results.find((r) => r.isPlayer);
  const myPlace = results.indexOf(me) + 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = '800 56px system-ui, sans-serif';
  ctx.fillText(myPlace === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(myPlace)}`, w / 2, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('Emberline Ring — 3 laps', w / 2, 158);

  const tableW = 620;
  const tx = w / 2 - tableW / 2;
  panel(ctx, tx, 190, tableW, 56 + results.length * 52);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText('POS', tx + 24, 224);
  ctx.fillText('DRIVER', tx + 110, 224);
  ctx.fillText('TOTAL TIME', tx + 330, 224);
  ctx.fillText('BEST LAP', tx + 500, 224);
  results.forEach((r, i) => {
    const y = 268 + i * 52;
    ctx.fillStyle = r.isPlayer ? '#ffd94d' : '#ffffff';
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText(ordinal(i + 1), tx + 24, y);
    ctx.fillStyle = r.colour;
    ctx.beginPath();
    ctx.arc(tx + 92, y - 8, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = r.isPlayer ? '#ffd94d' : '#ffffff';
    ctx.fillText(r.name + (r.isPlayer ? '  (YOU)' : ''), tx + 110, y);
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText(fmtTime(r.totalMs), tx + 330, y);
    ctx.fillText(fmtTime(r.bestMs), tx + 500, y);
  });

  const bx = w / 2 - 150;
  ctx.fillStyle = '#37d67a';
  ctx.beginPath();
  ctx.roundRect(bx, 560, 300, 64, 14);
  ctx.fill();
  ctx.fillStyle = '#06210f';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RACE AGAIN', w / 2, 602);
  return [{ id: 'restart', x: bx, y: 560, w: 300, h: 64 }];
}
