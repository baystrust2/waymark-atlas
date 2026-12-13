// Waymark Atlas — make.fun hand-in program for best-maze-game-20261212-1200.
//
// What this program does, start to finish:
//   1. Copies the game's static files (game/) and its screenshots
//      (screenshots/) from this repository into the output directory.
//   2. Builds the entry dossier from those copied files with the kit's
//      buildDossier and writes it as dossier.json beside them.
//
// The grader runs this file twice in a fresh container and requires both
// runs to write identical bytes, so every step below is deterministic:
// directory walks are sorted, file contents are copied verbatim, and the
// dossier is the kit library's canonical JSON. Nothing here reads the
// clock, the network, or any random source.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output so the
// same program can be run locally to inspect exactly what is handed in.

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDossier } from './vendor/makefun-game.ts';

// The repository root is the directory this file lives in. Resolving it
// from import.meta.url keeps the program correct no matter which working
// directory the grader starts it from.
const repoRoot = dirname(fileURLToPath(import.meta.url));

// /output in the grader; MAKEFUN_OUTPUT_DIR when run by hand.
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// The dossier caps this bounty grades against: the judge's text budget is
// 160 KiB, screenshots are at most 4 files of 256 KiB, and game/ holds at
// most 993 entries. Passing them explicitly makes buildDossier refuse an
// over-cap tree here, locally, instead of at the sealed gate.
const DOSSIER_CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
} as const;

// Copies one directory tree into another, creating directories as needed.
// Entries are visited in sorted order so the copy is reproducible, and
// only regular files and directories are carried over — anything else
// (a stray symlink, a socket) stops the hand-in loudly rather than
// slipping a non-plain file into the graded tree.
function copyTree(sourceDir: string, targetDir: string): number {
  let copied = 0;
  mkdirSync(targetDir, { recursive: true });
  const names = readdirSync(sourceDir).sort();
  for (const name of names) {
    const from = join(sourceDir, name);
    const to = join(targetDir, name);
    const info = statSync(from);
    if (info.isDirectory()) {
      copied += copyTree(from, to);
    } else if (info.isFile()) {
      copyFileSync(from, to);
      copied += 1;
    } else {
      throw new Error(`refusing to hand in a non-regular file: ${from}`);
    }
  }
  return copied;
}

function main(): void {
  const gameSource = join(repoRoot, 'game');
  const shotsSource = join(repoRoot, 'screenshots');
  if (!existsSync(join(gameSource, 'index.html'))) {
    throw new Error('game/index.html is missing — nothing to hand in');
  }
  if (!existsSync(shotsSource)) {
    throw new Error('screenshots/ is missing — the dossier needs its renders');
  }

  mkdirSync(outputDir, { recursive: true });

  // The game itself, then its screenshots. Both trees land in /output
  // exactly as they sit in the repository.
  const gameFiles = copyTree(gameSource, join(outputDir, 'game'));
  const shotFiles = copyTree(shotsSource, join(outputDir, 'screenshots'));

  // The dossier is built from the copied trees in the output directory,
  // so the bytes the judge reads describe the bytes actually handed in.
  const dossier = buildDossier(outputDir, DOSSIER_CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);

  // One summary line for whoever runs this by hand; the grader ignores it.
  console.log(
    `waymark-atlas: handed in ${gameFiles} game files, ${shotFiles} screenshots, ` +
      `dossier.json ${dossier.byteLength} bytes -> ${outputDir}`,
  );
}

main();
