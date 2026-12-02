import { device } from "@shared/device";
import { loadValues, type SettingsValues } from "@shared/settings";
import manifest from "./appmeta/manifest.json";
import { LANGS, tr, type Lang } from "./texts";
import { pixClean } from "./pixfont";
import { SCENES, SCENE_IDS, FRONT_COLORS, SKY, type SceneId } from "./scenes";
import { backScene, labelRows, BACK_W, BACK_H } from "./message";
import { PLACES, parsePosition, weatherUrl, readSnow, type Snowfall } from "./weather";
import { newGlobe, setScene, setOverlay, snowFromTop, shake, clearSnow, fillPiles, pilesText, setPiles, busy, step, picture, type Globe } from "./snow";

/*
 * Snow Globe: a snow globe on the BUSY Bar.
 *
 * - Front: a little winter scene (a chalet, a Christmas tree, a village, a forest). Turn the wheel to shake the globe:
 *   the snow is thrown up, swirls the way the wheel turned, then falls slowly and piles up on the roofs and the ground.
 * - Back: a message ("MERRY CHRISTMAS", or your own) in big letters: the snow piles up on each letter.
 * - OK: the next scene. START: a snowfall; held: the snow is cleared. BACK: quit.
 * - When it really snows where you live (Open-Meteo, optional), it snows in the globe on its own.
 *
 * The bar's engine is slow: each screen is one picture made of rows of text that change a pixel at a time
 * (src/snow.ts). The front is drawn up to 10 times a second, the back less often, and nothing is drawn when nothing moves.
 */

const APP = manifest.id;
const STORE_KEY = "snow_globe_state";
const TICK = 100; // one step of the snow
const IDLE_MS = 400; // nothing moves: look again this often (the lights of the tree, the labels)
const SETTINGS_MS = 30000;
const SAVE_MS = 30000;
const WEATHER_MS = 15 * 60000; // Open-Meteo's "current" changes every 15 minutes
const RETRY_MIN = [1, 2, 5, 10, 15];
const TIMEOUT_MS = 15000;
const GUARD_MS = 500; // a button pressed again sooner does nothing
const HINT_EACH = 2500;
const FLASH_MS = 2500;

type Amount = "light" | "normal" | "heavy";
const AMOUNTS: Record<Amount, { front: number; back: number; lift: number; burst: number }> = {
  light: { front: 24, back: 20, lift: 8, burst: 14 },
  normal: { front: 34, back: 30, lift: 11, burst: 20 },
  heavy: { front: 44, back: 40, lift: 14, burst: 28 },
};
const FALL_RATE = [0, 6, 12, 20]; // flakes from the top on their own when it snows outside, in 1/16 per step

const state = {
  lang: "en" as Lang,
  scene: "chalet" as SceneId,
  sceneSetting: "", // the scene in the settings when last read: a change there wins over the OK button
  greeting: "christmas" as "christmas" | "newyear" | "holidays" | "own",
  message: "Let it snow!",
  amount: "normal" as Amount,
  live: false,
  place: "paris",
  position: "",
  demo: false,
};

function report(e: unknown): void {
  console.error(String((e as { message?: string })?.message ?? e));
}
const t = (key: string, place = "") => tr(key, state.lang, place);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

// --- The two globes -----------------------------------------------------------------------------------------------------
const capFront = (_x: number, _top: number, ground: boolean) => (ground ? 3 : 2);
/** The back: 3 pixels on a letter; on the ground 5, but only 2 under the message (no towers in the gaps between letters). */
function capBackOf(scene: string[]): (x: number, top: number, ground: boolean) => number {
  let first = scene[0].length, last = -1;
  for (const row of scene) {
    const i = row.indexOf("L");
    if (i >= 0) {
      first = Math.min(first, i);
      last = Math.max(last, row.lastIndexOf("L"));
    }
  }
  return (x, _top, ground) => (!ground ? 3 : x >= first - 2 && x <= last + 2 ? 2 : 5);
}
let front: Globe | null = null;
let back: Globe | null = null;
let backText = "";

function messageText(): string {
  if (state.greeting === "own") return pixClean(state.message, 40) || t("christmas");
  return t(state.greeting);
}
/** Builds the back again when its message changed (its snow goes: the letters moved). */
function syncBack(): void {
  const text = messageText();
  if (back && text === backText) return;
  backText = text;
  const scene = backScene(text);
  const cap = capBackOf(scene);
  if (!back) {
    back = newGlobe(scene, "aT", "g", 8, 77, cap);
    back.bandH = BACK_H / 4;
  } else setScene(back, scene, cap);
  fillPiles(back, 8);
  shownLabel = null;
}
function applyAmount(): void {
  const a = AMOUNTS[state.amount];
  if (front) front.max = Math.min(a.front, frontRoom);
  if (back) back.max = Math.min(a.back, backRoom);
}

// --- The pictures ---------------------------------------------------------------------------------------------------------
const LIGHTS = ["#FF4A3A", "#4AB8FF", "#FFD23A", "#5CFF7A"];
const BACK_COLORS: Record<string, string> = { a: "#000000", L: "#9A9A9A", T: "#7A7A7A", g: "#B0B0B0", s: "#FFFFFF", w: "#FFFFFF", v: "#8C8C8C" };
let twinkle = -1;

function xpm(w: number, h: number, colors: Record<string, string>, rows: string[]): string {
  let pal = "";
  let n = 0;
  for (const k in colors) {
    pal += `${k} c ${colors[k]}\n`;
    n++;
  }
  return `! XPM2\n${w} ${h} ${n} 1\n${pal}${rows.join("\n")}`;
}
function frontColors(): Record<string, string> {
  if (state.scene !== "tree") return FRONT_COLORS;
  const c: Record<string, string> = { ...FRONT_COLORS };
  c["1"] = LIGHTS[twinkle % 4];
  c["2"] = LIGHTS[(twinkle + 1) % 4];
  c["3"] = LIGHTS[(twinkle + 2) % 4];
  c.X = twinkle % 2 ? "#FFF6C8" : "#FFD84A";
  return c;
}
const bmp = (id: string, data: string, display: string) => ({ id, type: "xpmbitmap", data, x: 0, y: 0, align: "top_left", display });
const BANDS = 4;
const BAND_H = BACK_H / BANDS;
let bandsLeft: Record<number, string> = {}; // bands that changed, still to send
let backPal = "";
/** One band of the back (rows joined), at its place. */
function bandEl(k: number, rows: string): Record<string, unknown> {
  if (!backPal) {
    let n = 0;
    for (const c in BACK_COLORS) {
      backPal += `${c} c ${BACK_COLORS[c]}\n`;
      n++;
    }
    backPal = `${BACK_W} ${BAND_H} ${n} 1\n${backPal}`;
  }
  return { id: `b${k}`, type: "xpmbitmap", data: `! XPM2\n${backPal}${rows}`, x: 0, y: k * BAND_H, align: "top_left", display: "back" };
}

// --- The line of text at the top of the back ------------------------------------------------------------------------------
let hintFrom = 0;
let hintUntil = 0;
let flash = { text: "", until: 0 };
let shownLabel: string | null = null;

/** Where the weather is asked: a city, or the position typed (place "position"). */
function ownPosition(): [number, number] | null {
  return state.place === "position" ? parsePosition(state.position) : null;
}
function placeName(): string {
  return ownPosition() ? "" : (PLACES[state.place] || PLACES.paris)[2];
}
function label(now: number): string {
  if (now >= hintFrom && now < hintUntil) return t(["hint_wheel", "hint_ok", "hint_start"][Math.floor((now - hintFrom) / HINT_EACH) % 3]);
  if (now < flash.until && flash.until - now <= 10000) return flash.text;
  if (state.live) {
    const p = placeName();
    if (sky.snow !== null && sky.snow > 0) return p ? t("snowing_in", p) : t("snowing_out");
    if (sky.fails >= 2) return t("offline");
  }
  return "";
}
function say(text: string, ms = FLASH_MS): void {
  flash = { text, until: Date.now() + ms };
  hintUntil = 0;
}

// --- Snowing outside? ---------------------------------------------------------------------------------------------------
const sky = { snow: null as Snowfall | null, fails: 0, gen: 0, busy: false };
let weatherTimer: ReturnType<typeof setTimeout> | undefined;

function where(): [number, number] {
  const own = ownPosition();
  if (own) return own;
  const p = PLACES[state.place] || PLACES.paris;
  return [p[0], p[1]];
}
function applySnowfall(): void {
  const s = state.live && sky.snow ? sky.snow : 0;
  if (front) front.rate = FALL_RATE[s];
  if (back) back.rate = FALL_RATE[s];
}
function weatherLater(ms: number): void {
  if (weatherTimer !== undefined) clearTimeout(weatherTimer);
  weatherTimer = undefined;
  if (stopped || !state.live) return;
  weatherTimer = setTimeout(() => {
    weatherTimer = undefined;
    void askWeather();
  }, ms);
}
async function getText(url: string): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_ok, fail) => {
    timer = setTimeout(() => fail(new Error("timeout")), TIMEOUT_MS);
  });
  const read = async () => {
    const res = await fetch(url);
    if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : "?"}`);
    return res.text();
  };
  try {
    return await Promise.race([read(), late]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
async function askWeather(): Promise<void> {
  if (stopped || !state.live || sky.busy) return;
  const my = ++sky.gen;
  const before = sky.snow;
  if (state.demo) {
    sky.snow = 2;
    sky.fails = 0;
    applySnowfall();
    weatherLater(WEATHER_MS);
    wake();
    return;
  }
  sky.busy = true;
  let next = WEATHER_MS;
  try {
    const [lat, lon] = where();
    const text = await getText(weatherUrl(lat, lon));
    if (my !== sky.gen || stopped) return;
    const s = readSnow(text);
    if (s === null) throw new Error("bad answer");
    sky.snow = s;
    sky.fails = 0;
    if (before === null && s === 0) {
      const p = placeName();
      say(p ? t("no_snow_in", p) : t("no_snow_out"), 4000);
    }
  } catch {
    if (my !== sky.gen) return;
    sky.fails++;
    if (sky.fails >= 2) sky.snow = null; // too old to trust
    next = RETRY_MIN[Math.min(sky.fails, RETRY_MIN.length) - 1] * 60000;
  } finally {
    if (my === sky.gen) {
      sky.busy = false;
      applySnowfall();
      weatherLater(next);
      wake();
    }
  }
}
/** The place, the live snow or the demo changed: forget the old answer, ask again now. */
function restartWeather(): void {
  sky.gen++;
  sky.busy = false;
  sky.snow = null;
  sky.fails = 0;
  applySnowfall();
  if (state.live) weatherLater(0);
  else weatherLater(-1);
}

// --- Settings -----------------------------------------------------------------------------------------------------------
function applySettings(v: SettingsValues | null): void {
  if (!v) return;
  const weatherBefore = `${state.live},${state.place},${state.position},${state.demo}`;
  if (oneOf(v.language, LANGS) && v.language !== state.lang) {
    state.lang = v.language;
    shownLabel = null;
  }
  if (typeof v.scene === "string" && v.scene !== state.sceneSetting) {
    state.sceneSetting = v.scene;
    if (oneOf(v.scene, SCENE_IDS) && v.scene !== state.scene) setSceneTo(v.scene, false);
  }
  if (oneOf(v.greeting, ["christmas", "newyear", "holidays", "own"] as const)) state.greeting = v.greeting;
  if (typeof v.message === "string") state.message = v.message.slice(0, 80);
  if (oneOf(v.amount, ["light", "normal", "heavy"] as const)) state.amount = v.amount;
  if (typeof v.live === "boolean") state.live = v.live;
  if (typeof v.place === "string" && (PLACES[v.place] || v.place === "position")) state.place = v.place;
  if (typeof v.position === "string") state.position = v.position.slice(0, 64);
  if (typeof v.demo === "boolean") state.demo = v.demo;
  if (ready) {
    syncBack();
    applyAmount();
    if (weatherBefore !== `${state.live},${state.place},${state.position},${state.demo}`) restartWeather();
  }
}
async function readSettings(): Promise<void> {
  try {
    applySettings((await loadValues()) as SettingsValues | null);
  } catch (e) {
    report(e);
  }
}

// --- Storage: the scene and the snow piled up ----------------------------------------------------------------------------
let saved = "";
let pending: { fp?: unknown; bp?: unknown; bk?: unknown } = {};
function save(): void {
  try {
    const s = JSON.stringify({ v: 1, scene: state.scene, ss: state.sceneSetting, fp: front ? pilesText(front) : "", bp: back ? pilesText(back) : "", bk: backText });
    if (s === saved) return;
    localStorage.setItem(STORE_KEY, s);
    saved = s;
  } catch {
    // the snow would start again from nothing at the next launch
  }
}
function restore(): void {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORE_KEY);
    if (raw === null) return;
    const d = JSON.parse(raw) as Record<string, unknown>;
    if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("bad save");
    // anything off in it: written again, clean, once the app runs
    if (d.v !== 1 || !oneOf(d.scene, SCENE_IDS) || typeof d.fp !== "string" || typeof d.bp !== "string" || typeof d.bk !== "string") saved = "!";
    if (oneOf(d.scene, SCENE_IDS)) state.scene = d.scene;
    if (typeof d.ss === "string" && d.ss.length < 20) state.sceneSetting = d.ss;
    pending = { fp: d.fp, bp: d.bp, bk: d.bk };
  } catch {
    // a damaged save is written again, clean, once the app runs
    if (raw !== null) saved = "!";
  }
}

// --- Scenes -------------------------------------------------------------------------------------------------------------
function setSceneTo(id: SceneId, announce: boolean): void {
  state.scene = id;
  if (!front) return;
  setScene(front, SCENES[id], capFront);
  fillPiles(front, 8);
  snowFromTop(front, AMOUNTS[state.amount].burst >> 1);
  if (announce) say(t(id));
  save();
}

// --- The animation ------------------------------------------------------------------------------------------------------
let stopped = false;
let ready = false;
let running = false;
let frameTimer: ReturnType<typeof setTimeout> | undefined;
let lastStep = 0;
let backAt = -Infinity;
let backEvery = 300;
let backSteps = 0;
let avg = TICK;
let drawFails = 0;
let frontRoom = 99; // the most flakes the bar keeps up with (lowered when it is slow)
let backRoom = 99;

function schedule(ms: number): void {
  if (stopped) return;
  if (frameTimer !== undefined) clearTimeout(frameTimer);
  frameTimer = setTimeout(() => {
    frameTimer = undefined;
    void frame();
  }, Math.max(0, ms));
}
/** Something happened: the next step now, not after the idle wait. */
function wake(): void {
  if (ready && !running && !stopped) schedule(0);
}
/** Fewer flakes when a step takes too long, more again when there is time. */
function adapt(cost: number): void {
  avg = (avg * 3 + Math.min(cost, 2000)) >> 2;
  const a = AMOUNTS[state.amount];
  if (avg > 180) {
    frontRoom = Math.max(12, Math.min(frontRoom, a.front) - 2);
    backRoom = Math.max(15, Math.min(backRoom, a.back) - 3);
  } else if (avg < 110) {
    frontRoom = Math.min(99, frontRoom + 1);
    backRoom = Math.min(99, backRoom + 1);
  }
  applyAmount();
  backEvery = Math.max(300, Math.min(1200, avg * 3));
}

async function frame(): Promise<void> {
  if (running || stopped || !front || !back) return;
  running = true;
  const t0 = Date.now();
  let moving = false;
  try {
    const wasBusy = busy(front) || busy(back);
    let el = t0 - lastStep;
    if (!wasBusy || el < 0 || el > 1000) el = TICK; // the clock jumped, or nothing moved: one step
    lastStep = t0;
    const n = Math.max(1, Math.min(3, Math.round(el / TICK)));
    step(front, n);
    backSteps += n;
    // the label at the top of the back
    const text = label(t0);
    if (text !== shownLabel) {
      shownLabel = text;
      setOverlay(back, labelRows(text));
    }
    // the tree's lights
    if (state.scene === "tree") {
      const tw = Math.floor(t0 / 700) % 12;
      if (tw !== twinkle) {
        twinkle = tw;
        front.dirty = true;
      }
    }
    const els: Record<string, unknown>[] = [];
    if (front.dirty) els.push(bmp("f", xpm(72, 16, frontColors(), picture(front)), "front"));
    // the back moves only when it is drawn, in one bigger step
    // The back is sent in bands of 20 rows, only those that changed, two at most per request: a whole back picture
    // in one request (12 KB, copied a few times on its way) takes too much of the bar's small memory.
    const left = Object.keys(bandsLeft);
    if (left.length) {
      for (const k of left.slice(0, 2)) {
        els.push(bandEl(Number(k), bandsLeft[Number(k)]));
        delete bandsLeft[Number(k)];
      }
    } else {
      // while the globe is shaken the front goes first: the back is drawn half as often
      const wait = front.energy > 0 ? backEvery * 2 : backEvery;
      if ((back.dirty || busy(back)) && (t0 - backAt >= wait || t0 < backAt)) {
        step(back, backSteps);
        backSteps = 0;
        backAt = t0;
        const rows = picture(back);
        let n = 0;
        for (let k = 0; k < BANDS; k++) {
          if (!(back.touched & (1 << k))) continue;
          const band = rows.slice(k * BAND_H, (k + 1) * BAND_H).join("\n");
          if (n < 2) els.push(bandEl(k, band));
          else bandsLeft[k] = band;
          n++;
        }
        back.touched = 0;
      }
    }
    if (els.length) await device.DisplayDraw({ application_name: APP, priority: 50, elements: els as never });
    drawFails = 0;
  } catch (e) {
    report(e);
    drawFails++;
    front.dirty = back.dirty = true;
    back.touched = -1; // everything again
    bandsLeft = {};
  } finally {
    running = false;
    const cost = Date.now() - t0;
    if (cost >= 0) adapt(cost);
    moving = busy(front) || busy(back) || front.dirty || back.dirty || Object.keys(bandsLeft).length > 0;
    if (drawFails) schedule(Math.min(5000, 500 * drawFails));
    else schedule(moving ? Math.max(10, TICK - Math.max(0, cost)) : IDLE_MS);
  }
}

// --- Buttons ------------------------------------------------------------------------------------------------------------
let wheelAt = -Infinity;
let wheelDir = 0;
let wheelPaired = false;
const pressedAt: Record<string, number> = {};
/** False when the same button did this less than GUARD_MS ago (a clock gone back lets it through). */
function guard(key: string): boolean {
  const now = Date.now();
  const last = pressedAt[key];
  if (last !== undefined && now >= last && now - last < GUARD_MS) return false;
  pressedAt[key] = now;
  return true;
}

function main(): void {
  restore();
  const intervals: Array<ReturnType<typeof setInterval>> = [];
  let unbind: (() => void) | undefined;
  const quit = () => {
    if (stopped) return;
    save();
    stopped = true;
    ready = false;
    if (frameTimer !== undefined) clearTimeout(frameTimer);
    if (weatherTimer !== undefined) clearTimeout(weatherTimer);
    frameTimer = weatherTimer = undefined;
    while (intervals.length) clearInterval(intervals.pop() as ReturnType<typeof setInterval>);
    if (unbind) unbind();
    unbind = undefined;
    try {
      device.DisplayClear({ application_name: APP }).catch(report);
    } catch (e) {
      report(e);
    }
  };
  const onInput = (event: unknown) => {
    if (!ready || !front || !back) return;
    const ev = (event && typeof event === "object" ? event : {}) as { key?: unknown; action?: unknown; delta?: unknown };
    const key = typeof ev.key === "string" ? ev.key : "";
    if (key === "encoder") {
      const d = typeof ev.delta === "number" && Number.isFinite(ev.delta) && ev.delta !== 0 ? ev.delta : ev.action === "counterclockwise" ? -1 : 1;
      let dir = d > 0 ? 1 : -1;
      // A mouse wheel on the emulator often turns the knob twice per notch (50 to 270 ms apart): the second of such a
      // pair is dropped. Slow turns (over 320 ms apart) count every step.
      const now = Date.now(), gap = now - wheelAt;
      if (dir === wheelDir && gap >= 0 && gap <= 320 && !wheelPaired) {
        wheelPaired = true;
        wheelAt = now;
        dir = 0;
      } else {
        wheelPaired = false;
        wheelAt = now;
        wheelDir = dir;
      }
      if (!dir) return;
      const a = AMOUNTS[state.amount];
      shake(front, dir, 8, a.lift);
      shake(back, dir, 8, a.lift * 2);
      hintUntil = 0;
      wake();
      return;
    }
    const action = ev.action;
    if (key === "back" && action === "short") return quit();
    if (key === "ok" && action === "short") {
      if (!guard("ok")) return;
      setSceneTo(SCENE_IDS[(SCENE_IDS.indexOf(state.scene) + 1) % SCENE_IDS.length], true);
    } else if (key === "start" && action === "short") {
      if (!guard("start")) return;
      const b = AMOUNTS[state.amount].burst;
      snowFromTop(front, b);
      snowFromTop(back, b + (b >> 1));
      hintUntil = 0;
    } else if (key === "start" && action === "long") {
      if (!guard("start")) return;
      clearSnow(front);
      clearSnow(back);
      say(t("cleared"));
      save();
    } else return;
    wake();
  };
  unbind = listen("input", onInput);
  readSettings()
    .then(() => {
      if (stopped) return;
      front = newGlobe(SCENES[state.scene], SKY, "g", 4, 7, capFront);
      syncBack();
      const b = back as Globe;
      const fresh = typeof pending.fp !== "string" || !/[1-9]/.test(pending.fp as string);
      if (fresh) fillPiles(front, 9);
      else setPiles(front, pending.fp);
      if (pending.bk === backText && typeof pending.bp === "string") setPiles(b, pending.bp);
      pending = {};
      applyAmount();
      // a little snow falls when the globe is set down
      snowFromTop(front, fresh ? AMOUNTS[state.amount].burst : 6);
      snowFromTop(b, fresh ? AMOUNTS[state.amount].burst : 8);
      const now = Date.now();
      hintFrom = now;
      hintUntil = now + HINT_EACH * 3;
      ready = true;
      if (saved === "!") save();
      restartWeather();
      intervals.push(setInterval(() => void readSettings().then(wake), SETTINGS_MS));
      intervals.push(setInterval(save, SAVE_MS));
      wake();
    })
    .catch(report);
}

main();
