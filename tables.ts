// SPDX-License-Identifier: MIT
// tables.ts — move tables and pruning tables, all generated at startup from cube.ts.
//
// Nothing is embedded: every table is a few million integer writes away, and the repository stays small. Distances
// are breadth-first from the goal, so each one is an exact lower bound on the moves still needed from that state.

import {
  MOVES,
  decodeTwist,
  encodeTwist,
  decodeFlip,
  encodeFlip,
  decodeSlice,
  encodeSlice,
  permRank,
  permUnrank,
  SOLVED_SLICE,
} from './cube.ts';

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_CPERM = 40320;
export const N_EPERM = 40320;
export const N_SPERM = 24;

/** The ten moves that keep a cube inside the phase-2 subgroup: U, U2, U', D, D2, D', R2, L2, F2, B2. */
export const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

export type Tables = {
  twistMove: Uint16Array;
  flipMove: Uint16Array;
  sliceMove: Uint16Array;
  cpermMove: Uint16Array;
  epermMove: Uint16Array;
  spermMove: Uint8Array;
  twistSlice: Uint8Array;
  flipSlice: Uint8Array;
  cpermSperm: Uint8Array;
  epermSperm: Uint8Array;
};

function buildTwistMove(): Uint16Array {
  const t = new Uint16Array(N_TWIST * 18);
  const co = new Int8Array(8);
  for (let v = 0; v < N_TWIST; v++) {
    decodeTwist(v, co);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      const n = new Int8Array(8);
      for (let to = 0; to < 8; to++) n[to] = (co[mv.cp[to]] + mv.co[to]) % 3;
      t[v * 18 + m] = encodeTwist(n);
    }
  }
  return t;
}

function buildFlipMove(): Uint16Array {
  const t = new Uint16Array(N_FLIP * 18);
  const eo = new Int8Array(12);
  for (let v = 0; v < N_FLIP; v++) {
    decodeFlip(v, eo);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      const n = new Int8Array(12);
      for (let to = 0; to < 12; to++) n[to] = (eo[mv.ep[to]] + mv.eo[to]) % 2;
      t[v * 18 + m] = encodeFlip(n);
    }
  }
  return t;
}

function buildSliceMove(): Uint16Array {
  const t = new Uint16Array(N_SLICE * 18);
  const ep = new Int8Array(12);
  for (let v = 0; v < N_SLICE; v++) {
    decodeSlice(v, ep);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      const n = new Int8Array(12);
      for (let to = 0; to < 12; to++) n[to] = ep[mv.ep[to]];
      t[v * 18 + m] = encodeSlice(n);
    }
  }
  return t;
}

function buildCpermMove(): Uint16Array {
  const t = new Uint16Array(N_CPERM * 10);
  const cp = new Int8Array(8);
  const n = new Int8Array(8);
  for (let v = 0; v < N_CPERM; v++) {
    permUnrank(v, 8, cp);
    for (let k = 0; k < 10; k++) {
      const mv = MOVES[P2_MOVES[k]];
      for (let to = 0; to < 8; to++) n[to] = cp[mv.cp[to]];
      t[v * 10 + k] = permRank(n, 8);
    }
  }
  return t;
}

function buildEpermMove(): Uint16Array {
  const t = new Uint16Array(N_EPERM * 10);
  const ep = new Int8Array(8);
  const n = new Int8Array(8);
  for (let v = 0; v < N_EPERM; v++) {
    permUnrank(v, 8, ep);
    for (let k = 0; k < 10; k++) {
      const mv = MOVES[P2_MOVES[k]];
      for (let to = 0; to < 8; to++) n[to] = ep[mv.ep[to]];
      t[v * 10 + k] = permRank(n, 8);
    }
  }
  return t;
}

function buildSpermMove(): Uint8Array {
  const t = new Uint8Array(N_SPERM * 10);
  const s = new Int8Array(4);
  const n = new Int8Array(4);
  for (let v = 0; v < N_SPERM; v++) {
    permUnrank(v, 4, s);
    for (let k = 0; k < 10; k++) {
      const mv = MOVES[P2_MOVES[k]];
      for (let i = 0; i < 4; i++) n[i] = s[mv.ep[8 + i] - 8];
      t[v * 10 + k] = permRank(n, 4);
    }
  }
  return t;
}

// BFS queue, grown once to the largest table and reused.
let QUEUE = new Int32Array(N_TWIST * N_SLICE);

/**
 * Breadth-first distances over the product of two coordinates, from the goal pair.
 * `dist[(a * sizeB) + b]` becomes the exact number of moves from that pair to the goal pair.
 */
function bfs(
  dist: Uint8Array,
  moveA: Uint16Array,
  sizeA: number,
  moveB: Uint16Array,
  sizeB: number,
  nMoves: number,
  goalA: number,
  goalB: number,
): void {
  dist.fill(255);
  const total = sizeA * sizeB;
  if (QUEUE.length < total) QUEUE = new Int32Array(total);
  const q = QUEUE;
  const start = goalA * sizeB + goalB;
  dist[start] = 0;
  q[0] = start;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const idx = q[head++];
    const a = (idx / sizeB) | 0;
    const b = idx - a * sizeB;
    const d = dist[idx] + 1;
    const offA = a * nMoves;
    const offB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ni = moveA[offA + m] * sizeB + moveB[offB + m];
      if (dist[ni] === 255) {
        dist[ni] = d;
        q[tail++] = ni;
      }
    }
  }
}

let CACHED: Tables | null = null;

/** Build every table once; later calls hand back the same arrays. */
export function buildTables(): Tables {
  if (CACHED !== null) return CACHED;
  const twistMove = buildTwistMove();
  const flipMove = buildFlipMove();
  const sliceMove = buildSliceMove();
  const cpermMove = buildCpermMove();
  const epermMove = buildEpermMove();
  const spermMove = buildSpermMove();

  // The slice coordinate's goal is the solved middle layer, which is not rank 0 of the subset ordering.
  const twistSlice = new Uint8Array(N_TWIST * N_SLICE);
  bfs(twistSlice, twistMove, N_TWIST, sliceMove, N_SLICE, 18, 0, SOLVED_SLICE);
  const flipSlice = new Uint8Array(N_FLIP * N_SLICE);
  bfs(flipSlice, flipMove, N_FLIP, sliceMove, N_SLICE, 18, 0, SOLVED_SLICE);

  const cpermSperm = new Uint8Array(N_CPERM * N_SPERM);
  bfs(cpermSperm, cpermMove, N_CPERM, spermMove, N_SPERM, 10, 0, 0);
  const epermSperm = new Uint8Array(N_EPERM * N_SPERM);
  bfs(epermSperm, epermMove, N_EPERM, spermMove, N_SPERM, 10, 0, 0);

  CACHED = {
    twistMove,
    flipMove,
    sliceMove,
    cpermMove,
    epermMove,
    spermMove,
    twistSlice,
    flipSlice,
    cpermSperm,
    epermSperm,
  };
  return CACHED;
}
