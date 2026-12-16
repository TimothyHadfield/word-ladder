// Two phones in one room, on the REAL shared Firestore project (like Same Word's two-browsers.mjs).
// node tests/two-browsers.mjs <url> [outDir] [--engine webkit|chromium]
// Host types COLD -> WARM, makes a room; a friend joins with the code; the host starts. They take turns:
// host CORD, friend tries a made-up word (refused), friend CARD, host WARD, friend WARM -> both see "You: 4 · Best possible: 4".
// The friend starts the next puzzle; it shows on both. The host then leaves (the kit's expiry sweeps the room).
import { createRequire } from "node:module"; import path from "node:path"; import os from "node:os"; import fs from "node:fs";
const require = createRequire(import.meta.url);
const pw = require(path.join(os.homedir(), ".claude/tools/node_modules/playwright"));
const url = process.argv[2] || "http://127.0.0.1:8931/", out = process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : null;
const engine = process.argv.includes("--engine") ? process.argv[process.argv.indexOf("--engine") + 1] : "webkit";
if (out) fs.mkdirSync(out, { recursive: true });
const bad = [], ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad.push(t); };
const b = await pw[engine].launch();
const dev = { ...pw.devices["iPhone 15"], viewport: { width: 393, height: 659 } };
if (engine !== "webkit") delete dev.isMobile;
const mk = async (tag) => { const ctx = await b.newContext(dev), page = await ctx.newPage(); page.setDefaultTimeout(30000); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); await page.goto(url); await page.waitForFunction(() => window.WordLadder); return { page, errs, tag }; };
const shot = (p, n) => (out ? p.page.screenshot({ path: path.join(out, `${p.tag}-${n}.png`) }) : null);
const ladder = (p) => p.page.evaluate(() => { const s = window.WordLadder.snap; return s && s.pub ? s.pub.ladder.map((r) => r.w).join(">") : ""; });
const waitLadder = (p, want) => p.page.waitForFunction((w) => { const s = window.WordLadder.snap; return s && s.pub && s.pub.ladder.map((r) => r.w).join(">") === w; }, want, { timeout: 30000 });
async function tap(p, slot, key) { await p.page.click(`[data-slot="${slot}"]`); await p.page.click(`[data-key="${key}"]`); }
const H = await mk("host"), F = await mk("friend");
let code = "";
try {
  await H.page.click("[data-level=custom]"); await H.page.fill("#from", "cold"); await H.page.fill("#to", "warm");
  await H.page.click("[data-act=online]"); await H.page.fill("#netName", "Hosty"); await H.page.click("[data-act=netcreate]");
  await H.page.waitForSelector("#netCodeShow"); code = (await H.page.textContent("#netCodeShow")).trim();
  ok(/^([0-9]{2}|[A-Z2-9]{4,8})$/.test(code), "room made, code " + code);
  ok(/Puzzle: Your words: COLD → WARM/.test(await H.page.textContent(".setup")), "lobby shows the puzzle");
  await F.page.click("[data-act=online]"); await F.page.fill("#netName", "Frendo"); await F.page.fill("#netCode", code.toLowerCase()); await F.page.click("[data-act=netjoin]");
  await H.page.waitForFunction(() => /Frendo/.test(document.querySelector(".net-people").textContent));
  ok(true, "the friend shows in the host's lobby");
  await shot(H, "1-lobby");
  await H.page.click("[data-act=netstart]");
  await Promise.all([H.page.waitForSelector(".edit"), F.page.waitForSelector(".edit")]);
  ok(/Your turn/.test(await H.page.textContent(".phase")) && /Hosty's turn/.test(await F.page.textContent(".phase")), "host moves first; the friend sees whose turn");
  ok(await F.page.evaluate(() => document.querySelector(".kb").classList.contains("off")), "the friend's keyboard is off on the host's turn");
  await tap(H, 2, "r");
  await waitLadder(F, "cold>cord");
  ok(true, "the host's CORD shows on the friend's phone");
  await F.page.waitForFunction(() => /Your turn/.test(document.querySelector(".phase").textContent));
  await tap(F, 0, "x");
  ok(/XORD isn't in the word list/.test(await F.page.textContent(".say-err")), "a made-up word is refused on the friend's phone");
  await tap(F, 1, "a");
  await waitLadder(H, "cold>cord>card");
  await H.page.waitForFunction(() => /Your turn/.test(document.querySelector(".phase").textContent));
  await shot(F, "2-playing");
  await H.page.click("[data-act=hint]");
  await F.page.waitForFunction(() => /Hint: try [A-Z]{4}/.test(document.querySelector(".say-err").textContent), null, { timeout: 30000 });
  ok(/Hint: try [A-Z]{4}/.test(await H.page.textContent(".say-err")), "a hint on one phone shows on both: " + (await F.page.textContent(".say-err")));
  await tap(H, 0, "w");
  await waitLadder(F, "cold>cord>card>ward");
  await F.page.waitForFunction(() => /Your turn/.test(document.querySelector(".phase").textContent));
  await tap(F, 3, "m");
  for (const p of [H, F]) await p.page.waitForSelector(".result", { timeout: 30000 });
  ok(/You: 4 · Best possible: 4/.test(await H.page.textContent(".result")) && /You: 4 · Best possible: 4/.test(await F.page.textContent(".result")), "both phones: You 4, best possible 4");
  await shot(H, "3-win"); await shot(F, "3-win");
  const rec = await H.page.evaluate(() => Profile.log().at(-1));
  ok(rec && rec.r === "w" && rec.sc === 4 && rec.m === "online", "the win is in the host's game log " + JSON.stringify(rec));
  await F.page.click("[data-act=again]");
  for (const p of [H, F]) await p.page.waitForFunction(() => { const s = window.WordLadder.snap; return s && s.pub && s.pub.gameNo === 2 && document.querySelector(".edit"); }, null, { timeout: 30000 });
  const g2 = await H.page.evaluate(() => window.WordLadder.snap.pub);
  ok(g2.best === 5 && g2.moves === 0 && /Frendo's turn/.test(await H.page.textContent(".phase")), "next puzzle on both (Medium, best 5), the friend starts it");
  for (const p of [H, F]) ok(await p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.scrollingElement.scrollHeight <= innerHeight + 1), p.tag + ": no page scroll");
} catch (e) { ok(false, String(e.message).split("\n")[0]); if (out) { await shot(H, "x"); await shot(F, "x"); } }
try { await H.page.click("#tabs [data-tab=settings]"); await H.page.click("[data-act=netleave]"); await H.page.waitForTimeout(1500); } catch (e) { /* ignore */ }
for (const p of [H, F]) ok(!p.errs.length, p.tag + ": no page errors " + p.errs.slice(0, 2).join(" | "));
await b.close();
console.log(bad.length ? `\n${bad.length} FAILED` : "\nall ok"); process.exitCode = bad.length ? 1 : 0;
