// Sentries: hooded wardens who walk their patrols and end your run's
// clean sheet if they lay a hand on you.
//
// A sentry walks the shortest path between its two waypoints, pauses to
// look around, then walks back. If the runner steps into its cell — or it
// steps into the runner's — the runner is caught: a time penalty lands
// and the runner wakes at the last lit waystone. Sentries never enter
// locked-door cells, so a door is also a shield.

import { shortestPath } from './pathfinding.js';

export class Sentry {
  constructor(def, blocked) {
    this.waypoints = def.waypoints;
    this.speed = def.speed; // cells per second
    this.blocked = blocked;
    this.reset();
  }

  reset() {
    const start = this.waypoints[0];
    this.x = start.x;
    this.y = start.y;
    this.px = start.x;
    this.py = start.y;
    this.targetIndex = 1 % this.waypoints.length;
    this.path = [];
    this.pathIndex = 0;
    this.pause = 0.6;
    this.facing = { dx: 0, dy: 1 };
    this.swayPhase = Math.random() * 6.28;
  }

  plan(maze) {
    const goal = this.waypoints[this.targetIndex];
    const path = shortestPath(maze, this.x, this.y, goal.x, goal.y, this.blocked);
    this.path = path ? path.slice(1) : [];
    this.pathIndex = 0;
    if (this.path.length === 0) {
      this.targetIndex = (this.targetIndex + 1) % this.waypoints.length;
      this.pause = 0.8;
    }
  }

  update(dt, maze) {
    this.swayPhase += dt * 3;
    if (this.pause > 0) {
      this.pause -= dt;
      this.px = this.x;
      this.py = this.y;
      if (this.pause <= 0) this.plan(maze);
      return;
    }
    if (this.pathIndex >= this.path.length) {
      this.targetIndex = (this.targetIndex + 1) % this.waypoints.length;
      this.pause = 0.7;
      return;
    }
    const next = this.path[this.pathIndex];
    const dx = next.x - this.px;
    const dy = next.y - this.py;
    const dist = Math.hypot(dx, dy);
    const stride = this.speed * dt;
    if (dist <= stride) {
      this.px = next.x;
      this.py = next.y;
      this.x = next.x;
      this.y = next.y;
      this.pathIndex += 1;
    } else {
      this.px += (dx / dist) * stride;
      this.py += (dy / dist) * stride;
      this.facing = { dx: Math.sign(dx), dy: Math.sign(dy) };
    }
  }

  // Caught means sharing a cell, or brushing past mid-step.
  catches(player) {
    const dx = this.px - player.px;
    const dy = this.py - player.py;
    return dx * dx + dy * dy < 0.42 * 0.42;
  }
}

export function makeSentries(maze, blocked, speedScale) {
  return maze.sentries.map((def) => {
    const sentry = new Sentry({ ...def, speed: def.speed * speedScale }, blocked);
    return sentry;
  });
}
