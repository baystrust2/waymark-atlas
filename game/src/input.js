// Keyboard and mouse, translated into runner intentions.
//
// Held arrow/WASD keys give a direction (last pressed wins, so a quick
// change of mind at a junction feels immediate). A click on the maze asks
// to walk there. Space or X spends a breach charge on the faced wall, P
// or Escape pauses, M mutes, R restarts the maze. Every listener is
// registered once and reports through callbacks main.js supplies.

const KEY_DIRS = {
  ArrowUp: { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
  ArrowRight: { dx: 1, dy: 0 }, KeyD: { dx: 1, dy: 0 },
  ArrowDown: { dx: 0, dy: 1 }, KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
};

export class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.held = []; // direction codes, most recent last
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      const code = event.code;
      if (KEY_DIRS[code]) {
        event.preventDefault();
        if (!this.held.includes(code)) this.held.push(code);
        this.callbacks.onDirectionKey?.();
        return;
      }
      if (code === 'Space' || code === 'KeyX') {
        event.preventDefault();
        this.callbacks.onBreach?.();
      } else if (code === 'KeyP' || code === 'Escape') {
        this.callbacks.onPause?.();
      } else if (code === 'KeyM') {
        this.callbacks.onMute?.();
      } else if (code === 'KeyR') {
        this.callbacks.onRestart?.();
      } else if (code === 'Enter') {
        this.callbacks.onConfirm?.();
      }
    });
    window.addEventListener('keyup', (event) => {
      const at = this.held.indexOf(event.code);
      if (at >= 0) this.held.splice(at, 1);
    });
    window.addEventListener('blur', () => {
      this.held = [];
    });
    this.canvas.addEventListener('pointerdown', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      this.callbacks.onMazeClick?.(sx, sy);
    });
  }

  // The direction the runner wants right now, or null.
  wantedDirection() {
    if (this.held.length === 0) return null;
    return KEY_DIRS[this.held[this.held.length - 1]];
  }
}
