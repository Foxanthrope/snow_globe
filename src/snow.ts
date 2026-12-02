// The snow globe's physics, for one screen: flakes that fall, swirl when the globe is shaken, and pile up on whatever
// they land on (roofs, trees, the ground, the letters of the message).
//
// Everything is in whole numbers: positions and speeds in 1/16 of a pixel, one step every 100 ms. The bar's engine is
// slow (a loop of 100 000 turns takes seconds), so the picture is kept as rows of text that change one pixel at a time:
// a flake landing or taking off changes one character of one row, never the whole picture.

export const FP = 16; // 1 pixel = 16 units
const MAXV = 40; // fastest a flake moves, units per step
// A slow side-to-side sway, units per step, one value per step of a flake's own phase.
const SWAY = [0, 1, 2, 2, 3, 2, 2, 1, 0, -1, -2, -2, -3, -2, -2, -1];

export type Flake = { x: number; y: number; vx: number; vy: number; t: number; far: boolean };

export type Globe = {
  w: number;
  h: number;
  scene: string[]; // the picture without snow: one character per pixel
  sky: string; // the scene's characters snow falls through
  lift: string; // the scene's characters snow can be shaken up from (the snowy ground), even with nothing piled on them
  overlay: string[]; // rows drawn instead of the scene's top rows (a line of text over the sky), or none
  top0: number[]; // per column: the first solid pixel from the top (h when none)
  depth: number[]; // per column: how many pixels of snow are piled on it
  cap: number[]; // per column: how many pixels of snow it holds at most
  base: string[]; // the scene, the overlay and the piled snow: what is shown when no flake is in the air
  flakes: Flake[];
  max: number; // flakes in the air at most
  fall: number; // how fast flakes fall (4: the front, 8: the back)
  energy: number; // how hard the globe was shaken (0: still)
  dir: number; // which way (1 or -1)
  rate: number; // snow falling from the top on its own, in 1/16 of a flake per step
  acc: number;
  steps: number;
  seed: number;
  dirty: boolean; // the picture changed since it was last drawn
  bandH: number; // rows per band: the screen is sent in bands, only those that changed
  touched: number; // the bands changed since they were last sent (bit k: band k)
  flakeBands: number; // the bands the flakes were in at the last picture
};

/** A random whole number from 0 to n - 1 (xorshift: the same series for the same seed, for the tests). */
export function rnd(g: Globe, n: number): number {
  let s = g.seed | 0;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  g.seed = s | 0 || 1;
  return n > 0 ? (s >>> 0) % n : 0;
}

export function newGlobe(scene: string[], sky: string, lift: string, fall: number, seed: number, capOf: (x: number, top: number, ground: boolean) => number): Globe {
  const g: Globe = {
    w: scene[0].length, h: scene.length, scene, sky, lift, overlay: [], top0: [], depth: [], cap: [], base: [], flakes: [], max: 30, fall,
    energy: 0, dir: 1, rate: 0, acc: 0, steps: 0, seed: seed | 0 || 1, dirty: true, bandH: scene.length, touched: -1, flakeBands: 0,
  };
  setScene(g, scene, capOf);
  return g;
}

/** A new scene: the piles are cleared (they would float in the air), the flakes in the air stay. */
export function setScene(g: Globe, scene: string[], capOf: (x: number, top: number, ground: boolean) => number): void {
  g.scene = scene;
  g.w = scene[0].length;
  g.h = scene.length;
  g.top0 = [];
  g.depth = [];
  g.cap = [];
  for (let x = 0; x < g.w; x++) {
    let y = 0;
    while (y < g.h && g.sky.indexOf(scene[y][x]) >= 0) y++;
    g.top0.push(y);
    g.depth.push(0);
    g.cap.push(y >= g.h ? 0 : Math.max(0, Math.min(capOf(x, y, g.lift.indexOf(scene[y][x]) >= 0), y - 1)));
  }
  g.flakes = g.flakes.filter((f) => f.x >= 0 && f.x < g.w * FP && f.y >= 0 && f.y < g.h * FP && (f.y >> 4) < g.top0[f.x >> 4]);
  rebuild(g);
}

/** Rows over the top of the scene (over its sky only): a line of text. Empty: none. */
export function setOverlay(g: Globe, rows: string[]): void {
  const old = g.overlay.length;
  g.overlay = rows.slice(0, g.h);
  rebuildRows(g, 0, Math.max(old, g.overlay.length));
}

function setPixel(g: Globe, x: number, y: number, c: string): void {
  const r = g.base[y];
  g.base[y] = r.slice(0, x) + c + r.slice(x + 1);
  g.dirty = true;
  g.touched |= 1 << ((y / g.bandH) | 0);
}
/** The row as the scene and the overlay show it, without snow. */
function bareRow(g: Globe, y: number): string {
  return y < g.overlay.length && g.overlay[y].length === g.w ? g.overlay[y] : g.scene[y];
}
const bareAt = (g: Globe, x: number, y: number) => bareRow(g, y)[x];

/** Redraws every row from the scene, then the piled snow. */
export function rebuild(g: Globe): void {
  rebuildRows(g, 0, g.h);
}
function rebuildRows(g: Globe, y0: number, y1: number): void {
  y1 = Math.min(y1, g.h);
  for (let y = y0; y < y1; y++) {
    g.base[y] = bareRow(g, y);
    g.touched |= 1 << ((y / g.bandH) | 0);
  }
  for (let x = 0; x < g.w; x++) {
    const d = g.depth[x];
    if (!d) continue;
    const top = g.top0[x];
    for (let y = Math.max(y0, top - d); y < Math.min(y1, top); y++) setPixel(g, x, y, "s");
  }
  g.dirty = true;
}

export const topOf = (g: Globe, x: number) => g.top0[x] - g.depth[x];

function addSnow(g: Globe, x: number): boolean {
  if (g.depth[x] >= g.cap[x]) return false;
  g.depth[x]++;
  setPixel(g, x, topOf(g, x), "s");
  return true;
}
function removeSnow(g: Globe, x: number): number {
  const y = topOf(g, x);
  g.depth[x]--;
  setPixel(g, x, y, bareAt(g, x, y));
  return y;
}

/** A flake lands on column x: it slides down a steep side (as real snow does), then piles up or melts when full. */
function land(g: Globe, x: number): void {
  for (let k = 0; k < 6; k++) {
    const t = topOf(g, x);
    const l = x > 0 && topOf(g, x - 1) > t + 1 && g.depth[x - 1] < g.cap[x - 1];
    const r = x < g.w - 1 && topOf(g, x + 1) > t + 1 && g.depth[x + 1] < g.cap[x + 1];
    if (l && r) x += rnd(g, 2) ? 1 : -1;
    else if (l) x--;
    else if (r) x++;
    else break;
  }
  addSnow(g, x);
  g.dirty = true;
}

function spawn(g: Globe, x: number, y: number, vx: number, vy: number): void {
  if (g.flakes.length >= g.max) return;
  g.flakes.push({ x, y, vx, vy, t: rnd(g, 16), far: rnd(g, 3) === 0 });
  g.dirty = true;
}
/** n flakes start from the top, anywhere across. */
export function snowFromTop(g: Globe, n: number): void {
  for (let i = 0; i < n; i++) spawn(g, rnd(g, g.w * FP), rnd(g, 2 * FP), rnd(g, 9) - 4, rnd(g, 6));
}

/**
 * The globe is shaken one notch (dir 1 or -1): the flakes in the air are thrown that way, and `lift` pixels of piled
 * snow (or of the snowy ground) are thrown up into the air.
 */
export function shake(g: Globe, dir: number, power: number, lift: number): void {
  g.dir = dir < 0 ? -1 : 1;
  g.energy = Math.min(32, g.energy + power);
  for (const f of g.flakes) {
    f.vx += g.dir * (power + rnd(g, power + 1));
    f.vy -= rnd(g, power + 1);
  }
  let left = lift;
  for (let tries = 0; tries < lift * 4 && left > 0 && g.flakes.length < g.max; tries++) {
    const x = rnd(g, g.w);
    let y: number;
    if (g.depth[x] > 0) y = removeSnow(g, x);
    else if (g.top0[x] < g.h && g.top0[x] > 0 && g.lift.indexOf(g.scene[g.top0[x]][x]) >= 0) y = g.top0[x] - 1;
    else continue;
    spawn(g, x * FP + rnd(g, FP), y * FP + 8, g.dir * rnd(g, power * 2 + 1) + rnd(g, 9) - 4, -(power + rnd(g, power * 2 + 1)));
    left--;
  }
  g.dirty = true;
}

/**
 * Snow already lying, as in a globe just set down: about `part` sixteenths of what each column holds, in gentle drifts
 * (each column close to its neighbours).
 */
export function fillPiles(g: Globe, part: number): void {
  let lvl = rnd(g, 16);
  for (let x = 0; x < g.w; x++) {
    lvl = Math.max(0, Math.min(16, lvl + rnd(g, 7) - 3));
    const want = (g.cap[x] * (part + ((lvl - 8) >> 1)) + 8) >> 4;
    g.depth[x] = Math.max(g.depth[x], Math.min(g.cap[x], Math.max(0, want)));
  }
  rebuild(g);
}

/** Everything piled up goes away (the flakes in the air stay). */
export function clearSnow(g: Globe): void {
  for (let x = 0; x < g.w; x++) g.depth[x] = 0;
  rebuild(g);
}

/** The piles as text, one digit per column (to keep them when the app closes). */
export function pilesText(g: Globe): string {
  return g.depth.map((d) => String(Math.min(9, d))).join("");
}
export function setPiles(g: Globe, s: unknown): void {
  if (typeof s !== "string" || s.length !== g.w || !/^\d+$/.test(s)) return;
  for (let x = 0; x < g.w; x++) g.depth[x] = Math.min(g.cap[x], s.charCodeAt(x) - 48);
  rebuild(g);
}

/** Is anything moving (a redraw needed at the next step)? */
export const busy = (g: Globe) => g.flakes.length > 0 || g.energy > 0 || g.rate > 0;

/** n steps of 100 ms, worked out as one (the back, drawn less often, moves in bigger steps: one pass costs less). */
export function step(g: Globe, n: number): void {
  const k = Math.max(1, Math.min(12, n | 0));
  g.steps = (g.steps + k) & 1023;
  if (g.rate > 0) {
    g.acc += g.rate * k;
    while (g.acc >= 16) {
      g.acc -= 16;
      snowFromTop(g, 1);
    }
  }
  const e = g.energy;
  const fs = g.flakes;
  if (!fs.length) {
    if (e > 0) g.energy = decay(e, k);
    return;
  }
  g.dirty = true;
  const wind = g.dir * e;
  const maxX = g.w * FP - 1;
  const maxY = g.h * FP - 1;
  const top0 = g.top0, depth = g.depth;
  const fall = g.fall, steps = g.steps, grav = 2 * k;
  for (let i = fs.length - 1; i >= 0; i--) {
    const f = fs[i];
    let vx = f.vx + ((wind - f.vx) >> 2);
    let vy = f.vy + grav;
    if (e > 0) {
      vx += rnd(g, 2 * e + 1) - e;
      vy += rnd(g, e + 1) - (e >> 1) - (e >> 2);
    }
    // falls toward its own speed: far flakes slower
    const vt = ((f.far ? 5 : 8 + (f.t & 3)) * fall) >> 2;
    if (vy > vt) vy = vt + ((vy - vt) >> 1);
    vx = vx > MAXV ? MAXV : vx < -MAXV ? -MAXV : vx;
    vy = vy > MAXV ? MAXV : vy < -MAXV ? -MAXV : vy;
    let nx = f.x + vx * k + (e > 0 ? 0 : SWAY[(f.t + steps) & 15] * k);
    let ny = f.y + vy * k;
    // the glass: flakes bounce off the sides and the top
    if (nx < 0) {
      nx = -nx > maxX ? maxX : -nx;
      vx = -(vx >> 1);
    } else if (nx > maxX) {
      nx = 2 * maxX - nx;
      if (nx < 0) nx = 0;
      vx = -(vx >> 1);
    }
    if (ny < 0) {
      ny = -ny >> 1;
      if (ny > maxY) ny = maxY;
      vy = (vy < 0 ? -vy : vy) >> 1;
    }
    f.vx = vx;
    f.vy = vy;
    let cx = nx >> 4;
    const py = ny >> 4;
    let top = top0[cx] - depth[cx];
    if (py >= top) {
      if (f.y >> 4 >= top) {
        // from the side, into a wall or a pile: it bounces back
        nx = f.x;
        cx = nx >> 4;
        f.vx = -(vx >> 1);
        top = top0[cx] - depth[cx];
      }
      if (py >= top) {
        land(g, cx);
        fs[i] = fs[fs.length - 1];
        fs.pop();
        continue;
      }
    }
    f.x = nx;
    f.y = ny;
  }
  if (e > 0) g.energy = decay(e, k);
}
function decay(e: number, k: number): number {
  for (let i = 0; i < k && e > 0; i++) e = e > 2 ? (e * 13) >> 4 : 0;
  return e;
}

/** The picture: the base rows with the flakes in the air on them (near ones "w", far ones "v"). */
export function picture(g: Globe): string[] {
  const rows = g.base.slice();
  let bands = 0;
  for (const f of g.flakes) {
    const x = f.x >> 4, y = f.y >> 4;
    if (y < 0 || y >= g.h || x < 0 || x >= g.w) continue;
    const r = rows[y];
    rows[y] = r.slice(0, x) + (f.far ? "v" : "w") + r.slice(x + 1);
    bands |= 1 << ((y / g.bandH) | 0);
  }
  // a band changes where flakes are now, and where they were
  g.touched |= bands | g.flakeBands;
  g.flakeBands = bands;
  g.dirty = false;
  return rows;
}
