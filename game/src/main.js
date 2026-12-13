// Waymark Atlas — the game itself, wired together.
//
// State machine: title -> atlas -> run -> results, with pause over a run.
// A run owns a freshly generated maze, the runner, its sentries, the
// clock, and everything gathered along the way. Each frame: advance the
// runner (held keys or a clicked route), resolve what the runner stepped
// on (shards, keys, doors, traps, waystones, the exit), move the
// sentries, chart the minimap, and draw. Penalties add seconds to the
// clock, so a wrong turn always costs the one currency the run counts.

import { DIFFICULTIES, endlessSpec, specByDepth } from './worlds.js';
import { generateMaze } from './maze-generator.js';
import { cellKey, isFloor, manhattan, shortestPath } from './pathfinding.js';
import { Player, blockedDoorSet } from './player.js';
import { makeSentries } from './sentries.js';
import { MazeRenderer, ParticleField } from './renderer.js';
import { Minimap } from './minimap.js';
import { Hud, formatTime } from './hud.js';
import { Screens } from './screens.js';
import { InputController } from './input.js';
import { SoundBoard } from './audio.js';
import { ProgressStore } from './storage.js';

const $ = (id) => document.getElementById(id);

const progress = new ProgressStore();
const sound = new SoundBoard();
sound.setMuted(progress.data.muted);

const renderer = new MazeRenderer($('game-canvas'));
const minimap = new Minimap($('minimap-canvas'));
const particles = new ParticleField();

const hud = new Hud({
  worldName: $('hud-world'), mazeName: $('hud-maze'), modeLabel: $('hud-mode'),
  timer: $('hud-timer'), steps: $('hud-steps'), shards: $('hud-shards'),
  charges: $('hud-charges'), charted: $('hud-charted'), keys: $('hud-keys'),
  parTime: $('hud-par'), bestTime: $('hud-best'), penalty: $('hud-penalty'),
  message: $('hud-message'), countdown: $('hud-countdown'),
  compassWrap: $('compass-wrap'), compassNeedle: $('compass-needle'),
  compassDistance: $('compass-distance'), torchBadge: $('torch-badge'),
});

let mode = 'campaign'; // campaign | timetrial | endless
let run = null; // the live run, or null on menu screens
let screen = 'title';
let lastFrame = performance.now();
let autopilot = null; // screenshot helper: walks a scripted route

const screens = new Screens({
  overlay: $('overlay'),
  panels: {
    title: $('panel-title'), atlas: $('panel-atlas'), results: $('panel-results'),
    pause: $('panel-pause'), help: $('panel-help'), ledger: $('panel-ledger'),
  },
  titleStats: $('title-stats'),
  worldTabs: $('world-tabs'), worldTagline: $('world-tagline'), mazeGrid: $('maze-grid'),
  resultsTitle: $('results-title'), resultsStars: $('results-stars'),
  resultsRows: $('results-rows'), resultsNext: $('btn-results-next'),
  ledgerRows: $('ledger-rows'), ledgerSummary: $('ledger-summary'),
}, {
  onClickSound: () => { sound.ensureStarted(); sound.click(); },
  onPickMaze: (depth) => startRun(specByDepth(depth), depth),
});

function difficulty() {
  return DIFFICULTIES.find((d) => d.id === progress.data.difficulty) || DIFFICULTIES[1];
}

// ---------------------------------------------------------------- runs
function startRun(spec, depth, endlessDepth = 0) {
  sound.ensureStarted();
  const diff = difficulty();
  const maze = generateMaze(spec);
  const blocked = blockedDoorSet(maze, new Set());
  const player = new Player(maze.start);
  run = {
    spec, depth, endlessDepth, maze, player,
    sentries: makeSentries(maze, blocked, diff.sentrySpeedScale),
    collected: new Set(),
    openDoors: new Set(),
    keysHeld: [],
    shards: 0,
    charges: 0,
    hasCompass: diff.compassFromStart,
    hasTorch: false,
    litWaystones: new Set(),
    checkpoint: { ...maze.start },
    elapsed: 0,
    penalties: 0,
    countdown: 3,
    finished: false,
    trapCooldown: new Set(),
    catchGrace: 0,
  };
  minimap.reset(maze);
  minimap.chartAround(player.x, player.y, sightRadius());
  renderer.snapCamera(player, maze);
  particles.particles = [];
  screen = 'run';
  screens.hideAll();
  const modeLabel = mode === 'campaign' ? 'Campaign' : mode === 'timetrial' ? 'Time Trial' : 'Endless';
  hud.setMazeTitle(spec.world.name, spec.name, `${modeLabel} · ${diff.name}`);
  hud.setPar(maze.parSeconds, progress.bestTime(mode, depth, diff.id));
  hud.showMessage('Find the glowing exit!');
  sound.startAmbient(spec.world.id);
  fitCanvas();
}

function sightRadius() {
  if (!run) return 3;
  const base = 3.2;
  return run.hasTorch ? base + 2.4 : base;
}

function lightRadius() {
  if (!run) return 6;
  const dark = run.maze.spec.world.darkness * difficulty().darknessScale;
  if (dark <= 0.02) return 99;
  return run.hasTorch ? 7.5 : 5;
}

function canEnterCell(x, y) {
  if (!run) return false;
  const door = run.maze.doors.find((d) => d.x === x && d.y === y);
  if (!door) return true;
  if (run.openDoors.has(cellKey(x, y))) return true;
  return run.keysHeld.some((k) => k.id === door.color.id);
}

function tryOpenDoor(x, y) {
  const door = run.maze.doors.find((d) => d.x === x && d.y === y);
  if (!door || run.openDoors.has(cellKey(x, y))) return;
  const keyAt = run.keysHeld.findIndex((k) => k.id === door.color.id);
  if (keyAt < 0) {
    hud.showMessage(`Locked — needs the ${door.color.name} key`);
    sound.bump();
    return;
  }
  run.keysHeld.splice(keyAt, 1);
  run.openDoors.add(cellKey(x, y));
  sound.doorOpen();
  particles.burst(x + 0.5, y + 0.5, { count: 22, color: door.color.main, speed: 2.6 });
  hud.showMessage(`${door.color.name} door opened!`);
}

function resolveCell(x, y) {
  const maze = run.maze;
  const key = cellKey(x, y);
  // Exit first: the run ends the moment the portal is reached.
  if (x === maze.exit.x && y === maze.exit.y) {
    finishRun();
    return;
  }
  tryOpenDoor(x, y);
  if (run.collected.has(key)) {
    checkTrap(x, y, key);
    checkWaystone(x, y, key);
    return;
  }
  const shard = maze.shards.find((s) => s.x === x && s.y === y);
  if (shard) {
    run.collected.add(key);
    run.shards += 1;
    sound.pickupShard();
    particles.burst(x + 0.5, y + 0.5, { count: 12, color: '#fde68a' });
    hud.showMessage(`Star shard ${run.shards} / ${maze.shards.length}`);
  }
  const foundKey = maze.keys.find((k) => k.x === x && k.y === y);
  if (foundKey) {
    run.collected.add(key);
    run.keysHeld.push(foundKey.color);
    sound.pickupKey();
    particles.burst(x + 0.5, y + 0.5, { count: 16, color: foundKey.color.main });
    hud.showMessage(`${foundKey.color.name} key in hand!`);
  }
  const charge = maze.charges.find((c) => c.x === x && c.y === y);
  if (charge) {
    run.collected.add(key);
    run.charges += 1;
    sound.pickupShard();
    particles.burst(x + 0.5, y + 0.5, { count: 14, color: '#fb923c' });
    hud.showMessage('Breach charge — Space breaks the faced wall');
  }
  if (maze.compass && maze.compass.x === x && maze.compass.y === y) {
    run.collected.add(key);
    run.hasCompass = true;
    sound.pickupKey();
    particles.burst(x + 0.5, y + 0.5, { count: 14, color: '#fcd34d' });
    hud.showMessage('Compass found — the needle points to the exit');
  }
  if (maze.torch && maze.torch.x === x && maze.torch.y === y) {
    run.collected.add(key);
    run.hasTorch = true;
    sound.waystoneLit();
    particles.burst(x + 0.5, y + 0.5, { count: 16, color: '#f97316' });
    hud.showMessage('Torch lit — you see farther now');
  }
  checkTrap(x, y, key);
  checkWaystone(x, y, key);
}

function checkTrap(x, y, key) {
  const trap = run.maze.traps.find((t) => t.x === x && t.y === y);
  if (!trap || run.trapCooldown.has(key)) return;
  run.trapCooldown.add(key);
  setTimeout(() => run?.trapCooldown.delete(key), 1200);
  const penalty = difficulty().trapPenalty;
  run.elapsed += penalty;
  run.penalties += penalty;
  run.player.stun = 0.45;
  run.player.stopWalking();
  sound.trapSting();
  renderer.addShake(9);
  renderer.addFlash('#e11d48', 0.3);
  particles.burst(x + 0.5, y + 0.5, { count: 10, color: '#fda4af' });
  hud.showPenalty(`+${penalty}s spike trap!`);
}

function checkWaystone(x, y, key) {
  const stone = run.maze.waystones.find((w) => w.x === x && w.y === y);
  if (!stone || run.litWaystones.has(key)) return;
  run.litWaystones.add(key);
  run.checkpoint = { x, y };
  sound.waystoneLit();
  particles.burst(x + 0.5, y + 0.5, { count: 16, color: '#7dd3fc' });
  hud.showMessage('Waystone lit — sentries send you back here');
}

function sentryCatch() {
  const penalty = difficulty().catchPenalty;
  run.elapsed += penalty;
  run.penalties += penalty;
  run.catchGrace = 1.6;
  run.player.teleport(run.checkpoint);
  sound.caughtAlarm();
  renderer.addShake(12);
  renderer.addFlash('#7c3aed', 0.35);
  particles.burst(run.checkpoint.x + 0.5, run.checkpoint.y + 0.5, { count: 18, color: '#c4b5fd' });
  hud.showPenalty(`+${penalty}s caught by a sentry!`);
  renderer.snapCamera(run.player, run.maze);
}

function finishRun() {
  run.finished = true;
  const maze = run.maze;
  sound.fanfare();
  particles.confetti(maze.exit.x + 0.5, maze.exit.y + 0.5);
  const underPar = run.elapsed <= maze.parSeconds;
  const allShards = run.shards >= maze.shards.length;
  const stars = 1 + (underPar ? 1 : 0) + (allShards ? 1 : 0);
  const record = progress.recordFinish({
    mode,
    depth: run.depth,
    difficultyId: difficulty().id,
    seconds: Math.round(run.elapsed * 10) / 10,
    steps: run.player.steps,
    stars,
    shards: run.shards,
  });
  run.record = record;
  run.stars = stars;
  setTimeout(() => showResults(), 900);
}

function showResults() {
  if (!run || !run.finished) return;
  screen = 'results';
  screens.renderResults({
    spec: run.spec, mode,
    seconds: run.elapsed, steps: run.player.steps,
    shards: run.shards, shardsTotal: run.maze.shards.length,
    stars: run.stars, parSeconds: run.maze.parSeconds, record: run.record,
    endlessDepth: run.endlessDepth,
  });
  screens.show('results');
}

function spendBreachCharge() {
  if (!run || screen !== 'run' || run.finished) return;
  if (run.charges <= 0) {
    hud.showMessage('No breach charges — find a keg first');
    return;
  }
  const faced = run.player.facedCell();
  const maze = run.maze;
  const border = faced.x <= 0 || faced.y <= 0 || faced.x >= maze.cols - 1 || faced.y >= maze.rows - 1;
  if (border || isFloor(maze, faced.x, faced.y)) {
    hud.showMessage('Face a wall to breach it');
    return;
  }
  run.charges -= 1;
  maze.walls[faced.y][faced.x] = 0;
  sound.breachBlast();
  renderer.addShake(7);
  particles.burst(faced.x + 0.5, faced.y + 0.5, { count: 26, color: '#d6c9a8', speed: 3.2 });
  minimap.chartAround(run.player.x, run.player.y, sightRadius());
  hud.showMessage('Wall breached — a new route!');
}

// ---------------------------------------------------------------- frame
function updateRun(dt) {
  if (run.countdown > 0) {
    run.countdown -= dt;
    hud.setCountdown(run.countdown > 0 ? String(Math.ceil(run.countdown)) : '');
    if (run.countdown <= 0) hud.setCountdown('');
    return;
  }
  if (!run.finished) run.elapsed += dt;
  if (run.catchGrace > 0) run.catchGrace -= dt;

  const want = autopilot ? autopilot.want(run) : input.wantedDirection();
  const events = run.player.update(dt, run.maze, want, canEnterCell);
  for (const event of events) {
    if (event.type === 'step') {
      sound.footstep();
      minimap.chartAround(event.x, event.y, sightRadius());
      resolveCell(event.x, event.y);
    } else if (event.type === 'bump') {
      tryOpenDoor(event.x, event.y);
      sound.bump();
    }
  }
  if (run.finished) return;

  for (const sentry of run.sentries) {
    sentry.update(dt, run.maze);
    if (run.catchGrace <= 0 && sentry.catches(run.player)) {
      sentryCatch();
      break;
    }
  }
}

function refreshHud() {
  if (!run) return;
  const maze = run.maze;
  const dx = maze.exit.x - run.player.x;
  const dy = maze.exit.y - run.player.y;
  hud.update({
    elapsed: run.elapsed,
    steps: run.player.steps,
    shards: run.shards,
    shardsTotal: maze.shards.length,
    charges: run.charges,
    keysHeld: run.keysHeld,
    doorsTotal: maze.doors.length,
    chartedShare: minimap.chartedShare(),
    hasCompass: run.hasCompass,
    compassAngle: Math.atan2(dy, dx) + Math.PI / 2,
    compassDistance: manhattan(run.player.x, run.player.y, maze.exit.x, maze.exit.y),
    hasTorch: run.hasTorch,
  });
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  particles.update(dt);
  if (run) {
    if (screen === 'run') updateRun(dt);
    renderer.draw({
      maze: run.maze,
      player: run.player,
      sentries: run.sentries,
      collected: run.collected,
      openDoors: run.openDoors,
      litWaystones: run.litWaystones,
      lightRadius: lightRadius(),
      particles,
    }, dt);
    minimap.draw(run.player, run.collected, run.openDoors, now / 1000);
    refreshHud();
  } else {
    drawBackdrop(now / 1000);
  }
}

// A slow drifting maze silhouette behind the menus, so the title screen
// already looks like the game.
let backdropMaze = null;
function drawBackdrop(time) {
  if (!backdropMaze) {
    backdropMaze = generateMaze(specByDepth(6));
  }
  const fakePlayer = { px: backdropMaze.start.x + 6, py: backdropMaze.start.y + 4, x: 7, y: 5, facing: { dx: 1, dy: 0 }, moving: false, bobPhase: 0 };
  renderer.draw({
    maze: backdropMaze,
    player: fakePlayer,
    sentries: [],
    collected: new Set(),
    openDoors: new Set(),
    litWaystones: new Set(),
    lightRadius: 99,
    particles,
  }, 0.016);
  void time;
}

// ---------------------------------------------------------------- input
const input = new InputController($('game-canvas'), {
  onDirectionKey: () => { sound.ensureStarted(); },
  onBreach: () => spendBreachCharge(),
  onPause: () => togglePause(),
  onMute: () => toggleMute(),
  onRestart: () => { if (run && (screen === 'run' || screen === 'pause')) startRun(run.spec, run.depth, run.endlessDepth); },
  onConfirm: () => {
    if (screen === 'results') nextMaze();
    else if (screen === 'title') openAtlas('campaign');
  },
  onMazeClick: (sx, sy) => {
    sound.ensureStarted();
    if (!run || screen !== 'run' || run.finished || run.countdown > 0) return;
    const cell = renderer.screenToCell(sx, sy);
    const blocked = blockedDoorSet(run.maze, run.openDoors);
    for (const key of run.keysHeld) {
      const door = run.maze.doors.find((d) => d.color.id === key.id);
      if (door) blocked.delete(cellKey(door.x, door.y));
    }
    if (run.player.walkTo(run.maze, cell.x, cell.y, blocked)) {
      particles.burst(cell.x + 0.5, cell.y + 0.5, { count: 6, color: '#ffffff', speed: 1.2 });
    }
  },
});

function togglePause() {
  if (!run) return;
  if (screen === 'run') {
    screen = 'pause';
    screens.show('pause');
  } else if (screen === 'pause') {
    screen = 'run';
    screens.hideAll();
  }
}

function toggleMute() {
  sound.ensureStarted();
  const muted = !sound.muted;
  sound.setMuted(muted);
  progress.setMuted(muted);
  $('btn-mute').textContent = muted ? 'Sound: off' : 'Sound: on';
}

function openAtlas(nextMode) {
  mode = nextMode;
  screen = 'atlas';
  $('atlas-title').textContent =
    mode === 'campaign' ? 'The Atlas — 48 mazes, 6 worlds' : 'Time Trial — pick a charted maze';
  screens.renderAtlas(progress, mode);
  screens.show('atlas');
}

function nextMaze() {
  if (!run) return;
  if (mode === 'endless') {
    const depth = run.endlessDepth + 1;
    startRun(endlessSpec(depth, `endless-${Date.now()}-${depth}`), depth, depth);
    return;
  }
  const next = Math.min(47, run.depth + 1);
  screens.selectedWorld = Math.floor(next / 8);
  startRun(specByDepth(next), next);
}

// ---------------------------------------------------------------- buttons
function wireButtons() {
  const on = (id, fn) => $(id).addEventListener('click', () => { sound.ensureStarted(); sound.click(); fn(); });
  on('btn-campaign', () => openAtlas('campaign'));
  on('btn-timetrial', () => openAtlas('timetrial'));
  on('btn-endless', () => {
    mode = 'endless';
    startRun(endlessSpec(0, `endless-${Date.now()}-0`), 0, 0);
  });
  on('btn-ledger', () => { screens.renderLedger(progress); screens.show('ledger'); screen = 'ledger'; });
  on('btn-help', () => { screens.show('help'); screen = 'help'; });
  on('btn-help-close', () => { screens.show('title'); screen = 'title'; });
  on('btn-ledger-close', () => { screens.show('title'); screen = 'title'; });
  on('btn-atlas-back', () => { screens.renderTitle(progress); screens.show('title'); screen = 'title'; });
  on('btn-results-next', () => nextMaze());
  on('btn-results-replay', () => startRun(run.spec, run.depth, run.endlessDepth));
  on('btn-results-atlas', () => { if (mode === 'endless') { screens.renderTitle(progress); screens.show('title'); screen = 'title'; } else openAtlas(mode); });
  on('btn-pause-resume', () => togglePause());
  on('btn-pause-restart', () => startRun(run.spec, run.depth, run.endlessDepth));
  on('btn-pause-quit', () => { sound.stopAmbient(); run = null; screens.renderTitle(progress); screens.show('title'); screen = 'title'; });
  on('btn-hud-pause', () => togglePause());
  on('btn-hud-restart', () => { if (run) startRun(run.spec, run.depth, run.endlessDepth); });
  on('btn-mute', () => toggleMute());
  on('btn-breach', () => spendBreachCharge());
  document.querySelectorAll('[data-difficulty]').forEach((button) => {
    button.addEventListener('click', () => {
      sound.ensureStarted();
      sound.click();
      progress.setDifficulty(button.dataset.difficulty);
      paintDifficultyButtons();
    });
  });
}

function paintDifficultyButtons() {
  document.querySelectorAll('[data-difficulty]').forEach((button) => {
    button.classList.toggle('difficulty-active', button.dataset.difficulty === progress.data.difficulty);
  });
}

// ---------------------------------------------------------------- layout
function fitCanvas() {
  const stage = $('stage');
  const rect = stage.getBoundingClientRect();
  renderer.resize(Math.max(320, rect.width), Math.max(320, rect.height));
  if (run) renderer.snapCamera(run.player, run.maze);
}
window.addEventListener('resize', fitCanvas);

// Screenshot autopilot: ?shot=cover&depth=5&walk=14 starts that maze and
// walks the solution (fetching keys on the way) for N steps, then holds
// still so a headless browser can photograph a genuine mid-run moment.
function installAutopilot(params) {
  const walk = Number(params.get('walk') || 0);
  autopilot = {
    targetSteps: walk,
    route: null,
    waitFrames: 0,
    done(currentRun) {
      return currentRun.player.steps >= this.targetSteps;
    },
    want(currentRun) {
      if (currentRun.countdown > 0) { currentRun.countdown = 0; return null; }
      if (this.done(currentRun)) return null;
      if (!this.route || this.route.length === 0) {
        this.route = planAutopilotRoute(currentRun);
        if (!this.route || this.route.length === 0) return null;
      }
      const next = this.route[0];
      if (currentRun.player.x === next.x && currentRun.player.y === next.y) {
        this.route.shift();
        return this.want(currentRun);
      }
      // A sentry catch teleports the runner; a route planned from the old
      // cell is stale the moment its next step is no longer adjacent.
      const adjacency = Math.abs(next.x - currentRun.player.x) + Math.abs(next.y - currentRun.player.y);
      if (adjacency !== 1) {
        this.route = null;
        return this.want(currentRun);
      }
      // Wait out a sentry about to cross the next cell, like a careful
      // player would; give up waiting after a second and a half.
      const sentryNear = currentRun.sentries.some((s) =>
        Math.abs(s.px - next.x) + Math.abs(s.py - next.y) < 1.7);
      if (sentryNear && this.waitFrames < 90) {
        this.waitFrames += 1;
        return null;
      }
      this.waitFrames = 0;
      return { dx: Math.sign(next.x - currentRun.player.x), dy: Math.sign(next.y - currentRun.player.y) };
    },
  };
}

function planAutopilotRoute(currentRun) {
  const maze = currentRun.maze;
  const player = currentRun.player;
  const blocked = blockedDoorSet(maze, currentRun.openDoors);
  for (const key of currentRun.keysHeld) {
    const door = maze.doors.find((d) => d.color.id === key.id);
    if (door) blocked.delete(cellKey(door.x, door.y));
  }
  // Fetch the next uncollected key first if the exit is not yet reachable.
  const toExit = shortestPath(maze, player.x, player.y, maze.exit.x, maze.exit.y, blocked);
  if (toExit) return toExit.slice(1);
  const nextKey = maze.keys.find((k) => !currentRun.collected.has(cellKey(k.x, k.y)));
  if (nextKey) {
    const toKey = shortestPath(maze, player.x, player.y, nextKey.x, nextKey.y, blocked);
    if (toKey) return toKey.slice(1);
  }
  return null;
}

// Runs the autopilot's walk synchronously at boot, frame by simulated
// frame, so a screenshot catches a genuine mid-run moment — keys gathered,
// chart partly filled, clock running — without waiting on real time.
function simulateShot() {
  for (let i = 0; i < 30000; i++) {
    if (!run) break;
    if (run.finished) break;
    if (autopilot && autopilot.done(run) && !run.player.moving) break;
    updateRun(1 / 60);
    particles.update(1 / 60);
  }
  // A few settling frames so particles and the camera come to rest.
  for (let i = 0; i < 24; i++) {
    particles.update(1 / 60);
    if (run) renderer.followCamera(run.player, run.maze, 1 / 60);
  }
  if (run && run.finished) showResults();
  hud.clearMessage();
  refreshHud();
}

// ---------------------------------------------------------------- boot
function boot() {
  wireButtons();
  paintDifficultyButtons();
  $('btn-mute').textContent = sound.muted ? 'Sound: off' : 'Sound: on';
  fitCanvas();
  const params = new URLSearchParams(location.search);
  if (params.has('shot')) {
    const depth = Math.max(0, Math.min(47, Number(params.get('depth') || 4)));
    mode = 'campaign';
    progress.data.unlockedDepth = 47; // screenshot session only; not saved
    if (params.get('screen') === 'atlas') {
      screens.selectedWorld = Number(params.get('world') || 0);
      openAtlas('campaign');
    } else {
      startRun(specByDepth(depth), depth);
      run.countdown = 0;
      installAutopilot(params.get('finish') === '1' ? new URLSearchParams('walk=600') : params);
      simulateShot();
    }
  } else {
    screens.renderTitle(progress);
    screens.show('title');
  }
  requestAnimationFrame(frame);
}

boot();
