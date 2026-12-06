// SPDX-License-Identifier: MIT
// cube.ts — the cubie model.
//
// Everything here is derived from the geometry of the cube rather than copied from a table: each of the 54 facelets
// gets an integer (x, y, z) point and an outward normal, and the six face turns are 90 degree rotations of that
// geometry. From those facelet permutations the six cubie transforms are read off the solved cube, so the model and
// the facelet string can never drift apart.

export const FACES = 'URFDLB';

/** The face index of a facelet letter. */
export function letterIndex(ch: number): number {
  return (ch === 85 ? 0 : ch === 82 ? 1 : ch === 70 ? 2 : ch === 68 ? 3 : ch === 76 ? 4 : 5);
}
export const SOLVED_FACELETS = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

// Normals of the six faces, indexed like FACES.
const N_X = [0, 1, 0, 0, -1, 0];
const N_Y = [1, 0, 0, -1, 0, 0];
const N_Z = [0, 0, 1, 0, 0, -1];

// Facelet cell centres. Face f, row r (0..2), column c (0..2).
function cellPos(f: number, r: number, c: number, out: Int8Array): void {
  if (f === 0) { out[0] = c - 1; out[1] = 1; out[2] = r - 1; }
  else if (f === 1) { out[0] = 1; out[1] = 1 - r; out[2] = 1 - c; }
  else if (f === 2) { out[0] = c - 1; out[1] = 1 - r; out[2] = 1; }
  else if (f === 3) { out[0] = c - 1; out[1] = -1; out[2] = 1 - r; }
  else if (f === 4) { out[0] = -1; out[1] = 1 - r; out[2] = c - 1; }
  else { out[0] = 1 - c; out[1] = 1 - r; out[2] = -1; }
}

// The inverse of cellPos: which (row, column) of face f is this point on that face.
function cellRowCol(f: number, x: number, y: number, z: number): number {
  let r: number;
  let c: number;
  if (f === 0) { r = z + 1; c = x + 1; }
  else if (f === 1) { r = 1 - y; c = 1 - z; }
  else if (f === 2) { r = 1 - y; c = x + 1; }
  else if (f === 3) { r = 1 - z; c = x + 1; }
  else if (f === 4) { r = 1 - y; c = z + 1; }
  else { r = 1 - y; c = 1 - x; }
  return 9 * f + 3 * r + c;
}

// A 90 degree clockwise turn of face f, as seen from outside that face.
function rotate(f: number, x: number, y: number, z: number, out: Int8Array): void {
  if (f === 0) { out[0] = -z; out[1] = y; out[2] = x; }
  else if (f === 1) { out[0] = x; out[1] = z; out[2] = -y; }
  else if (f === 2) { out[0] = y; out[1] = -x; out[2] = z; }
  else if (f === 3) { out[0] = z; out[1] = y; out[2] = -x; }
  else if (f === 4) { out[0] = x; out[1] = -z; out[2] = y; }
  else { out[0] = -y; out[1] = x; out[2] = z; }
}

// --- corner and edge slots -------------------------------------------------------------------------------------
//
// A corner sits at a point with three coordinates all +-1; its three facelets are the three faces meeting there. The
// order matters only because it defines the orientation number, but it must be fixed: U or D first, then the two side
// faces going counter-clockwise around the U/D axis (clockwise for the D corners).

const CORNER_XYZ = [
  [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
  [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],
];
const CORNER_PIECE = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];

const EDGE_XYZ = [
  [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
  [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
  [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],
];
const EDGE_PIECE = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function cornerFaces(x: number, y: number, z: number): number[] {
  const up = y > 0;
  const first = up ? 0 : 3;
  let a: number;
  let b: number;
  if (up) {
    if (x > 0 && z > 0) { a = 1; b = 2; }
    else if (x < 0 && z > 0) { a = 2; b = 4; }
    else if (x < 0 && z < 0) { a = 4; b = 5; }
    else { a = 5; b = 1; }
  } else {
    if (x > 0 && z > 0) { a = 2; b = 1; }
    else if (x < 0 && z > 0) { a = 4; b = 2; }
    else if (x < 0 && z < 0) { a = 5; b = 4; }
    else { a = 1; b = 5; }
  }
  return [first, a, b];
}

function edgeFaces(x: number, y: number, z: number): number[] {
  if (y !== 0) {
    const first = y > 0 ? 0 : 3;
    let other: number;
    if (x > 0) other = 1;
    else if (x < 0) other = 4;
    else if (z > 0) other = 2;
    else other = 5;
    return [first, other];
  }
  const zf = z > 0 ? 2 : 5;
  const xf = x > 0 ? 1 : 4;
  return [zf, xf];
}

/** The three facelet indices of corner slot i, in the order that defines its orientation. */
export const CORNER_FACELET: number[][] = CORNER_XYZ.map((p) => {
  const fs = cornerFaces(p[0], p[1], p[2]);
  return fs.map((f) => cellRowCol(f, p[0], p[1], p[2]));
});

/** The two facelet indices of edge slot i, in the order that defines its orientation. */
export const EDGE_FACELET: number[][] = EDGE_XYZ.map((p) => {
  const fs = edgeFaces(p[0], p[1], p[2]);
  return fs.map((f) => cellRowCol(f, p[0], p[1], p[2]));
});

// --- the 18 face turns as cubie transforms ---------------------------------------------------------------------

/** A cubie state: cp/co the eight corners, ep/eo the twelve edges. */
export type Cube = {
  cp: Int8Array;
  co: Int8Array;
  ep: Int8Array;
  eo: Int8Array;
};

export function solvedCube(): Cube {
  const cp = new Int8Array(8);
  const co = new Int8Array(8);
  const ep = new Int8Array(12);
  const eo = new Int8Array(12);
  for (let i = 0; i < 8; i++) cp[i] = i;
  for (let i = 0; i < 12; i++) ep[i] = i;
  return { cp, co, ep, eo };
}

/** The facelet string of a state. */
export function toFacelets(c: Cube): string {
  const out = new Array<string>(54);
  for (let f = 0; f < 6; f++) out[9 * f + 4] = FACES[f];
  for (let i = 0; i < 8; i++) {
    const piece = CORNER_PIECE[c.cp[i]];
    const slot = CORNER_FACELET[i];
    for (let n = 0; n < 3; n++) out[slot[(n + c.co[i]) % 3]] = piece[n];
  }
  for (let i = 0; i < 12; i++) {
    const piece = EDGE_PIECE[c.ep[i]];
    const slot = EDGE_FACELET[i];
    for (let n = 0; n < 2; n++) out[slot[(n + c.eo[i]) % 2]] = piece[n];
  }
  return out.join('');
}

/** The cube a facelet string names, or null when it names nothing a real cube can be. */
export function fromFacelets(s: string): Cube | null {
  if (typeof s !== 'string' || s.length !== 54) return null;
  for (let i = 0; i < 54; i++) {
    const ch = s.charCodeAt(i);
    if (ch !== 85 && ch !== 82 && ch !== 70 && ch !== 68 && ch !== 76 && ch !== 66) return null; // U R F D L B
  }
  for (let f = 0; f < 6; f++) if (s[9 * f + 4] !== FACES[f]) return null;
  const c = solvedCube();
  for (let i = 0; i < 8; i++) {
    const slot = CORNER_FACELET[i];
    let ori = 0;
    while (ori < 3) {
      const ch = s[slot[ori]];
      if (ch === 'U' || ch === 'D') break;
      ori++;
    }
    if (ori === 3) return null;
    const a = s[slot[ori]];
    const b = s[slot[(ori + 1) % 3]];
    const d = s[slot[(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) if (CORNER_PIECE[k] === a + b + d) { j = k; break; }
    if (j < 0) return null;
    c.cp[i] = j;
    c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const slot = EDGE_FACELET[i];
    const a = s[slot[0]];
    const b = s[slot[1]];
    let j = -1;
    let o = 0;
    for (let k = 0; k < 12; k++) if (EDGE_PIECE[k] === a + b) { j = k; break; }
    if (j < 0) {
      for (let k = 0; k < 12; k++) if (EDGE_PIECE[k] === b + a) { j = k; break; }
      o = 1;
    }
    if (j < 0) return null;
    c.ep[i] = j;
    c.eo[i] = o;
  }
  // A round trip rejects repeated pieces and impossible orientation parities in one go.
  if (toFacelets(c) !== s) return null;
  return c;
}

/** The facelet permutation of each of the 18 moves: destination[j] = i means the facelet at i lands at j. */
function buildMovePerms(): Int32Array[] {
  const index = new Map<number, number>();
  const px = new Int8Array(54);
  const py = new Int8Array(54);
  const pz = new Int8Array(54);
  const nx = new Int8Array(54);
  const ny = new Int8Array(54);
  const nz = new Int8Array(54);
  const tmp = new Int8Array(3);
  for (let f = 0; f < 6; f++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const i = 9 * f + 3 * r + c;
        cellPos(f, r, c, tmp);
        px[i] = tmp[0]; py[i] = tmp[1]; pz[i] = tmp[2];
        nx[i] = N_X[f]; ny[i] = N_Y[f]; nz[i] = N_Z[f];
        index.set(((tmp[0] + 1) * 9 + (tmp[1] + 1) * 3 + (tmp[2] + 1)) * 49 +
          ((N_X[f] + 1) * 9 + (N_Y[f] + 1) * 3 + (N_Z[f] + 1)), i);
      }
    }
  }
  const perms: Int32Array[] = [];
  // Face f turns the layer whose coordinate on that face's axis equals its sign; every other facelet stays put.
  const axis = [1, 0, 2, 1, 0, 2];
  const sign = [1, 1, 1, -1, -1, -1];
  for (let face = 0; face < 6; face++) {
    const dest = new Int32Array(54);
    for (let i = 0; i < 54; i++) {
      const ax0 = axis[face];
      const onLayer = (ax0 === 0 ? px[i] : ax0 === 1 ? py[i] : pz[i]) === sign[face];
      if (!onLayer) { dest[i] = i; continue; }
      let x = px[i];
      let y = py[i];
      let z = pz[i];
      let ax = nx[i];
      let ay = ny[i];
      let az = nz[i];
      rotate(face, x, y, z, tmp);
      x = tmp[0]; y = tmp[1]; z = tmp[2];
      rotate(face, ax, ay, az, tmp);
      ax = tmp[0]; ay = tmp[1]; az = tmp[2];
      const key = ((x + 1) * 9 + (y + 1) * 3 + (z + 1)) * 49 + ((ax + 1) * 9 + (ay + 1) * 3 + (az + 1));
      const j = index.get(key);
      if (j === undefined) throw new Error('geometry');
      dest[i] = j;
    }
    perms.push(dest);
  }
  return perms;
}

const MOVE_PERMS = buildMovePerms();

/** The 18 moves as cubie transforms (move = face * 3 + power, power 0 a quarter turn, 1 a half, 2 a counter turn). */
export const MOVES: Cube[] = (() => {
  const out: Cube[] = [];
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    const times = (m % 3) + 1;
    let cur: string[] = SOLVED_FACELETS.split('');
    for (let t = 0; t < times; t++) {
      const next = new Array<string>(54);
      const dest = MOVE_PERMS[face];
      for (let i = 0; i < 54; i++) next[dest[i]] = cur[i];
      cur = next;
    }
    const c = fromFacelets(cur.join(''));
    if (c === null) throw new Error('move model ' + m);
    out.push(c);
  }
  return out;
})();

/** The name of move number m: U, U2, U', R, ... */
export function moveName(m: number): string {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

/** The inverse of move number m. */
export function invertMove(m: number): number {
  const p = m % 3;
  return (((m / 3) | 0) * 3) + (p === 0 ? 2 : p === 2 ? 0 : 1);
}

/** The opposite face of a face index (U<->D, R<->L, F<->B). */
export const OPPOSITE = [3, 4, 5, 0, 1, 2];

// --- coordinates ---------------------------------------------------------------------------------------------

const F3 = [1, 3, 9, 27, 81, 243, 729];

/** Corner orientation, 0..2186. */
export function encodeTwist(co: Int8Array): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v += co[i] * F3[6 - i];
  return v;
}

export function decodeTwist(v: number, co: Int8Array): void {
  let s = 0;
  for (let i = 0; i < 7; i++) {
    const d = F3[6 - i];
    const q = (v / d) | 0;
    co[i] = q;
    v -= q * d;
    s += q;
  }
  co[7] = (3 - (s % 3)) % 3;
}

/** Edge orientation, 0..2047. */
export function encodeFlip(eo: Int8Array): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = v * 2 + eo[i];
  return v;
}

export function decodeFlip(v: number, eo: Int8Array): void {
  let s = 0;
  for (let i = 10; i >= 0; i--) {
    eo[i] = v & 1;
    s += eo[i];
    v >>= 1;
  }
  eo[11] = s & 1;
}

// The 495 four-element subsets of the twelve edge slots, in colex order, plus a lookup.
const SLICE_MASK: Int32Array = (() => {
  const masks = new Int32Array(495);
  let k = 0;
  for (let a = 0; a < 12; a++) {
    for (let b = a + 1; b < 12; b++) {
      for (let c = b + 1; c < 12; c++) {
        for (let d = c + 1; d < 12; d++) {
          masks[k++] = (1 << a) | (1 << b) | (1 << c) | (1 << d);
        }
      }
    }
  }
  return masks;
})();

const SLICE_INDEX: Int16Array = (() => {
  const idx = new Int16Array(4096);
  for (let i = 0; i < 495; i++) idx[SLICE_MASK[i]] = i;
  return idx;
})();

/** Which four slots hold the four middle-layer edges (those with index 8..11), 0..494. */
export function encodeSlice(ep: Int8Array): number {
  let mask = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) mask |= 1 << i;
  return SLICE_INDEX[mask];
}

/** The slice coordinate of the solved cube. The ranking is over all four-subsets, so this is not 0. */
export const SOLVED_SLICE: number = (() => {
  let mask = 0;
  for (let i = 8; i < 12; i++) mask |= 1 << i;
  return SLICE_INDEX[mask];
})();

export function decodeSlice(v: number, ep: Int8Array): void {
  const mask = SLICE_MASK[v];
  let next = 0;
  let slice = 8;
  for (let i = 0; i < 12; i++) {
    if (mask & (1 << i)) ep[i] = slice++;
    else ep[i] = next++;
  }
}

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

/** Lexicographic rank of a permutation of 0..n-1. */
export function permRank(p: Int8Array, n: number): number {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    const pi = p[i];
    for (let j = i + 1; j < n; j++) if (p[j] < pi) c++;
    r += c * FACT[n - 1 - i];
  }
  return r;
}

const UNRANK_AVAIL = new Int8Array(12);

export function permUnrank(r: number, n: number, out: Int8Array): void {
  for (let i = 0; i < n; i++) UNRANK_AVAIL[i] = i;
  let len = n;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = (r / f) | 0;
    r -= d * f;
    out[i] = UNRANK_AVAIL[d];
    for (let k = d; k < len - 1; k++) UNRANK_AVAIL[k] = UNRANK_AVAIL[k + 1];
    len--;
  }
}

/** Rank of the corner permutation. */
export function encodeCperm(cp: Int8Array): number {
  return permRank(cp, 8);
}

/** Rank of the eight U/D-layer edge positions (0..7), which in the solved subgroup hold edges 0..7. */
export function encodeEperm(ep: Int8Array): number {
  const tmp = new Int8Array(8);
  for (let i = 0; i < 8; i++) tmp[i] = ep[i];
  return permRank(tmp, 8);
}

/** Rank of the four middle-layer edge positions (8..11), which hold edges 8..11. */
export function encodeSperm(ep: Int8Array): number {
  const tmp = new Int8Array(4);
  for (let i = 0; i < 4; i++) tmp[i] = ep[8 + i] - 8;
  return permRank(tmp, 4);
}

/** Is the state in the phase-2 subgroup: everything oriented and the middle layer edges home? */
export function inG1(c: Cube): boolean {
  for (let i = 0; i < 8; i++) if (c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.eo[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if ((c.ep[i] >= 8) !== (i >= 8)) return false;
  return true;
}

export function isSolved(c: Cube): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

/** This state times a move (the move applied after it). */
export function applyMove(c: Cube, m: Cube): void {
  const cp = c.cp;
  const co = c.co;
  const ep = c.ep;
  const eo = c.eo;
  const ncp = new Int8Array(8);
  const nco = new Int8Array(8);
  const nep = new Int8Array(12);
  const neo = new Int8Array(12);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    ncp[to] = cp[from];
    nco[to] = (co[from] + m.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    nep[to] = ep[from];
    neo[to] = (eo[from] + m.eo[to]) % 2;
  }
  c.cp = ncp; c.co = nco; c.ep = nep; c.eo = neo;
}

/** The state after a list of move numbers. */
export function applyMoves(c: Cube, moves: number[]): Cube {
  const out: Cube = { cp: Int8Array.from(c.cp), co: Int8Array.from(c.co), ep: Int8Array.from(c.ep), eo: Int8Array.from(c.eo) };
  for (let i = 0; i < moves.length; i++) applyMove(out, MOVES[moves[i]]);
  return out;
}

/** The group inverse of a state. */
export function invertCube(c: Cube): Cube {
  const cp = new Int8Array(8);
  const co = new Int8Array(8);
  const ep = new Int8Array(12);
  const eo = new Int8Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = (2 - c.eo[i]) % 2; }
  return { cp, co, ep, eo };
}

// --- whole-cube orientations --------------------------------------------------------------------------------
//
// The same geometry turns one face; turned on every facelet at once it rotates the whole cube, and the three such
// rotations generate the twenty-four orientations. Each is a relabelling of the same puzzle, so it is at exactly the
// same distance from solved: a search can run from several of them and keep the shortest answer.

const ROT_GEN: Int32Array[] = (() => {
  const perms: Int32Array[] = [];
  const tmp = new Int8Array(3);
  const pos = new Int8Array(54 * 3);
  const nor = new Int8Array(54 * 3);
  for (let f = 0; f < 6; f++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const i = 9 * f + 3 * r + c;
        cellPos(f, r, c, tmp);
        pos[3 * i] = tmp[0]; pos[3 * i + 1] = tmp[1]; pos[3 * i + 2] = tmp[2];
        nor[3 * i] = N_X[f]; nor[3 * i + 1] = N_Y[f]; nor[3 * i + 2] = N_Z[f];
      }
    }
  }
  const index = new Map<number, number>();
  for (let i = 0; i < 54; i++) {
    index.set(((pos[3 * i] + 1) * 9 + (pos[3 * i + 1] + 1) * 3 + (pos[3 * i + 2] + 1)) * 49 +
      ((nor[3 * i] + 1) * 9 + (nor[3 * i + 1] + 1) * 3 + (nor[3 * i + 2] + 1)), i);
  }
  // One generator per axis, taken from a face on that axis.
  for (const face of [0, 1, 2]) {
    const dest = new Int32Array(54);
    for (let i = 0; i < 54; i++) {
      rotate(face, pos[3 * i], pos[3 * i + 1], pos[3 * i + 2], tmp);
      const x = tmp[0]; const y = tmp[1]; const z = tmp[2];
      rotate(face, nor[3 * i], nor[3 * i + 1], nor[3 * i + 2], tmp);
      const key = ((x + 1) * 9 + (y + 1) * 3 + (z + 1)) * 49 + ((tmp[0] + 1) * 9 + (tmp[1] + 1) * 3 + (tmp[2] + 1));
      const j = index.get(key);
      if (j === undefined) throw new Error('rotation geometry');
      dest[i] = j;
    }
    perms.push(dest);
  }
  return perms;
})();

/** A facelet permutation: applied to a string s it gives t with t[p[i]] = s[i]. */
export type FacePerm = Int32Array;

/** The three generators that make the twenty-four whole-cube orientations. */
export const ORIENT_GENERATORS: FacePerm[] = ROT_GEN;

/** Close the three generators under composition: every orientation exactly once. */
export function closeOrientations(gens: FacePerm[]): FacePerm[] {
  const seen = new Map<string, FacePerm>();
  const out: FacePerm[] = [];
  const push = (p: FacePerm) => {
    const key = p.join(',');
    if (seen.has(key)) return false;
    seen.set(key, p);
    out.push(p);
    return true;
  };
  push(Int32Array.from({ length: 54 }, (_, i) => i));
  for (let head = 0; head < out.length; head++) {
    const p = out[head];
    for (let g = 0; g < gens.length; g++) {
      const q = gens[g];
      const r = new Int32Array(54);
      for (let i = 0; i < 54; i++) r[i] = q[p[i]];
      push(r);
    }
  }
  return out;
}

/** Which original face each face of a rotated cube is: newFace -> oldFace. */
export function faceMap(p: FacePerm): Int8Array {
  const out = new Int8Array(6);
  for (let f = 0; f < 6; f++) out[(p[9 * f + 4] / 9) | 0] = f;
  return out;
}

/** Turn a solution found in a rotated cube back into a solution of the original. */
export function unorientMoves(moves: number[], faces: Int8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    out.push(faces[(m / 3) | 0] * 3 + (m % 3));
  }
  return out;
}

/**
 * The cube seen from a turned orientation, as a facelet string.
 *
 * A whole-cube rotation moves every piece, but the resulting string is not in the order fromFacelets reads. The
 * length-preserving form of the same idea is the conjugation: move the facelets, then rename the colours so each
 * face position's centre is the one fromFacelets expects. This is the same cube up to a relabelling, so it is at the
 * same distance from solved and any solution of it turns back into a solution of the original (see unorientMoves).
 */
export function conjugateFacelets(s: string, p: FacePerm): string {
  const at = new Int32Array(54);
  for (let i = 0; i < 54; i++) at[p[i]] = i;
  const rename = new Int8Array(6);
  for (let f = 0; f < 6; f++) {
    // The colour that lands on face f's centre must become FACES[f].
    rename[letterIndex(s.charCodeAt(at[9 * f + 4]))] = f;
  }
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[p[i]] = FACES[rename[letterIndex(s.charCodeAt(i))]];
  return out.join('');
}

/** A move string (whitespace separated) as move numbers. */
export function formatMoves(moves: number[]): string {
  let s = '';
  for (let i = 0; i < moves.length; i++) s += (i === 0 ? '' : ' ') + moveName(moves[i]);
  return s;
}
