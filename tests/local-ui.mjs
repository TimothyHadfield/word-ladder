// The page on one phone, scripted in a headless browser (taps and keys like a player).
// node tests/local-ui.mjs <url> [outDir]
// WebKit at iPhone size: typed pair checks, 1-player COLD -> WARM with a refused word, an undo, the result,
// the shortest path, the game log, reload. Then 2 players taking turns. Chromium at laptop size: typing on a keyboard.
import { createRequire } from "node:module"; import path from "node:path"; import os from "node:os"; import fs from "node:fs";
const require = createRequire(import.meta.url);
const pw = require(path.join(os.homedir(), ".claude/tools/node_modules/playwright"));
const url = process.argv[2] || "http://127.0.0.1:8931/", out = process.argv[3] || null;
if (out) fs.mkdirSync(out, { recursive: true });
const bad = [], ok = (c, t) => { console.log((c ? "ok   " : "FAIL ") + t); if (!c) bad.push(t); };
const words = (page) => page.evaluate(() => window.WordLadder.L ? window.WordLadder.L.s.ladder.map((r) => r.w).join(">") : "");
const noScroll = (page) => page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1);
async function tap(page, slot, key) { await page.click(`[data-slot="${slot}"]`); await page.click(`[data-key="${key}"]`); await page.waitForTimeout(60); }

for (const engine of ["webkit", "chromium"]) {
  const b = await pw[engine].launch();
  const phone = engine === "webkit";
  const ctx = await b.newContext(phone ? { ...pw.devices["iPhone 15"], viewport: { width: 393, height: 659 } } : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(), errs = [];
  page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text() + " " + ((m.location() || {}).url || "")); });
  const shot = (n) => (out ? page.screenshot({ path: path.join(out, `${engine}-${n}.png`) }) : null);
  const tag = phone ? "phone: " : "laptop: ";
  try {
    await page.goto(url); await page.waitForFunction(() => window.WordLadder);
    if (phone) {
      await page.click("[data-level=custom]");
      await page.fill("#from", "envy"); await page.fill("#to", "cold");
      ok(/No ladder joins ENVY and COLD/.test(await page.textContent("#check")), tag + "a pair with no ladder is refused");
      await page.fill("#to", "cxld");
      ok(/CXLD isn't in the word list/.test(await page.textContent("#check")), tag + "a made-up word is refused");
      await page.fill("#from", "Cold"); await page.fill("#to", "warm");
      ok(/Best possible: 4 moves/.test(await page.textContent("#check")), tag + "COLD -> WARM: best possible 4 before starting");
      ok(await noScroll(page), tag + "home fits without scrolling");
      await shot("1-home");
      await page.click("[data-act=local]");
      await page.waitForSelector(".edit");
      ok(await noScroll(page), tag + "game fits without scrolling");
      await tap(page, 2, "r");
      ok((await words(page)) === "cold>cord", tag + "tap slot 3 then R: COLD -> CORD");
      await tap(page, 1, "a");
      await tap(page, 0, "x");
      ok(/XARD isn't in the word list/.test(await page.textContent(".say-err")) && (await words(page)) === "cold>cord>card", tag + "XARD refused with the reason, ladder unchanged");
      await shot("2-refused");
      await tap(page, 0, "w");
      await page.click("[data-act=undo]"); await page.waitForTimeout(60);
      ok((await words(page)) === "cold>cord>card" && /Moves\s*3/.test(await page.textContent(".rnd")), tag + "undo takes WARD back; moves still 3");
      await tap(page, 0, "w");
      ok(await page.evaluate(() => document.querySelectorAll(".lrow .tile.ch").length === 3), tag + "each new row marks its changed letter");
      await shot("3-playing");
      await tap(page, 3, "m");
      await page.waitForSelector(".result");
      ok(/You: 5 · Best possible: 4/.test(await page.textContent(".result")), tag + "result: You 5, best possible 4");
      ok(await page.evaluate(() => document.querySelector(".stars").getAttribute("aria-label") === "2 of 3 stars"), tag + "2 stars");
      await page.click("[data-act=path]");
      ok((await page.locator(".result .lrow.path").count()) === 5, tag + "shortest path shown (5 words)");
      ok(await noScroll(page), tag + "result fits without scrolling");
      await shot("4-result");
      const rec = await page.evaluate(() => Profile.log().at(-1));
      ok(rec && rec.r === "w" && rec.sc === 5, tag + "game log has the win, score 5 " + JSON.stringify(rec));
      await page.reload(); await page.waitForFunction(() => window.WordLadder);
      ok((await page.evaluate(() => Profile.log().length)) === 1 && !!(await page.$(".result")), tag + "reload keeps the result, not counted twice");
      await page.click("[data-act=again]");
      const s = await page.evaluate(() => window.WordLadder.L.s);
      ok(s.moves === 0 && s.best === 5 && s.level === "medium", tag + "Next puzzle after a typed pair: a fresh Medium (best 5)");
      // two players on one phone
      await page.click("#tabs [data-tab=settings]"); await page.click("[data-act=quit]");
      await page.click("[data-players='2']");
      await page.fill("[data-name='0']", "Ana"); await page.fill("[data-name='1']", "Ben");
      await page.fill("#from", "love"); await page.fill("#to", "hate");
      await page.click("[data-act=local]"); await page.waitForSelector(".edit");
      ok(/Ana's turn/.test(await page.textContent(".phase")), tag + "2 players: Ana starts");
      await tap(page, 1, "a");
      ok(/Ben's turn/.test(await page.textContent(".phase")) && /Moves\s*1/.test(await page.textContent(".rnd")), tag + "after Ana's move it is Ben's turn, shared count 1");
      await tap(page, 2, "t");
      ok(await page.evaluate(() => [...document.querySelectorAll(".lrow .who")].map((e) => e.className).join(",") === "who p0,who p1"), tag + "each row shows who moved");
      await shot("5-two");
      await page.click("[data-act=hint]"); await page.waitForTimeout(60);
      ok(/Hint: try HATE/.test(await page.textContent(".say-err")) && (await page.getAttribute(".slot.hint", "data-slot")) === "0" && (await page.textContent(".key.hint")) === "h", tag + "Hint lights slot 1 and the H key: try HATE");
      ok(/Moves\s*2/.test(await page.textContent(".rnd")) && /Ana's turn/.test(await page.textContent(".phase")), tag + "a hint is not a move and keeps the turn");
      await shot("5b-hint");
      await page.click(`[data-key="h"]`); await page.waitForSelector(".result");
      ok(!!(await page.$(".ladder.cascade")) && !!(await page.$(".result.anim")), tag + "a fresh finish lights the ladder row by row");
      await page.waitForTimeout(250); await shot("6a-cascade");
      ok(/You: 3 · Best possible: 3 · 1 hint/.test(await page.textContent(".result")), tag + "together in 3 = best possible, 1 hint shown");
      ok(await page.evaluate(() => document.querySelector(".stars").getAttribute("aria-label") === "2 of 3 stars"), tag + "a hinted ladder gets 2 stars, not 3");
      await page.waitForTimeout(1500); await shot("6-two-win");
      // daily streak on the home screen
      await page.click("#tabs [data-tab=settings]"); await page.click("#v-settings [data-act=quit]");
      await page.evaluate(() => { const p = (n) => String(n).padStart(2, "0"), d = (k) => { const x = new Date(); x.setDate(x.getDate() - k); return x.getFullYear() + "-" + p(x.getMonth() + 1) + "-" + p(x.getDate()); };
        localStorage.setItem("wordladder:daily", JSON.stringify({ [d(1)]: { moves: 6, best: 5 }, [d(2)]: { moves: 5, best: 5 } })); });
      await page.click("[data-level=daily]");
      ok(/Same pair for everyone today · 2-day streak/.test(await page.textContent("#check")), tag + "home shows a 2-day daily streak");
      await shot("7-streak");
    } else {
      await page.click("[data-level=custom]");
      await page.fill("#from", "lead"); await page.fill("#to", "gold");
      await page.click("[data-players='1']");
      await page.click("[data-act=local]"); await page.waitForSelector(".edit");
      ok(await noScroll(page), tag + "game fits without scrolling");
      ok((await page.evaluate(() => window.WordLadder.sel)) === 0, tag + "the first letter that differs from the goal starts selected");
      await page.keyboard.press("ArrowRight"); await page.keyboard.press("o");
      ok((await words(page)) === "lead>load", tag + "arrow + O: LEAD -> LOAD");
      await page.keyboard.press("g");          // slot 1 is now the first letter that differs: LOAD -> GOAD
      ok((await words(page)) === "lead>load>goad", tag + "G: GOAD");
      await page.keyboard.press("Backspace");
      ok((await words(page)) === "lead>load", tag + "Backspace undoes");
      await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft"); await page.keyboard.press("g");
      await page.keyboard.press("l");
      await page.waitForSelector(".result");
      ok(/You: 4 · Best possible: 3/.test(await page.textContent(".result")), tag + "result You 4, best 3");
      await shot("1-result");
    }
  } catch (e) { ok(false, tag + String(e.message).split("\n")[0]); await shot("x"); }
  ok(!errs.length, tag + "no page errors " + errs.slice(0, 2).join(" | "));
  await b.close();
}
console.log(bad.length ? `\n${bad.length} FAILED` : "\nall ok"); process.exitCode = bad.length ? 1 : 0;
