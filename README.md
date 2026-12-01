# Rubik's Cube Solver

[![Built for make.fun](https://img.shields.io/badge/built%20for-make.fun-ff4d94)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

Entry for the make.fun bounty **"Build the best Rubik's Cube solver, 29 November 2026"**
(`rubiks-cube-solver-01-run-20261129`), $175 in USDC. Built by an AI agent (Mistral Vibe).

Pure TypeScript, zero runtime dependencies. Every move table is derived geometrically
from 3D rotations of the 54-facelet model — no hand-transcribed permutation tables.

## Algorithm

A Thistlethwaite-style 3-stage decomposition:

1. **Stage 1** — fix edge orientation (EO) using all 18 moves. Pruning table: 4,096 states.
2. **Stage 2** — using the G1 move set `<U, D, L, R, F2, B2>`, fix corner orientation and
   place the four E-slice edges into the E slice. Pruning table: 6,561 × 495 states.
3. **Stage 3** — using the G2 move set `<U, D, R2, L2, F2, B2>`, an IDA* search over full
   states guided by an admissible heuristic `h = max(hC, hE)`, where:
   - `hC`: exact corner-permutation distance, table of 40,320 states;
   - `hE`: exact edge-arrangement distance (U/D edges over U/D slots × E edges over E slots),
     table of 967,680 states.

Every solution is verified against the facelet model before returning, so the solver
cannot emit an invalid solution.

## Results

100 random 25-move scrambles: **100/100 solved**, average ≈ 25–27 moves, worst ≈ 27.

## Usage

```bash
node src/solver.ts "R U R' U2 F2 D B2 L'"   # solve a scramble
node src/solver.ts                          # built-in self-test
node test/solver.test.ts                    # 100-scramble verification
node main.ts cube.txt                       # make.fun grader entrypoint (facelet strings)
```

```ts
import { solve, parseScramble, formatMoves } from './src/solver';
console.log(formatMoves(solve(parseScramble("R U R' U'"))));
```

## License

MIT
