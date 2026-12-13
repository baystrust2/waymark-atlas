// Drawing the maze: walls with a lit top face, a glowing exit portal,
// bobbing keys, spike traps, hooded sentries, and the runner.
//
// The camera follows the runner smoothly and clamps to the maze edges, so
// big mazes scroll while small ones sit still. Darkness is a radial
// gradient cut around the runner — the torch widens it. Particles (pickup
// sparkles, door dust, finish confetti) and a short screen shake on traps
// and catches give every event a visible landing.

import { cellKey, isFloor } from './pathfinding.js';

export const TILE = 40;

export class ParticleField {
  constructor() {
    this.particles = [];
  }

  burst(x, y, { count = 14, color = '#ffffff', speed = 2.2, life = 0.55, size = 3, gravity = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.9);
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 0.6,
        life: life * (0.6 + Math.random() * 0.7),
        age: 0,
        color,
        size: size * (0.6 + Math.random() * 0.8),
        gravity,
      });
    }
  }

  confetti(x, y) {
    const colors = ['#f5b942', '#2dd4bf', '#fb7185', '#a78bfa', '#8fce62', '#38bdf8'];
    for (let i = 0; i < 90; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 2,
        y: y - Math.random(),
        vx: (Math.random() - 0.5) * 3,
        vy: -1.5 - Math.random() * 2.5,
        life: 1.4 + Math.random(),
        age: 0,
        color: colors[i % colors.length],
        size: 3 + Math.random() * 3,
        gravity: 3.2,
      });
    }
  }

  update(dt) {
    for (const p of this.particles) {
      p.age += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
  }

  draw(ctx, camX, camY) {
    for (const p of this.particles) {
      const alpha = 1 - p.age / p.life;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const sx = (p.x - camX) * TILE;
      const sy = (p.y - camY) * TILE;
      ctx.fillRect(sx - p.size / 2, sy - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }
}

export class MazeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camX = 0;
    this.camY = 0;
    this.shake = 0;
    this.time = 0;
    this.flash = null; // { color, alpha } full-screen feedback tint
  }

  resize(cssWidth, cssHeight) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;
    this.dpr = dpr;
    this.viewW = cssWidth;
    this.viewH = cssHeight;
  }

  // World cell -> screen pixel (CSS units, before the dpr scale).
  cellToScreen(cx, cy) {
    return { x: (cx - this.camX) * TILE, y: (cy - this.camY) * TILE };
  }

  screenToCell(sx, sy) {
    return {
      x: Math.floor(sx / TILE + this.camX),
      y: Math.floor(sy / TILE + this.camY),
    };
  }

  addShake(amount) {
    this.shake = Math.min(14, this.shake + amount);
  }

  addFlash(color, alpha = 0.35) {
    this.flash = { color, alpha };
  }

  followCamera(player, maze, dt) {
    const viewCols = this.viewW / TILE;
    const viewRows = this.viewH / TILE;
    const targetX = player.px + 0.5 - viewCols / 2;
    const targetY = player.py + 0.5 - viewRows / 2;
    const ease = Math.min(1, dt * 7);
    this.camX += (targetX - this.camX) * ease;
    this.camY += (targetY - this.camY) * ease;
    this.camX = clamp(this.camX, Math.min(0, maze.cols - viewCols), Math.max(0, maze.cols - viewCols));
    this.camY = clamp(this.camY, Math.min(0, maze.rows - viewRows), Math.max(0, maze.rows - viewRows));
    if (maze.cols <= viewCols) this.camX = (maze.cols - viewCols) / 2;
    if (maze.rows <= viewRows) this.camY = (maze.rows - viewRows) / 2;
  }

  snapCamera(player, maze) {
    this.camX = player.px + 0.5 - this.viewW / TILE / 2;
    this.camY = player.py + 0.5 - this.viewH / TILE / 2;
    this.followCamera(player, maze, 10);
  }

  draw(state, dt) {
    const { maze, player, sentries, collected, openDoors, litWaystones, lightRadius, particles } = state;
    const palette = maze.spec.world.palette;
    const ctx = this.ctx;
    this.time += dt;
    this.followCamera(player, maze, dt);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = palette.backdrop;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shake > 0.2) {
      shakeX = (Math.random() - 0.5) * this.shake;
      shakeY = (Math.random() - 0.5) * this.shake;
      this.shake *= Math.pow(0.0015, dt); // fast decay
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);
    this.drawFloorAndWalls(maze, palette);
    this.drawExit(maze, palette);
    this.drawWaystones(maze, litWaystones);
    this.drawTraps(maze, palette);
    this.drawPickups(maze, collected);
    this.drawDoors(maze, openDoors);
    for (const sentry of sentries) this.drawSentry(sentry, palette);
    this.drawPlayer(player, palette);
    particles.draw(ctx, this.camX, this.camY);
    ctx.restore();

    this.drawDarkness(maze, player, lightRadius);
    if (this.flash) {
      ctx.globalAlpha = this.flash.alpha;
      ctx.fillStyle = this.flash.color;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.globalAlpha = 1;
      this.flash.alpha -= dt * 1.8;
      if (this.flash.alpha <= 0) this.flash = null;
    }
  }

  visibleRange(maze) {
    const x0 = Math.max(0, Math.floor(this.camX) - 1);
    const y0 = Math.max(0, Math.floor(this.camY) - 1);
    const x1 = Math.min(maze.cols - 1, Math.ceil(this.camX + this.viewW / TILE) + 1);
    const y1 = Math.min(maze.rows - 1, Math.ceil(this.camY + this.viewH / TILE) + 1);
    return { x0, y0, x1, y1 };
  }

  drawFloorAndWalls(maze, palette) {
    const ctx = this.ctx;
    const { x0, y0, x1, y1 } = this.visibleRange(maze);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const sx = (x - this.camX) * TILE;
        const sy = (y - this.camY) * TILE;
        if (isFloor(maze, x, y)) {
          ctx.fillStyle = (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
          ctx.fillRect(sx, sy, TILE, TILE);
          // A worn stone dot pattern keeps corridors from reading flat.
          if ((x * 7 + y * 13) % 5 === 0) {
            ctx.fillStyle = 'rgba(0,0,0,0.08)';
            ctx.beginPath();
            ctx.arc(sx + TILE * 0.5, sy + TILE * 0.5, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    // Walls in a second pass so their lit tops overlap the floor below.
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (isFloor(maze, x, y)) continue;
        const sx = (x - this.camX) * TILE;
        const sy = (y - this.camY) * TILE;
        const belowOpen = isFloor(maze, x, y + 1);
        ctx.fillStyle = palette.wall;
        ctx.fillRect(sx, sy, TILE, TILE);
        ctx.fillStyle = palette.wallTop;
        ctx.fillRect(sx + 2, sy + 2, TILE - 4, belowOpen ? TILE - 10 : TILE - 4);
        ctx.strokeStyle = palette.wallEdge;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 1, sy + 1, TILE - 2, TILE - 2);
        if (belowOpen) {
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(sx, sy + TILE - 4, TILE, 4);
        }
      }
    }
  }

  drawExit(maze, palette) {
    const ctx = this.ctx;
    const { x: sx, y: sy } = this.cellToScreen(maze.exit.x, maze.exit.y);
    const cx = sx + TILE / 2;
    const cy = sy + TILE / 2;
    const pulse = 0.75 + Math.sin(this.time * 3.2) * 0.25;
    // Beacon light so the way out is findable at a glance.
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, TILE * 1.9);
    glow.addColorStop(0, 'rgba(255,236,170,0.85)');
    glow.addColorStop(0.4, 'rgba(255,214,100,0.35)');
    glow.addColorStop(1, 'rgba(255,214,100,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - TILE * 2, cy - TILE * 2, TILE * 4, TILE * 4);
    // Portal ring.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.time * 0.9);
    ctx.strokeStyle = '#ffd964';
    ctx.lineWidth = 4;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, TILE * 0.34 * pulse + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(cx, cy, TILE * 0.16, 0, Math.PI * 2);
    ctx.fill();
    // Rising motes.
    ctx.fillStyle = 'rgba(255,240,190,0.9)';
    for (let i = 0; i < 4; i++) {
      const phase = (this.time * 0.7 + i * 0.27) % 1;
      const mx = cx + Math.sin((i + 1) * 2.4) * TILE * 0.2;
      const my = cy - phase * TILE * 0.8;
      ctx.globalAlpha = 1 - phase;
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;
    // EXIT label.
    ctx.fillStyle = palette.ink;
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', cx, sy - 4);
  }

  drawWaystones(maze, litWaystones) {
    const ctx = this.ctx;
    for (const stone of maze.waystones) {
      const { x: sx, y: sy } = this.cellToScreen(stone.x, stone.y);
      const lit = litWaystones.has(cellKey(stone.x, stone.y));
      ctx.fillStyle = lit ? '#7dd3fc' : 'rgba(120,130,150,0.8)';
      ctx.beginPath();
      ctx.moveTo(sx + TILE / 2, sy + 8);
      ctx.lineTo(sx + TILE - 9, sy + TILE - 7);
      ctx.lineTo(sx + 9, sy + TILE - 7);
      ctx.closePath();
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(186,230,253,0.9)';
        ctx.beginPath();
        ctx.arc(sx + TILE / 2, sy + TILE / 2 + 2, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawTraps(maze, palette) {
    const ctx = this.ctx;
    for (const trap of maze.traps) {
      const { x: sx, y: sy } = this.cellToScreen(trap.x, trap.y);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(sx + 5, sy + 5, TILE - 10, TILE - 10);
      ctx.fillStyle = '#c7ccd6';
      for (let i = 0; i < 3; i++) {
        const bx = sx + 9 + i * 9;
        ctx.beginPath();
        ctx.moveTo(bx, sy + TILE - 9);
        ctx.lineTo(bx + 4, sy + 11);
        ctx.lineTo(bx + 8, sy + TILE - 9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(sx + TILE / 2 - 1.5, sy + TILE / 2 - 1.5, 3, 3);
    }
  }

  drawPickups(maze, collected) {
    const ctx = this.ctx;
    const bob = Math.sin(this.time * 4) * 2.2;
    const drawAt = (cell, painter) => {
      if (collected.has(cellKey(cell.x, cell.y))) return;
      const { x: sx, y: sy } = this.cellToScreen(cell.x, cell.y);
      painter(sx + TILE / 2, sy + TILE / 2 + bob);
    };
    // Star shards: four-point stars.
    for (const shard of maze.shards) {
      drawAt(shard, (cx, cy) => {
        ctx.fillStyle = '#fde68a';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? 9 : 3.6;
          const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });
    }
    // Keys: ring and teeth in their door's colour.
    for (const key of maze.keys) {
      drawAt(key, (cx, cy) => {
        ctx.strokeStyle = key.color.main;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.arc(cx - 4, cy - 4, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 9, cy + 9);
        ctx.moveTo(cx + 5, cy + 5);
        ctx.lineTo(cx + 9, cy + 3);
        ctx.moveTo(cx + 8, cy + 8);
        ctx.lineTo(cx + 12, cy + 6);
        ctx.stroke();
        ctx.fillStyle = key.color.light;
        ctx.beginPath();
        ctx.arc(cx - 4, cy - 4, 2, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // Breach charges: a little keg with a fuse.
    for (const charge of maze.charges) {
      drawAt(charge, (cx, cy) => {
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(cx - 7, cy - 6, 14, 13);
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(cx - 7, cy - 2, 14, 3);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 6);
        ctx.quadraticCurveTo(cx + 4, cy - 11, cx + 7, cy - 10);
        ctx.stroke();
      });
    }
    // Compass: a brass dial with a needle.
    if (maze.compass) {
      drawAt(maze.compass, (cx, cy) => {
        ctx.fillStyle = '#fef3c7';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 7);
        ctx.lineTo(cx + 3, cy);
        ctx.lineTo(cx - 3, cy);
        ctx.closePath();
        ctx.fill();
      });
    }
    // Torch: flame on a stick.
    if (maze.torch) {
      drawAt(maze.torch, (cx, cy) => {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy + 9);
        ctx.lineTo(cx, cy - 2);
        ctx.stroke();
        const flicker = Math.sin(this.time * 11 + cx) * 1.2;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.ellipse(cx + flicker * 0.3, cy - 7, 5, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.ellipse(cx + flicker * 0.3, cy - 5, 2.4, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  drawDoors(maze, openDoors) {
    const ctx = this.ctx;
    for (const door of maze.doors) {
      const { x: sx, y: sy } = this.cellToScreen(door.x, door.y);
      const open = openDoors.has(cellKey(door.x, door.y));
      if (open) {
        ctx.fillStyle = door.color.dark;
        ctx.fillRect(sx + 2, sy + 2, 5, TILE - 4);
        ctx.fillRect(sx + TILE - 7, sy + 2, 5, TILE - 4);
        continue;
      }
      ctx.fillStyle = door.color.dark;
      ctx.fillRect(sx + 2, sy + 2, TILE - 4, TILE - 4);
      ctx.fillStyle = door.color.main;
      for (let i = 0; i < 3; i++) ctx.fillRect(sx + 7 + i * 10, sy + 5, 5, TILE - 10);
      ctx.fillStyle = door.color.light;
      ctx.beginPath();
      ctx.arc(sx + TILE / 2, sy + TILE / 2, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = door.color.dark;
      ctx.fillRect(sx + TILE / 2 - 1.4, sy + TILE / 2 - 1, 2.8, 5);
    }
  }

  drawSentry(sentry, palette) {
    const ctx = this.ctx;
    const sx = (sentry.px - this.camX) * TILE + TILE / 2;
    const sy = (sentry.py - this.camY) * TILE + TILE / 2;
    const sway = Math.sin(sentry.swayPhase) * 1.6;
    // Soft shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 13, 11, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak.
    ctx.fillStyle = '#3b2f4a';
    ctx.beginPath();
    ctx.moveTo(sx + sway, sy - 14);
    ctx.lineTo(sx + 11, sy + 13);
    ctx.lineTo(sx - 11, sy + 13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#55456e';
    ctx.beginPath();
    ctx.moveTo(sx + sway, sy - 14);
    ctx.lineTo(sx + 6, sy + 13);
    ctx.lineTo(sx - 6, sy + 13);
    ctx.closePath();
    ctx.fill();
    // Hood and lantern eyes.
    ctx.fillStyle = '#241b33';
    ctx.beginPath();
    ctx.arc(sx + sway, sy - 9, 7, 0, Math.PI * 2);
    ctx.fill();
    const ex = sentry.facing.dx * 2;
    const ey = sentry.facing.dy * 1.4;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(sx + sway - 2.6 + ex, sy - 9 + ey, 1.5, 0, Math.PI * 2);
    ctx.arc(sx + sway + 2.6 + ex, sy - 9 + ey, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // Patrol lantern glow.
    const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, TILE * 1.1);
    glow.addColorStop(0, 'rgba(251,191,36,0.20)');
    glow.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - TILE, sy - TILE, TILE * 2, TILE * 2);
  }

  drawPlayer(player, palette) {
    const ctx = this.ctx;
    const sx = (player.px - this.camX) * TILE + TILE / 2;
    const sy = (player.py - this.camY) * TILE + TILE / 2;
    const bob = player.moving ? Math.abs(Math.sin(player.bobPhase)) * 2.4 : Math.sin(this.time * 2.4) * 0.8;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 13, 10, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Trail of the scarf, opposite the facing.
    ctx.strokeStyle = '#e4572e';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 4 - bob);
    ctx.quadraticCurveTo(
      sx - player.facing.dx * 10,
      sy - 2 - bob + Math.sin(this.time * 6) * 2,
      sx - player.facing.dx * 15,
      sy + 3 - bob,
    );
    ctx.stroke();
    // Body: a teal cloak over a warm tunic.
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 11 - bob);
    ctx.lineTo(sx + 10, sy + 12 - bob);
    ctx.lineTo(sx - 10, sy + 12 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#14b8a6';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 11 - bob);
    ctx.lineTo(sx + 5, sy + 12 - bob);
    ctx.lineTo(sx - 5, sy + 12 - bob);
    ctx.closePath();
    ctx.fill();
    // Head with a chart-keeper's cap.
    ctx.fillStyle = '#f2c79b';
    ctx.beginPath();
    ctx.arc(sx, sy - 10 - bob, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(sx, sy - 12 - bob, 6.6, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(sx - 6.6, sy - 12.6 - bob, 13.2, 2);
    // Eyes toward the facing.
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(sx - 2.2 + player.facing.dx * 2, sy - 9.4 - bob + player.facing.dy, 1.2, 0, Math.PI * 2);
    ctx.arc(sx + 2.2 + player.facing.dx * 2, sy - 9.4 - bob + player.facing.dy, 1.2, 0, Math.PI * 2);
    ctx.fill();
    // The carried lantern.
    const lx = sx + player.facing.dx * 9 + 5;
    const ly = sy + 2 - bob;
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(lx - 3, ly - 4, 6, 8);
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(lx - 3, ly - 4, 6, 8);
  }

  drawDarkness(maze, player, lightRadius) {
    const darkness = maze.spec.world.darkness;
    if (darkness <= 0.02) return;
    const ctx = this.ctx;
    const sx = (player.px - this.camX) * TILE + TILE / 2;
    const sy = (player.py - this.camY) * TILE + TILE / 2;
    const radius = lightRadius * TILE;
    const grad = ctx.createRadialGradient(sx, sy, radius * 0.45, sx, sy, radius);
    grad.addColorStop(0, 'rgba(4,4,12,0)');
    grad.addColorStop(0.62, `rgba(4,4,12,${darkness * 0.22})`);
    grad.addColorStop(0.88, `rgba(4,4,12,${darkness * 0.62})`);
    grad.addColorStop(1, `rgba(4,4,12,${darkness * 0.92})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
  }
}

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}
