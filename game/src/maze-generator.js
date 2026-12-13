// Growing a maze from a spec, and furnishing it.
//
// The carving is a recursive backtracker over odd-coordinate cells, then a
// light "braid" pass knocks out a few walls so later mazes offer loops
// and route choices instead of one forced corridor. Furnishing is where
// the depth comes from:
//
//   - The exit sits at the farthest cell from the start.
//   - Locked doors stand ON the solution path, so the run must detour.
//   - Each door's key hides in the region reachable before that door —
//     behind earlier doors, never behind its own — so every maze is
//     solvable in order, and keys reward exploring side branches.
//   - Spike traps, star shards, breach charges, a compass, a torch, and
//     waystone checkpoints scatter through dead ends and side corridors.
//   - Sentries get patrol routes between distant waypoints.
//
// Everything is driven by one seeded rng, so a maze is identical on every
// visit and a best time is a fair target.

import { makeRng } from './rng.js';
import { KEY_COLORS } from './worlds.js';
import { DIRS, cellKey, deadEnds, farthestCell, flood, isFloor, shortestPath } from './pathfinding.js';

function carveMaze(cols, rows, rng) {
  const walls = Array.from({ length: rows }, () => new Array(cols).fill(1));
  const stack = [{ x: 1, y: 1 }];
  walls[1][1] = 0;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx * 2;
      const ny = cur.y + d.dy * 2;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && walls[ny][nx] === 1) {
        options.push({ nx, ny, wx: cur.x + d.dx, wy: cur.y + d.dy });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const step = rng.pick(options);
    walls[step.wy][step.wx] = 0;
    walls[step.ny][step.nx] = 0;
    stack.push({ x: step.nx, y: step.ny });
  }
  return walls;
}

// Knock out a share of interior walls that join two corridors, turning
// some dead ends into loops. More braid, more route choice.
function braidMaze(walls, cols, rows, share, rng) {
  if (share <= 0) return;
  const candidates = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (walls[y][x] !== 1) continue;
      const horizontal = walls[y][x - 1] === 0 && walls[y][x + 1] === 0;
      const vertical = walls[y - 1][x] === 0 && walls[y + 1][x] === 0;
      if (horizontal || vertical) candidates.push({ x, y });
    }
  }
  rng.shuffle(candidates);
  const count = Math.floor(candidates.length * share);
  for (let i = 0; i < count; i++) walls[candidates[i].y][candidates[i].x] = 0;
}

export function generateMaze(spec) {
  const rng = makeRng(spec.seed);
  const cols = spec.cols % 2 === 0 ? spec.cols + 1 : spec.cols;
  const rows = spec.rows % 2 === 0 ? spec.rows + 1 : spec.rows;
  const walls = carveMaze(cols, rows, rng);
  braidMaze(walls, cols, rows, spec.braid, rng);

  const maze = {
    cols, rows, walls,
    start: { x: 1, y: 1 },
    exit: null,
    doors: [],       // { x, y, color } — locked until its key is held
    keys: [],        // { x, y, color }
    traps: [],       // { x, y } spike plates
    shards: [],      // { x, y } star shards (optional treasure)
    charges: [],     // { x, y } breach charges (wall-breakers)
    waystones: [],   // { x, y } checkpoints
    compass: null,   // { x, y } or null when carried from the start
    torch: null,     // { x, y } widens the light
    sentries: [],    // { waypoints: [{x,y},...] }
    solution: [],
    parSeconds: 0,
    spec,
  };

  const far = farthestCell(maze, maze.start.x, maze.start.y);
  maze.exit = { x: far.x, y: far.y };
  maze.solution = shortestPath(maze, maze.start.x, maze.start.y, maze.exit.x, maze.exit.y) || [];

  const taken = new Set([cellKey(maze.start.x, maze.start.y), cellKey(maze.exit.x, maze.exit.y)]);
  const ends = rng.shuffle(deadEnds(maze).filter((c) => !taken.has(cellKey(c.x, c.y))));
  const endsByDepth = () => ends.filter((c) => !taken.has(cellKey(c.x, c.y)));

  placeDoorsAndKeys(maze, spec, rng, taken);
  placeWaystones(maze, spec, taken);
  placeTraps(maze, spec, rng, taken);
  placeTreasure(maze, spec, rng, taken, endsByDepth);
  placeSentries(maze, spec, rng, taken);

  // Par: the solution walked briskly, plus detour time for each key hunt.
  const walkSeconds = maze.solution.length / 5.2;
  maze.parSeconds = Math.round(walkSeconds + spec.keys * 14 + spec.sentries * 4 + 12);
  return maze;
}

// Doors stand on the solution path; key i hides where a runner who has
// opened doors 0..i-1 (but not door i) can reach. Placing keys in the
// newest reachable region forces the satisfying rhythm: explore, unlock,
// explore deeper.
function placeDoorsAndKeys(maze, spec, rng, taken) {
  const path = maze.solution;
  if (spec.keys === 0 || path.length < 12) return;
  const doorCells = [];
  for (let i = 0; i < spec.keys; i++) {
    const at = Math.floor(((i + 1) / (spec.keys + 1)) * (path.length - 2)) + 1;
    const cell = path[Math.min(path.length - 2, at)];
    if (taken.has(cellKey(cell.x, cell.y))) continue;
    doorCells.push(cell);
    taken.add(cellKey(cell.x, cell.y));
  }
  const blocked = new Set();
  doorCells.forEach((cell, i) => {
    const color = KEY_COLORS[i % KEY_COLORS.length];
    maze.doors.push({ x: cell.x, y: cell.y, color });
    blocked.add(cellKey(cell.x, cell.y));
    // Region reachable with this door (and later ones) still shut.
    const region = flood(maze, maze.start.x, maze.start.y, blocked);
    const earlierBlocked = new Set([...blocked].filter((k) => k !== cellKey(cell.x, cell.y)));
    const earlier = flood(maze, maze.start.x, maze.start.y, earlierBlocked);
    let candidates = [...region.values()].filter(
      (n) => !taken.has(cellKey(n.x, n.y)) && n.dist > 3 && !earlier.has(cellKey(n.x, n.y)),
    );
    if (candidates.length === 0) {
      candidates = [...region.values()].filter((n) => !taken.has(cellKey(n.x, n.y)) && n.dist > 3);
    }
    candidates.sort((a, b) => b.dist - a.dist);
    const pickFrom = candidates.slice(0, Math.max(1, Math.floor(candidates.length / 3)));
    const keyCell = rng.pick(pickFrom.length ? pickFrom : candidates);
    if (keyCell) {
      maze.keys.push({ x: keyCell.x, y: keyCell.y, color });
      taken.add(cellKey(keyCell.x, keyCell.y));
    }
  });
}

// Waystones sit on the solution path at thirds, so a sentry catch sends
// you back to the last stone you lit rather than the very start.
function placeWaystones(maze, spec, taken) {
  const path = maze.solution;
  if (path.length < 18) return;
  for (const frac of [0.38, 0.72]) {
    const cell = path[Math.floor(frac * (path.length - 1))];
    if (cell && !taken.has(cellKey(cell.x, cell.y))) {
      maze.waystones.push({ x: cell.x, y: cell.y });
      taken.add(cellKey(cell.x, cell.y));
    }
  }
}

// Traps prefer corridor cells near junctions, where a hurried runner
// actually steps — never on the start, the exit, or a key's cell.
function placeTraps(maze, spec, rng, taken) {
  const floors = [];
  for (let y = 1; y < maze.rows - 1; y++) {
    for (let x = 1; x < maze.cols - 1; x++) {
      if (isFloor(maze, x, y) && !taken.has(cellKey(x, y))) floors.push({ x, y });
    }
  }
  rng.shuffle(floors);
  for (const cell of floors) {
    if (maze.traps.length >= spec.traps) break;
    const nearStart = Math.abs(cell.x - maze.start.x) + Math.abs(cell.y - maze.start.y) < 5;
    if (nearStart) continue;
    maze.traps.push(cell);
    taken.add(cellKey(cell.x, cell.y));
  }
}

// Shards, charges, the compass, and the torch hide mostly in dead ends:
// the detour is the price, the tool is the reward.
function placeTreasure(maze, spec, rng, taken, endsByDepth) {
  const place = (list, count) => {
    for (let i = 0; i < count; i++) {
      const pool = endsByDepth();
      let cell = pool.length ? rng.pick(pool) : null;
      if (!cell) {
        const region = flood(maze, maze.start.x, maze.start.y);
        const open = [...region.values()].filter((n) => !taken.has(cellKey(n.x, n.y)) && n.dist > 4);
        cell = open.length ? rng.pick(open) : null;
      }
      if (!cell) return;
      list.push({ x: cell.x, y: cell.y });
      taken.add(cellKey(cell.x, cell.y));
    }
  };
  place(maze.shards, spec.shards);
  place(maze.charges, spec.charges);
  if (spec.depth >= 2) {
    const compassCells = [];
    place(compassCells, 1);
    maze.compass = compassCells[0] || null;
  }
  if (spec.world.darkness > 0.2) {
    const torchCells = [];
    place(torchCells, 1);
    maze.torch = torchCells[0] || null;
  }
}

// Each sentry patrols between two distant floor cells; the route between
// them is walked back and forth. Waypoints are chosen far from the start
// so the opening steps stay safe.
function placeSentries(maze, spec, rng, taken) {
  if (spec.sentries === 0) return;
  const region = flood(maze, maze.start.x, maze.start.y);
  const farCells = [...region.values()].filter((n) => n.dist > 8);
  rng.shuffle(farCells);
  for (let i = 0; i < spec.sentries && farCells.length >= 2; i++) {
    const a = farCells.pop();
    let b = farCells.pop();
    if (!b) break;
    // Prefer a partner waypoint a good walk away from the first.
    for (let tries = 0; tries < 6 && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 8 && farCells.length; tries++) {
      b = farCells.pop();
    }
    maze.sentries.push({
      waypoints: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }],
      speed: spec.sentrySpeed * (0.9 + rng.next() * 0.25),
    });
  }
}
