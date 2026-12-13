// The atlas itself: six charted worlds, eight mazes in each.
//
// A world is a palette, a name, and a difficulty curve. A maze spec says
// how big the maze grows and how much trouble is packed inside it: locked
// doors with their keys, spike traps, patrolling sentries, star shards to
// gather, breach charges to spend, and the par time a three-star run must
// beat. Campaign order is world by world, maze by maze.

export const KEY_COLORS = [
  { id: 'amber', name: 'Amber', main: '#f5b942', dark: '#a86f14', light: '#ffe3a3' },
  { id: 'teal', name: 'Teal', main: '#2dd4bf', dark: '#0f766e', light: '#99f6e4' },
  { id: 'rose', name: 'Rose', main: '#fb7185', dark: '#be123c', light: '#fecdd3' },
  { id: 'violet', name: 'Violet', main: '#a78bfa', dark: '#6d28d9', light: '#ddd6fe' },
];

export const WORLDS = [
  {
    id: 'mossgrove',
    name: 'Mossgrove Hollow',
    tagline: 'Hedgerow mazes under a green canopy',
    darkness: 0,
    palette: {
      floorA: '#d9e8b8', floorB: '#cfe0a8', wall: '#4c7a3f', wallTop: '#6da657',
      wallEdge: '#35552b', backdrop: '#22331c', accent: '#8fce62', ink: '#1d2b16',
    },
    mazes: [
      'First Furrow', 'Hedgehog Lane', 'The Bramble Turn', 'Fern Hollow',
      'Orchard Rows', 'The Sunken Path', 'Thicket Cross', 'The Green Gate',
    ],
  },
  {
    id: 'emberdeep',
    name: 'Emberdeep Caves',
    tagline: 'Basalt galleries lit by sleeping fire',
    darkness: 0.35,
    palette: {
      floorA: '#8a6248', floorB: '#7d573f', wall: '#33241e', wallTop: '#a06a42',
      wallEdge: '#1c120d', backdrop: '#17100c', accent: '#ff8c42', ink: '#ffe9d6',
    },
    mazes: [
      'Ashen Entry', 'The Cinder Stair', 'Glowworm Gallery', 'Basalt Bend',
      'The Furnace Run', 'Obsidian Rows', 'Magma Crossing', 'Heart of the Deep',
    ],
  },
  {
    id: 'frostveil',
    name: 'Frostveil Tundra',
    tagline: 'Ice walls that sing in the wind',
    darkness: 0.15,
    palette: {
      floorA: '#e8f4fb', floorB: '#d9ecf7', wall: '#7fb2d9', wallTop: '#bfe0f2',
      wallEdge: '#4d7ba3', backdrop: '#27435c', accent: '#38bdf8', ink: '#12314a',
    },
    mazes: [
      'First Snowfall', 'The Frozen Ford', 'Rime Garden', 'Aurora Bend',
      'The Ice Shelf', 'Whiteout Rows', 'Glacier Cross', 'The Pale Crown',
    ],
  },
  {
    id: 'sunkenreef',
    name: 'Sunken Reef',
    tagline: 'Coral corridors beneath a slow tide',
    darkness: 0.45,
    palette: {
      floorA: '#2b8a8f', floorB: '#257c81', wall: '#0e4252', wallTop: '#35a8ad',
      wallEdge: '#062730', backdrop: '#062028', accent: '#5eead4', ink: '#d9fffa',
    },
    mazes: [
      'Low Tide', 'The Coral Steps', 'Kelp Forest', 'Anemone Bend',
      'The Drowned Arch', 'Pearl Rows', 'Current Cross', 'The Abyss Gate',
    ],
  },
  {
    id: 'gildedvaults',
    name: 'Gilded Vaults',
    tagline: 'Treasury halls of a vanished mint',
    darkness: 0.25,
    palette: {
      floorA: '#e8d5a8', floorB: '#dec794', wall: '#8a6d2f', wallTop: '#c9a44c',
      wallEdge: '#5c4718', backdrop: '#2e2410', accent: '#facc15', ink: '#33270a',
    },
    mazes: [
      'The Counting Room', 'Bullion Bend', 'Ledger Rows', 'The Mint Stair',
      'Vault Seven', 'The Assay Hall', 'Crown Crossing', 'The Final Ledger',
    ],
  },
  {
    id: 'voidspire',
    name: 'Voidspire',
    tagline: 'Starless halls at the edge of the chart',
    darkness: 0.6,
    palette: {
      floorA: '#574a85', floorB: '#4e4178', wall: '#221b3d', wallTop: '#7763b8',
      wallEdge: '#0d0a1a', backdrop: '#0a0718', accent: '#c4b5fd', ink: '#efeaff',
    },
    mazes: [
      'The Unmarked Door', 'Starless Stair', 'Echo Gallery', 'The Hollow Bend',
      'Umbral Rows', 'The Ninth Landing', 'Eventide Cross', 'The Last Waymark',
    ],
  },
];

export const MAZES_PER_WORLD = 8;
export const TOTAL_MAZES = WORLDS.length * MAZES_PER_WORLD;

// The spec for one campaign maze. Difficulty grows along two axes: later
// mazes in a world are larger and busier, and later worlds start harder
// than earlier ones ended.
export function mazeSpec(worldIndex, mazeIndex) {
  const depth = worldIndex * MAZES_PER_WORLD + mazeIndex; // 0..47
  const cols = 13 + Math.floor(depth / 4) * 2 + (mazeIndex >= 6 ? 2 : 0);
  const rows = 11 + Math.floor(depth / 5) * 2 + (mazeIndex >= 5 ? 2 : 0);
  const keys = depth < 3 ? 0 : depth < 10 ? 1 : depth < 22 ? 2 : depth < 36 ? 3 : 4;
  const sentries = depth < 5 ? 0 : Math.min(6, 1 + Math.floor((depth - 5) / 7));
  const traps = Math.min(14, Math.floor(depth / 3));
  const shards = 3 + Math.floor(depth / 6);
  const charges = depth < 8 ? 0 : Math.min(3, 1 + Math.floor((depth - 8) / 14));
  const braid = Math.min(0.22, depth * 0.005); // loops cut into the maze
  return {
    worldIndex,
    mazeIndex,
    depth,
    name: WORLDS[worldIndex].mazes[mazeIndex],
    world: WORLDS[worldIndex],
    seed: `waymark-${worldIndex}-${mazeIndex}`,
    cols: Math.min(41, cols),
    rows: Math.min(35, rows),
    keys,
    sentries,
    traps,
    shards,
    charges,
    braid,
    sentrySpeed: 1.6 + depth * 0.045, // cells per second
  };
}

export function specByDepth(depth) {
  const clamped = Math.max(0, Math.min(TOTAL_MAZES - 1, depth));
  return mazeSpec(Math.floor(clamped / MAZES_PER_WORLD), clamped % MAZES_PER_WORLD);
}

// An endless-mode spec: a random seed dressed in a random world's palette,
// sized by how deep the endless run has gone.
export function endlessSpec(runDepth, seedText) {
  const worldIndex = Math.abs(seedText.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % WORLDS.length;
  const base = mazeSpec(worldIndex, Math.min(7, Math.floor(runDepth / 2)));
  return {
    ...base,
    name: `Uncharted ${runDepth + 1}`,
    seed: seedText,
    cols: Math.min(41, base.cols + runDepth),
    rows: Math.min(35, base.rows + runDepth),
    sentries: Math.min(7, base.sentries + Math.floor(runDepth / 3)),
  };
}

export const DIFFICULTIES = [
  {
    id: 'wanderer', name: 'Wanderer',
    blurb: 'Compass always in hand, gentle penalties',
    trapPenalty: 3, catchPenalty: 5, sentrySpeedScale: 0.8, compassFromStart: true, darknessScale: 0.6,
  },
  {
    id: 'explorer', name: 'Explorer',
    blurb: 'The chart as drawn: find your tools on the way',
    trapPenalty: 5, catchPenalty: 10, sentrySpeedScale: 1, compassFromStart: false, darknessScale: 1,
  },
  {
    id: 'cartographer', name: 'Cartographer',
    blurb: 'Swift sentries, deep dark, heavy penalties',
    trapPenalty: 8, catchPenalty: 15, sentrySpeedScale: 1.3, compassFromStart: false, darknessScale: 1.35,
  },
];
