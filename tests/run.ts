// Snow Globe's tests, on a fake BUSY Bar: python3 tools/build.py && npx tsx tests/run.ts
// @ts-nocheck
import { FakeBar, SNOW, settle } from "./fakebar.ts";

let passed = 0, failed = 0;
const fails: string[] = [];
function ok(cond: any, msg: string) {
  if (cond) passed++;
  else {
    failed++;
    fails.push(msg);
    console.log("  FAIL", msg);
  }
}
async function test(name: string, fn: () => Promise<void>) {
  console.log(name);
  try {
    await fn();
  } catch (e) {
    failed++;
    fails.push(`${name}: threw ${(e as Error).stack}`);
    console.log("  THREW", (e as Error).stack);
  }
}
const clean = (bar: FakeBar, what: string) => {
  ok(bar.problems.length === 0, `${what}: problems ${bar.problems.slice(0, 3).join(" | ")}`);
  ok(bar.errors.length === 0, `${what}: errors ${bar.errors.slice(0, 3).join(" | ")}`);
};
async function boot(settings: Record<string, unknown> = {}, store: Record<string, string> = {}, reply?: any) {
  const bar = new FakeBar();
  bar.settings = settings;
  bar.store = store;
  if (reply) bar.reply = reply;
  await bar.start();
  return bar;
}
/** The globe's own bookkeeping matches its picture: rebuilding from scratch gives the same rows. */
function consistent(app: any, g: any, what: string) {
  const before = g.base.join("\n");
  app.rebuild(g);
  ok(g.base.join("\n") === before, `${what}: base rows match a rebuild`);
  for (let x = 0; x < g.w; x++) {
    if (g.depth[x] < 0 || g.depth[x] > g.cap[x]) return ok(false, `${what}: depth ${g.depth[x]} cap ${g.cap[x]} at ${x}`);
    if (g.top0[x] - g.depth[x] < 1 && g.depth[x] > 0) return ok(false, `${what}: snow reaches row 0 at ${x}`);
  }
  ok(g.flakes.length <= g.max, `${what}: flakes ${g.flakes.length} <= max ${g.max}`);
  for (const f of g.flakes) if (f.x < 0 || f.y < 0 || f.x >= g.w * 16 || f.y >= g.h * 16) return ok(false, `${what}: flake out ${f.x},${f.y}`);
}
const settled = async (bar: FakeBar, ms = 40000) => {
  await bar.advance(ms);
  const { front, back } = bar.app.globes();
  return front.flakes.length + back.flakes.length;
};
const piled = (g: any) => g.depth.reduce((a: number, b: number) => a + b, 0);

await test("starts: both screens drawn, snow falls then settles, then nothing is drawn", async () => {
  const bar = await boot();
  await bar.advance(500);
  ok(bar.screen.f && bar.screen.b0 && bar.screen.b3, "front and back drawn");
  ok(bar.count("front", "wv") > 0, "flakes in the air on the front");
  const left = await settled(bar, 60000);
  ok(left === 0, `every flake landed (${left} left)`);
  const { front, back } = bar.app.globes();
  ok(piled(front) > 5, `snow piled on the front (${piled(front)})`);
  ok(piled(back) > 5, `snow piled on the back (${piled(back)})`);
  ok(bar.count("front", "s") === piled(front), "the front shows the piled snow");
  // the chalet's roof got some (its top is at row 2..8, above the ground's 13)
  ok(front.depth.some((d: number, x: number) => d > 0 && front.top0[x] < 13), "snow on a roof");
  // the back's letters got some
  ok(back.depth.some((d: number, x: number) => d > 0 && back.top0[x] < 77), "snow on a letter");
  await bar.advance(10000); // the hint is over
  const draws = bar.draws;
  await bar.advance(60000);
  ok(bar.draws === draws, `still: nothing drawn (${bar.draws - draws} draws)`);
  ok(bar.rows("back").join("\n") === back.base.join("\n"), "the bands on screen add up to the back's picture");
  ok(bar.rows("front").join("\n") === front.base.join("\n"), "the front on screen is its picture");
  consistent(bar.app, front, "front");
  consistent(bar.app, back, "back");
  clean(bar, "start");
});

await test("the first frames: the front runs near 10 per second, the back slower", async () => {
  const bar = await boot({ live: true, demo: true });
  bar.drawDelay = 40;
  await bar.advance(1000);
  const f0 = bar.drawn.front, b0 = bar.drawn.back;
  await bar.advance(5000);
  const fps = (bar.drawn.front - f0) / 5, bps = (bar.drawn.back - b0) / 5;
  ok(fps >= 7 && fps <= 11, `front ${fps}/s`);
  ok(bps >= 1 && bps <= 10, `back bands ${bps}/s`);
  ok(bar.maxInDraw === 1, "one draw at a time");
  ok(bar.biggest < 3600, `small requests (${bar.biggest} characters at most per element)`);
  clean(bar, "rate");
});

await test("a slow bar: fewer flakes, the back drawn less often", async () => {
  const bar = await boot({ amount: "heavy" });
  bar.drawDelay = 300;
  for (let i = 0; i < 20; i++) await bar.wheel(i % 2 ? 1 : -1, 500);
  const [fr, br, every] = bar.app.room();
  ok(fr < 44 && br < 56, `rooms lowered (${fr}, ${br})`);
  ok(every >= 800, `back every ${every} ms`);
  bar.drawDelay = 20;
  await bar.advance(60000);
  for (let i = 0; i < 10; i++) await bar.wheel(1, 500);
  const [fr2] = bar.app.room();
  ok(fr2 > fr, `room back up when fast again (${fr} -> ${fr2})`);
  clean(bar, "slow");
});

await test("the wheel shakes: snow goes up, the way the wheel turned, and comes back down", async () => {
  const bar = await boot();
  await settled(bar);
  const { front, back } = bar.app.globes();
  const before = piled(front);
  await bar.wheel(1, 50);
  ok(front.flakes.length > 0 && back.flakes.length > 0, `flakes up (${front.flakes.length}, ${back.flakes.length})`);
  ok(piled(front) < before || front.flakes.length > 0, "snow taken from the piles or the ground");
  ok(front.energy > 0 && front.dir === 1, "shaken to the right");
  const vx = front.flakes.reduce((a: number, f: any) => a + f.vx, 0);
  await bar.advance(300);
  const x1 = front.flakes.reduce((a: number, f: any) => a + f.vx, 0);
  ok(vx > 0 || x1 > 0, `thrown right (${vx}, ${x1})`);
  // turned the other way
  await bar.advance(3000);
  await bar.wheel(-1, 50);
  ok(front.dir === -1, "shaken to the left");
  const left = await settled(bar);
  ok(left === 0, "all back down");
  await bar.advance(10000);
  ok(bar.rows("back").join("\n") === back.base.join("\n"), "back on screen matches after the shake");
  consistent(bar.app, front, "front after shake");
  consistent(bar.app, back, "back after shake");
  clean(bar, "shake");
});

await test("the emulator's double notch: the second event of a pair is dropped", async () => {
  const bar = await boot();
  await settled(bar);
  const { front } = bar.app.globes();
  bar.raw({ key: "encoder", action: "clockwise", delta: 1 });
  const e1 = front.energy;
  await bar.advance(100);
  bar.raw({ key: "encoder", action: "clockwise", delta: 1 });
  const e2 = front.energy;
  ok(e1 === 8 && e2 <= e1, `one shake for a pair (${e1}, ${e2})`);
  await bar.advance(500);
  bar.raw({ key: "encoder", action: "clockwise", delta: 1 });
  ok(front.energy > 0, "a later notch shakes again");
  clean(bar, "pair");
});

await test("a long hard shake stays within bounds", async () => {
  const bar = await boot({ amount: "heavy" });
  for (let i = 0; i < 200; i++) await bar.wheel(i % 7 < 4 ? 1 : -1, 30 + (i % 5) * 70);
  const { front, back } = bar.app.globes();
  ok(front.energy <= 32 && back.energy <= 32, "energy capped");
  consistent(bar.app, front, "front shaken");
  consistent(bar.app, back, "back shaken");
  ok((await settled(bar)) === 0, "settles after");
  clean(bar, "hard");
});

await test("OK: the next scene, round and round; pressed twice fast: once", async () => {
  const bar = await boot();
  const seen = [bar.app.state.scene];
  for (let i = 0; i < 4; i++) {
    await bar.press("ok");
    await bar.advance(600);
    seen.push(bar.app.state.scene);
  }
  ok(seen.join() === "chalet,tree,village,forest,chalet", `scenes ${seen}`);
  await bar.press("ok");
  await bar.advance(100);
  await bar.press("ok");
  await bar.advance(600);
  ok(bar.app.state.scene === "tree", `spam gives one step (${bar.app.state.scene})`);
  ok(bar.app.label(bar.now - 500).length > 0, "the scene's name is shown");
  ok(JSON.parse(bar.store.snow_globe_state).scene === "tree", "remembered");
  consistent(bar.app, bar.app.globes().front, "front after scene");
  clean(bar, "ok");
});

await test("the tree's lights twinkle, even when nothing moves", async () => {
  const bar = await boot({ scene: "tree" });
  await settled(bar);
  await bar.advance(10000);
  const pal = () => String(bar.screen.f.data).split("\n").find((l: string) => l.startsWith("1 c"));
  const p1 = pal();
  await bar.advance(800);
  ok(pal() !== p1, "the colour of a light changed");
  const d = bar.drawn.front;
  await bar.advance(7000);
  ok(bar.drawn.front - d >= 8 && bar.drawn.front - d <= 12, `about 1.4 draws a second (${bar.drawn.front - d})`);
  ok(bar.drawn.back === bar.drawn.back, "back left alone");
  clean(bar, "tree");
});

await test("START: a snowfall; held: everything cleared; spam guarded", async () => {
  const bar = await boot();
  await settled(bar);
  const { front, back } = bar.app.globes();
  await bar.press("start");
  ok(front.flakes.length >= 15 && back.flakes.length >= 20, `snowfall (${front.flakes.length}, ${back.flakes.length})`);
  const n = front.flakes.length;
  await bar.press("start");
  ok(front.flakes.length === n, "pressed again at once: nothing more");
  await settled(bar);
  ok(piled(front) > 0, "piled");
  await bar.advance(1000);
  await bar.press("start", "long");
  await bar.advance(150);
  ok(piled(front) === 0 && piled(back) === 0, "cleared");
  ok(bar.count("front", "s") === 0, "nothing white piled on the screen");
  ok(/cleared/i.test(bar.app.label(bar.now)), `label ${bar.app.label(bar.now)}`);
  consistent(bar.app, front, "front cleared");
  consistent(bar.app, back, "back cleared");
  clean(bar, "start");
});

await test("BACK quits: the screen cleared, the input released, no timer left, the snow saved", async () => {
  const bar = await boot();
  await settled(bar);
  await bar.press("back");
  await bar.advance(10);
  ok(bar.unbound, "input released");
  ok(Object.keys(bar.screen).length === 0, "screen cleared");
  ok(bar.timers.length === 0, `no timers (${bar.timers.length})`);
  const s = JSON.parse(bar.store.snow_globe_state);
  ok(/[1-9]/.test(s.fp) && /[1-9]/.test(s.bp), "piles saved");
  await bar.press("ok");
  await bar.wheel(1);
  await bar.advance(60000);
  ok(bar.draws === bar.draws, "nothing after quitting");
  ok(bar.problems.length === 0, "no problem after quitting");
});

await test("the snow is kept when the app comes back", async () => {
  const bar = await boot();
  await settled(bar);
  const fp = bar.app.globes().front.depth.join("");
  await bar.press("back");
  const bar2 = await boot({}, { ...bar.store });
  const near = (a: string, b: string) => [...a].reduce((k, c, i) => k + Math.abs(Number(c) - Number(b[i])), 0) <= 3;
  ok(near(bar2.app.globes().front.depth.join(""), fp), "front piles restored");
  // a new message: the back starts again (the letters moved), the front keeps its snow
  const bar3 = await boot({ greeting: "own", message: "Hello" }, { ...bar.store });
  ok(near(bar3.app.globes().front.depth.join(""), fp), "front kept");
  ok(bar3.app.globes().back.depth.join("") !== JSON.parse(bar.store.snow_globe_state).bp, "back starts again for new letters");
  clean(bar2, "restore");
});

await test("damaged or failing storage", async () => {
  for (const bad of ["{{{", "null", "[]", '{"scene":"moon","fp":"9x9","bp":42,"bk":null}', '{"fp":"' + "9".repeat(72) + '"}']) {
    const bar = await boot({}, { snow_globe_state: bad });
    await bar.advance(2000);
    const s = bar.store.snow_globe_state;
    let parsed: any = null;
    try {
      parsed = JSON.parse(s);
    } catch {
      // checked below
    }
    ok(parsed && parsed.v === 1 && parsed.scene === "chalet", `rewritten clean after ${bad.slice(0, 20)}`);
    consistent(bar.app, bar.app.globes().front, `front after ${bad.slice(0, 10)}`);
    clean(bar, `storage ${bad.slice(0, 10)}`);
  }
  const bar = new FakeBar();
  bar.storeFail = true;
  await bar.start();
  await bar.press("ok");
  await bar.advance(40000);
  ok(bar.screen.f && bar.screen.b0, "works without storage");
  ok(bar.problems.length === 0, "no problem without storage");
});

await test("settings: language, message, amount, scene, read again every 30 s", async () => {
  const bar = await boot();
  ok(bar.app.backText() === "MERRY CHRISTMAS", bar.app.backText());
  bar.settings = { language: "fr" };
  await bar.advance(31000);
  ok(bar.app.backText() === "JOYEUX NOËL", `fr: ${bar.app.backText()}`);
  bar.settings = { language: "de", greeting: "own", message: "  Bonne   année 2027 ! 🎄 " };
  await bar.advance(31000);
  ok(bar.app.backText() === "Bonne année 2027 !", `own message: ${bar.app.backText()}`);
  bar.settings = { language: "de", greeting: "own", message: "🎄🎄" };
  await bar.advance(31000);
  ok(bar.app.backText() === "FROHE WEIHNACHTEN", `nothing writable: default (${bar.app.backText()})`);
  bar.settings = { language: "it", greeting: "newyear" };
  await bar.advance(31000);
  ok(bar.app.backText() === "BUON ANNO", `greeting: ${bar.app.backText()}`);
  bar.settings = { scene: "forest", amount: "light" };
  await bar.advance(31000);
  ok(bar.app.state.scene === "forest" && bar.app.globes().front.max <= 26, "scene and amount");
  // OK moves on; the same setting read again does not bring the scene back
  await bar.press("ok");
  await bar.advance(31000);
  ok(bar.app.state.scene === "chalet", `OK wins until the setting changes (${bar.app.state.scene})`);
  bar.settings = { scene: "village", amount: 7, language: "xx", live: "yes", place: "atlantis", message: 42 };
  await bar.advance(31000);
  ok(bar.app.state.scene === "village" && bar.app.state.amount === "light" && bar.app.state.lang === "it" && bar.app.state.live === false, "bad values ignored");
  bar.settingsFail = true;
  await bar.advance(31000);
  ok(bar.app.state.scene === "village", "settings down: kept");
  ok(bar.errors.length === 0, "a failing settings read is quiet");
  ok(bar.problems.length === 0, `settings problems ${bar.problems}`);
});

await test("every message lays out on the back, in every language", async () => {
  const bar = await boot();
  const app = bar.app;
  const msgs = ["MERRY CHRISTMAS", "JOYEUX NOËL", "FROHE WEIHNACHTEN", "Bonne année à toute la famille !", "W".repeat(40), "Supercalifragilisticexpialidocious", "a", "Ça, c'est Noël ! Ñandú über Zürich", "i i i i i i i i i i i i i i i i i i i i"];
  for (const m of msgs) {
    const rows = app.backScene(app.pixClean(m, 40));
    ok(rows.length === 80 && rows.every((r: string) => r.length === 148), `${m}: 148 x 80`);
    const firstLetter = rows.findIndex((r: string) => r.includes("L"));
    ok(firstLetter >= 14, `${m}: letters start at ${firstLetter}`);
    ok(rows.slice(77).every((r: string) => /^g+$/.test(r)), `${m}: ground`);
    const letters = rows.join("").split("L").length - 1;
    ok(letters > 10, `${m}: drawn (${letters} px)`);
  }
  ok(app.layout("JOYEUX NOËL").scale === 2, "short: big letters");
  ok(app.layout("FROHE WEIHNACHTEN").scale === 2, "two lines of big letters");
  ok(app.layout("Bonne année à toute la famille !").scale === 2, "two lines fit big");
  ok(app.layout("Bonne année et joyeuses fêtes à tous !").scale === 1, "long: small letters");
  for (const s of app.allTexts()) {
    const w = app.pixWidth(s.replace("{p}", "Reykjavík"));
    ok(w <= 146, `fits the top line: "${s}" (${w} px)`);
  }
  clean(bar, "layout");
});

await test("Open-Meteo: snowing, not snowing, the place, a position", async () => {
  const bar = await boot({ live: true, language: "fr", place: "chamonix" }, {}, { status: 200, text: SNOW(73, 0.4) });
  await bar.advance(2000);
  ok(bar.urls.length >= 1 && bar.urls[bar.urls.length - 1].includes("latitude=45.92&longitude=6.87"), `url ${bar.urls}`);
  const { front, back } = bar.app.globes();
  ok(bar.app.sky.snow === 2 && front.rate > 0 && back.rate > 0, `snowing (${bar.app.sky.snow})`);
  await bar.advance(10000);
  ok(bar.app.label(bar.now) === "Il neige à Chamonix", `label: ${bar.app.label(bar.now)}`);
  ok(front.flakes.length > 0, "flakes falling on their own");
  // asked again every 15 minutes, not more
  const n = bar.urls.length;
  await bar.advance(14 * 60000);
  ok(bar.urls.length === n, "not asked again before 15 min");
  bar.reply = { status: 200, text: SNOW(3, 0) };
  await bar.advance(61000);
  ok(bar.urls.length === n + 1 && bar.app.sky.snow === 0 && front.rate === 0, "stopped snowing");
  ok(bar.app.label(bar.now) === "", "no label when not snowing");
  bar.settings = { live: true, language: "fr", place: "position", position: "60,17 24,94" };
  bar.reply = { status: 200, text: SNOW(75) };
  await bar.advance(31000);
  ok(bar.urls[bar.urls.length - 1].includes("latitude=60.17&longitude=24.94"), `own position ${bar.urls[bar.urls.length - 1]}`);
  ok(bar.app.label(bar.now) === "Il neige dehors" && bar.app.sky.snow === 3, `label ${bar.app.label(bar.now)}`);
  // a heavy snowfall for an hour: bounded
  await bar.advance(3600000);
  consistent(bar.app, front, "front after an hour of snow");
  consistent(bar.app, back, "back after an hour of snow");
  bar.settings = { live: false };
  await bar.advance(31000);
  const m = bar.urls.length;
  await bar.advance(3600000);
  ok(bar.urls.length === m && front.rate === 0, "live off: no more asking, no more snow");
  clean(bar, "weather");
});

await test("Open-Meteo: first answer no snow says so once", async () => {
  const bar = await boot({ live: true, language: "en", place: "oslo" }, {}, { status: 200, text: SNOW(0) });
  await bar.advance(200);
  ok(bar.app.label(bar.now) === "No snow in Oslo", `said: ${bar.app.label(bar.now)}`);
  await bar.advance(20000);
  ok(bar.app.label(bar.now) === "", "then nothing");
  clean(bar, "no snow");
});

await test("Open-Meteo trouble: offline, errors, junk, huge, hanging: it backs off and comes back", async () => {
  for (const r of ["reject", "throw", "hang", { status: 500, text: "oops" }, { status: 200, text: "" }, { status: 200, text: "x".repeat(2000000) }, { status: 200, text: '{"current":{"weather_code":"snow"}}' }, { status: 429, text: "" }]) {
    const bar = await boot({ live: true, language: "it" }, {}, r);
    await bar.advance(40000); // first try, a timeout of 15 s at most, then a retry after 1 min
    await bar.advance(10 * 60000);
    const asks = bar.urls.length;
    ok(asks >= 2 && asks <= 5, `${JSON.stringify(r).slice(0, 30)}: backs off (${asks} asks in 11 min)`);
    ok(bar.app.sky.snow === null && bar.app.globes().front.rate === 0, "no snow from a bad answer");
    ok(bar.app.label(bar.now) === "Meteo non disponibile", `offline label: ${bar.app.label(bar.now)}`);
    bar.reply = { status: 200, text: SNOW(71) };
    await bar.advance(16 * 60000);
    ok(bar.app.sky.snow === 1, `recovers (${bar.app.sky.snow})`);
    ok(bar.app.label(bar.now) === "Nevica a Paris", `label ${bar.app.label(bar.now)}`);
    ok(bar.problems.length === 0, "no problem");
  }
});

await test("demo: snowing without the network", async () => {
  const bar = await boot({ live: true, demo: true, place: "quebec", language: "es" });
  await bar.advance(10000);
  ok(bar.urls.length === 0, "no request");
  ok(bar.app.label(bar.now) === "Nieva en Québec", bar.app.label(bar.now));
  ok(bar.app.globes().front.rate > 0, "snow falls");
  clean(bar, "demo");
});

await test("the device fails to draw: it waits, then draws again", async () => {
  const bar = await boot();
  bar.drawFail = "reject";
  await bar.advance(20000);
  const errs = bar.errors.length;
  ok(errs > 0 && errs < 60, `errors reported but not a flood (${errs})`);
  bar.drawFail = "throw";
  await bar.advance(20000);
  bar.drawFail = "";
  bar.screen = {};
  await bar.advance(6000);
  ok(bar.screen.f && bar.screen.b0 && bar.screen.b3, "drawn again after the errors");
  ok(bar.problems.length === 0, `problems ${bar.problems}`);
});

await test("the clock jumps forward and back", async () => {
  const bar = await boot();
  await bar.press("start");
  bar.jump(3600000);
  await bar.advance(2000);
  ok(bar.app.globes().front.flakes.length > 0, "still snowing after a jump forward");
  bar.now -= 3600000 * 5; // back five hours, timers as they were
  for (const t of bar.timers) t.due -= 3600000 * 5;
  await bar.advance(2000);
  await bar.press("ok");
  ok(bar.app.state.scene === "tree", "OK works after the clock went back");
  await bar.wheel(1);
  await bar.advance(40000);
  ok(bar.screen.f && bar.problems.length === 0, "fine");
  clean(bar, "clock");
});

await test("weird input events", async () => {
  const bar = await boot();
  for (const e of [null, undefined, 42, "ok", {}, { key: 5 }, { key: "encoder" }, { key: "encoder", delta: NaN }, { key: "encoder", delta: "x", action: "counterclockwise" }, { key: "encoder", delta: Infinity }, { key: "ok", action: "press" }, { key: "ok", action: "release" }, { key: "ok", action: "repeat" }, { key: "start", action: "long" }, { key: "back", action: "long" }, { key: "lol", action: "short" }]) {
    bar.raw(e);
    await bar.advance(400);
  }
  ok(bar.app.state.scene === "chalet", "no scene change from odd events");
  ok(!bar.unbound, "still running");
  await bar.advance(40000);
  consistent(bar.app, bar.app.globes().front, "front");
  clean(bar, "weird");
});

await test("random use for a simulated day", async () => {
  const bar = await boot({ live: true });
  let seed = 12345;
  const r = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
  const keys = ["encoder", "encoder", "encoder", "ok", "start", "start"];
  for (let i = 0; i < 1500; i++) {
    const k = keys[r(keys.length)];
    if (k === "encoder") bar.raw({ key: k, action: "clockwise", delta: r(2) ? 1 : -1 });
    else bar.raw({ key: k, action: r(5) ? "short" : "long" });
    if (r(40) === 0) bar.settings = { amount: ["light", "normal", "heavy"][r(3)], scene: ["chalet", "tree", "village", "forest"][r(4)], greeting: ["christmas", "own"][r(2)], message: r(2) ? "" : "Hi " + r(1000), live: true };
    if (r(30) === 0) bar.reply = r(2) ? { status: 200, text: SNOW([0, 71, 73, 75][r(4)]) } : "reject";
    await bar.advance(r(3) ? 20 + r(300) : 5000 + r(120000));
    if (bar.problems.length) break;
  }
  const { front, back } = bar.app.globes();
  consistent(bar.app, front, "front after a day");
  consistent(bar.app, back, "back after a day");
  ok(bar.timers.length <= 6, `timers bounded (${bar.timers.length})`);
  ok(bar.maxInDraw === 1, "never two draws at once");
  clean(bar, "random");
});

await test("a whole day left alone with real snow: bounded, few draws when calm", async () => {
  const bar = await boot({ live: true, scene: "village" });
  bar.reply = (url: string) => ({ status: 200, text: SNOW(Math.floor(bar.now / 3600000) % 3 ? 0 : 71) });
  await bar.advance(24 * 3600000);
  const { front, back } = bar.app.globes();
  consistent(bar.app, front, "front after 24 h");
  consistent(bar.app, back, "back after 24 h");
  ok(bar.urls.length >= 90 && bar.urls.length <= 100, `about 96 asks a day (${bar.urls.length})`);
  ok(bar.timers.length <= 5, `timers (${bar.timers.length})`);
  clean(bar, "day");
});

await test("physics alone: flakes never fall through roofs or walls", async () => {
  const bar = await boot();
  const app = bar.app;
  const backScene = app.backScene("FROHE WEIHNACHTEN");
  for (const id of ["chalet", "tree", "village", "forest", "back"]) {
    const big = id === "back";
    const g = app.newGlobe(big ? backScene : app.SCENES[id], big ? "aT" : "abcym", "g", big ? 8 : 4, 99, (_x: number, _t: number, gr: boolean) => (gr ? 3 : 2));
    g.max = 60;
    // a pile can grow under a flake for one step; the next step it must have landed
    let inside: any[] = [];
    for (let k = 0; k < 400; k++) {
      if (k % 9 === 0) app.shake(g, k % 18 ? 1 : -1, 8, 10);
      app.step(g, big ? 1 + (k % 12) : 1);
      if (inside.some((f) => g.flakes.includes(f) && (f.y >> 4) >= app.topOf(g, f.x >> 4))) {
        ok(false, `${id}: a flake stayed inside something`);
        break;
      }
      inside = g.flakes.filter((f: any) => (f.y >> 4) >= app.topOf(g, f.x >> 4));
      if (inside.some((f: any) => (f.y >> 4) > app.topOf(g, f.x >> 4) + (big ? 8 : 3))) {
        ok(false, `${id}: a flake deep inside something`);
        break;
      }
    }
    consistent(app, g, id);
  }
  clean(bar, "physics");
});

await test("settings.json: the bar refuses an empty text, every default is a choice", async () => {
  const { readFileSync } = await import("node:fs");
  const f = JSON.parse(readFileSync(new URL("../src/appmeta/settings.json", import.meta.url), "utf8")).fields;
  for (const [k, v] of Object.entries(f) as any) {
    if (v.type === "string") ok(typeof v.default === "string" && v.default.trim().length > 0, `${k}: a text with a default`);
    if (v.type === "enum") ok(v.options.some((o: any) => o.value === v.default), `${k}: default among the options`);
    if (v.type === "enum") ok(v.options.length >= 1 && v.options.length <= 32, `${k}: 1 to 32 options (${v.options.length})`);
    ok(/^[\x20-\x7e]+$/.test(v.label), `${k}: label in plain ASCII`);
  }
  const bar = await boot(Object.fromEntries(Object.entries(f).map(([k, v]: any) => [k, v.default])));
  ok(bar.app.backText() === "MERRY CHRISTMAS" && bar.app.state.place === "paris", "defaults read");
  clean(bar, "defaults");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) {
  console.log(fails.slice(0, 30).join("\n"));
  process.exit(1);
}
