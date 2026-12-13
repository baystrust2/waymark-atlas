// The screens around the run: title, atlas (world select), results,
// pause, and the how-to-play panel.
//
// The atlas screen is where the game's scale shows: six worlds, 48 mazes,
// each tile carrying its name, its star rating, and its lock state. The
// results panel lands the finish — time, steps, shards, stars, and
// whether the run set a new best. Screens are DOM over the canvas; the
// game beneath keeps rendering (frozen) so a panel never floats on void.

import { MAZES_PER_WORLD, TOTAL_MAZES, WORLDS, mazeSpec } from './worlds.js';
import { formatTime } from './hud.js';

export class Screens {
  constructor(elements, callbacks) {
    this.el = elements;
    this.cb = callbacks;
    this.selectedWorld = 0;
  }

  show(name) {
    for (const [key, node] of Object.entries(this.el.panels)) {
      node.classList.toggle('hidden', key !== name);
    }
    this.el.overlay.classList.toggle('hidden', name === null);
  }

  hideAll() {
    this.show(null);
  }

  // ---- Title ----------------------------------------------------------
  renderTitle(progress) {
    this.el.titleStats.textContent =
      `${progress.totalStars()} / ${TOTAL_MAZES * 3} stars · ` +
      `${progress.data.mazesFinished} mazes finished · ` +
      `${progress.data.totalShards} star shards gathered`;
  }

  // ---- Atlas / world select -------------------------------------------
  renderAtlas(progress, mode) {
    const tabs = this.el.worldTabs;
    tabs.innerHTML = '';
    WORLDS.forEach((world, wi) => {
      const tab = document.createElement('button');
      tab.className = 'world-tab' + (wi === this.selectedWorld ? ' world-tab-active' : '');
      tab.style.setProperty('--world-accent', world.palette.accent);
      const stars = world.mazes.reduce(
        (sum, _name, mi) => sum + progress.starsFor(wi * MAZES_PER_WORLD + mi), 0,
      );
      tab.innerHTML = `<span class="world-tab-name">${world.name}</span>` +
        `<span class="world-tab-stars">★ ${stars} / ${MAZES_PER_WORLD * 3}</span>`;
      tab.addEventListener('click', () => {
        this.selectedWorld = wi;
        this.cb.onClickSound();
        this.renderAtlas(progress, mode);
      });
      tabs.appendChild(tab);
    });

    const world = WORLDS[this.selectedWorld];
    this.el.worldTagline.textContent = world.tagline;
    const grid = this.el.mazeGrid;
    grid.innerHTML = '';
    world.mazes.forEach((_name, mi) => {
      const depth = this.selectedWorld * MAZES_PER_WORLD + mi;
      const spec = mazeSpec(this.selectedWorld, mi);
      const locked = mode === 'campaign' && !progress.isUnlocked(depth);
      const stars = progress.starsFor(depth);
      const best = progress.bestTime('campaign', depth, progress.data.difficulty);
      const tile = document.createElement('button');
      tile.className = 'maze-tile' + (locked ? ' maze-tile-locked' : '');
      tile.disabled = locked;
      tile.innerHTML =
        `<span class="maze-tile-num">${this.selectedWorld + 1}-${mi + 1}</span>` +
        `<span class="maze-tile-name">${spec.name}</span>` +
        `<span class="maze-tile-meta">${spec.cols}×${spec.rows}` +
        `${spec.keys ? ` · ${spec.keys} key${spec.keys > 1 ? 's' : ''}` : ''}` +
        `${spec.sentries ? ` · ${spec.sentries} sentr${spec.sentries > 1 ? 'ies' : 'y'}` : ''}` +
        `${spec.traps ? ` · ${spec.traps} traps` : ''}</span>` +
        `<span class="maze-tile-stars">${locked ? 'Locked' : '★'.repeat(stars) + '☆'.repeat(3 - stars)}</span>` +
        (best !== null && !locked ? `<span class="maze-tile-best">best ${formatTime(best)}</span>` : '');
      tile.addEventListener('click', () => {
        this.cb.onClickSound();
        this.cb.onPickMaze(depth);
      });
      grid.appendChild(tile);
    });
  }

  // ---- Results ----------------------------------------------------------
  renderResults({ spec, mode, seconds, steps, shards, shardsTotal, stars, parSeconds, record, endlessDepth }) {
    this.el.resultsTitle.textContent =
      mode === 'endless' ? `Uncharted ${endlessDepth + 1} charted!` : `${spec.name} — charted!`;
    this.el.resultsStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    this.el.resultsStars.classList.toggle('results-stars-perfect', stars === 3);
    const rows = [
      ['Time', formatTime(seconds), record.isNewBest ? 'new best!' : `best ${formatTime(record.previousBest ?? seconds)}`],
      ['Steps', String(steps), ''],
      ['Star shards', `${shards} / ${shardsTotal}`, shards === shardsTotal ? 'every shard!' : ''],
      ['Par time', formatTime(parSeconds), seconds <= parSeconds ? 'under par' : 'over par'],
    ];
    this.el.resultsRows.innerHTML = rows.map(([label, value, note]) =>
      `<div class="results-row"><span>${label}</span><strong>${value}</strong><em>${note}</em></div>`,
    ).join('');
    this.el.resultsNext.classList.toggle('hidden', mode === 'timetrial');
    this.el.resultsNext.textContent = mode === 'endless' ? 'Deeper →' : 'Next maze →';
  }

  // ---- Best times ledger ------------------------------------------------
  renderLedger(progress) {
    const rows = [];
    for (let depth = 0; depth < TOTAL_MAZES; depth++) {
      const spec = mazeSpec(Math.floor(depth / MAZES_PER_WORLD), depth % MAZES_PER_WORLD);
      const best = progress.bestTime('campaign', depth, progress.data.difficulty);
      const stars = progress.starsFor(depth);
      rows.push(
        `<div class="ledger-row${best === null ? ' ledger-row-empty' : ''}">` +
        `<span class="ledger-num">${spec.worldIndex + 1}-${spec.mazeIndex + 1}</span>` +
        `<span class="ledger-name">${spec.name}</span>` +
        `<span class="ledger-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>` +
        `<span class="ledger-time">${best === null ? '—' : formatTime(best)}</span></div>`,
      );
    }
    this.el.ledgerRows.innerHTML = rows.join('');
    this.el.ledgerSummary.textContent =
      `${progress.totalStars()} stars · ${progress.data.mazesFinished} finishes · ` +
      `deepest endless run: ${progress.data.endlessBest} mazes`;
  }
}
