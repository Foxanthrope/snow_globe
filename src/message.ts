// The back screen's picture without snow: the message in big pixel letters, on a strip of snowy ground.

import { pixGrid, pixWidth } from "./pixfont";

export const BACK_W = 148; // the back is 160 wide, the status bar takes the right 12
export const BACK_H = 80;
const ROOM = 144; // widest line
const TOP = 14; // the letters start below the line of text at the top (rows 0 to 10) and the snow on them
const BOTTOM = 74;
export const GROUND = 77; // the snowy ground: rows 77 to 79

/** Cuts the text into lines no wider than ROOM pixels at that scale; null when a word alone is too wide. */
function wrap(text: string, scale: number, most: number): string[] | null {
  const words = text.split(" ").filter((w) => w.length);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (pixWidth(w) * scale > ROOM) return null;
    const next = cur ? `${cur} ${w}` : w;
    if (pixWidth(next) * scale <= ROOM) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length <= most ? lines : null;
}

/** The lines and the scale: big letters (2) on one or two lines when they fit, small ones (1) on up to four lines. */
export function layout(text: string): { lines: string[]; scale: number } {
  const big = wrap(text, 2, 2);
  if (big && big.length) return { lines: big, scale: 2 };
  const small = wrap(text, 1, 4);
  if (small && small.length) return { lines: small, scale: 1 };
  // a very long word or text: cut to what fits (pixGrid stops at the room left)
  const words = text.split(" ").filter((w) => w.length);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (!cur || pixWidth(next) <= ROOM) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
    if (lines.length >= 4) break;
  }
  if (cur && lines.length < 4) lines.push(cur);
  return { lines, scale: 1 };
}

/** Thicker letters: each pixel also lights the one on its right and the one below (big letters only). */
function bold(grid: string[]): string[] {
  const out: string[] = [];
  for (let r = 0; r < grid.length; r++) {
    const a = grid[r], b = r > 0 ? grid[r - 1] : "";
    let line = "";
    for (let x = 0; x < a.length; x++) {
      const on = a[x] === "#" || (x > 0 && a[x - 1] === "#") || b[x] === "#" || (x > 0 && b[x - 1] === "#");
      line += on ? "#" : ".";
    }
    out.push(line);
  }
  return out;
}

const fill = (c: string, n: number) => (n > 0 ? c.repeat(n) : "");

/** The back's rows: "a" sky, "L" letters, "g" ground. */
export function backScene(text: string): string[] {
  const { lines, scale } = layout(text);
  const lineH = 11 * scale;
  const blockH = lines.length * lineH;
  let y = TOP + Math.max(0, Math.floor((BOTTOM - TOP - blockH) / 2));
  const rows: string[] = [];
  const sky = fill("a", BACK_W);
  while (rows.length < y) rows.push(sky);
  for (const line of lines) {
    const grid = scale > 1 ? bold(pixGrid(line, scale, ROOM)) : pixGrid(line, scale, ROOM);
    const w = grid.length ? grid[0].length : 0;
    const left = Math.max(0, Math.floor((BACK_W - w) / 2));
    for (let r = 0; r < lineH && rows.length < GROUND; r++) {
      const g = grid[r] || "";
      rows.push(fill("a", left) + g.replace(/#/g, "L").replace(/\./g, "a") + fill("a", BACK_W - left - g.length));
    }
    y += lineH;
  }
  while (rows.length < GROUND) rows.push(sky);
  const ground = fill("g", BACK_W);
  while (rows.length < BACK_H) rows.push(ground);
  return rows;
}

/** A line of text for the top of the back (rows 0 to 10): "T" letters on "a" sky. */
export function labelRows(text: string): string[] {
  if (!text) return [];
  const grid = pixGrid(text, 1, BACK_W - 2);
  if (!grid.length) return [];
  const w = grid[0].length;
  const left = Math.max(1, Math.floor((BACK_W - w) / 2));
  return grid.map((g) => fill("a", left) + g.replace(/#/g, "T").replace(/\./g, "a") + fill("a", BACK_W - left - w));
}
