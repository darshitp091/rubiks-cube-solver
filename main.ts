// make.fun grader entrypoint (Node 22, no dependencies).
// Reads 54-letter facelet strings (Kociemba order: faces U, R, F, D, L, B),
// prints one whitespace-separated move string per cube, in input order.
import { faceletsToState, solveCubie, formatMoves } from './src/solver.ts';
import { readFileSync } from 'node:fs';

function readAll(): string {
  // Support both: instance files passed as argv, and stdin.
  const files = process.argv.slice(2);
  if (files.length > 0) {
    let out = '';
    for (const f of files) out += readFileSync(f, 'utf8') + '\n';
    return out;
  }
  return readFileSync(0, 'utf8');
}

const text = readAll();
const tokens = text.split(/\s+/).filter((t) => t.length === 54 && /^[URFDLB]+$/.test(t));
if (tokens.length === 0) {
  console.error('usage: node main.ts [cube.txt ...]   (or pipe facelet strings on stdin)');
  process.exit(1);
}
for (const t of tokens) {
  const moves = solveCubie(faceletsToState(t));
  console.log(formatMoves(moves));
}
