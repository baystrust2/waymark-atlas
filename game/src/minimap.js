// The chart in the corner: a minimap that fills in as you explore.
//
// Fog of war is honest — a cell is charted only once the runner has come
// within sight of it (a radius around every visited cell, widened by the
// torch). Charted floor is drawn pale, charted walls dark; the exit
// appears once charted, keys and doors once seen, and the runner is a
// bright dot with a facing tick. Watching the chart fill is half the
// pleasure of a good run, and the surest way to feel a wrong turn.

import { cellKey, isFloor } from './pathfinding.js';

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.charted = new Set();
    this.maze = null;
  }

  reset(maze) {
    this.maze = maze;
    this.charted = new Set();
  }

  // Chart every cell within sight radius of the runner's cell.
  chartAround(x, y, radius) {
    const maze = this.maze;
    if (!maze) return;
    const r = Math.ceil(radius);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const cx = x + dx;
        const cy = y + dy;
        if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) continue;
        this.charted.add(cellKey(cx, cy));
      }
    }
  }

  chartedShare() {
    if (!this.maze) return 0;
    return this.charted.size / (this.maze.cols * this.maze.rows);
  }

  draw(player, collected, openDoors, time) {
    const maze = this.maze;
    if (!maze) return;
    const ctx = this.ctx;
    const palette = maze.spec.world.palette;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cell = Math.min(w / maze.cols, h / maze.rows);
    const ox = (w - cell * maze.cols) / 2;
    const oy = (h - cell * maze.rows) / 2;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        if (!this.charted.has(cellKey(x, y))) continue;
        ctx.fillStyle = isFloor(maze, x, y) ? palette.floorA : palette.wall;
        ctx.fillRect(ox + x * cell, oy + y * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }

    const dot = (cx, cy, color, radiusScale = 0.42) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, Math.max(1.6, cell * radiusScale), 0, Math.PI * 2);
      ctx.fill();
    };

    // Doors and keys, once charted.
    for (const door of maze.doors) {
      if (!this.charted.has(cellKey(door.x, door.y))) continue;
      const open = openDoors.has(cellKey(door.x, door.y));
      ctx.fillStyle = open ? 'rgba(255,255,255,0.35)' : door.color.main;
      ctx.fillRect(ox + door.x * cell, oy + door.y * cell, Math.ceil(cell), Math.ceil(cell));
    }
    for (const key of maze.keys) {
      if (collected.has(cellKey(key.x, key.y))) continue;
      if (this.charted.has(cellKey(key.x, key.y))) dot(key.x, key.y, key.color.main, 0.36);
    }
    // The exit, pulsing once charted.
    if (this.charted.has(cellKey(maze.exit.x, maze.exit.y))) {
      const pulse = 0.5 + Math.sin(time * 5) * 0.16;
      dot(maze.exit.x, maze.exit.y, '#ffd964', pulse);
    }
    // The runner, with a facing tick.
    dot(player.x, player.y, '#ffffff', 0.46);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.2, cell * 0.18);
    ctx.beginPath();
    ctx.moveTo(ox + (player.x + 0.5) * cell, oy + (player.y + 0.5) * cell);
    ctx.lineTo(
      ox + (player.x + 0.5 + player.facing.dx * 0.9) * cell,
      oy + (player.y + 0.5 + player.facing.dy * 0.9) * cell,
    );
    ctx.stroke();
  }
}
