// SPDX-License-Identifier: MIT
// solver.ts — the two-phase search.
//
// Phase 1 walks the eighteen face turns until the cube lands in the subgroup G1 (everything oriented, middle layer
// edges home); phase 2 finishes it with the ten moves that stay inside G1. Both phases are iterative-deepening A*
// driven by pairwise distance tables.
//
// The walk runs twice over. The first pass bounds phase 2 alone, which finds some solution quickly but cannot aim at
// a total length; it guarantees an answer. The second pass bounds the *total* length: for a fixed limit L it walks
// every phase-1 path whose G1 distance plus a phase-2 completion still fits in L, so the first L that yields a
// solution is a near-shortest one. Every limit here is a count of expanded nodes, never a clock reading, so
// identical input gives an identical walk.

import {
  MOVES,
  OPPOSITE,
  invertCube,
  permRank,
  encodeTwist,
  encodeFlip,
  encodeSlice,
  SOLVED_SLICE,
  applyMoves,
  isSolved,
  toFacelets,
  fromFacelets,
  closeOrientations,
  ORIENT_GENERATORS,
  conjugateFacelets,
  faceMap,
  unorientMoves,
  type Cube,
  type FacePerm,
} from './cube.ts';
import { buildTables, P2_MOVES, type Tables } from './tables.ts';

const MAX_D1 = 12;
// A phase-2 completion is at most 18 moves; phase 1 stops once no longer path could shorten the incumbent.
const QUEUE_SIZE = MAX_D1 + 1;

let T: Tables;

/** Build the tables. Call once before solving. */
export function initSolver(): void {
  T = buildTables();
}

let nodes = 0;
let nodeCap = 0;
let aborted = false;

// Phase-1 path state, one slot per depth. Only the three coordinates are carried down the tree; the corner and
// edge permutations are rebuilt from the path at the G1 endpoints, which keeps the inner loop to table lookups.
const sTwist = new Int32Array(QUEUE_SIZE);
const sFlip = new Int32Array(QUEUE_SIZE);
const sSlice = new Int32Array(QUEUE_SIZE);
const sPath = new Int8Array(QUEUE_SIZE);

const rootCp = new Int8Array(8);
const rootEp = new Int8Array(12);
const curCpA = new Int8Array(8);
const curEpA = new Int8Array(12);
const curCpB = new Int8Array(8);
const curEpB = new Int8Array(12);

// Phase-2 path.
const p2Path = new Int8Array(24);
const spermBuf = new Int8Array(4);

const MOVE_FACE = new Int8Array(18);
for (let m = 0; m < 18; m++) MOVE_FACE[m] = (m / 3) | 0;
const P2_FACE = new Int8Array(10);
for (let k = 0; k < 10; k++) P2_FACE[k] = (P2_MOVES[k] / 3) | 0;

// Canonical move lists: never the same face twice, and only one order for a commuting opposite pair.
const ALLOWED: Int8Array[] = [];
const ALLOWED_P2: Int8Array[] = [];
for (let lf = -1; lf < 6; lf++) {
  const list: number[] = [];
  for (let k = 0; k < 18; k++) {
    const f = MOVE_FACE[k];
    if (f === lf) continue;
    if (lf >= 0 && f < lf && f === OPPOSITE[lf]) continue;
    list.push(k);
  }
  ALLOWED.push(Int8Array.from(list));
  const list2: number[] = [];
  for (let k = 0; k < 10; k++) {
    const f = P2_FACE[k];
    if (f === lf) continue;
    if (lf >= 0 && f < lf && f === OPPOSITE[lf]) continue;
    list2.push(k);
  }
  ALLOWED_P2.push(Int8Array.from(list2));
}

let p2Len = 0;
// The incumbent and the counters that bound the walk. All of them are counts, never clock readings.
let bestMoves: number[] | null = null;
let bestLen = 99;
let probes = 0;
let probeCap = 0;
let stop = false;

/** Phase 2: iterative deepening over the ten G1 moves, from one phase-1 endpoint to solved. */
function dfs2(
  depth: number,
  limit: number,
  cperm: number,
  eperm: number,
  sperm: number,
  lastFace: number,
): boolean {
  nodes++;
  if (nodes > nodeCap) { aborted = true; return false; }
  const h1 = T.cpermSperm[cperm * 24 + sperm];
  const h2 = T.epermSperm[eperm * 24 + sperm];
  const h = h1 > h2 ? h1 : h2;
  if (depth + h > limit) return false;
  if (h === 0) { p2Len = depth; return true; }
  const rest = limit - depth;
  const moves = ALLOWED_P2[lastFace + 1];
  for (let mi = 0; mi < moves.length; mi++) {
    const k = moves[mi];
    const face = P2_FACE[k];
    const mv = P2_MOVES[k];
    const nc = T.cpermMove[cperm * 10 + k];
    const ne = T.epermMove[eperm * 10 + k];
    const ns = T.spermMove[sperm * 10 + k];
    // A cheap admissibility check before the call keeps the recursion shallow.
    const nh1 = T.cpermSperm[nc * 24 + ns];
    if (nh1 > rest - 1) continue;
    p2Path[depth] = mv;
    if (dfs2(depth + 1, limit, nc, ne, ns, face)) return true;
    if (aborted) return false;
  }
  return false;
}

/** Rebuild the phase-1 endpoint at `depth` on the real cubie state and return its phase-2 heuristics. */
function endpointCoords(depth: number): void {
  let curCp = curCpA;
  let curEp = curEpA;
  for (let i = 0; i < 8; i++) curCp[i] = rootCp[i];
  for (let i = 0; i < 12; i++) curEp[i] = rootEp[i];
  for (let d = 0; d < depth; d++) {
    const m = MOVES[sPath[d]];
    const nc = curCp === curCpA ? curCpB : curCpA;
    const ne = curEp === curEpA ? curEpB : curEpA;
    for (let i = 0; i < 8; i++) nc[i] = curCp[m.cp[i]];
    for (let i = 0; i < 12; i++) ne[i] = curEp[m.ep[i]];
    curCp = nc;
    curEp = ne;
  }
  const cperm = permRank(curCp, 8);
  const eperm = permRank(curEp.subarray(0, 8), 8);
  for (let i = 0; i < 4; i++) spermBuf[i] = curEp[8 + i] - 8;
  const sperm = permRank(spermBuf, 4);
  endpointCperm = cperm;
  endpointEperm = eperm;
  endpointSperm = sperm;
}

let endpointCperm = 0;
let endpointEperm = 0;
let endpointSperm = 0;

/** Copy the current phase-1 path plus its phase-2 tail out as the incumbent. */
function adoptEndpoint(depth: number): void {
  const out: number[] = [];
  for (let i = 0; i < depth; i++) out.push(sPath[i]);
  for (let i = 0; i < p2Len; i++) out.push(p2Path[i]);
  bestMoves = out;
  bestLen = out.length;
}

/**
 * Probe a G1 endpoint in the phase-2-only pass: look for a completion that beats the incumbent. Phase 2's own
 * distance is at most 18, so a completion always exists; the probe only decides whether one fits under the length
 * still worth trying, which makes failing probes cheap.
 */
function probeEndpoint(depth: number): void {
  const room = bestMoves === null ? 18 : bestLen - 1 - depth;
  if (room < 1) return;
  endpointCoords(depth);
  const h1 = T.cpermSperm[endpointCperm * 24 + endpointSperm];
  const h2 = T.epermSperm[endpointEperm * 24 + endpointSperm];
  const h = h1 > h2 ? h1 : h2;
  if (h > room) return;
  probes++;
  if (probes > probeCap) { stop = true; return; }
  const lastFace = depth === 0 ? -1 : MOVE_FACE[sPath[depth - 1]];
  for (let l = h; l <= room; l++) {
    if (dfs2(0, l, endpointCperm, endpointEperm, endpointSperm, lastFace)) {
      adoptEndpoint(depth);
      return;
    }
    if (aborted) return;
  }
}

/** Phase 1: every canonical path of exactly `target` moves, probing each G1 endpoint against the incumbent. */
function dfs1(depth: number, target: number): void {
  nodes++;
  if (nodes > nodeCap) { aborted = true; return; }
  const tw = sTwist[depth];
  const fl = sFlip[depth];
  const sl = sSlice[depth];
  if (tw === 0 && fl === 0 && sl === SOLVED_SLICE) {
    if (depth === target) probeEndpoint(depth);
    return;
  }
  if (depth === target) return;
  const h1 = T.twistSlice[tw * 495 + sl];
  const h2 = T.flipSlice[fl * 495 + sl];
  if (depth + (h1 > h2 ? h1 : h2) > target) return;

  const lastFace = depth === 0 ? -1 : MOVE_FACE[sPath[depth - 1]];
  const moves = ALLOWED[lastFace + 1];
  for (let mi = 0; mi < moves.length; mi++) {
    const k = moves[mi];
    sTwist[depth + 1] = T.twistMove[tw * 18 + k];
    sFlip[depth + 1] = T.flipMove[fl * 18 + k];
    sSlice[depth + 1] = T.sliceMove[sl * 18 + k];
    sPath[depth] = k;
    dfs1(depth + 1, target);
    if (aborted || stop) return;
  }
}

function seedAxis(cp: Int8Array, co: Int8Array, ep: Int8Array, eo: Int8Array): void {
  for (let i = 0; i < 8; i++) rootCp[i] = cp[i];
  for (let i = 0; i < 12; i++) rootEp[i] = ep[i];
  sTwist[0] = encodeTwist(co);
  sFlip[0] = encodeFlip(eo);
  sSlice[0] = encodeSlice(ep);
}

/**
 * The phase-2-only pass. Walks phase 1 by increasing depth and probes each G1 endpoint against the incumbent;
 * the incumbent only ever shrinks, so later endpoints are filtered by a tighter room. Returns the best it found.
 */
function runFlat(cp: Int8Array, co: Int8Array, ep: Int8Array, eo: Int8Array, cap: number, probesAllowed: number): number[] | null {
  nodeCap = cap;
  aborted = false;
  stop = false;
  nodes = 0;
  probes = 0;
  probeCap = probesAllowed;
  bestMoves = null;
  bestLen = 99;
  seedAxis(cp, co, ep, eo);

  for (let d1 = 0; d1 <= MAX_D1; d1++) {
    if (bestMoves !== null && d1 + 1 >= bestLen) break;
    dfs1(0, d1);
    if (aborted || stop) break;
  }
  return bestMoves;
}

/** Merge neighbouring turns of the same face; always safe, occasionally saves a move. */
export function cancel(moves: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (out.length > 0) {
      const last = out[out.length - 1];
      if ((last / 3 | 0) === (m / 3 | 0)) {
        const a = (last % 3) + 1;
        const b = (m % 3) + 1;
        const s = (a + b) % 4;
        out.pop();
        if (s !== 0) out.push(((m / 3) | 0) * 3 + (s === 1 ? 0 : s === 2 ? 1 : 2));
        continue;
      }
    }
    out.push(m);
  }
  return out;
}

/** Replay a candidate on the real cube state. Only a verified sequence is ever returned. */
function verifies(state: Cube, moves: number[]): boolean {
  try {
    return isSolved(applyMoves(state, moves));
  } catch {
    return false;
  }
}

/** The inverse of a move sequence, reversed with every turn mirrored. */
function invertMoves(moves: number[]): number[] {
  const out: number[] = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const p = moves[i] % 3;
    out.push(((moves[i] / 3) | 0) * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1));
  }
  return out;
}

// The orientation the search starts from is the cube as given; the others are whole-cube rotations of it. Every
// orientation is searched the same way and with the same node budget, so the walk stays deterministic.
const ORIENT_COUNT = 4;
const ORIENTATIONS: FacePerm[] = closeOrientations(ORIENT_GENERATORS);
const AXES: FacePerm[] = ORIENTATIONS.slice(0, ORIENT_COUNT);
const AXIS_FACES: Int8Array[] = AXES.map(faceMap);

/**
 * Solve a state from several orientations, each also searched through its inverse. Every candidate is shortened, then
 * replayed on the cubie model, so a caller can never ship an answer that does not solve the cube; the shortest one
 * that verifies wins. Returns null when nothing verified.
 */
export function solve(
  cp: Int8Array,
  co: Int8Array,
  ep: Int8Array,
  eo: Int8Array,
  budget: number,
  probesAllowed: number,
): number[] | null {
  const state: Cube = { cp, co, ep, eo };
  const base = toFacelets(state);
  // Every orientation and its inverse gets an equal share, so no orientation can starve another.
  const cap = (budget / (2 * AXES.length)) | 0;

  let best: number[] | null = null;
  for (let o = 0; o < AXES.length; o++) {
    const faces = AXIS_FACES[o];
    // The first orientation is the cube as given, which needs no turning at all.
    const oriented = o === 0 ? state : fromFacelets(conjugateFacelets(base, AXES[o]));
    if (oriented === null) continue;
    const fwd = runFlat(oriented.cp, oriented.co, oriented.ep, oriented.eo, cap, probesAllowed);
    if (fwd !== null) {
      const cand = cancel(unorientMoves(fwd, faces));
      if ((best === null || cand.length < best.length) && verifies(state, cand)) best = cand;
    }
    // The inverse of the rotated cube: the same group, reached through a different search.
    const inv = invertCube(oriented);
    const rev = runFlat(inv.cp, inv.co, inv.ep, inv.eo, cap, probesAllowed);
    if (rev !== null) {
      const cand = cancel(unorientMoves(invertMoves(rev), faces));
      if ((best === null || cand.length < best.length) && verifies(state, cand)) best = cand;
    }
  }
  return best;
}
