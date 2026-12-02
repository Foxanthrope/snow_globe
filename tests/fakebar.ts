// A fake BUSY Bar for the tests: device, input, fetch, timers, clock and storage, all under the test's control.
// @ts-nocheck
import { boot } from "./app.gen.ts";

const realImmediate = (globalThis as any).setImmediate as (f: () => void) => void;
export const settle = async (n = 30) => {
  for (let i = 0; i < n; i++) await new Promise<void>((r) => realImmediate(r));
};

type Timer = { id: number; due: number; fn: () => void; every: number };
export type Reply = { status?: number; text?: string } | "reject" | "hang" | "throw" | ((url: string) => any);

export const SNOW = (code: number, cm = 0) =>
  `{"latitude":48.86,"longitude":2.36,"generationtime_ms":0.04,"utc_offset_seconds":0,"timezone":"GMT","elevation":46.0,"current_units":{"time":"iso8601","interval":"seconds","weather_code":"wmo code","snowfall":"cm"},"current":{"time":"2026-12-02T00:45","interval":900,"weather_code":${code},"snowfall":${cm}}}`;

export class FakeBar {
  now: number;
  timers: Timer[] = [];
  nextId = 1;
  screen: Record<string, any> = {};
  draws = 0;
  drawn: { front: number; back: number } = { front: 0, back: 0 };
  clears = 0;
  errors: string[] = [];
  logs: string[] = [];
  urls: string[] = [];
  handler: ((e: any) => void) | null = null;
  unbound = false;
  settings: Record<string, unknown> = {};
  settingsFail = false;
  store: Record<string, string> = {};
  storeFail = false;
  reply: Reply = { status: 200, text: SNOW(3) };
  drawFail: "" | "throw" | "reject" = "";
  drawDelay = 0; // ms of fake time a draw takes
  problems: string[] = [];
  app: any;
  inDraw = 0;
  biggest = 0; // the largest element sent, in characters
  maxInDraw = 0;

  constructor(start = Date.UTC(2026, 11, 2, 10, 0, 0)) {
    this.now = start;
  }

  env() {
    const bar = this;
    const FakeDate = class extends Date {
      constructor(...a: any[]) {
        if (a.length) super(...(a as [])); else super(bar.now);
      }
      static now() {
        return bar.now;
      }
    };
    const device = {
      DisplayDraw: async (req: any) => {
        if (bar.drawFail === "throw") throw new Error("draw failed");
        bar.inDraw++;
        bar.maxInDraw = Math.max(bar.maxInDraw, bar.inDraw);
        await settle(1);
        if (bar.drawDelay) bar.now += bar.drawDelay;
        bar.inDraw--;
        if (bar.drawFail === "reject") throw new Error("draw rejected");
        bar.draws++;
        for (const e of req.elements) {
          bar.check(e);
          bar.screen[e.id] = e;
          bar.drawn[e.display]++;
        }
      },
      DisplayClear: async (req: any) => {
        bar.clears++;
        if (!req || !req.element_ids) bar.screen = {};
        else for (const id of req.element_ids) delete bar.screen[id];
      },
      AudioPlay: () => Promise.resolve({}),
      AudioStop: () => Promise.resolve({}),
      TimeGet: async () => ({ timestamp: "2026-12-02T11:00:00+01:00" }),
      AppsSettingsGet: async () => {
        if (bar.settingsFail) throw new Error("settings down");
        return { values: { ...bar.settings } };
      },
    };
    return {
      device,
      listen: (type: string, h: any) => {
        if (type !== "input") throw new TypeError("bad type");
        if (bar.handler) throw new TypeError("already");
        bar.handler = h;
        return () => {
          bar.handler = null;
          bar.unbound = true;
        };
      },
      fetch: (url: string) => {
        bar.urls.push(url);
        let r: any = bar.reply;
        if (typeof r === "function") r = r(url);
        if (r === "throw") throw new TypeError("fetch threw");
        if (r === "reject") return Promise.reject(new TypeError("network down"));
        if (r === "hang") return new Promise(() => undefined);
        const status = r.status ?? 200;
        return Promise.resolve({ status, ok: status >= 200 && status < 300, text: async () => r.text ?? "" });
      },
      localStorage: {
        getItem: (k: string) => {
          if (bar.storeFail) throw new Error("storage");
          return k in bar.store ? bar.store[k] : null;
        },
        setItem: (k: string, v: string) => {
          if (bar.storeFail) throw new Error("storage");
          bar.store[k] = String(v);
        },
      },
      setTimeout: (fn: () => void, ms = 0) => bar.add(fn, ms, 0),
      setInterval: (fn: () => void, ms = 0) => bar.add(fn, ms, Math.max(1, ms)),
      clearTimeout: (id: number) => bar.remove(id),
      clearInterval: (id: number) => bar.remove(id),
      Date: FakeDate,
      console: { log: (...a: any[]) => bar.logs.push(a.join(" ")), error: (...a: any[]) => bar.errors.push(a.join(" ")) },
    };
  }

  add(fn: () => void, ms: number, every: number) {
    const id = this.nextId++;
    this.timers.push({ id, due: this.now + Math.max(0, Number(ms) || 0), fn, every });
    return id;
  }
  remove(id: number) {
    this.timers = this.timers.filter((t) => t.id !== id);
  }

  async start() {
    this.app = boot(this.env());
    await settle();
    await this.advance(10);
    return this;
  }

  /** Time passes: timers fire in order, promises settle after each. */
  async advance(ms: number) {
    const end = this.now + ms;
    for (let guard = 0; guard < 2000000; guard++) {
      this.timers.sort((a, b) => a.due - b.due || a.id - b.id);
      const t = this.timers[0];
      if (!t || t.due > end) break;
      this.now = Math.max(this.now, t.due);
      if (t.every) t.due += t.every;
      else this.remove(t.id);
      try {
        t.fn();
      } catch (e) {
        this.problems.push(`timer threw: ${(e as Error).message}`);
      }
      await settle(12);
    }
    this.now = Math.max(this.now, end);
    await settle();
  }
  /** The clock jumps (the bar sets its time): timers keep what they had left, nothing is caught up. */
  jump(ms: number) {
    this.now += ms;
    for (const t of this.timers) t.due += ms;
  }

  async press(key: string, action = "short") {
    if (this.handler) this.handler({ key, action });
    await settle();
  }
  async wheel(delta: number, gap = 400) {
    if (this.handler) this.handler({ key: "encoder", action: delta > 0 ? "clockwise" : "counterclockwise", delta });
    await this.advance(gap);
  }
  raw(e: any) {
    if (this.handler) this.handler(e);
  }

  /** Every element must be a valid picture that fits its display exactly. */
  check(e: any) {
    const front = e.display === "front";
    const bad = (m: string) => this.problems.push(`${e.id}: ${m}`);
    if (e.type !== "xpmbitmap") return bad(`unexpected ${e.type}`);
    const band = front ? 0 : Number(String(e.id).slice(1));
    if (front ? e.id !== "f" : !/^b[0-3]$/.test(e.id)) bad("unknown id");
    if (e.x !== 0 || e.y !== band * 20) bad(`at ${e.x},${e.y}`);
    const lines = String(e.data).split("\n");
    if (lines[0] !== "! XPM2") return bad("not XPM2");
    const [w, h, n, cpp] = lines[1].split(" ").map(Number);
    if (front ? w !== 72 || h !== 16 : w !== 148 || h !== 20) bad(`size ${w}x${h}`);
    this.biggest = Math.max(this.biggest, JSON.stringify(e).length);
    if (cpp !== 1 || n < 1 || n > 32) bad(`colours ${n} ${cpp}`);
    const pal = new Set<string>();
    for (let i = 0; i < n; i++) {
      const m = /^(.) c (#[0-9A-Fa-f]{6}|none)$/.exec(lines[2 + i]);
      if (!m) bad(`palette line ${lines[2 + i]}`);
      else pal.add(m[1]);
    }
    const rows = lines.slice(2 + n);
    if (rows.length !== h) bad(`${rows.length} rows`);
    for (const r of rows) {
      if (r.length !== w) return bad(`row of ${r.length}`);
      for (const c of r) if (!pal.has(c)) return bad(`colour ${c} not in palette`);
    }
  }

  rows(display: "front" | "back"): string[] {
    const ids = display === "front" ? ["f"] : ["b0", "b1", "b2", "b3"];
    const out: string[] = [];
    for (const id of ids) {
      const e = this.screen[id];
      if (!e) return [];
      const lines = String(e.data).split("\n");
      const n = Number(lines[1].split(" ")[2]);
      out.push(...lines.slice(2 + n));
    }
    return out;
  }
  count(display: "front" | "back", chars: string): number {
    let k = 0;
    for (const r of this.rows(display)) for (const c of r) if (chars.includes(c)) k++;
    return k;
  }
}
