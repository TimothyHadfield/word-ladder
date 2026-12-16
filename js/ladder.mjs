// Word Ladder: the pure rules (no page, no storage). Shared by the page, the online kit and the tests.
// A move changes exactly one letter of the current word and must make a word in the list (KNOWN + RARE).
// The fewest moves between two words = breadth-first search over the whole list (about 3,850 words: a few ms).
import { KNOWN, RARE, COMMON } from "./words-data.mjs";

export const LEN = 4;
const WORDS = (KNOWN + " " + RARE).split(" ").filter(Boolean);
const IDX = new Map(WORDS.map((w, i) => [w, i]));
const NK = KNOWN.split(" ").length;          // WORDS[0 .. NK-1] are KNOWN
export const COMMON_LIST = COMMON.split(" ");
const C = new Set(COMMON_LIST);
const ABC = "abcdefghijklmnopqrstuvwxyz";

export const clean = (w) => String(w == null ? "" : w).toLowerCase().replace(/[^a-z]/g, "");
export const isWord = (w) => IDX.has(clean(w));
export const isKnown = (w) => { const i = IDX.get(clean(w)); return i != null && i < NK; };
export const isCommon = (w) => C.has(clean(w));

// How many letters differ (words of the same length), and where the last difference is.
export function diff(a, b) {
  let n = 0, at = -1;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { n++; at = i; }
  return { n, at };
}
export const oneLetter = (a, b) => a.length === b.length && diff(a, b).n === 1;

// Why a move from `from` to `to` isn't allowed, or null if it is.
export function moveProblem(from, to) {
  const w = clean(to);
  if (w.length !== LEN) return "Use " + LEN + " letters.";
  if (w === from) return "Change one letter.";
  if (diff(from, w).n > 1) return "Change only one letter.";
  if (!IDX.has(w)) return w.toUpperCase() + " isn't in the word list.";
  return null;
}

export function neighbors(w) {
  const out = [];
  for (let i = 0; i < w.length; i++) for (const c of ABC) {
    if (c === w[i]) continue;
    const x = w.slice(0, i) + c + w.slice(i + 1);
    if (IDX.has(x)) out.push(x);
  }
  return out;
}

// The word graph as index lists, built once on first use.
let ADJ = null;
const adj = () => ADJ || (ADJ = WORDS.map((w) => neighbors(w).map((x) => IDX.get(x))));

// Moves from word index `from` to every word (-1 = can't get there). knownOnly: step on KNOWN words only.
function bfs(from, knownOnly) {
  const A = adj(), d = new Int16Array(WORDS.length).fill(-1), q = [from];
  d[from] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    for (const j of A[i]) if (d[j] < 0 && (!knownOnly || j < NK)) { d[j] = d[i] + 1; q.push(j); }
  }
  return d;
}
export function distances(from) {
  const d = bfs(IDX.get(clean(from))), m = new Map();
  d.forEach((k, i) => { if (k >= 0) m.set(WORDS[i], k); });
  return m;
}

// One shortest ladder [a, ..., b], or null if there is none. Where there is a choice it goes through
// words most people know (KNOWN, then COMMON), so "Show a shortest path" reads well.
export function shortestPath(a, b) {
  a = clean(a); b = clean(b);
  const ia = IDX.get(a), ib = IDX.get(b);
  if (ia == null || ib == null) return null;
  const d = bfs(ib, false);
  if (d[ia] < 0) return null;
  const dk = ia < NK && ib < NK ? bfs(ib, true) : null;
  const useK = !!dk && dk[ia] === d[ia], dist = useK ? dk : d;
  const score = (j) => (j < NK ? 2 : 0) + (C.has(WORDS[j]) ? 1 : 0);
  const path = [a];
  for (let cur = ia; cur !== ib;) {
    const want = dist[cur] - 1;
    cur = adj()[cur].filter((j) => dist[j] === want && (!useK || j < NK))
      .sort((x, y) => score(y) - score(x) || (WORDS[x] < WORDS[y] ? -1 : 1))[0];
    path.push(WORDS[cur]);
  }
  return path;
}
export const fewestMoves = (a, b) => { const p = shortestPath(a, b); return p ? p.length - 1 : -1; };

// A pair the players typed: both real words, different, and joined by some ladder.
export function checkPair(a, b) {
  a = clean(a); b = clean(b);
  if (a.length !== LEN || b.length !== LEN) return { ok: false, why: "Type two " + LEN + "-letter words." };
  for (const w of [a, b]) if (!IDX.has(w)) return { ok: false, why: w.toUpperCase() + " isn't in the word list." };
  if (a === b) return { ok: false, why: "Pick two different words." };
  const path = shortestPath(a, b);
  if (!path) return { ok: false, why: "No ladder joins " + a.toUpperCase() + " and " + b.toUpperCase() + "." };
  return { ok: true, start: a, goal: b, best: path.length - 1, path };
}

// Puzzle sizes by the fewest moves.
export const LEVELS = { easy: [4, 4], medium: [5, 5], hard: [6, 7] };
export const LEVEL_NAMES = { easy: "Easy", medium: "Medium", hard: "Hard", daily: "Daily", custom: "Your words" };

// A game-made pair: both words COMMON, the fewest moves inside the level's range, and a ladder that
// short exists through KNOWN words only (so the best possible never needs an odd word).
export function makePair(level, rng) {
  const [lo, hi] = LEVELS[level] || LEVELS.medium;
  for (let tries = 0; tries < 400; tries++) {
    const start = COMMON_LIST[Math.floor(rng() * COMMON_LIST.length)], is = IDX.get(start);
    const d = bfs(is, false), dk = bfs(is, true), goals = [];
    for (const w of COMMON_LIST) { const j = IDX.get(w), k = d[j]; if (k >= lo && k <= hi && dk[j] === k) goals.push(w); }
    if (!goals.length) continue;
    const goal = goals[Math.floor(rng() * goals.length)];
    return { start, goal, best: d[IDX.get(goal)] };
  }
  throw new Error("No pair found.");
}

// The Daily pair: the same for everyone on the same local date ("YYYY-MM-DD"), Medium size.
export function seededRng(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  let t = h;
  return () => { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
export const dailyPair = (day) => makePair("medium", seededRng("word-ladder:" + day));
export function localDay(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

// Stars against the fewest possible: 3 = best possible, 2 = up to 2 more, 1 = finished.
// Daily streak: how many days in a row (local "YYYY-MM-DD" days) end today, or yesterday when today
// isn't played yet (the streak is still alive until today ends).
export function dailyStreak(days, today) {
  const done = new Set(days || []);
  const prev = (day) => { const [y, m, d] = day.split("-").map(Number); return localDay(new Date(y, m - 1, d - 1, 12)); };
  let day = done.has(today) ? today : prev(today), n = 0;
  while (done.has(day)) { n++; day = prev(day); }
  return n;
}

export const stars = (moves, best) => (moves <= best ? 3 : moves <= best + 2 ? 2 : 1);
