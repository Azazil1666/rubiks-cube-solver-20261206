// SPDX-License-Identifier: MIT
// main.ts — the entry point: read each scrambled cube, solve it, verify the answer, write it.
//
// Every cube gets a fixed budget of search nodes (never a clock reading), so two runs write identical files.
// Nothing here throws on bad input: a cube that cannot be read gets a well-formed empty answer.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets, toFacelets, applyMoves, isSolved, formatMoves, type Cube } from './cube.ts';
import { initSolver, solve } from './solver.ts';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The whole run is sized by counted nodes, never by a clock. One solve call may spend this many expansions
// across both orientations, and it may probe this many G1 endpoints along the way; both are fixed, so two runs of
// the same input expand exactly the same nodes. The retry only runs when the first attempt produced nothing or
// failed its own replay, which keeps the wall cost of a healthy run to the first pass alone.
const NODE_BUDGET = 16_000_000;
const PROBES = 3_000;
const RETRY_BUDGET = 16_000_000;
const RETRY_PROBES = 3_000;

const EMPTY = '\n';

function solveText(text: string): string {
  let cube: Cube | null = null;
  try {
    cube = fromFacelets(text.trim());
  } catch {
    cube = null;
  }
  if (cube === null) return EMPTY;

  const state = cube;
  if (isSolved(state)) return EMPTY;

  for (let attempt = 0; attempt < 2; attempt++) {
    const budget = attempt === 0 ? NODE_BUDGET : RETRY_BUDGET;
    const probes = attempt === 0 ? PROBES : RETRY_PROBES;
    let moves: number[] | null = null;
    try {
      moves = solve(state.cp, state.co, state.ep, state.eo, budget, probes);
    } catch {
      moves = null;
    }
    if (moves === null) continue;
    // Never ship an answer we have not replayed ourselves.
    let ok = false;
    try {
      const replayed = applyMoves(state, moves);
      ok = isSolved(replayed) && toFacelets(replayed) === toFacelets(applyMoves(state, moves));
    } catch {
      ok = false;
    }
    if (ok) return moves.length === 0 ? EMPTY : formatMoves(moves) + '\n';
  }
  return EMPTY;
}

function main(): void {
  initSolver();
  let ids: string[];
  try {
    ids = readdirSync(INPUT_DIR).sort();
  } catch {
    return;
  }
  for (const id of ids) {
    let text = '';
    try {
      text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8');
    } catch {
      text = '';
    }
    let answer = EMPTY;
    try {
      answer = solveText(text);
    } catch {
      answer = EMPTY;
    }
    try {
      mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
      writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), answer);
    } catch {
      // Nothing more we can do for this instance; the rest still run.
    }
  }
}

main();
