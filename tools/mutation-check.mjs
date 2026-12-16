// Breaks the rules one at a time (in a temp copy) and checks the tests catch every break.
// node tools/mutation-check.mjs
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { spawnSync } from "node:child_process";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const M = [
  ["js/ladder.mjs", 'if (diff(from, w).n > 1) return "Change only one letter.";', '', "two-letter changes allowed"],
  ["js/ladder.mjs", 'if (!IDX.has(w)) return w.toUpperCase() + " isn\'t in the word list.";', '', "made-up words allowed"],
  ["js/ladder.mjs", 'if (w === from) return "Change one letter.";', '', "a no-change move allowed"],
  ["js/ladder.mjs", 'if (w.length !== LEN) return', 'if (w.length > 9) return', "wrong length allowed"],
  ["js/ladder.mjs", 'export const oneLetter = (a, b) => a.length === b.length && diff(a, b).n === 1;', 'export const oneLetter = (a, b) => diff(a, b).n === 1;', "one-letter check ignores length"],
  ["js/ladder.mjs", "const x = w.slice(0, i) + c + w.slice(i + 1);", "const x = w.slice(0, i) + c + w.slice(i + 2);", "neighbours built wrong"],
  ["js/ladder.mjs", "{ d[j] = d[i] + 1; q.push(j); }", "{ d[j] = d[i] + 2; q.push(j); }", "distance off"],
  ["js/ladder.mjs", "for (let h = 0; h < q.length; h++) {", "for (let h = 0; h < q.length && h < 40; h++) {", "search stops early (no path where one exists)"],
  ["js/ladder.mjs", "if (d[ia] < 0) return null;", "", "no-path not detected"],
  ["js/ladder.mjs", "const useK = !!dk && dk[ia] === d[ia]", "const useK = !!dk", "shown path longer than the best"],
  ["js/ladder.mjs", "if (k >= lo && k <= hi && dk[j] === k) goals.push(w);", "if (k >= lo - 1 && k <= hi && dk[j] === k) goals.push(w);", "generator size off by one"],
  ["js/ladder.mjs", "if (k >= lo && k <= hi && dk[j] === k) goals.push(w);", "if (k >= lo && k <= hi) goals.push(w);", "generator ignores known-word path"],
  ["js/ladder.mjs", "for (const w of COMMON_LIST) { const j", "for (const w of WORDS) { const j", "generator uses rare words"],
  ["js/ladder.mjs", 'seededRng("word-ladder:" + day)', 'seededRng("word-ladder:" + day + Math.random())', "daily changes within the day"],
  ["js/ladder.mjs", 'seededRng("word-ladder:" + day)', 'seededRng("word-ladder")', "daily never changes"],
  ["js/ladder.mjs", "return d.getFullYear() + \"-\" + p(d.getMonth() + 1)", "return d.getUTCFullYear() + \"-\" + p(d.getMonth())", "daily date wrong"],
  ["js/ladder.mjs", "moves <= best + 2 ? 2 : 1", "moves <= best + 1 ? 2 : 1", "stars off"],
  ["js/ladder.mjs", "if (a === b) return { ok: false", "if (a === b + 1) return { ok: false", "same-word pair allowed"],
  ["js/game.mjs", "s.moves++; s.turn++;", "s.moves++;", "turns don't pass"],
  ["js/game.mjs", "s.ladder.pop(); s.undos++;", "s.ladder.pop(); s.undos++; s.moves--;", "undo refunds the move"],
  ["js/game.mjs", "s.ladder.pop(); s.undos++;", "s.ladder.pop(); s.undos++; s.turn++;", "undo passes the turn"],
  ["js/game.mjs", "if (w === s.goal) { s.won = true; s.wins++; }", "", "reaching the goal doesn't win"],
  ["js/game.mjs", "path: s.won ? s.path : null", "path: s.path", "shortest path shown before the end"],
  ["js/game.mjs", 'if (!s.won) throw new Error("The puzzle isn\'t finished.");', "", "next puzzle mid-game"],
  ["js/game.mjs", "s.turn = s.gameNo - 1;", "s.turn = 0;", "same player always starts"],
  ["js/game.mjs", "seats[i].kind !== \"computer\" && ", "", "computer seats play"],
];
let caught = 0;
for (const [file, from, to, what] of M) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wl-mut-"));
  for (const d of ["js", "tests"]) fs.cpSync(path.join(root, d), path.join(tmp, d), { recursive: true });
  fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
  const f = path.join(tmp, file), src = fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");   // Windows checkouts have CRLF
  if (!src.includes(from)) { console.log("MISSING  " + what); fs.rmSync(tmp, { recursive: true, force: true }); continue; }
  fs.writeFileSync(f, src.replace(from, to));
  const r = spawnSync(process.execPath, ["--test", "tests/ladder.test.mjs", "tests/game.test.mjs"], { cwd: tmp, encoding: "utf8" });
  const ok = r.status !== 0; if (ok) caught++;
  console.log((ok ? "caught   " : "MISSED   ") + what);
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`${caught} of ${M.length} breaks caught`); process.exitCode = caught === M.length ? 0 : 1;
