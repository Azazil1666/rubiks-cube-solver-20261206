[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Azazil1666/rubiks-cube-solver-20261206/rank.svg?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Azazil1666/rubiks-cube-solver-20261206/reward.svg?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

# Rubik's Cube Solver

A deterministic 3×3×3 Rubik's Cube solver written in TypeScript (Node.js, stdlib only), built for the make.fun bounty [rubiks-cube-solver-01-run-20261206](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).

## How it works

Multi-orientation two-phase search: the cube is searched from four whole-cube orientations, each also through its inverse, and the shortest replayed solution is kept. The orientation is a length-preserving conjugation (permute facelets, then relabel colours), which keeps the puzzle at the same distance from solved.

Node budget and probe count are fixed counts, never clock readings, so two runs write identical answers. Malformed input still writes a well-formed empty answer.

## Files

- `main.ts` — entry point: reads `cube.txt` (54-letter facelet string), writes the move string.
- `solver.ts` — two-phase search with multi-orientation conjugation.
- `cube.ts` — cube representation and move tables.
- `tables.ts` — pruning tables.

## Practice results

- Grade-local score: **700,906** (mean 19.1 moves over 10 practice instances)
- Determinism: two runs byte-identical
- All 10 practice solutions replay to solved
- Wall time: ~9–10 s per full run (limit 60 s)

## License

MIT — see [LICENSE](LICENSE).
