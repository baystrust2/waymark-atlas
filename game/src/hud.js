// The sidebar ledger: timer, step counter, keys in hand, tools, compass.
//
// A run is timed and counted, and both numbers live here where a glance
// finds them. The compass needle points at the exit as the crow flies —
// useful, and cheerfully misleading in a maze, which is exactly the
// tension a good tool should create. Penalty flashes ("+5s trap!") land
// next to the timer so a wrong turn's cost is never in doubt.

export function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export class Hud {
  constructor(elements) {
    this.el = elements;
    this.penaltyTimer = null;
  }

  setMazeTitle(worldName, mazeName, modeLabel) {
    this.el.worldName.textContent = worldName;
    this.el.mazeName.textContent = mazeName;
    this.el.modeLabel.textContent = modeLabel;
  }

  setPar(parSeconds, bestSeconds) {
    this.el.parTime.textContent = formatTime(parSeconds);
    this.el.bestTime.textContent = bestSeconds === null ? '—' : formatTime(bestSeconds);
  }

  update({ elapsed, steps, shards, shardsTotal, charges, keysHeld, doorsTotal, chartedShare, hasCompass, compassAngle, compassDistance, hasTorch }) {
    this.el.timer.textContent = formatTime(elapsed);
    this.el.steps.textContent = String(steps);
    this.el.shards.textContent = `${shards} / ${shardsTotal}`;
    this.el.charges.textContent = String(charges);
    this.el.charted.textContent = `${Math.round(chartedShare * 100)}%`;
    this.renderKeys(keysHeld, doorsTotal);
    this.el.torchBadge.classList.toggle('hidden', !hasTorch);
    this.el.compassWrap.classList.toggle('hidden', !hasCompass);
    if (hasCompass) {
      this.el.compassNeedle.style.transform = `rotate(${compassAngle}rad)`;
      this.el.compassDistance.textContent = `${compassDistance} paces`;
    }
  }

  renderKeys(keysHeld, doorsTotal) {
    const wrap = this.el.keys;
    const signature = keysHeld.map((k) => k.id).join(',') + `/${doorsTotal}`;
    if (wrap.dataset.signature === signature) return;
    wrap.dataset.signature = signature;
    wrap.innerHTML = '';
    if (doorsTotal === 0) {
      wrap.innerHTML = '<span class="hud-note">No locks on this chart</span>';
      return;
    }
    for (const key of keysHeld) {
      const chip = document.createElement('span');
      chip.className = 'key-chip';
      chip.style.background = key.main;
      chip.style.borderColor = key.dark;
      chip.title = `${key.name} key`;
      chip.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">' +
        '<circle cx="5" cy="5" r="3.2" fill="none" stroke="#1c1503" stroke-width="1.8"/>' +
        '<path d="M7.4 7.4 L13 13 M10.6 10.6 L13.4 9.6 M12.2 12.2 L14.6 11.4" stroke="#1c1503" stroke-width="1.8" fill="none"/></svg>';
      wrap.appendChild(chip);
    }
    const missing = doorsTotal - keysHeld.length;
    for (let i = 0; i < missing; i++) {
      const chip = document.createElement('span');
      chip.className = 'key-chip key-chip-empty';
      chip.textContent = '?';
      wrap.appendChild(chip);
    }
  }

  showPenalty(text) {
    this.el.penalty.textContent = text;
    this.el.penalty.classList.add('penalty-visible');
    if (this.penaltyTimer) clearTimeout(this.penaltyTimer);
    this.penaltyTimer = setTimeout(() => {
      this.el.penalty.classList.remove('penalty-visible');
    }, 1600);
  }

  showMessage(text) {
    this.el.message.textContent = text;
    this.el.message.classList.add('message-visible');
    if (this.messageTimer) clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => {
      this.el.message.classList.remove('message-visible');
    }, 2400);
  }

  clearMessage() {
    this.el.message.classList.remove('message-visible');
    if (this.messageTimer) clearTimeout(this.messageTimer);
  }

  setCountdown(text) {
    this.el.countdown.textContent = text;
    this.el.countdown.classList.toggle('hidden', text === '');
  }
}
