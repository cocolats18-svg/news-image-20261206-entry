// The world in one day — 6 December 2026.
// A deterministic Node 22 program (standard library only) that draws a
// 1024x1024 newspaper front page summing up Sunday 6 December 2026 and
// writes it as a PNG. No network, no clock, no randomness: every run
// produces byte-identical output.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const PAPER = [250, 245, 233];
const PANEL = [255, 253, 246];
const INK = [25, 25, 25];
const RED = [140, 29, 24];
const NAVY = [30, 58, 95];
const GOLD = [176, 134, 20];
const GREY = [110, 105, 92];
const SKY = [214, 228, 240];

// ------------------------------------------------------------------- CRC32
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(rgb: Uint8Array, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (1 + w * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ canvas
class Canvas {
  buf = new Uint8Array(W * H * 3);
  constructor() {
    this.fillRect(0, 0, W, H, PAPER);
  }
  px(x: number, y: number, c: number[]): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: number[]): void {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) this.px(xx, yy, c);
  }
  rect(x: number, y: number, w: number, h: number, c: number[], t = 1): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }
  hline(x: number, y: number, w: number, c: number[], t = 1): void {
    this.fillRect(x, y, w, t, c);
  }
  vline(x: number, y: number, h: number, c: number[], t = 1): void {
    this.fillRect(x, y, t, h, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: number[], t = 1): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.fillRect(x - ((t / 2) | 0), y - ((t / 2) | 0), t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  fillCircle(cx: number, cy: number, r: number, c: number[]): void {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++)
        if (x * x + y * y <= r * r) this.px(cx + x, cy + y, c);
  }
  circle(cx: number, cy: number, r: number, c: number[], t = 1): void {
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      this.fillRect(
        Math.round(cx + r * Math.cos(rad)) - ((t / 2) | 0),
        Math.round(cy + r * Math.sin(rad)) - ((t / 2) | 0),
        t,
        t,
        c,
      );
    }
  }
  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: number[]): void {
    const minX = Math.min(x0, x1, x2);
    const maxX = Math.max(x0, x1, x2);
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    const d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (d === 0) return;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const a = ((x - x0) * (y2 - y0) - (y - y0) * (x2 - x0)) / d;
        const b = ((x - x1) * (y0 - y1) - (y - y1) * (x0 - x1)) / d;
        const g = 1 - a - b;
        if (a >= 0 && b >= 0 && g >= 0) this.px(x, y, c);
      }
    }
  }
}

// -------------------------------------------------------------------- font
// 5x7 bitmap glyphs, "#" = on, "." = off.
const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "•": ["00000", "00000", "01100", "01100", "01100", "00000", "00000"],
};

function glyphFor(ch: string): string[] {
  if (ch === "–" || ch === "—" || ch === "‐") return GLYPHS["-"];
  if (ch === "’" || ch === "‘") return GLYPHS["'"];
  if (ch === "“" || ch === "”") return GLYPHS['"'];
  const up = ch.toUpperCase();
  return GLYPHS[up] ?? GLYPHS[" "];
}

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}

function drawText(cv: Canvas, text: string, x: number, y: number, scale: number, c: number[]): void {
  let cx = x;
  for (const ch of text) {
    const g = glyphFor(ch);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row][col] === "1") cv.fillRect(cx + col * scale, y + row * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(cv: Canvas, text: string, cx: number, y: number, scale: number, c: number[]): void {
  drawText(cv, text, cx - Math.floor(textWidth(text, scale) / 2), y, scale, c);
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur === "") cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

function drawWrapped(cv: Canvas, text: string, x: number, y: number, scale: number, c: number[], maxWidth: number, lineGap = 4): number {
  const maxChars = Math.max(1, Math.floor((maxWidth + scale) / (6 * scale)));
  const lines = wrapText(text, maxChars);
  lines.forEach((ln, i) => drawText(cv, ln, x, y + i * (7 * scale + lineGap), scale, c));
  return lines.length;
}

// --------------------------------------------------------------- pictograms
function drawFlame(cv: Canvas, x: number, y: number, s: number): void {
  // stylised flame: outer red teardrop, inner gold core
  cv.fillTriangle(x + 24 * s, y + 2 * s, x + 6 * s, y + 34 * s, x + 42 * s, y + 34 * s, RED);
  cv.fillCircle(x + 24 * s, y + 32 * s, 11 * s, RED);
  cv.fillTriangle(x + 24 * s, y + 16 * s, x + 15 * s, y + 36 * s, x + 33 * s, y + 36 * s, GOLD);
  cv.fillCircle(x + 24 * s, y + 34 * s, 5 * s, GOLD);
}

function drawPickaxe(cv: Canvas, x: number, y: number, s: number): void {
  // mine: grey mountain, dark tunnel entrance, gold nugget
  cv.fillTriangle(x + 4 * s, y + 42 * s, x + 24 * s, y + 6 * s, x + 44 * s, y + 42 * s, GREY);
  cv.fillTriangle(x + 24 * s, y + 6 * s, x + 32 * s, y + 20 * s, x + 18 * s, y + 20 * s, PANEL);
  cv.fillRect(x + 19 * s, y + 28 * s, 10 * s, 14 * s, INK);
  cv.fillCircle(x + 24 * s, y + 28 * s, 5 * s, INK);
  cv.fillCircle(x + 38 * s, y + 38 * s, 4 * s, GOLD);
  cv.circle(x + 38 * s, y + 38 * s, 4 * s, INK, 1 * s);
}

function drawJet(cv: Canvas, x: number, y: number, s: number): void {
  // jet climbing to the upper right, with speed lines
  cv.fillTriangle(x + 8 * s, y + 30 * s, x + 40 * s, y + 8 * s, x + 34 * s, y + 30 * s, NAVY);
  cv.fillTriangle(x + 26 * s, y + 26 * s, x + 40 * s, y + 8 * s, x + 42 * s, y + 26 * s, NAVY);
  cv.fillTriangle(x + 14 * s, y + 34 * s, x + 22 * s, y + 34 * s, x + 16 * s, y + 44 * s, NAVY);
  cv.line(x + 4 * s, y + 40 * s, x + 20 * s, y + 40 * s, RED, 2 * s);
  cv.line(x + 8 * s, y + 46 * s, x + 18 * s, y + 46 * s, GREY, 2 * s);
}

function drawPin(cv: Canvas, x: number, y: number, s: number): void {
  cv.fillCircle(x + 24 * s, y + 16 * s, 12 * s, RED);
  cv.fillTriangle(x + 14 * s, y + 24 * s, x + 34 * s, y + 24 * s, x + 24 * s, y + 44 * s, RED);
  cv.fillCircle(x + 24 * s, y + 16 * s, 5 * s, PANEL);
  cv.line(x + 6 * s, y + 46 * s, x + 42 * s, y + 46 * s, INK, 2 * s);
}

function drawBoat(cv: Canvas, x: number, y: number, s: number): void {
  // small boat on waves
  cv.fillTriangle(x + 8 * s, y + 26 * s, x + 40 * s, y + 26 * s, x + 34 * s, y + 36 * s, NAVY);
  cv.fillTriangle(x + 8 * s, y + 26 * s, x + 34 * s, y + 36 * s, x + 14 * s, y + 36 * s, NAVY);
  cv.line(x + 24 * s, y + 8 * s, x + 24 * s, y + 26 * s, INK, 2 * s);
  cv.fillTriangle(x + 24 * s, y + 10 * s, x + 24 * s, y + 24 * s, x + 36 * s, y + 24 * s, RED);
  cv.line(x + 4 * s, y + 42 * s, x + 18 * s, y + 42 * s, NAVY, 2 * s);
  cv.line(x + 22 * s, y + 42 * s, x + 44 * s, y + 42 * s, NAVY, 2 * s);
  cv.line(x + 10 * s, y + 47 * s, x + 38 * s, y + 47 * s, GREY, 2 * s);
}

function drawSatellite(cv: Canvas, x: number, y: number, s: number): void {
  // satellite body, solar panels, dish, orbit arc
  cv.circle(x + 24 * s, y + 24 * s, 20 * s, GREY, 2 * s);
  cv.fillRect(x + 4 * s, y + 20 * s, 12 * s, 8 * s, NAVY);
  cv.fillRect(x + 32 * s, y + 20 * s, 12 * s, 8 * s, NAVY);
  cv.fillRect(x + 20 * s, y + 20 * s, 8 * s, 8 * s, RED);
  cv.line(x + 24 * s, y + 28 * s, x + 30 * s, y + 38 * s, INK, 2 * s);
  cv.fillCircle(x + 31 * s, y + 39 * s, 3 * s, GOLD);
  cv.fillCircle(x + 40 * s, y + 10 * s, 2 * s, RED);
}

// ------------------------------------------------------------------ layout
interface Panel {
  kicker: string;
  headline: string;
  body: string;
  icon: (cv: Canvas, x: number, y: number, s: number) => void;
}

const PANELS: Panel[] = [
  {
    kicker: "CHINA",
    headline: "TUNNEL FIRE KILLS 26",
    body: "Expressway tunnel fire in Fujian kills 26 people.",
    icon: drawFlame,
  },
  {
    kicker: "PAKISTAN",
    headline: "ATTACK ON REKO DIQ MINE",
    body: "Militants hit mine camp in Balochistan; 8 killed, hostages taken.",
    icon: drawPickaxe,
  },
  {
    kicker: "STRAIT OF HORMUZ",
    headline: "F-16 DOWN NEAR HORMUZ",
    body: "Pilot rescued after crash; U.S. strikes Iranian mine-laying sea drone.",
    icon: drawJet,
  },
  {
    kicker: "UKRAINE",
    headline: "600,000 RUSSIANS KILLED",
    body: "UK spy chief gives toll as Russia pummels Kyiv with missiles; 2 killed.",
    icon: drawPin,
  },
  {
    kicker: "TUNISIA",
    headline: "23 MIGRANTS DIE OFF TUNISIA",
    body: "Boat sinks off Tunisia; at least 23 dead, including 4 children.",
    icon: drawBoat,
  },
  {
    kicker: "SPACE",
    headline: "CHINA TESTS SPACE INTERCEPT",
    body: "Reuters: China tested satellite-based missile interception.",
    icon: drawSatellite,
  },
];

const BRIEFS = [
  "MIKE WALTZ NAMED WHITE HOUSE PRESS SECRETARY",
  "EX-TRUMP ADVISER JOHN BOLTON JAILED 6 MONTHS",
  "HOUTHIS THREATEN RIYADH; SAUDI-LED COALITION RESPONDS",
  "DOHA FORUM OPENS IN QATAR",
];

function draw(): Canvas {
  const cv = new Canvas();

  // double outer frame
  cv.rect(8, 8, W - 16, H - 16, INK, 3);
  cv.rect(16, 16, W - 32, H - 32, INK, 1);

  // ------------------------------------------------------------- masthead
  drawTextCentered(cv, "THE WORLD IN ONE DAY", W / 2, 36, 6, INK);
  cv.hline(24, 92, W - 48, RED, 5);
  drawTextCentered(cv, "SUNDAY 6 DECEMBER 2026", W / 2, 104, 3, RED);
  cv.hline(24, 132, W - 48, INK, 2);

  // ---------------------------------------------------------- lead story
  const lx = 24;
  const ly = 146;
  const lw = 976;
  const lh = 296;
  cv.fillRect(lx, ly, lw, lh, PANEL);
  cv.rect(lx, ly, lw, lh, INK, 2);
  drawText(cv, "LEAD STORY  •  UNITED STATES", lx + 16, ly + 14, 2, RED);
  drawText(cv, "FORT HOOD SHOOTER EXECUTED", lx + 16, ly + 42, 4, RED);
  drawText(cv, "FIRST U.S. MILITARY EXECUTION SINCE 1961", lx + 16, ly + 76, 4, INK);
  drawWrapped(
    cv,
    "Nidal Hasan, who killed 13 people in the 2009 Fort Hood attack, was executed by firing squad at Fort Hood, Texas.",
    lx + 16,
    ly + 116,
    2,
    INK,
    lw - 32,
  );

  // lead scene: flag on the left, courthouse on the right
  const sy = ly + 158;
  cv.hline(lx + 16, sy + 118, lw - 32, GREY, 2);
  // flag pole + flag
  const fx = lx + 44;
  cv.vline(fx, sy + 6, 112, INK, 4);
  cv.fillCircle(fx + 2, sy + 4, 4, GOLD);
  for (let i = 0; i < 7; i++) {
    cv.fillRect(fx + 6, sy + 8 + i * 10, 128, 10, i % 2 === 0 ? RED : PANEL);
  }
  cv.fillRect(fx + 6, sy + 8, 52, 40, NAVY);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 5; c++) cv.fillCircle(fx + 14 + c * 9, sy + 15 + r * 9, 2, PANEL);
  cv.rect(fx + 6, sy + 8, 128, 70, INK, 2);
  // courthouse: pediment, columns, steps
  const cx0 = lx + 560;
  cv.fillTriangle(cx0 + 10, sy + 34, cx0 + 180, sy + 34, cx0 + 95, sy + 6, NAVY);
  cv.fillRect(cx0, sy + 34, 190, 8, NAVY);
  for (let i = 0; i < 4; i++) {
    cv.fillRect(cx0 + 14 + i * 46, sy + 42, 20, 62, PANEL);
    cv.rect(cx0 + 14 + i * 46, sy + 42, 20, 62, INK, 2);
  }
  cv.fillRect(cx0, sy + 104, 190, 6, INK);
  cv.fillRect(cx0 - 8, sy + 110, 206, 5, GREY);
  // small sun
  cv.fillCircle(lx + 470, sy + 26, 16, GOLD);
  cv.circle(lx + 470, sy + 26, 16, GOLD, 2);

  // ------------------------------------------------------------ story grid
  const gx = [24, 355, 686];
  const gy = [458, 658];
  const gw = 314;
  const gh = 184;
  PANELS.forEach((p, i) => {
    const px = gx[i % 3];
    const py = gy[Math.floor(i / 3)];
    cv.fillRect(px, py, gw, gh, PANEL);
    cv.rect(px, py, gw, gh, INK, 2);
    p.icon(cv, px + 12, py + 10, 1);
    drawText(cv, p.kicker, px + 68, py + 16, 2, RED);
    cv.hline(px + 68, py + 42, gw - 80, GREY, 2);
    drawWrapped(cv, p.headline, px + 12, py + 66, 3, INK, gw - 24, 2);
    drawWrapped(cv, p.body, px + 12, py + 118, 2, INK, gw - 24, 2);
  });

  // --------------------------------------------------------- bottom strip
  const bx = 24;
  const by = 858;
  const bw = 976;
  const bh = 142;
  cv.fillRect(bx, by, bw, bh, NAVY);
  drawText(cv, "THE DAY IN BRIEF", bx + 16, by + 14, 2, [255, 255, 255]);
  drawText(cv, "SUNDAY 6 DECEMBER 2026", bx + bw - 16 - textWidth("SUNDAY 6 DECEMBER 2026", 2), by + 14, 2, [200, 210, 225]);
  cv.hline(bx + 16, by + 38, bw - 32, [255, 255, 255], 1);
  BRIEFS.forEach((b, i) => {
    drawText(cv, "•  " + b, bx + 16, by + 50 + i * 22, 2, [255, 255, 255]);
  });

  return cv;
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const png = encodePNG(draw().buf, W, H);
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
  console.log(`wrote ${path.join(outDir, "entry.png")} (${png.length} bytes)`);
}

main();
