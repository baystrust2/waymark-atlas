// Grid pathfinding over a carved maze.
//
// The maze is a rectangular grid of cells. `walls[y][x]` is 1 for solid
// rock and 0 for open floor. Everything that needs to reason about the
// maze — door and key placement, sentry patrols, click-to-move, the
// compass's sense of distance — goes through the breadth-first searches
// here, so "reachable" means the same thing everywhere.

export const DIRS = [
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
];

export function cellKey(x, y) {
  return `${x},${y}`;
}

export function inside(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function isFloor(maze, x, y) {
  return inside(maze, x, y) && maze.walls[y][x] === 0;
}

// Breadth-first flood from (sx, sy). `blocked` is a Set of "x,y" cells the
// search may not enter (locked doors, say). Returns a Map from cell key to
// { x, y, dist, prev } for every reachable floor cell.
export function flood(maze, sx, sy, blocked = new Set()) {
  const seen = new Map();
  const queue = [{ x: sx, y: sy, dist: 0, prev: null }];
  seen.set(cellKey(sx, sy), queue[0]);
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      const key = cellKey(nx, ny);
      if (seen.has(key) || blocked.has(key) || !isFloor(maze, nx, ny)) continue;
      const node = { x: nx, y: ny, dist: cur.dist + 1, prev: cur };
      seen.set(key, node);
      queue.push(node);
    }
  }
  return seen;
}

// Shortest path from start to goal as a list of cells (start first), or
// null when the goal cannot be reached under the given blockages.
export function shortestPath(maze, sx, sy, gx, gy, blocked = new Set()) {
  if (sx === gx && sy === gy) return [{ x: sx, y: sy }];
  const seen = flood(maze, sx, sy, blocked);
  let node = seen.get(cellKey(gx, gy));
  if (!node) return null;
  const path = [];
  while (node) {
    path.push({ x: node.x, y: node.y });
    node = node.prev;
  }
  return path.reverse();
}

// The farthest reachable cell from a start, used to put the exit (and the
// best hiding places) as deep in the maze as the carving allows.
export function farthestCell(maze, sx, sy, blocked = new Set()) {
  let best = { x: sx, y: sy, dist: 0 };
  for (const node of flood(maze, sx, sy, blocked).values()) {
    if (node.dist > best.dist) best = node;
  }
  return best;
}

// Dead ends: floor cells with exactly one open neighbour. Shards and keys
// like to hide in them; a wrong turn that ends in treasure still costs
// time, but it never feels wasted.
export function deadEnds(maze) {
  const ends = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!isFloor(maze, x, y)) continue;
      let open = 0;
      for (const d of DIRS) if (isFloor(maze, x + d.dx, y + d.dy)) open++;
      if (open === 1) ends.push({ x, y });
    }
  }
  return ends;
}

// Manhattan distance, for compass bearings and "how far as the crow flies".
export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}
