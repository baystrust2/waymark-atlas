// Progress kept in localStorage: unlocked mazes, stars, best times.
//
// One JSON record under one key. Every read falls back to a fresh record
// if the stored text is missing or malformed, so a cleared browser or a
// hand-edited value can never wedge the game. Hosted copies of the game
// may refuse storage entirely; writes then simply no-op and the session
// still plays.

const STORAGE_KEY = 'waymark-atlas-progress-v1';

function freshProgress() {
  return {
    unlockedDepth: 0, // highest campaign depth open to play
    stars: {},        // depth -> 0..3
    bestTimes: {},    // "mode:depth:difficulty" -> seconds
    bestSteps: {},    // "mode:depth:difficulty" -> steps
    totalShards: 0,
    mazesFinished: 0,
    difficulty: 'explorer',
    muted: false,
    endlessBest: 0,
  };
}

export class ProgressStore {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshProgress();
      const parsed = JSON.parse(raw);
      return { ...freshProgress(), ...parsed };
    } catch {
      return freshProgress();
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      /* storage refused (private mode, hosted sandbox): play on */
    }
  }

  isUnlocked(depth) {
    return depth <= this.data.unlockedDepth;
  }

  starsFor(depth) {
    return this.data.stars[depth] || 0;
  }

  totalStars() {
    return Object.values(this.data.stars).reduce((a, b) => a + b, 0);
  }

  recordKey(mode, depth, difficultyId) {
    return `${mode}:${depth}:${difficultyId}`;
  }

  bestTime(mode, depth, difficultyId) {
    const value = this.data.bestTimes[this.recordKey(mode, depth, difficultyId)];
    return typeof value === 'number' ? value : null;
  }

  // Records a finished run. Returns what improved, so the results panel
  // can celebrate a new best and newly earned stars.
  recordFinish({ mode, depth, difficultyId, seconds, steps, stars, shards }) {
    const key = this.recordKey(mode, depth, difficultyId);
    const previousBest = this.bestTime(mode, depth, difficultyId);
    const isNewBest = previousBest === null || seconds < previousBest;
    if (isNewBest) {
      this.data.bestTimes[key] = seconds;
      this.data.bestSteps[key] = steps;
    }
    const previousStars = this.starsFor(depth);
    const newStars = Math.max(0, stars - previousStars);
    if (mode === 'campaign') {
      this.data.stars[depth] = Math.max(previousStars, stars);
      this.data.unlockedDepth = Math.max(this.data.unlockedDepth, Math.min(47, depth + 1));
    }
    this.data.totalShards += shards;
    this.data.mazesFinished += 1;
    if (mode === 'endless') {
      this.data.endlessBest = Math.max(this.data.endlessBest, depth + 1);
    }
    this.save();
    return { isNewBest, previousBest, newStars };
  }

  setDifficulty(id) {
    this.data.difficulty = id;
    this.save();
  }

  setMuted(muted) {
    this.data.muted = muted;
    this.save();
  }
}
