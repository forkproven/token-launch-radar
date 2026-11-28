// Longwatch Radar — entry point (Node 22, standard library only, no network).
//
// What a run does, in order:
//   1. reads the sealed snapshot (default /input/snapshot.json, or --input <file|dir>),
//   2. ranks every rankable pre-token protocol with the longwatch-2 model in lib/model.ts,
//   3. refuses to hand in a board the gate would refuse (boardIssue mirrors its rows),
//   4. writes board.json and the dashboard's data.js into the output directory,
//   5. copies dashboard/ and screenshots/ across, then writes dossier.json last, with the
//      vendored buildDossier, so the dossier describes exactly the bytes beside it.
//
// The grader mounts the repository read-only and a writable /output; away from it,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
//
// The program is deterministic: the same snapshot always writes the same bytes, because
// every figure comes from the snapshot itself — no clock, no randomness, no locale.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));

// The gate's own caps, restated so the dossier this program writes is the one the
// scorer rebuilds from the same output directory.
const DOSSIER_CAPS = {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
};
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Read `--name value` or `--name=value` from the arguments, else the fallback. */
function argument(name: string, fallback: string): string {
  const flag = `--${name}`;
  const at = process.argv.indexOf(flag);
  if (at >= 0 && process.argv[at + 1] !== undefined) return process.argv[at + 1]!;
  const joined = process.argv.find((a) => a.startsWith(`${flag}=`));
  return joined === undefined ? fallback : joined.slice(flag.length + 1);
}

function fail(message: string): never {
  process.stderr.write(`longwatch radar: ${message}\n`);
  process.exit(1);
}

const inputArg = argument('input', '/input');
const snapshotPath = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  fail(`no snapshot at ${snapshotPath} — pass --input <snapshot.json|directory> or mount the sealed /input`);
}
const outDir = argument('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const problem = boardIssue(board, snapshot);
if (problem !== null) fail(`the model produced a board the gate refuses: ${problem}`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

/** Copy a directory's regular files (dot-names skipped) and return the names copied. */
function copyAcross(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const source = join(from, name);
    if (!statSync(source).isFile()) continue;
    copyFileSync(source, join(to, name));
    names.push(name);
  }
  return names;
}

const pageFiles = copyAcross(join(repoDir, 'dashboard'), join(outDir, 'dashboard'));
const shotFiles = copyAcross(join(repoDir, 'screenshots'), join(outDir, 'screenshots'));
if (pageFiles.length === 0) fail('dashboard/ is empty — the page is part of the entry');
if (shotFiles.length < 3) fail(`screenshots/ holds ${shotFiles.length} image(s) — hand in 3 or 4: the board, a detail view, a filtered view`);
for (const name of shotFiles) {
  if (!SHOT_NAME.test(name)) fail(`screenshots/${name} — a name is letters, digits and . _ -, 1 to 128 characters`);
}

// Written last on purpose: the scorer rebuilds the dossier from this directory and
// compares bytes, so nothing may be written to the output after this line.
writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, DOSSIER_CAPS));

process.stdout.write(
  `longwatch radar: ${radar.counts.protocols} protocols read, ${radar.counts.ranked} pre-token ranked, ` +
  `${radar.counts.watchlist} watchlist covered, ${radar.counts.live} live set aside as calibration\n` +
  `longwatch radar: wrote board.json, data.js, dashboard/ (${pageFiles.length} files), screenshots/ (${shotFiles.length} images), dossier.json\n`,
);
