// The rules: one-letter check, word check, shortest path, no path, generator, daily pair.
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../js/ladder.mjs";

// A ladder is fine if every step changes one letter and every word is in the list.
const okLadder = (p) => p.every((w, i) => L.isWord(w) && (i === 0 || L.oneLetter(p[i - 1], w)));

// Independent of the game's graph: plain BFS with string neighbours and isWord only.
function naiveFewest(a, b) {
  const seen = new Set([a]); let layer = [a], k = 0;
  while (layer.length) {
    if (layer.includes(b)) return k;
    const next = [];
    for (const w of layer) for (let i = 0; i < 4; i++) for (let c = 97; c < 123; c++) {
      const x = w.slice(0, i) + String.fromCharCode(c) + w.slice(i + 1);
      if (!seen.has(x) && L.isWord(x)) { seen.add(x); next.push(x); }
    }
    layer = next; k++;
  }
  return -1;
}
// Lower bound check by hand-style search: can the letters be changed once each, in some order?
function permsReach(a, b) {
  const pos = [0, 1, 2, 3].filter((i) => a[i] !== b[i]);
  const go = (w, left) => !left.length || left.some((i) => { const x = w.slice(0, i) + b[i] + w.slice(i + 1); return L.isWord(x) && go(x, left.filter((j) => j !== i)); });
  return go(a, pos);
}

test("one-letter check and move problems", () => {
  assert.equal(L.oneLetter("cold", "cord"), true);
  assert.equal(L.oneLetter("cold", "card"), false);
  assert.equal(L.oneLetter("cold", "cold"), false);
  assert.equal(L.oneLetter("cold", "colds"), false);
  assert.equal(L.oneLetter("cold", "cords"), false, "a longer word is never one letter away");
  assert.equal(L.moveProblem("cold", "cord"), null);
  assert.equal(L.moveProblem("cold", "CORD"), null);
  assert.equal(L.moveProblem("cold", "card"), "Change only one letter.");
  assert.equal(L.moveProblem("cold", "cold"), "Change one letter.");
  assert.equal(L.moveProblem("cold", "cod"), "Use 4 letters.");
  assert.equal(L.moveProblem("cold", "colx"), "COLX isn't in the word list.");
  assert.equal(L.moveProblem("cold", "xold"), "XOLD isn't in the word list.");
});

test("word check: real words in, made-up and offensive words out", () => {
  for (const w of ["cold", "cord", "card", "ward", "warm", "lave", "goad", "tech", "Fest"]) assert.equal(L.isWord(w), true, w);
  for (const w of ["xyzq", "aaaa", "cldo", "fuck", "shit", "heil", "col", "colder"]) assert.equal(L.isWord(w), false, w);
  for (const w of L.COMMON_LIST) assert.ok(L.isKnown(w), w + " common but not known");
  assert.ok(L.COMMON_LIST.length > 500 && L.COMMON_LIST.length < 800, "common list size " + L.COMMON_LIST.length);
});

test("shortest paths match hand-checked ladders", () => {
  // COLD-CORD-CARD-WARD-WARM: all four letters differ, so 4 is also the least possible.
  assert.equal(L.fewestMoves("cold", "warm"), 4);
  // LOVE-LAVE-LATE-HATE (3 letters differ).
  assert.equal(L.fewestMoves("love", "hate"), 3);
  // LEAD-LOAD-GOAD-GOLD (3 letters differ).
  assert.equal(L.fewestMoves("lead", "gold"), 3);
  // Carroll's own HEAD-HEAL-TEAL-TELL-TALL-TAIL (Doublets, 1879) is 5; no order of 4 single changes works.
  assert.equal(permsReach("head", "tail"), false);
  assert.equal(L.fewestMoves("head", "tail"), 5);
  assert.equal(L.fewestMoves("cold", "cord"), 1);
  assert.equal(L.fewestMoves("cold", "cold"), 0);
  for (const [a, b, n] of [["cold", "warm", 4], ["love", "hate", 3], ["lead", "gold", 3], ["head", "tail", 5]]) {
    const p = L.shortestPath(a, b);
    assert.equal(p.length - 1, n); assert.equal(p[0], a); assert.equal(p.at(-1), b); assert.ok(okLadder(p), p.join(">"));
    assert.equal(L.fewestMoves(b, a), n, "same both ways");
  }
  assert.deepEqual(L.shortestPath("cold", "warm"), ["cold", "cord", "card", "ward", "warm"]);
});

test("shortest path agrees with a plain search on 30 random pairs", () => {
  const rng = L.seededRng("check");
  for (let k = 0; k < 30; k++) {
    const a = L.COMMON_LIST[Math.floor(rng() * L.COMMON_LIST.length)], b = L.COMMON_LIST[Math.floor(rng() * L.COMMON_LIST.length)];
    const p = L.shortestPath(a, b), n = naiveFewest(a, b);
    assert.equal(p ? p.length - 1 : -1, n, a + ">" + b);
    if (p) assert.ok(okLadder(p), p.join(">"));
  }
});

test("no path is found and said", () => {
  // ENVY: no word is one letter away (?NVY, E?VY, EN?Y, ENV? are all not words).
  assert.deepEqual(L.neighbors("envy"), []);
  assert.equal(L.shortestPath("envy", "cold"), null);
  assert.equal(L.fewestMoves("cold", "envy"), -1);
  assert.deepEqual(L.checkPair("envy", "cold"), { ok: false, why: "No ladder joins ENVY and COLD." });
  assert.deepEqual(L.checkPair("cold", "wxyz"), { ok: false, why: "WXYZ isn't in the word list." });
  assert.deepEqual(L.checkPair("cold", "war"), { ok: false, why: "Type two 4-letter words." });
  assert.deepEqual(L.checkPair("cold", "COLD"), { ok: false, why: "Pick two different words." });
  const c = L.checkPair(" Cold ", "WARM");
  assert.equal(c.ok, true); assert.equal(c.best, 4); assert.equal(c.start, "cold");
});

test("the generator makes only connected common pairs of the right size", () => {
  const rng = L.seededRng("gen");
  for (const [lv, [lo, hi]] of Object.entries(L.LEVELS)) {
    for (let k = 0; k < 8; k++) {
      const p = L.makePair(lv, rng);
      assert.ok(L.isCommon(p.start) && L.isCommon(p.goal), lv + " " + p.start + ">" + p.goal);
      assert.notEqual(p.start, p.goal);
      const n = naiveFewest(p.start, p.goal);
      assert.equal(p.best, n, "best is the true fewest");
      assert.ok(n >= lo && n <= hi, lv + " " + n);
      const path = L.shortestPath(p.start, p.goal);
      assert.ok(path.every((w) => L.isKnown(w)), "best path in known words: " + path.join(">"));
    }
  }
  assert.deepEqual(L.LEVELS, { easy: [4, 4], medium: [5, 5], hard: [6, 7] });
});

test("the daily pair is the same all day and changes by date", () => {
  const a = L.dailyPair("2026-12-16"), b = L.dailyPair("2026-12-16");
  assert.deepEqual(a, b);
  // Pinned: if this changes, everyone's Daily for that date changed (word list or generator edited).
  assert.deepEqual(a, { start: "gift", goal: "hope", best: 5 });
  const days = ["2026-12-17", "2026-12-18", "2026-12-19", "2027-01-01"].map((d) => L.dailyPair(d).start + L.dailyPair(d).goal);
  assert.ok(new Set(days.concat([a.start + a.goal])).size >= 4, "different days, different pairs");
  assert.equal(L.localDay(new Date(2026, 11, 6, 23, 59)), "2026-12-06");
  assert.equal(L.localDay(new Date(2027, 0, 1, 0, 1)), "2027-01-01");
});

test("stars against the best possible", () => {
  assert.equal(L.stars(4, 4), 3);
  assert.equal(L.stars(5, 4), 2);
  assert.equal(L.stars(6, 4), 2);
  assert.equal(L.stars(7, 4), 1);
});
