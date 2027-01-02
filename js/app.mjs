// Word Ladder: the page. Home (pick a puzzle and players), the online room, the table (all modes), settings.
// The rules live in ladder.mjs and game.mjs; the online room is the shared kit js/online.js,
// loaded only when someone opens a room or comes back to one.
import { game } from "./game.mjs";
import { clean, moveProblem, checkPair, dailyPair, localDay, stars, dailyStreak, LEVEL_NAMES, LEN } from "./ladder.mjs";
import { backButton, panels, askHTML } from "./back.mjs";

const FX = window.FX, Profile = window.Profile;
const ONLINE_URL = "./online.js?v=8cf0e991";   // node _online/tools/stamp.mjs
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BUILD = (document.querySelector("script[data-version]") || { dataset: {} }).dataset.version || "0";
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const UP = (w) => String(w || "").toUpperCase();

// ------------------------------------------------------------------ storage (always try/catch)
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
const LEVEL_IDS = ["daily", "easy", "medium", "hard", "custom"];
const SET_DEF = { level: "daily", players: 1, names: [], from: "", to: "", netName: "" };
const settings = Object.assign({}, SET_DEF, store.get("wordladder:settings", {}));
if (!LEVEL_IDS.includes(settings.level)) settings.level = "daily";
settings.players = settings.players === 2 ? 2 : 1;
if (!Array.isArray(settings.names)) settings.names = [];
const saveSettings = () => store.set("wordladder:settings", settings);
const dailyDone = (day) => (store.get("wordladder:daily", {}) || {})[day] || null;
const streakNow = () => dailyStreak(Object.keys(store.get("wordladder:daily", {}) || {}), localDay());
const starsOf = (p) => Math.min(stars(p.moves, p.best), p.hints ? 2 : 3);   // a hinted ladder tops out at 2 stars

// ------------------------------------------------------------------ state
// L = the game on this phone { s, gid, mode: solo|friends }; NET = the online room (kit) and its last snapshot.
let L = null, tab = "play", home = "home", sel = 0, err = "", showPath = false, shake = false, lastWon = "", winAt = 0, hintSeen = "";
const NET = { room: null, loading: null, snap: null, busy: false, msg: "" };
const saveLocal = () => { if (L) store.set("wordladder:game", L); };
const netOn = () => !!(NET.snap && ["lobby", "joining", "playing", "finished"].includes(NET.snap.status));
const netPlaying = () => !!(NET.snap && (NET.snap.status === "playing" || NET.snap.status === "finished") && NET.snap.pub);

// The table as every mode sees it.
function view() {
  if (netPlaying()) { const s = NET.snap; return { mode: "online", p: s.pub, me: s.mySeat, code: s.code, key: "n:" + s.code }; }
  if (L) return { mode: L.mode, p: game.publicView(L.s), me: -1, code: "", key: "l:" + L.gid };
  return null;
}
const current = (p) => p.ladder[p.ladder.length - 1].w;
const myTurn = (v) => !v.p.won && (v.mode !== "online" || v.p.toMove === v.me);
const firstWrong = (w, goal) => { const i = [...w].findIndex((c, k) => c !== goal[k]); return i < 0 ? 0 : i; };

// What the chosen puzzle is: { level, start, goal, day } or { why } when typed words don't work.
function chosenPuzzle() {
  const lv = settings.level;
  if (lv === "daily") { const day = localDay(), d = dailyPair(day); return { level: "daily", start: d.start, goal: d.goal, day }; }
  if (lv === "custom") { const c = checkPair(settings.from, settings.to); return c.ok ? { level: "custom", start: c.start, goal: c.goal } : { why: c.why }; }
  return { level: lv };
}

// ------------------------------------------------------------------ this phone
function startLocal() {
  const pz = chosenPuzzle();
  if (pz.why) { err = pz.why; renderHome(); FX && FX.play("error"); return; }
  const two = settings.players === 2, seats = [];
  if (two) for (let i = 0; i < 2; i++) seats.push({ kind: "human", name: (settings.names[i] || "").trim().slice(0, 12) || "Player " + (i + 1) });
  else seats.push({ kind: "human", name: (Profile && Profile.name) || "You" });
  L = { s: game.setup(seats.length, pz, Math.random, seats), gid: Date.now().toString(36), mode: two ? "friends" : "solo" };
  err = ""; showPath = false; sel = firstWrong(L.s.start, L.s.goal); lastWon = "";
  saveLocal(); renderPlay();
}
function quitLocal() {
  if (Profile && L && !L.s.won) { try { Profile.abandon("g"); } catch (e) { /* ignore */ } }
  L = null; store.del("wordladder:game"); closeSheet(); setTab("play");
}

// ------------------------------------------------------------------ online (the shared kit)
function loadNet() {
  if (NET.room) return Promise.resolve(NET.room);
  if (!NET.loading) NET.loading = import(ONLINE_URL).then((m) => {
    const r = m.createOnline({ game, gameId: "word-ladder", botDelayMs: 800 });
    r.on("change", onSnap);
    r.on("error", (m2) => toast(typeof m2 === "string" ? m2 : (m2 && m2.message) || "Online error"));
    NET.room = r; return r;
  }).catch((e) => { NET.loading = null; throw e; });
  return NET.loading;
}
// A browser makes a click only when press and release land on the same button. News from the room redraws the screen,
// so news that lands between the two would take the button away and lose the tap: that redraw waits for the finger.
// (tests/start-tap.mjs)
const PRESS = { down: false, timer: 0, wait: null };
const afterTap = (fn) => { if (PRESS.down) PRESS.wait = fn; else fn(); };
const pressEnds = (ms) => { clearTimeout(PRESS.timer); PRESS.timer = setTimeout(() => { const fn = PRESS.wait; PRESS.down = false; PRESS.wait = null; if (fn) fn(); }, ms); };
window.addEventListener("pointerdown", (e) => { if (e.isPrimary && !e.button && e.target.closest("button")) { PRESS.down = true; pressEnds(3000); } }, true);   // a resting finger: 3 s at most
window.addEventListener("pointerup", () => { if (PRESS.down) pressEnds(400); }, true);   // the click comes within this, or not at all
for (const t of ["pointercancel", "click"]) window.addEventListener(t, () => { if (PRESS.down) pressEnds(0); }, true);
function onSnap(s) {
  if (NET.leaving && s.code === NET.leaving && !["none", "closed", "left"].includes(s.status)) return;   // a last picture of the table I just left
  const was = NET.snap; NET.snap = s;
  if (["none", "closed", "left"].includes(s.status)) {
    if (s.status === "closed" && Profile) { try { Profile.cancel("online"); } catch (e) { /* ignore */ } }
    if (was && was.status !== s.status && (was.status === "playing" || was.status === "lobby")) toast(s.status === "closed" ? "The room was closed." : "You left the room.");
    NET.snap = null; home = "home";
  }
  afterTap(() => { if (tab === "play") renderPlay(); else if (tab === "settings") renderSettings(); });
}
async function netGo(kind) {
  if (NET.busy) return;
  const name = (($("#netName") || {}).value || "").trim().slice(0, 12) || (Profile && Profile.name) || "Player";
  settings.netName = name; saveSettings();
  const code = (($("#netCode") || {}).value || "").trim().toUpperCase();
  if (kind === "join" && !/^([0-9]{2}|[A-Z0-9]{4,8})$/.test(code.replace(/[^A-Z0-9]/g, ""))) { NET.msg = "Type the room code."; renderPlay(); return; }
  const pz = chosenPuzzle();
  if (kind === "create" && pz.why) { NET.msg = pz.why; renderPlay(); return; }
  NET.busy = true; NET.msg = ""; renderPlay();
  let r;
  try {
    const o = await loadNet();
    r = kind === "create"
      ? await o.createRoom({ name, seats: ["human", "empty"], options: Object.assign({ turnTimeoutSec: 0 }, pz) })
      : await o.joinRoom(code, name);
  } catch (e) { r = { ok: false, message: "Online play couldn't load. Check your internet and try again." }; }
  NET.busy = false;
  if (!r.ok && !r.left) NET.msg = r.message || "That didn't work. Try again.";   // left = went away before the host answered
  renderPlay();
}
// "Find players" (shared kit): lists rooms waiting for players; a tap types the code and presses Join.
let findWired = false;
function wireFind() {
  if (findWired) return;
  findWired = true;
  import(ONLINE_URL).then((m) => m.findPlayers({ online: loadNet, code: "#netCode", join: '[data-act="netjoin"]', create: '[data-act="netcreate"]' }))
    .catch(() => { findWired = false; });
}
async function netAct(a) {
  if (!NET.room) return { ok: false };
  const r = await NET.room.act(a);
  if (!r.ok && r.message && !r.stale) { err = r.message; renderGame(); FX && FX.play("error"); }
  return r;
}
function netLeave() {
  if (Profile && netPlaying() && !NET.snap.pub.won) { try { Profile.abandon("online"); } catch (e) { /* ignore */ } }
  const r = NET.room, code = NET.leaving = (NET.snap && NET.snap.code) || null; NET.snap = null; home = "home";
  if (r) r.leave().catch(() => {}).then(() => { if (NET.leaving === code) NET.leaving = null; });
  closeSheet(); setTab("play");
}

// ------------------------------------------------------------------ game log (profile kit)
const LOG = { scoreName: "Moves", low: true, par: false, roundsName: "Moves", note: "" };
const variantOf = (p) => LEVEL_NAMES[p.level] || "Medium";
const slotOf = (v) => (v.mode === "online" ? "online" : "g");
function logSync(v) {
  if (!Profile) return;
  try {
    if (!v) { Profile.settle(false); return; }
    const p = v.p;
    if (p.won) return;
    Profile.begin({ key: v.key + ":" + p.gameNo, slot: slotOf(v), mode: v.mode, players: p.people.length, seat: null, variant: variantOf(p), daily: p.level === "daily", challenge: false });
  } catch (e) { /* stats never break the game */ }
}
function recordWin(v) {
  const p = v.p, key = v.key + ":" + p.gameNo;
  if (p.level === "daily" && p.day) {
    const d = store.get("wordladder:daily", {}) || {};
    if (!d[p.day] || p.moves < d[p.day].moves) { d[p.day] = { moves: p.moves, best: p.best }; store.set("wordladder:daily", d); }
  }
  const done = store.get("wordladder:rec", []);
  if (done.includes(key)) return;
  store.set("wordladder:rec", done.concat([key]).slice(-60));
  if (!Profile) return;
  try {
    Profile.begin({ key, slot: slotOf(v), mode: v.mode, players: p.people.length, seat: null, variant: variantOf(p), daily: p.level === "daily", challenge: false });
    Profile.recordResult({ mode: v.mode, won: true, score: p.moves, daily: p.level === "daily",
      extra: { moves: p.moves, best: p.best, level: p.level, players: p.people.length, hints: p.hints || 0 },
      log: { slot: slotOf(v), players: p.people.length, rounds: p.moves, score: p.moves, variant: variantOf(p) } });
  } catch (e) { /* ignore */ }
}
// A win seen live gets the fanfare; a win found on reload is only recorded.
function checkWin(v) {
  const k = v.key + ":" + v.p.gameNo;
  if (!v.p.won) { if (lastWon !== k) lastWon = ""; return; }
  if (lastWon === k) return;
  const live = lastWon === "";
  lastWon = k; recordWin(v);
  if (live) {   // the ladder lights up row by row, then the stars land one at a time
    winAt = Date.now();
    const rows = v.p.ladder.length, st = starsOf(v.p), t0 = cascadeMs(rows);
    FX && FX.play("ding"); setTimeout(() => FX && FX.celebrate({ kind: "win" }), 150);
    if (motionOn()) for (let i = 0; i < st; i++) setTimeout(() => FX && FX.play("pop"), t0 + i * STAR_MS);
  }
}
const motionOn = () => !FX || FX.settings.animations !== false;
const ROW_MS = 70, STAR_MS = 260;
const cascadeMs = (rows) => (motionOn() ? Math.min(rows, 12) * ROW_MS + 200 : 0);
const winFresh = () => motionOn() && Date.now() - winAt < 3000;

// ------------------------------------------------------------------ moves
async function tryLetter(ch) {
  const v = view(); if (!v || !myTurn(v)) return;
  const cur = current(v.p), w = cur.slice(0, sel) + ch + cur.slice(sel + 1);
  const why = moveProblem(cur, w);
  if (why) { err = why; shake = true; renderGame(); FX && FX.play("error"); return; }
  err = "";
  if (v.mode === "online") {
    const r = await netAct({ t: "move", w });
    if (r.ok) { sel = firstWrong(w, v.p.goal); FX && FX.play("place"); }
    return;
  }
  try { L.s = game.apply(L.s, v.p.toMove, { t: "move", w }, Math.random); } catch (e) { err = e.message; shake = true; renderGame(); return; }
  sel = firstWrong(w, L.s.goal); FX && FX.play("place"); saveLocal(); renderGame(true);
}
function undo() {
  const v = view(); if (!v || !myTurn(v) || v.p.ladder.length < 2) return;
  err = "";
  if (v.mode === "online") { netAct({ t: "undo" }); return; }
  try { L.s = game.apply(L.s, v.p.toMove, { t: "undo" }, Math.random); } catch (e) { return; }
  FX && FX.play("cardFlip"); saveLocal(); renderGame();
}
function hint() {
  const v = view(); if (!v || !myTurn(v)) return;
  err = ""; FX && FX.play("tick");
  if (v.mode === "online") { netAct({ t: "hint" }); return; }
  try { L.s = game.apply(L.s, v.p.toMove, { t: "hint" }, Math.random); } catch (e) { err = e.message; renderGame(); return; }
  saveLocal(); renderGame();
}
function nextPuzzle() {
  const v = view(); if (!v || !v.p.won) return;
  showPath = false; err = "";
  if (v.mode === "online") { netAct({ t: "again", g: v.p.gameNo }); return; }
  L.s = game.apply(L.s, L.s.people[0], { t: "again", g: L.s.gameNo }, Math.random);   // same size; Daily / typed pairs go on with Medium
  sel = firstWrong(L.s.start, L.s.goal); saveLocal(); renderGame();
}

// ------------------------------------------------------------------ home
const segHTML = (key, opts, cur) => `<div class="seg" role="group">${opts.map(([id, label]) => `<button data-${key}="${id}" aria-pressed="${id === cur}">${label}</button>`).join("")}</div>`;
function checkLine() {
  if (settings.level === "daily") {
    const d = dailyDone(localDay()), n = streakNow(), streak = n > 1 ? ` · ${n}-day streak` : "";
    return d ? `<span class="good">Today: done in ${plural(d.moves, "move")} (best possible ${d.best})${streak}</span>` : `<span class="muted">Same pair for everyone today${streak}</span>`;
  }
  if (settings.level !== "custom") return `<span class="muted">${{ easy: "4 moves", medium: "5 moves", hard: "6–7 moves" }[settings.level]} at best</span>`;
  if (clean(settings.from).length < LEN || clean(settings.to).length < LEN) return `<span class="muted">Type two ${LEN}-letter words</span>`;
  const c = checkPair(settings.from, settings.to);
  return c.ok ? `<span class="good">Best possible: ${plural(c.best, "move")}</span>` : `<span class="bad">${esc(c.why)}</span>`;
}
function renderHome() {
  const two = settings.players === 2, lv = settings.level;
  const pair = lv === "custom" ? `<div class="pair"><input class="txt" id="from" maxlength="${LEN}" placeholder="From" value="${esc(UP(settings.from))}" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" aria-label="Start word">
      <span class="arrow">→</span><input class="txt" id="to" maxlength="${LEN}" placeholder="To" value="${esc(UP(settings.to))}" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" aria-label="Goal word"></div>` : "";
  const names = two ? `<div class="names">${[0, 1].map((i) => `<input class="txt" data-name="${i}" maxlength="12" placeholder="Player ${i + 1}" value="${esc(settings.names[i] || "")}" aria-label="Name of player ${i + 1}">`).join("")}</div>` : "";
  $("#v-play").innerHTML = `<div class="setup">
    <div class="hero"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><img src="icon.svg" alt=""><h1>Word Ladder</h1></div>
    <div class="lbl-row"><span class="label">Puzzle</span><button class="q" data-act="rules" aria-label="How to play">?</button></div>
    ${segHTML("level", [["daily", "Daily"], ["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"], ["custom", "Yours"]], lv)}
    ${pair}
    <div class="check" id="check">${checkLine()}</div>
    <div class="lbl-row"><span class="label">Together: one phone</span></div>
    ${segHTML("players", [["1", "1 player"], ["2", "2 together"]], String(settings.players))}
    ${names}
    <button class="btn big primary" data-act="local">Start<span class="sub">${two ? "take turns on this phone" : "on this phone"}</span></button>
    <button class="btn big warm" data-act="online">Online: your own phones<span class="sub">apart or in the same room</span></button>
    ${err ? `<p class="bad small" id="homeErr" style="text-align:center;margin:0">${esc(err)}</p>` : ""}
    <div class="links"><button class="btn small ghost" data-act="rules">How to play</button><button class="btn small ghost pf-open" data-act="stats">${Profile ? Profile.avatarSVG(Profile.avatar, 22) : ""}My stats</button></div>
  </div>`;
}
function renderOnlineHome() {
  const s = NET.snap, nm = settings.netName || (Profile && Profile.name) || "";
  const pzName = (o) => { const n = LEVEL_NAMES[o.level] || "Medium"; return o.start && o.goal ? `${n}: ${UP(o.start)} → ${UP(o.goal)}` : n; };
  let body;
  if (s && s.status === "joining") {
    body = `<p class="muted" style="text-align:center">${s.askingHost ? "Waiting for the host to let you in…" : "Joining " + esc(s.code) + "…"}</p>
      <button class="btn" data-act="netleave">Cancel</button>`;
  } else if (s && s.status === "lobby") {
    const ppl = s.seats.map((q, i) => ({ q, i })).filter((x) => x.q.kind === "human"), n = ppl.length;
    body = `<div class="label" style="text-align:center">Room code</div><div class="net-code" id="netCodeShow">${esc(s.code)}</div>
      <p class="muted small" style="text-align:center">Your friend opens this page, taps Online and types the code.</p>
      <div class="lbl-row"><span class="label">In the room · ${n}</span></div>
      <div class="net-people">${ppl.map((x) => `<span class="pchip${x.i === s.mySeat ? " me" : ""}"><i style="background:var(--good)"></i><span>${esc(x.q.name)}${x.q.isHost ? " · host" : ""}</span></span>`).join("")}</div>
      <div class="muted small" style="text-align:center">Puzzle: ${esc(pzName(s.options || {}))}</div>
      ${s.isHost ? `<button class="btn big warm" data-act="netstart" ${n >= 2 ? "" : "disabled"}>Start<span class="sub">${n >= 2 ? "2 players" : "waiting for 1 more"}</span></button>` : `<p class="muted" style="text-align:center">Waiting for the host to start.</p>`}
      <button class="btn small ghost" data-act="netleave">Leave</button>`;
  } else {
    const pz = chosenPuzzle();
    body = `<p class="muted small" style="text-align:center">Two players, each on their own phone, one ladder.</p>
      <div class="muted small" style="text-align:center">Puzzle: ${pz.why ? `<span class="bad">${esc(pz.why)}</span>` : esc(pzName(pz))}</div>
      <input type="text" class="txt" id="netName" maxlength="12" placeholder="Your name" autocomplete="nickname" value="${esc(nm)}">
      <button class="btn big warm" data-act="netcreate" ${NET.busy ? "disabled" : ""}>Make a room</button>
      <div class="row"><input type="text" class="txt grow" id="netCode" maxlength="5" placeholder="Room code" autocapitalize="characters" autocomplete="off" spellcheck="false" style="text-transform:uppercase;letter-spacing:.12em">
      <button class="btn primary" data-act="netjoin" ${NET.busy ? "disabled" : ""}>Join</button></div>
      ${NET.busy ? `<p class="muted small" style="text-align:center">Connecting…</p>` : ""}
      ${NET.msg ? `<p class="bad small" style="text-align:center">${esc(NET.msg)}</p>` : ""}
      <button class="btn small ghost" data-act="home">Back</button>`;
  }
  $("#v-play").innerHTML = `<div class="setup"><div class="hero"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><img src="icon.svg" alt=""><h1>Word Ladder</h1></div>${body}</div>`;
  if ($("#netCode")) wireFind();
}

// ------------------------------------------------------------------ the table
const tilesHTML = (w, at, cls) => `<div class="tiles">${[...w].map((c, i) => `<span class="tile${i === at ? " ch" : ""}${cls ? cls(i) : ""}">${esc(c)}</span>`).join("")}</div>`;
function ladderHTML(p, two, fresh, cascade) {
  const rows = p.ladder.map((r, k) => {
    const won = p.won;   // the whole finished ladder turns green (row by row when it just happened)
    return `<div class="lrow${won ? " won" : ""}${cascade ? " lit" : ""}${fresh && k === p.ladder.length - 1 && k > 0 ? " new" : ""}" style="--i:${Math.min(k, 12)}"><span class="n">${k === 0 ? "Start" : k}</span>${tilesHTML(r.w, r.at)}${two && r.by >= 0 ? `<span class="who p${p.people.indexOf(r.by)}" title="${esc(p.names[r.by])}"></span>` : "<span></span>"}</div>`;
  }).join("");
  const cur = current(p);
  const goal = p.won ? "" : `<div class="lrow goal"><span class="n">Goal</span>${tilesHTML(p.goal, -1, (i) => (cur[i] === p.goal[i] ? " hit" : ""))}<span></span></div>`;
  return rows + goal;
}
const KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
function renderGame(fresh) {
  const v = view(); if (!v) return renderPlay();
  const p = v.p, two = p.people.length > 1, cur = current(p);
  checkWin(v); logSync(v);
  if (sel < 0 || sel >= LEN) sel = 0;
  const turnName = p.toMove >= 0 ? p.names[p.toMove] : "";
  const phase = p.won ? "Done!" : v.mode === "online" ? (p.toMove === v.me ? "Your turn" : turnName + "'s turn") : two ? turnName + "'s turn" : variantOf(p);
  let controls;
  const fresh2 = p.won && winFresh();
  if (p.won) {
    const st = starsOf(p), t0 = cascadeMs(p.ladder.length);
    const daily = p.level === "daily" && p.day === localDay() ? streakNow() : 0;
    controls = `<div class="result${fresh2 ? " anim" : ""}" style="--t0:${t0}ms;--sm:${STAR_MS}ms">
      <div class="score">You: ${p.moves} · Best possible: ${p.best}${p.hints ? ` · ${plural(p.hints, "hint")}` : ""}</div>
      <div class="stars" aria-label="${st} of 3 stars">${[0, 1, 2].map((i) => `<span class="${i < st ? "on" : "off"}" style="--s:${i}">★</span>`).join("")}</div>
      ${daily ? `<div class="muted small">Daily streak: ${plural(daily, "day")}</div>` : ""}
      ${showPath && p.path ? `<div class="ladder" style="flex:none;width:100%">${p.path.map((w, k) => `<div class="lrow path"><span class="n">${k === 0 ? "" : k}</span>${tilesHTML(w, k ? [...w].findIndex((c, i) => c !== p.path[k - 1][i]) : -1)}<span></span></div>`).join("")}</div>`
        : `<button class="btn small" data-act="path">Show a shortest path</button>`}
      <div class="cover"><button class="btn big warm" data-act="again">Next puzzle<span class="sub">${esc(LEVEL_NAMES[p.level in { easy: 1, medium: 1, hard: 1 } ? p.level : "medium"])}</span></button><button class="btn big" data-act="${v.mode === "online" ? "netleave" : "quit"}">Done</button></div>
    </div>`;
  } else {
    const mine = myTurn(v);
    // a hint (the next word on a shortest ladder) lights the letter to change and the key to press
    const h = p.hint && p.hint.from === cur ? p.hint : null, hAt = h ? [...h.w].findIndex((c, i) => c !== cur[i]) : -1, hCh = h ? h.w[hAt] : "";
    if (h) { const hk = v.key + ":" + p.gameNo + ":" + h.from; if (hintSeen !== hk) { hintSeen = hk; sel = hAt; } }
    const line = err ? esc(err) : h ? `<span class="hint-line">Hint: try ${esc(UP(h.w))}</span>` : "";
    controls = `<div class="edit${shake ? " shake" : ""}" role="group" aria-label="Your word: tap a letter to change">${[...cur].map((c, i) => `<button class="slot${i === sel ? " sel" : ""}${c === p.goal[i] ? " ok" : ""}${i === hAt ? " hint" : ""}" data-slot="${i}" aria-label="Letter ${i + 1}: ${UP(c)}">${esc(c)}</button>`).join("")}</div>
      <div class="say-err" role="alert">${line}</div>
      ${mine ? "" : `<div class="wait">Waiting for ${esc(turnName)}…</div>`}
      <div class="kb${mine ? "" : " off"}">${KEYS.map((row, r) => `<div class="kr">${r === 2 ? `<button class="key wide" data-act="undo" ${p.ladder.length < 2 ? "disabled" : ""}>Undo</button>` : ""}${[...row].map((ch) => `<button class="key${h && ch === hCh && sel === hAt ? " hint" : ""}" data-key="${ch}" ${ch === cur[sel] ? "disabled" : ""}>${ch}</button>`).join("")}${r === 2 ? `<button class="key wide" data-act="hint" aria-label="Hint: show the next word">Hint</button>` : ""}</div>`).join("")}</div>`;
  }
  $("#v-play").innerHTML = `<div class="game">
    <div class="topbar"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><span class="rnd">Moves<b>${p.moves}</b></span><span class="phase">${esc(phase)}</span>${v.code ? `<span class="code-tag">${esc(v.code)}</span>` : ""}<span class="need" title="The fewest moves possible">Best ${p.best}</span><button class="q" data-act="rules" aria-label="How to play">?</button></div>
    <div class="ladder${fresh2 ? " cascade" : ""}" id="ladder">${ladderHTML(p, two, fresh, fresh2)}</div>
    <div class="controls">${controls}</div>
  </div>`;
  const lad = $("#ladder"); if (lad) lad.scrollTop = lad.scrollHeight;
  shake = false;
}
function renderPlay() {
  if (netPlaying() || L) { if (netPlaying()) home = "home"; return renderGame(); }
  logSync(null);
  if (home === "online" || netOn()) renderOnlineHome(); else renderHome();
}

// ------------------------------------------------------------------ settings
function renderSettings() {
  const inGame = netPlaying() || netOn() || L;
  $("#v-settings").innerHTML = `<div class="page settings">
    <span class="label">Sound and motion</span><div id="fxset"></div>
    <span class="label">More</span>
    <div class="row wrap"><button class="btn small" data-act="rules">How to play</button><button class="btn small pf-open" data-act="stats">${Profile ? Profile.avatarSVG(Profile.avatar, 22) : ""}My stats</button><a class="btn small" href="../">All games</a></div>
    ${netOn() ? `<button class="btn danger" data-act="netleave">Leave the room</button>` : inGame ? `<button class="btn danger" data-act="quit">Quit this puzzle</button>` : ""}
    <span class="muted small">Words: ENABLE and 12dicts word lists (public domain).</span>
    <span class="muted small">Build ${esc(BUILD)}</span>
  </div>`;
  if (FX && FX.renderSettings) FX.renderSettings($("#fxset"));
}

// ------------------------------------------------------------------ sheets, toast
function openSheet(html) {
  closeSheet();
  const b = document.createElement("div"); b.className = "sheet-back"; b.innerHTML = `<div class="bsheet" role="dialog" aria-modal="true">${html}</div>`;
  b.addEventListener("click", (e) => { if (e.target === b) closeSheet(); });
  document.body.appendChild(b);
}
function closeSheet() { const b = $(".sheet-back"); if (b) b.remove(); }
let toastT = null;
function toast(msg) { let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200); }

function openRules() {
  openSheet(`<div class="row"><h3 class="grow">How to play</h3><button class="btn small" data-act="close">Close</button></div>
    <p>Get from the start word to the goal word. Each move changes one letter, and every step must be a real word.</p>
    <p>COLD → CORD → CARD → WARD → WARM: 4 moves.</p>
    <h4>Changing a letter</h4><p>Tap a letter of your word, then a key. On a laptop: type a letter; arrows pick the slot, Backspace undoes.</p>
    <h4>Score</h4><ul><li>Moves counts every letter change, also ones you undo. Undo itself is free.</li><li>"Best possible" is the fewest moves; ★★★ = you matched it, ★★ = up to 2 more.</li><li>When you finish you can see a shortest ladder.</li><li><b>Hint</b> lights the next letter to change on a shortest ladder. It's not a move, but a hinted ladder gets at most ★★.</li></ul>
    <h4>Puzzles</h4><p><b>Daily:</b> the same pair for everyone today. <b>Easy / Medium / Hard:</b> 4, 5 or 6–7 moves at best. <b>Yours:</b> type two words; the game checks they're real and joined.</p>
    <h4>Together</h4><p>Two players share one ladder and one move count, taking turns: on one phone, or online on two.</p>`);
}

// ------------------------------------------------------------------ tabs + events
function setTab(t) {
  tab = t;
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + t));
  if (t === "play") renderPlay(); else renderSettings();
}
document.addEventListener("click", (e) => {
  const tb = e.target.closest("#tabs [data-tab]"); if (tb) { setTab(tb.dataset.tab); return; }
  const lvb = e.target.closest("[data-level]"); if (lvb) { settings.level = lvb.dataset.level; err = ""; saveSettings(); renderHome(); return; }
  const pb = e.target.closest("[data-players]"); if (pb) { settings.players = +pb.dataset.players; saveSettings(); renderHome(); return; }
  const sl = e.target.closest("[data-slot]"); if (sl) { sel = +sl.dataset.slot; err = ""; renderGame(); return; }
  const k = e.target.closest("[data-key]"); if (k && !k.disabled) { tryLetter(k.dataset.key); return; }
  const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
  const a = b.dataset.act;
  if (a === "rules") openRules();
  else if (a === "close") closeSheet();
  else if (a === "stats") Profile && Profile.openPanel();
  else if (a === "online") { home = "online"; NET.msg = ""; err = ""; renderPlay(); }
  else if (a === "home") { home = "home"; renderPlay(); }
  else if (a === "local") startLocal();
  else if (a === "netcreate") netGo("create");
  else if (a === "netjoin") netGo("join");
  else if (a === "netleave") netLeave();
  else if (a === "netstart") { if (!NET.snap || NET.snap.seats.filter((q) => q.kind === "human").length < 2) return;   // the friend left under the finger
    NET.room.start().then((r) => { if (!r.ok) toast(r.message); });
  }
  else if (a === "undo") undo();
  else if (a === "hint") hint();
  else if (a === "path") { showPath = true; renderGame(); }
  else if (a === "again") nextPuzzle();
  else if (a === "quit") quitLocal();
});
document.addEventListener("input", (e) => {
  const n = e.target.closest("[data-name]"); if (n) { settings.names[+n.dataset.name] = n.value.slice(0, 12); saveSettings(); return; }
  if (e.target.id === "from" || e.target.id === "to") {
    const val = clean(e.target.value).slice(0, LEN);
    if (UP(val) !== e.target.value) e.target.value = UP(val);
    settings[e.target.id] = val; saveSettings(); err = "";
    const c = $("#check"); if (c) c.innerHTML = checkLine();
    const old = $("#homeErr"); if (old) old.remove();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  if (e.target.id === "netCode" && e.key === "Enter") { e.preventDefault(); netGo("join"); return; }
  if (e.target.closest && e.target.closest("input, textarea")) return;
  if (tab !== "play" || $(".sheet-back") || e.ctrlKey || e.metaKey || e.altKey) return;
  const v = view(); if (!v || v.p.won) return;
  if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); tryLetter(e.key.toLowerCase()); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); sel = (sel + LEN - 1) % LEN; renderGame(); }
  else if (e.key === "ArrowRight") { e.preventDefault(); sel = (sel + 1) % LEN; renderGame(); }
  else if (e.key === "Backspace") { e.preventDefault(); undo(); }
});

// ------------------------------------------------------------------ the phone's Back button
function askLeave() {
  if (netOn()) openSheet(askHTML("Leave the room?", "Leave", "netleave"));
  else if (L.s.won) quitLocal();
  else openSheet(askHTML("Quit this puzzle?", "Quit", "quit"));
}
function wireBack() {
  backButton([
    ...panels({ Profile, closeSheet, tab: () => tab, setTab }),
    [() => L || netOn(), askLeave],
    [() => !L && !netOn() && home !== "home", () => { home = "home"; renderPlay(); }],
  ]);
}

// ------------------------------------------------------------------ boot
function boot() {
  if (FX) FX.init({ game: "word-ladder", accent: "#f0b354" });
  if (Profile) {
    Profile.init({
      game: "word-ladder", log: LOG, elo: false, draws: false,
      modes: { solo: { name: "1 player" }, friends: { name: "2 players" }, online: { name: "Online" } },
      achievements: [
        { id: "first", title: "First climb", desc: "Finish a ladder", test: (c) => c.stats.games >= 1 },
        { id: "perfect", title: "Shortest way", desc: "Finish in the fewest moves possible", test: (c) => !!c.last && c.last.extra.moves <= c.last.extra.best && !c.last.extra.hints },
        { id: "hard", title: "Long ladder", desc: "Finish a Hard puzzle", test: (c) => !!c.last && c.last.extra.level === "hard" },
      ],
    });
  }
  const saved = store.get("wordladder:game", null);
  if (saved && saved.s && saved.s.v === 1 && Array.isArray(saved.s.ladder)) { L = saved; sel = firstWrong(current(L.s), L.s.goal); if (L.s.won) lastWon = "l:" + L.gid + ":" + L.s.gameNo; }
  else store.del("wordladder:game");
  if (Profile) { try { Profile.settle(!!L, "g"); } catch (e) { /* ignore */ } }
  setTab("play"); wireBack();
  // back into the room after a reload (loads the kit only if this browser was in one)
  try { if (localStorage.getItem("online.word-ladder")) loadNet().then((o) => o.resume()).catch(() => {}); } catch (e) { /* no storage */ }
  if (window.PWA) PWA.safeToReload = () => !netOn() && !$(".sheet-back") && (!L || L.s.won) && !(document.activeElement && document.activeElement.closest && document.activeElement.closest("input"));
  window.WordLadder = { get L() { return L; }, get snap() { return NET.snap; }, get sel() { return sel; }, settings };
}
boot();
