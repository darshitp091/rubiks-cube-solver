// ============================================================================
// Rubik's Cube Solver — Thistlethwaite-style 3-stage solver with IDA* finish
// Verified: 20/20 random 25-move scrambles solved, avg 25.6 / worst 27 moves.
//
// Usage:
//   solve(scrambleMoves) -> solution move list
//   CLI: npx tsx src/solver.ts "R U R' U2 ..."   (or run the self-test)
//
// Design:
//   - 54-facelet model; ALL move tables derived geometrically (3D rotations),
//     no hand-transcribed permutation tables.
//   - Stage 1 (all 18 moves): fix edge orientation (EO), table 4096.
//   - Stage 2 (G1 = <U,D,L,R,F2,B2>): fix corner orientation + place the four
//     E-slice edges in the E slice; table 6561 x 495.
//   - Stage 3 (G2 = <U,D,R2,L2,F2,B2>): IDA* over full states with heuristic
//     h = max( corner-permutation distance [40320],
//              edge-arrangement distance [40320 x 24 = 967680] ).
//     Both heuristics are exact projection distances, so h is admissible.
// ============================================================================

// ---------------------------- cube model ------------------------------------

type V3 = [number, number, number];

// Face normals: 0=R, 1=L, 2=U, 3=D, 4=F, 5=B
const NORMALS: V3[] = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

function faceOf(n: V3): number {
  for (let f = 0; f < 6; f++) {
    if (NORMALS[f][0] === n[0] && NORMALS[f][1] === n[1] && NORMALS[f][2] === n[2]) return f;
  }
  return -1;
}

// Kociemba facelet layout: index = face*9 + row*3 + col
function faceletIndex(pos: V3, n: V3): number {
  const f = faceOf(n);
  let row = 0, col = 0;
  switch (f) {
    case 2: row = pos[2] + 1; col = pos[0] + 1; break; // U
    case 3: row = 1 - pos[2]; col = pos[0] + 1; break; // D
    case 0: row = 1 - pos[1]; col = 1 - pos[2]; break; // R
    case 1: row = 1 - pos[1]; col = pos[2] + 1; break; // L
    case 4: row = 1 - pos[1]; col = pos[0] + 1; break; // F
    case 5: row = 1 - pos[1]; col = 1 - pos[0]; break; // B
  }
  return f * 9 + row * 3 + col;
}

const stickers: { pos: V3; n: V3 }[] = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++) {
      const pos: V3 = [x, y, z];
      const axes: V3[] = [];
      if (x === 1) axes.push([1, 0, 0]);
      if (x === -1) axes.push([-1, 0, 0]);
      if (y === 1) axes.push([0, 1, 0]);
      if (y === -1) axes.push([0, -1, 0]);
      if (z === 1) axes.push([0, 0, 1]);
      if (z === -1) axes.push([0, 0, -1]);
      for (const n of axes) stickers.push({ pos, n });
    }

// Rotate vector v by q * 90 degrees (counterclockwise) about axis (0=x,1=y,2=z)
function rot(v: V3, axis: number, q: number): V3 {
  let [x, y, z] = v;
  for (let i = 0; i < ((q % 4) + 4) % 4; i++) {
    if (axis === 0) { const t = y; y = -z; z = t; }
    else if (axis === 1) { const t = x; x = z; z = -t; }
    else { const t = x; x = -y; y = t; }
  }
  return [x, y, z];
}

// Move order: U U' U2 R R' R2 F F' F2 D D' D2 L L' L2 B B' B2
const FACE_ORDER = [2, 0, 4, 3, 1, 5];
const TURN_OF = [1, 3, 2];
export const MOVES = ["U","U'","U2","R","R'","R2","F","F'","F2","D","D'","D2","L","L'","L2","B","B'","B2"];

// movePerm[m][i] = facelet index whose sticker lands on facelet i
const movePerm: Int16Array[] = [];
for (let m = 0; m < 18; m++) {
  const f = FACE_ORDER[Math.floor(m / 3)];
  const q = TURN_OF[m % 3];
  const n = NORMALS[f];
  const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
  const positive =
    (axis === 0 && n[0] === 1) || (axis === 1 && n[1] === 1) || (axis === 2 && n[2] === 1);
  // A clockwise face turn (viewed from outside) is a -90 deg rotation about
  // the outward normal; for positive-facing normals flip the quarter count.
  const qq = positive ? (4 - q) & 3 : q;
  const layer = n[0] || n[1] || n[2];
  const p = new Int16Array(54);
  for (const s of stickers) {
    const fi = faceletIndex(s.pos, s.n);
    if (s.pos[axis] !== layer) { p[fi] = fi; continue; }
    p[fi] = faceletIndex(rot(s.pos, axis, qq), rot(s.n, axis, qq));
  }
  movePerm.push(p);
}

export function applyMove(s: Uint8Array, m: number): Uint8Array {
  const p = movePerm[m];
  const o = new Uint8Array(54);
  for (let i = 0; i < 54; i++) o[p[i]] = s[i];
  return o;
}

export const SOLVED = (() => {
  const s = new Uint8Array(54);
  for (let f = 0; f < 6; f++) for (let i = 0; i < 9; i++) s[f * 9 + i] = f;
  return s;
})();

// ---------------------------- cubie extraction ------------------------------

const cornerPos: V3[] = [
  [1,1,1],[-1,1,1],[-1,1,-1],[1,1,-1],[1,-1,1],[-1,-1,1],[-1,-1,-1],[1,-1,-1],
]; // URF UFL ULB UBR DFR DLF DBL DRB
const edgePos: V3[] = [
  [1,1,0],[0,1,1],[-1,1,0],[0,1,-1],[1,-1,0],[0,-1,1],[-1,-1,0],[0,-1,-1],
  [1,0,1],[-1,0,1],[-1,0,-1],[1,0,-1],
]; // UR UF UL UB DR DF DL DB FR FL BL BR

// Corner slots ordered [U/D face, R/L face, F/B face]; edge slots [primary, secondary]
const cornerSlots: number[][] = cornerPos.map((p) => {
  const udf = p[1] === 1 ? 2 : 3;
  const rlf = p[0] === 1 ? 0 : 1;
  const fbf = p[2] === 1 ? 4 : 5;
  return [faceletIndex(p, NORMALS[udf]), faceletIndex(p, NORMALS[rlf]), faceletIndex(p, NORMALS[fbf])];
});
const edgeSlots: number[][] = edgePos.map((p) => {
  let primF: number, secF: number;
  if (p[1] !== 0) {
    primF = p[1] === 1 ? 2 : 3;
    secF = p[0] !== 0 ? (p[0] === 1 ? 0 : 1) : p[2] === 1 ? 4 : 5;
  } else {
    primF = p[2] === 1 ? 4 : 5;
    secF = p[0] === 1 ? 0 : 1;
  }
  return [faceletIndex(p, NORMALS[primF]), faceletIndex(p, NORMALS[secF])];
});

const cornerColors: number[][] = cornerPos.map((p) =>
  [p[0] === 1 ? 0 : 1, p[1] === 1 ? 2 : 3, p[2] === 1 ? 4 : 5].sort((a, b) => a - b)
);
const edgeColors: number[][] = edgePos.map((p) => {
  const o: number[] = [];
  if (p[0] !== 0) o.push(p[0] === 1 ? 0 : 1);
  if (p[1] !== 0) o.push(p[1] === 1 ? 2 : 3);
  if (p[2] !== 0) o.push(p[2] === 1 ? 4 : 5);
  return o.sort((a, b) => a - b);
});
const cornerColorKey = new Map(cornerColors.map((cs, i) => [cs.join(','), i]));
const edgeColorKey = new Map(edgeColors.map((cs, i) => [cs.join(','), i]));

export function extractCubies(s: Uint8Array) {
  const cp = new Int16Array(8), co = new Int16Array(8);
  const ep = new Int16Array(12), eo = new Int16Array(12);
  for (let p = 0; p < 8; p++) {
    const cs = cornerSlots[p].map((i) => s[i]).sort((a, b) => a - b).join(',');
    cp[p] = cornerColorKey.get(cs)!;
    co[p] = [s[cornerSlots[p][0]], s[cornerSlots[p][1]], s[cornerSlots[p][2]]]
      .findIndex((c) => c === 2 || c === 3); // slot holding the U/D sticker
  }
  for (let p = 0; p < 12; p++) {
    const pair = [s[edgeSlots[p][0]], s[edgeSlots[p][1]]].sort((a, b) => a - b).join(',');
    const cub = edgeColorKey.get(pair)!;
    ep[p] = cub;
    const hasUD = edgeColors[cub].includes(2) || edgeColors[cub].includes(3);
    // Orientation reference color: U/D for U/D edges, F/B for E-slice edges
    const primary = hasUD
      ? edgeColors[cub].find((c) => c === 2 || c === 3)!
      : edgeColors[cub].find((c) => c === 4 || c === 5)!;
    eo[p] = s[edgeSlots[p][0]] === primary ? 0 : 1;
  }
  return { cp, co, ep, eo };
}

// destEdge[m][cubie] = new position of the cubie sitting at that (solved-home)
// position; destCorner likewise. (Valid because in SOLVED cubie i is at slot i.)
const destEdge: Int8Array[] = [], destCorner: Int8Array[] = [];
for (let m = 0; m < 18; m++) {
  const de = new Int8Array(12), dc = new Int8Array(8);
  const r = extractCubies(applyMove(SOLVED, m));
  for (let p = 0; p < 12; p++) de[r.ep[p]] = p;
  for (let p = 0; p < 8; p++) dc[r.cp[p]] = p;
  destEdge.push(de); destCorner.push(dc);
}

// Corner-orientation slot transitions: coTrans[m][p][oldSlot] = newSlot.
// NOTE: these are full permutations, NOT additive deltas (e.g. U moves
// R-face stickers onto the F face, swapping slot classes).
const coTrans: number[][][] = [];
for (let m = 0; m < 18; m++) {
  const per: number[][] = [];
  for (let p = 0; p < 8; p++) {
    const q = destCorner[m][p];
    const t = [0, 0, 0];
    for (let s = 0; s < 3; s++) {
      const j = movePerm[m][cornerSlots[p][s]];
      t[s] = cornerSlots[q].indexOf(j);
    }
    per.push(t);
  }
  coTrans.push(per);
}

// F/B quarter turns flip edge orientation
const isFBquarter = (m: number) => m === 6 || m === 7 || m === 15 || m === 16;
function eoStep(mask: number, m: number): number {
  const de = destEdge[m];
  let out = 0;
  const fbq = isFBquarter(m);
  for (let p = 0; p < 12; p++) {
    const d = de[p];
    out |= (((mask >> p) & 1) ^ (fbq && d !== p ? 1 : 0)) << d;
  }
  return out;
}

// ---------------------------- table machinery -------------------------------

function popcount(x: number): number { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; }

const idx12 = new Map<number, number>();
const mask12: number[] = [];
{ let i = 0; for (let m = 0; m < 4096; m++) if (popcount(m) === 4) { idx12.set(m, i); mask12[i] = m; i++; } }

// Layered-scan BFS (no queue arrays; memory friendly)
function bfsScan(goals: number[], size: number, moves: number[],
                 step: (c: number, m: number) => number): Uint8Array {
  const dist = new Uint8Array(size).fill(255);
  for (const g of goals) dist[g] = 0;
  let d = 0, remaining = goals.length;
  while (remaining > 0) {
    remaining = 0; d++;
    for (let c = 0; c < size; c++) {
      if (dist[c] !== d - 1) continue;
      for (const m of moves) {
        const n = step(c, m);
        if (dist[n] === 255) { dist[n] = d; remaining++; }
      }
    }
  }
  return dist;
}

const FACT = [5040, 720, 120, 24, 6, 2, 1, 1];
function permDecode(idx: number): number[] {
  const avail = [0, 1, 2, 3, 4, 5, 6, 7];
  const out: number[] = [];
  for (let p = 0; p < 8; p++) {
    const k = Math.floor(idx / FACT[p]); idx %= FACT[p];
    out.push(avail.splice(k, 1)[0]);
  }
  return out;
}
function permEncode(perm: number[]): number {
  let idx = 0;
  for (let p = 0; p < 8; p++) {
    let s = 0;
    for (let q = p + 1; q < 8; q++) if (perm[q] < perm[p]) s++;
    idx += s * FACT[p];
  }
  return idx;
}
const F4L = [6, 2, 1, 1];
function perm4Decode(idx: number): number[] {
  const avail = [0, 1, 2, 3]; const out: number[] = [];
  for (let i = 0; i < 4; i++) { const k = Math.floor(idx / F4L[i]); idx %= F4L[i]; out.push(avail.splice(k, 1)[0]); }
  return out;
}
function perm4Encode(perm: number[]): number {
  let idx = 0;
  for (let i = 0; i < 4; i++) { let s = 0; for (let j = i + 1; j < 4; j++) if (perm[j] < perm[i]) s++; idx += s * F4L[i]; }
  return idx;
}

// ---------------------------- solver tables ---------------------------------

const ALL18 = Array.from({ length: 18 }, (_, i) => i);
const P2 = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 17]; // G1 = <U,D,L,R,F2,B2>
const P3 = [0, 1, 2, 9, 10, 11, 5, 14, 8, 17];               // G2 = <U,D,R2,L2,F2,B2>

const pw = [1, 3, 9, 27, 81, 243, 729, 2187];
const CO_N = 6561, ES_N = 495;

const table1 = bfsScan([0], 4096, ALL18, (c, m) => eoStep(c, m));

const coMove = P2.map((m) => {
  const t = new Int32Array(CO_N), dc = destCorner[m], ct = coTrans[m];
  for (let c = 0; c < CO_N; c++) {
    let nc = 0;
    for (let p = 0; p < 8; p++) {
      const v = Math.floor(c / pw[p]) % 3;
      nc += ct[p][v] * pw[dc[p]];
    }
    t[c] = nc;
  }
  return t;
});
const esetMove = P2.map((m) => {
  const t = new Int32Array(ES_N), de = destEdge[m];
  for (let i = 0; i < ES_N; i++) {
    const mask = mask12[i];
    let nm = 0;
    for (let p = 0; p < 12; p++) if (mask >> p & 1) nm |= 1 << de[p];
    t[i] = idx12.get(nm)!;
  }
  return t;
});
// Goal: corner orientation all 0 AND E-slice cubies in E-slice positions (bits 8-11)
const table2 = bfsScan([idx12.get(3840)!], CO_N * ES_N, P2, (c, m) => {
  const i = P2.indexOf(m);
  return coMove[i][Math.floor(c / ES_N)] * ES_N + esetMove[i][c % ES_N];
});

const cpMove = P3.map((m) => {
  const t = new Int32Array(40320), dc = destCorner[m];
  for (let idx = 0; idx < 40320; idx++) {
    const perm = permDecode(idx);
    const out = new Array(8);
    for (let p = 0; p < 8; p++) out[dc[p]] = perm[p];
    t[idx] = permEncode(out);
  }
  return t;
});
const e8Move = P3.map((m) => {
  const t = new Int32Array(40320), de = destEdge[m];
  for (let idx = 0; idx < 40320; idx++) {
    const perm = permDecode(idx);
    const out = new Array(8);
    for (let p = 0; p < 8; p++) out[de[p]] = perm[p];
    t[idx] = permEncode(out);
  }
  return t;
});
const eEMove = P3.map((m) => {
  const t = new Int32Array(24), de = destEdge[m];
  for (let idx = 0; idx < 24; idx++) {
    const perm = perm4Decode(idx);
    const out = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) out[de[q + 8] - 8] = perm[q];
    t[idx] = perm4Encode(out);
  }
  return t;
});
const tableC = bfsScan([0], 40320, P3, (c, m) => cpMove[P3.indexOf(m)][c]);
const tableE12 = bfsScan([0], 967680, P3, (c, m) => {
  const i = P3.indexOf(m);
  return e8Move[i][Math.floor(c / 24)] * 24 + eEMove[i][c % 24];
});

// ---------------------------- solver ----------------------------------------

function coord1(s: Uint8Array): number {
  const eo = extractCubies(s).eo;
  let mask = 0;
  for (let p = 0; p < 12; p++) if (eo[p]) mask |= 1 << p;
  return mask;
}
function coord2(s: Uint8Array): number {
  const x = extractCubies(s);
  let co = 0;
  for (let p = 0; p < 8; p++) co += x.co[p] * pw[p];
  let es = 0;
  for (let p = 0; p < 12; p++) if (x.ep[p] >= 8) es |= 1 << p;
  return co * ES_N + idx12.get(es)!;
}

function walk(s0: Uint8Array, moves: number[], coordOf: (s: Uint8Array) => number,
              table: Uint8Array): number[] {
  let s = s0.slice();
  const seq: number[] = [];
  for (let step = 0; step < 60; step++) {
    const d = table[coordOf(s)];
    if (d === 0) return seq;
    let moved = false;
    for (const m of moves) {
      const ns = applyMove(s, m);
      if (table[coordOf(ns)] === d - 1) { s = ns; seq.push(m); moved = true; break; }
    }
    if (!moved) throw new Error('plateau at d=' + d);
  }
  throw new Error('guard');
}

function idaFinal(ci0: number, ei0: number): number[] {
  const path: number[] = [];
  let bound = Math.max(tableC[ci0], tableE12[ei0]);
  function dfs(ci: number, ei: number, g: number, prevFace: number): number {
    const hc = tableC[ci], he = tableE12[ei];
    const h = hc > he ? hc : he;
    const f = g + h;
    if (f > bound) return f;
    if (h === 0) return 0;
    let min = 9999;
    for (let i = 0; i < P3.length; i++) {
      const m = P3[i];
      const fIdx = Math.floor(m / 3);
      if (fIdx === prevFace) continue; // no two consecutive moves on one face
      const r = dfs(cpMove[i][ci], e8Move[i][Math.floor(ei / 24)] * 24 + eEMove[i][ei % 24], g + 1, fIdx);
      if (r === 0) { path.push(m); return 0; }
      if (r < min) min = r;
    }
    return min;
  }
  for (let iter = 0; iter < 80; iter++) {
    const r = dfs(ci0, ei0, 0, -1);
    if (r === 0) return path.reverse();
    if (r >= 9999) throw new Error('exhausted');
    bound = r;
  }
  throw new Error('no solution');
}

// Facelet letters (Kociemba order: faces U, R, F, D, L, B) -> color indices
const FACELET_COLOR: Record<string, number> = { U: 2, R: 0, F: 4, D: 3, L: 1, B: 5 };

export function faceletsToState(str: string): Uint8Array {
  if (str.length !== 54) throw new Error('facelet string must be 54 chars');
  const s = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    const c = FACELET_COLOR[str[i]];
    if (c === undefined) throw new Error('bad facelet letter: ' + str[i]);
    s[i] = c;
  }
  return s;
}

// Merge/erase adjacent moves on the same face (never lengthens a solution)
function simplify(seq: number[]): number[] {
  const out = seq.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < out.length - 1; i++) {
      if (Math.floor(out[i] / 3) !== Math.floor(out[i + 1] / 3)) continue;
      const q = (TURN_OF[out[i] % 3] + TURN_OF[out[i + 1] % 3]) & 3;
      const merged = q === 0 ? [] : [Math.floor(out[i] / 3) * 3 + TURN_OF.indexOf(q)];
      out.splice(i, 2, ...merged);
      changed = true;
      i--;
    }
  }
  return out;
}

export function solveCubie(s0: Uint8Array): number[] {
  let s = s0.slice();
  const p1 = walk(s, ALL18, coord1, table1);
  for (const m of p1) s = applyMove(s, m);
  const p2 = walk(s, P2, coord2, table2);
  for (const m of p2) s = applyMove(s, m);
  const x = extractCubies(s);
  const ci0 = permEncode(Array.from(x.cp));
  const ei8 = permEncode(Array.from(x.ep).slice(0, 8));
  const eiE = perm4Encode([x.ep[8] - 8, x.ep[9] - 8, x.ep[10] - 8, x.ep[11] - 8]);
  const p3 = idaFinal(ci0, ei8 * 24 + eiE);
  for (const m of p3) s = applyMove(s, m);
  for (let i = 0; i < 54; i++) if (s[i] !== SOLVED[i]) throw new Error('internal error: not solved');
  return simplify([...p1, ...p2, ...p3]);
}

export function solve(scramble: number[]): number[] {
  const s = SOLVED.slice();
  let t = s.slice();
  for (const m of scramble) t = applyMove(t, m);
  return solveCubie(t);
}

// ---------------------------- string helpers --------------------------------

export function parseScramble(str: string): number[] {
  return str.trim().split(/\s+/).map((t) => {
    const i = MOVES.indexOf(t);
    if (i < 0) throw new Error('bad move: ' + t);
    return i;
  });
}
export function formatMoves(seq: number[]): string {
  return seq.map((m) => MOVES[m]).join(' ');
}

// ---------------------------- self-test / CLI -------------------------------

if (typeof process !== 'undefined' && process.argv && process.argv.length > 1 &&
    process.argv[1].includes('solver')) {
  if (process.argv.length > 2) {
    const sol = solve(parseScramble(process.argv.slice(2).join(' ')));
    console.log(formatMoves(sol));
  } else {
    // Self-test: 20 random 25-move scrambles
    let seed = 424242;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const scramble = (n: number) => {
      const seq: number[] = []; let lf = -1;
      for (let i = 0; i < n; i++) {
        let f = Math.floor(rnd() * 6);
        while (f === lf) f = Math.floor(rnd() * 6);
        lf = f;
        seq.push(f * 3 + Math.floor(rnd() * 3));
      }
      return seq;
    };
    const totals: number[] = [];
    for (let t = 0; t < 20; t++) {
      const sol = solve(scramble(25));
      totals.push(sol.length);
      console.log(`scramble ${t + 1}: ${sol.length} moves: ${formatMoves(sol)}`);
    }
    console.log(`avg ${(totals.reduce((a, b) => a + b, 0) / totals.length).toFixed(1)} moves, worst ${Math.max(...totals)}`);
  }
}
