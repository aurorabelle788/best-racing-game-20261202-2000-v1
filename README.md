# Emberline GP

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/aurorabelle788/best-racing-game-20261202-2000-v1/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/aurorabelle788/best-racing-game-20261202-2000-v1/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

**Emberline GP** — an original top-down racing game, built for the [best racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000) on make.fun.

Three laps around the Emberline Ring, a circuit with a long bottom straight, a hairpin that bites, and a fast left-right S through the top. You start at the back of a four-car grid against Vex, Mara and Juno — three rivals who race the racing line at different paces and brake early for the corners, so the field stays close and a late-braking move genuinely gains you a place. Brake early for the hairpin, drift the S-curves, win the straight.

## How to play

- **Drive:** WASD or arrow keys — up accelerates, down brakes, left/right steer.
- **Start / restart:** click START RACE, or press Enter / R.
- **Pause:** P. **Mute:** M.
- **Mouse:** click the difficulty buttons (Cruise / Grand Prix / Emberline) and the Start, Resume and Race Again buttons.
- **Goal:** finish 3 laps first. The chequered line is the start/finish line; crossing it after lap 3 ends the race and shows the results table.

## Features

- A memorable original circuit: hairpin, S-curves, long straight, kerbs on the tight corners, mown-grass stripes and a gravel runoff.
- Four cars with distinct silhouettes and colours (dart, wedge, long, box), each with its own pace and racing line.
- Arcade physics with drift: hard cornering slides the tail out, leaves skid marks and kicks up tyre smoke; grass slows you down and rattles the camera; the track edge pushes you back.
- A countdown start with 3-2-1 lights and a GO beep, so the start feels like a start.
- HUD kept off the road: position and lap counter top left, speed in km/h and race timer top right, last/best lap bottom left, live minimap bottom right.
- Speed you can see: the camera pulls back as you go faster, speed lines streak the screen edges past 170 km/h, and the engine hum rises with speed (WebAudio, no sound files).
- Deterministic screenshot states: `?shot=start`, `?shot=race`, `?shot=finish`, `?shot=overtake` (plus `?seed=`), and `?autodrive=1` to watch the car drive itself.

## Files

- `game/index.html` + `game/style.css` — the page.
- `game/main.js` — game loop, race states, input, camera, screenshot states.
- `game/track.js` — the Emberline Ring circuit (Catmull-Rom spline), rendering, minimap.
- `game/car.js` — car physics (drift, off-track, edge) and car drawing.
- `game/ai.js` — the three rival drivers and the auto-driver.
- `game/audio.js` — WebAudio engine hum, scrape and countdown beeps.
- `game/hud.js` — HUD, countdown lights, menus, results table.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.

Play it offline: serve `game/` with any static server and open `index.html` — it loads nothing from the network.
