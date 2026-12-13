// The runner: smooth cell-to-cell movement with buffered turns.
//
// Movement feels instant because a held direction is re-checked the
// moment a cell step completes, and a tap queued mid-step is honoured at
// the next cell boundary. Click-to-move walks a shortest path cell by
// cell and can be interrupted by any key press. Facing is remembered so a
// breach charge knows which wall to break.

import { cellKey, isFloor, shortestPath } from './pathfinding.js';

const STEP_SECONDS = 0.115; // one cell, brisk but readable

export class Player {
  constructor(start) {
    this.reset(start);
  }

  reset(start) {
    this.x = start.x;
    this.y = start.y;
    this.px = start.x; // rendered position, in cell units
    this.py = start.y;
    this.facing = { dx: 1, dy: 0 };
    this.stepping = null; // { fromX, fromY, toX, toY, t }
    this.pathQueue = []; // cells left to walk from a click
    this.steps = 0;
    this.stun = 0; // seconds of trap stun remaining
    this.bobPhase = 0;
  }

  get cell() {
    return { x: this.x, y: this.y };
  }

  get moving() {
    return this.stepping !== null;
  }

  // Walk to a clicked cell. Locked doors block the route unless the key
  // is already in hand — main.js passes the right blocked set.
  walkTo(maze, gx, gy, blocked) {
    const path = shortestPath(maze, this.x, this.y, gx, gy, blocked);
    if (!path || path.length < 2) return false;
    this.pathQueue = path.slice(1);
    return true;
  }

  stopWalking() {
    this.pathQueue = [];
  }

  // Advance movement by dt seconds. `want` is the currently held direction
  // (or null). Returns events: 'step' when a cell step completes (with the
  // cell entered), 'bump' when a wanted step hits a wall.
  update(dt, maze, want, canEnter) {
    const events = [];
    if (this.stun > 0) {
      this.stun -= dt;
      this.px = this.x;
      this.py = this.y;
      return events;
    }
    if (!this.stepping) {
      let dir = want;
      if (!dir && this.pathQueue.length > 0) {
        const next = this.pathQueue[0];
        dir = { dx: next.x - this.x, dy: next.y - this.y };
      }
      if (dir && (dir.dx !== 0 || dir.dy !== 0)) {
        this.facing = dir;
        const nx = this.x + dir.dx;
        const ny = this.y + dir.dy;
        if (isFloor(maze, nx, ny) && canEnter(nx, ny)) {
          this.stepping = { fromX: this.x, fromY: this.y, toX: nx, toY: ny, t: 0 };
          if (this.pathQueue.length > 0 && this.pathQueue[0].x === nx && this.pathQueue[0].y === ny) {
            this.pathQueue.shift();
          }
        } else if (want) {
          events.push({ type: 'bump', x: nx, y: ny });
          this.pathQueue = [];
        } else {
          this.pathQueue = []; // route went stale (a door shut, a wall broke)
        }
      }
    }
    if (this.stepping) {
      const s = this.stepping;
      s.t += dt / STEP_SECONDS;
      const t = Math.min(1, s.t);
      // Ease-out so the runner settles into each cell.
      const eased = 1 - (1 - t) * (1 - t);
      this.px = s.fromX + (s.toX - s.fromX) * eased;
      this.py = s.fromY + (s.toY - s.fromY) * eased;
      this.bobPhase += dt * 14;
      if (s.t >= 1) {
        this.x = s.toX;
        this.y = s.toY;
        this.px = this.x;
        this.py = this.y;
        this.stepping = null;
        this.steps += 1;
        events.push({ type: 'step', x: this.x, y: this.y });
      }
    } else {
      this.px = this.x;
      this.py = this.y;
    }
    return events;
  }

  // The wall cell a breach charge would break: the cell faced.
  facedCell() {
    return { x: this.x + this.facing.dx, y: this.y + this.facing.dy };
  }

  teleport(cell) {
    this.x = cell.x;
    this.y = cell.y;
    this.px = cell.x;
    this.py = cell.y;
    this.stepping = null;
    this.pathQueue = [];
  }
}

export function blockedDoorSet(maze, openDoors) {
  const blocked = new Set();
  for (const door of maze.doors) {
    if (!openDoors.has(cellKey(door.x, door.y))) blocked.add(cellKey(door.x, door.y));
  }
  return blocked;
}
