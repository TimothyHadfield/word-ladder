// Word Ladder: the game in the shape the shared online kit wants (js/online.js = _online/online.js).
// The one-phone game (1 player, or 2 players taking turns) drives the same functions directly.
//
// Everyone works on ONE ladder together. The players take turns; on your turn you change one letter of
// the last word (it must be a word), or undo the last step. "Moves" counts every letter change made,
// including ones later undone; undo itself is free and doesn't pass the turn. Reaching the goal word
// wins for everyone. "Best possible" = the fewest moves (breadth-first search over the word list).
// After a win anyone may start the next puzzle (same size; Daily and typed pairs go on with Medium).
//
// A computer seat (an open seat the host started with) sits out: there is no computer player. A seat
// the kit hands to a computer mid-game (its person left) passes its turns ("pass").
import { clean, moveProblem, shortestPath, checkPair, makePair, LEVELS } from "./ladder.mjs";

const cleanName = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
export const MIN_PLAYERS = 1, MAX_PLAYERS = 2;

function newPuzzle(s, o, rng) {
  let start, goal, level = o.level in LEVELS || o.level === "daily" || o.level === "custom" ? o.level : "medium";
  if (o.start && o.goal) {
    const c = checkPair(o.start, o.goal);
    if (!c.ok) throw new Error(c.why);
    start = c.start; goal = c.goal;
  } else {
    if (!(level in LEVELS)) level = "medium";
    ({ start, goal } = makePair(level, rng));
  }
  const path = shortestPath(start, goal);
  Object.assign(s, { start, goal, level, day: o.day || null, best: path.length - 1, path,
    ladder: [{ w: start, by: -1, at: -1 }], moves: 0, undos: 0, won: false, skip: [], hints: 0, hint: null });
}

export const game = {
  id: "word-ladder", minSeats: MIN_PLAYERS, maxSeats: MAX_PLAYERS,

  // options: { level: easy|medium|hard|daily|custom, start, goal (typed or Daily pair), day }
  setup(n, options, rng, seats) {
    const people = [];
    for (let i = 0; i < n; i++) if (!seats || !seats[i] || (seats[i].kind !== "computer" && seats[i].kind !== "empty")) people.push(i);
    if (people.length < MIN_PLAYERS) throw new Error("Word Ladder needs a player.");
    const s = { v: 1, n, names: Array.from({ length: n }, (_, i) => cleanName(seats && seats[i] && seats[i].name, 20) || "Player " + (i + 1)),
      people, turn: 0, gameNo: 1, wins: 0 };
    newPuzzle(s, options || {}, rng);
    return s;
  },

  toAct(s) {
    if (s.won) return s.people.filter((i) => !s.skip.includes(i));
    return [s.people[s.turn % s.people.length]];
  },

  apply(s, seat, a, rng) {
    if (!a || !game.toAct(s).includes(seat)) throw new Error("Not your turn.");
    if (a.t === "pass") {                       // a computer playing an away player's seat
      if (s.won) s.skip.push(seat); else s.turn++;
      return s;
    }
    if (a.t === "again") {
      if (!s.won) throw new Error("The puzzle isn't finished.");
      if (a.g != null && a.g !== s.gameNo) throw new Error("A new puzzle already started.");
      s.gameNo++; s.turn = s.gameNo - 1;        // the other player starts the next one
      newPuzzle(s, { level: a.level || s.level }, rng);
      return s;
    }
    if (s.won) throw new Error("The puzzle is finished.");
    if (a.t === "move") {
      const from = s.ladder[s.ladder.length - 1].w, w = clean(a.w);
      const why = moveProblem(from, w);
      if (why) throw new Error(why);
      s.ladder.push({ w, by: seat, at: [...w].findIndex((c, i) => c !== from[i]) });
      s.moves++; s.turn++; s.hint = null;
      if (w === s.goal) { s.won = true; s.wins++; }
      return s;
    }
    if (a.t === "undo") {
      if (s.ladder.length < 2) throw new Error("Nothing to undo.");
      s.ladder.pop(); s.undos++; s.hint = null;
      return s;
    }
    if (a.t === "hint") {                       // the next word on a shortest ladder from here; free to repeat
      const from = s.ladder[s.ladder.length - 1].w;
      if (s.hint && s.hint.from === from) return s;
      const p = shortestPath(from, s.goal);
      if (!p || p.length < 2) throw new Error("No hint here.");
      s.hint = { from, w: p[1] }; s.hints = (s.hints || 0) + 1;
      return s;
    }
    throw new Error("That move isn't allowed now.");
  },

  // Nothing is secret: everyone sees the same ladder. The shortest path is shown only after a win.
  publicView(s) {
    return { n: s.n, names: s.names, people: s.people, turn: s.turn, start: s.start, goal: s.goal, level: s.level, day: s.day,
      best: s.best, ladder: s.ladder, moves: s.moves, undos: s.undos, won: s.won, gameNo: s.gameNo, wins: s.wins,
      hints: s.hints || 0, hint: s.hint || null,
      path: s.won ? s.path : null, toMove: s.won ? -1 : s.people[s.turn % s.people.length] };
  },
  privateView() { return {}; },

  bot() { return { t: "pass" }; },

  isOver() { return false; },   // after a win the table stays open for "Next puzzle"
};
