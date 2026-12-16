// The game in the online kit's shape: turns, moves, undo, win, next puzzle, computer seats.
import test from "node:test";
import assert from "node:assert/strict";
import { game } from "../js/game.mjs";
import { seededRng, shortestPath } from "../js/ladder.mjs";

const two = [{ kind: "human", name: "Ana" }, { kind: "human", name: "Ben" }];
const play = (s, seat, a) => game.apply(JSON.parse(JSON.stringify(s)), seat, a, seededRng("t"));

test("one player: moves, undo, win against the best possible", () => {
  let s = game.setup(1, { level: "custom", start: "cold", goal: "warm" }, seededRng("a"), [{ kind: "human", name: "Me" }]);
  assert.equal(s.best, 4); assert.deepEqual(game.toAct(s), [0]);
  s = play(s, 0, { t: "move", w: "bold" });
  s = play(s, 0, { t: "undo" });
  assert.equal(s.moves, 1, "an undone move still counts"); assert.equal(s.undos, 1);
  assert.deepEqual(s.ladder.map((r) => r.w), ["cold"]);
  for (const w of ["cord", "card", "ward"]) s = play(s, 0, { t: "move", w });
  assert.equal(s.won, false);
  assert.equal(game.publicView(s).path, null, "the shortest path stays hidden until the end");
  s = play(s, 0, { t: "move", w: "WARM" });
  assert.equal(s.won, true); assert.equal(s.moves, 5); assert.equal(s.ladder.length, 5);
  assert.deepEqual(s.ladder.map((r) => r.at), [-1, 2, 1, 0, 3], "the changed letter of each row");
  assert.deepEqual(game.publicView(s).path, ["cold", "cord", "card", "ward", "warm"]);
  assert.throws(() => play(s, 0, { t: "move", w: "worm" }), /finished/);
});

test("bad moves are refused with the reason and change nothing", () => {
  const s = game.setup(1, { start: "cold", goal: "warm" }, seededRng("a"), [{ kind: "human" }]);
  assert.throws(() => play(s, 0, { t: "move", w: "card" }), /Change only one letter/);
  assert.throws(() => play(s, 0, { t: "move", w: "colx" }), /COLX isn't in the word list/);
  assert.throws(() => play(s, 0, { t: "undo" }), /Nothing to undo/);
  assert.equal(s.moves, 0);
  assert.throws(() => game.setup(1, { start: "envy", goal: "cold" }, seededRng("a"), [{ kind: "human" }]), /No ladder joins/);
});

test("two players take turns on one shared ladder", () => {
  let s = game.setup(2, { start: "cold", goal: "warm" }, seededRng("a"), two);
  assert.deepEqual(game.toAct(s), [0]);
  assert.throws(() => play(s, 1, { t: "move", w: "cord" }), /Not your turn/);
  s = play(s, 0, { t: "move", w: "cord" });
  assert.deepEqual(game.toAct(s), [1]);
  s = play(s, 1, { t: "undo" });
  assert.deepEqual(game.toAct(s), [1], "undo doesn't pass the turn");
  s = play(s, 1, { t: "move", w: "cord" });
  assert.deepEqual(game.toAct(s), [0]);
  assert.deepEqual(s.ladder.map((r) => r.by), [-1, 1]);
  for (const [seat, w] of [[0, "card"], [1, "ward"], [0, "warm"]]) s = play(s, seat, { t: "move", w });
  assert.equal(s.won, true); assert.equal(s.moves, 5, "shared count");
  assert.deepEqual(game.toAct(s).sort(), [0, 1]);
  s = play(s, 1, { t: "again", g: 1 });
  assert.equal(s.gameNo, 2); assert.equal(s.won, false); assert.equal(s.moves, 0); assert.equal(s.level, "medium");
  assert.equal(s.best, 5); assert.equal(shortestPath(s.start, s.goal).length - 1, 5);
  assert.deepEqual(game.toAct(s), [1], "the other player starts the next puzzle");
  assert.throws(() => play(s, 1, { t: "again", g: 1 }), /isn't finished/);
});

test("game-made puzzles keep their size; computer seats sit out or pass", () => {
  const s = game.setup(2, { level: "hard" }, seededRng("h"), [{ kind: "human", name: "Ana" }, { kind: "computer" }]);
  assert.deepEqual(s.people, [0]); assert.ok(s.best >= 6 && s.best <= 7);
  let t = game.setup(2, { level: "easy" }, seededRng("e"), two);
  assert.equal(t.best, 4);
  t = play(t, 0, { t: "pass" });
  assert.deepEqual(game.toAct(t), [1], "a computer playing an away seat passes its turn");
  const j = JSON.parse(JSON.stringify(t));
  assert.deepEqual(j, t, "state is JSON-safe");
  assert.deepEqual(game.privateView(t, 0), {});
  assert.deepEqual(game.bot({}, 0), { t: "pass" });
});
