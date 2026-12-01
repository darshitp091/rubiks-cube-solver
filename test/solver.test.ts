import { solve, parseScramble, formatMoves, applyMove, SOLVED } from '../src/solver';

// Verification: 100 random 25-move scrambles must all be solved exactly.
let seed = 424242;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const randomScramble = (n: number) => {
  const seq: number[] = []; let lf = -1;
  for (let i = 0; i < n; i++) {
    let f = Math.floor(rnd() * 6);
    while (f === lf) f = Math.floor(rnd() * 6);
    lf = f;
    seq.push(f * 3 + Math.floor(rnd() * 3));
  }
  return seq;
};

let failures = 0;
const totals: number[] = [];
for (let t = 0; t < 100; t++) {
  const scr = randomScramble(25);
  let s = SOLVED.slice();
  for (const m of scr) s = applyMove(s, m);
  const sol = solve(scr);
  totals.push(sol.length);
  for (const m of sol) s = applyMove(s, m);
  let ok = true;
  for (let i = 0; i < 54; i++) if (s[i] !== SOLVED[i]) { ok = false; break; }
  if (!ok) {
    failures++;
    console.error('FAIL scramble', t, formatMoves(sol));
  }
}
const avg = totals.reduce((a, b) => a + b, 0) / totals.length;
console.log(`solved ${100 - failures}/100, avg ${avg.toFixed(1)} moves, worst ${Math.max(...totals)}`);
if (failures > 0) process.exit(1);

// Known-scramble demo
const sol = solve(parseScramble("R U R' U' F2 D B2 L'"));
console.log(`demo solution (${sol.length} moves): ${formatMoves(sol)}`);
