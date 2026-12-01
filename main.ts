// make.fun grader entrypoint (Node 22, no dependencies).
// Reads 54-letter facelet strings (Kociemba order: faces U, R, F, D, L, B),
// prints one whitespace-separated move string per cube, in input order.
// Grader environment: repo at /bot (read-only), instance input at /input,
// writable /output, working directory /.
import { faceletsToState, solveCubie, formatMoves } from './src/solver.ts';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function readAll(): string {
  let text = '';
  // 1. Instance files passed as argv.
  const files = process.argv.slice(2).filter((f) => {
    try { return statSync(f).isFile(); } catch { return false; }
  });
  for (const f of files) text += readFileSync(f, 'utf8') + '\n';
  if (files.length > 0) return text;

  // 2. The grader's input directory (/input, or MAKEFUN_INPUT_DIR).
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  try {
    for (const name of readdirSync(inDir).sort()) {
      const p = join(inDir, name);
      try { if (statSync(p).isFile()) text += readFileSync(p, 'utf8') + '\n'; } catch { /* skip */ }
    }
  } catch { /* no input dir */ }
  if (text.trim().length > 0) return text;

  // 3. Fallback: stdin.
  try {
    const s = readFileSync(0, 'utf8');
    if (s) text += s + '\n';
  } catch { /* no stdin */ }
  return text;
}

const text = readAll();
const tokens = text.split(/\s+/).filter((t) => t.length === 54 && /^[URFDLB]+$/.test(t));
for (const t of tokens) {
  const moves = solveCubie(faceletsToState(t));
  console.log(formatMoves(moves));
}
