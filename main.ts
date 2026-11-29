// The World Today — 28 November 2026.
// A deterministic newspaper front page, drawn pixel by pixel with the
// Node standard library only. No network, no fonts, no dependencies:
// the letters come from a small 5x7 bitmap font defined below, and the
// PNG bytes are encoded by hand (zlib deflate + CRC32).
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------------------
// Colour palette (paper, ink, navy masthead, red kicker, gold rule)
// ---------------------------------------------------------------------------
const PAPER = [247, 242, 231];
const INK = [24, 24, 28];
const NAVY = [27, 42, 74];
const NAVY_DARK = [18, 30, 56];
const GOLD = [198, 154, 66];
const RED = [178, 34, 34];
const WHITE = [255, 255, 255];
const CARD = [255, 255, 255];
const LINE = [190, 182, 166];
const GREY = [90, 88, 82];
const SKY = [168, 196, 224];
const ORANGE = [232, 116, 30];
const YELLOW = [244, 196, 60];
const GREEN = [46, 125, 70];

// ---------------------------------------------------------------------------
// Framebuffer
// ---------------------------------------------------------------------------
const px = new Uint8Array(W * H * 3);

function fill(x0: number, y0: number, x1: number, y1: number, c: number[]): void {
  const [r, g, b] = c;
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
    let i = (y * W + Math.max(0, x0)) * 3;
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      px[i] = r; px[i + 1] = g; px[i + 2] = b; i += 3;
    }
  }
}

function rect(x: number, y: number, w: number, h: number, c: number[]): void {
  fill(x, y, x + w, y + h, c);
}

function hline(x0: number, x1: number, y: number, c: number[], t = 1): void {
  fill(x0, y, x1, y + t, c);
}

function vline(x: number, y0: number, y1: number, c: number[], t = 1): void {
  fill(x, y0, x + t, y1, c);
}

function disc(cx: number, cy: number, r: number, c: number[]): void {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r * r && x >= 0 && x < W && y >= 0 && y < H) {
        const i = (y * W + x) * 3;
        px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
      }
    }
  }
}

function triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: number[]): void {
  // Scanline fill of a triangle.
  const minY = Math.max(0, Math.min(y0, y1, y2));
  const maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges: [number, number, number, number][] = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
      }
    }
    if (xs.length >= 2) {
      const a = Math.max(0, Math.floor(Math.min(...xs)));
      const b = Math.min(W - 1, Math.ceil(Math.max(...xs)));
      for (let x = a; x <= b; x++) {
        const i = (y * W + x) * 3;
        px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
      }
    }
  }
}

// A simple 8-point starburst (explosion) centred at (cx, cy).
function burst(cx: number, cy: number, rOuter: number, rInner: number, c: number[]): void {
  const pts: [number, number][] = [];
  for (let k = 0; k < 16; k++) {
    const r = k % 2 === 0 ? rOuter : rInner;
    const a = (k * Math.PI) / 8 - Math.PI / 2;
    pts.push([cx + Math.round(r * Math.cos(a)), cy + Math.round(r * Math.sin(a))]);
  }
  for (let k = 1; k < pts.length - 1; k++) {
    triangle(cx, cy, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], c);
  }
  triangle(cx, cy, pts[15][0], pts[15][1], pts[0][0], pts[0][1], c);
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font. Each glyph is 7 rows of 5 bits ("#" = on).
// Only the characters the front page needs are defined.
// ---------------------------------------------------------------------------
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
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "01110", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "\u2022": ["00000", "00000", "01110", "01110", "01110", "00000", "00000"],
};

function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}

function drawText(x: number, y: number, s: string, scale: number, c: number[]): void {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = GLYPHS[ch] ?? GLYPHS["?"];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row][col] === "1") {
          fill(cx + col * scale, y + row * scale, cx + (col + 1) * scale, y + (row + 1) * scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(cx: number, y: number, s: string, scale: number, c: number[]): void {
  drawText(cx - Math.floor(textWidth(s, scale) / 2), y, s, scale, c);
}

// Word-wrap a string into lines no wider than maxW (in pixels, at scale).
function wrap(s: string, scale: number, maxW: number): string[] {
  const words = s.toUpperCase().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? cur + " " + w : w;
    if (textWidth(trial, scale) <= maxW || !cur) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------------------
// PNG encoding (deterministic: fixed filter 0, fixed zlib level)
// ---------------------------------------------------------------------------
function crc32(buf: Buffer): number {
  let table = (crc32 as unknown as { t?: Int32Array }).t;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    (crc32 as unknown as { t: Int32Array }).t = table;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, "ascii"), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// The day's stories — Saturday 28 November 2026, as reported that day.
// ---------------------------------------------------------------------------
interface Story {
  kicker: string;
  headline: string;
  body: string;
  art: "school" | "drone" | "ballot" | "parliament" | "wedding" | "clinic";
}

const LEAD: Story = {
  kicker: "AFGHANISTAN  •  DISASTER",
  headline: "BLAST BESIDE AFGHAN SCHOOL KILLS 10",
  body: "An explosion at a depot storing mining explosives beside a middle school in Asadabad, Kunar province, killed 10 people, most of them students, and wounded about 110 on Saturday morning. Officials blamed negligence at the depot.",
  art: "school",
};

const STORIES: Story[] = [
  {
    kicker: "UKRAINE  •  WAR",
    headline: "DRONE WAR: 1,246 DOWNED",
    body: "Moscow claimed 1,246 Ukrainian drones downed overnight. Kyiv said nine civilians died.",
    art: "drone",
  },
  {
    kicker: "TAIWAN  •  ELECTION",
    headline: "TAIWAN VOTES AMID CHINA JETS",
    body: "Taiwan voted in local elections and a nuclear referendum as China sent 33 warplanes.",
    art: "ballot",
  },
  {
    kicker: "AUSTRALIA  •  ELECTION",
    headline: "LABOR LOSES VICTORIA",
    body: "The conservatives won a landslide in Victoria, ending 12 years of Labor rule.",
    art: "parliament",
  },
  {
    kicker: "MYANMAR  •  CONFLICT",
    headline: "MYANMAR WEDDING STRIKE KILLS 20",
    body: "An airstrike hit a wedding venue in Myanmar. Witnesses said about 20 died.",
    art: "wedding",
  },
  {
    kicker: "GAZA  •  CONFLICT",
    headline: "ISRAELI STRIKE KILLS TWO MSF STAFF",
    body: "An Israeli strike killed two staff of the medical charity MSF outside a clinic in Gaza City late on Friday, the charity said, bringing its staff killed in Gaza to 17.",
    art: "clinic",
  },
];

const ALSO_TODAY =
  "ALSO TODAY:  Falklands oil drilling goes ahead  •  US disables ship in Iran blockade  •  Kenya cult leader guilty  •  Spain votes Sunday";

// ---------------------------------------------------------------------------
// Pictograms — small flat illustrations drawn with the same primitives.
// ---------------------------------------------------------------------------
function drawArt(kind: Story["art"], x: number, y: number, w: number, h: number): void {
  fill(x, y, x + w, y + h, SKY);
  // Ground line.
  fill(x, y + h - 14, x + w, y + h - 10, [120, 140, 110]);
  const cx = x + Math.floor(w / 2);
  const cy = y + Math.floor(h / 2);
  if (kind === "school") {
    // Schoolhouse with a blast burst above its roof.
    rect(x + 40, y + h - 90, w - 80, 76, [214, 196, 168]);
    triangle(x + 28, y + h - 88, x + w - 28, y + h - 88, cx, y + 58, [150, 60, 50]);
    rect(cx - 16, y + h - 56, 32, 42, [90, 50, 40]);
    rect(x + 62, y + h - 76, 26, 22, WHITE);
    rect(x + w - 88, y + h - 76, 26, 22, WHITE);
    burst(cx, y + 34, 34, 16, ORANGE);
    burst(cx, y + 34, 20, 10, YELLOW);
  } else if (kind === "drone") {
    // Quadcopter drone over a dark skyline.
    fill(x, y + h - 40, x + w, y + h, [60, 64, 72]);
    rect(x + 20, y + h - 58, 14, 18, [60, 64, 72]);
    rect(x + w - 34, y + h - 66, 14, 26, [60, 64, 72]);
    const dx = cx, dy = y + 52;
    rect(dx - 34, dy - 6, 68, 12, INK);
    rect(dx - 6, dy - 34, 12, 68, INK);
    disc(dx - 38, dy - 38, 12, INK);
    disc(dx + 38, dy - 38, 12, INK);
    disc(dx - 38, dy + 38, 12, INK);
    disc(dx + 38, dy + 38, 12, INK);
    disc(dx, dy, 10, RED);
    // Two small tracer dots trailing the drone.
    disc(dx - 58, dy + 18, 4, RED);
    disc(dx - 70, dy + 26, 3, RED);
  } else if (kind === "ballot") {
    // Ballot box with a ticked ballot, and a small flag.
    rect(x + 44, y + h - 78, w - 88, 64, [70, 90, 130]);
    rect(x + 44, y + h - 88, w - 88, 12, [52, 68, 100]);
    rect(cx - 8, y + 22, 16, 52, WHITE);
    // Tick on the ballot.
    fill(cx - 4, y + 52, cx + 2, y + 58, GREEN);
    fill(cx + 2, y + 44, cx + 26, y + 50, GREEN);
    // Flag pole and flag.
    vline(x + w - 34, y + 16, y + h - 14, INK, 4);
    rect(x + w - 30, y + 16, 22, 16, RED);
    disc(x + w - 19, y + 24, 4, WHITE);
  } else if (kind === "parliament") {
    // Parliament house: dome, columns, steps.
    disc(cx, y + h - 96, 34, [120, 90, 70]);
    rect(cx - 34, y + h - 96, 68, 10, [120, 90, 70]);
    rect(x + 40, y + h - 88, w - 80, 74, [214, 200, 170]);
    for (let i = 0; i < 5; i++) {
      const px0 = x + 52 + i * Math.floor((w - 104) / 5);
      rect(px0, y + h - 82, 10, 62, WHITE);
    }
    rect(x + 30, y + h - 20, w - 60, 6, [120, 90, 70]);
  } else if (kind === "wedding") {
    // Two interlocked rings above a broken hall, with a burst.
    burst(cx, y + 30, 30, 14, ORANGE);
    disc(cx - 22, cy + 6, 26, GOLD);
    disc(cx - 22, cy + 6, 18, SKY);
    disc(cx + 22, cy + 6, 26, GOLD);
    disc(cx + 22, cy + 6, 18, SKY);
    rect(x + 30, y + h - 44, w - 60, 30, [120, 110, 100]);
    triangle(x + 30, y + h - 44, x + 70, y + h - 44, x + 50, y + h - 62, [90, 80, 72]);
  } else {
    // Clinic: white building with a red cross.
    rect(x + 44, y + h - 84, w - 88, 70, WHITE);
    rect(x + 44, y + h - 84, w - 88, 10, RED);
    rect(cx - 22, y + h - 66, 44, 44, RED);
    rect(cx - 7, y + h - 60, 14, 32, WHITE);
    rect(cx - 16, y + h - 51, 32, 14, WHITE);
    rect(x + 62, y + h - 40, 22, 26, [150, 170, 200]);
    rect(x + w - 84, y + h - 40, 22, 26, [150, 170, 200]);
  }
  // Thin frame around the picture.
  hline(x, x + w, y, LINE, 2);
  hline(x, x + w, y + h - 2, LINE, 2);
  vline(x, y, y + h, LINE, 2);
  vline(x + w - 2, y, y + h, LINE, 2);
}

// ---------------------------------------------------------------------------
// Page layout
// ---------------------------------------------------------------------------
function drawMasthead(): void {
  fill(0, 0, W, 158, NAVY);
  fill(0, 158, W, 162, GOLD);
  drawTextCentered(512, 22, "THE WORLD TODAY", 8, WHITE);
  drawTextCentered(512, 104, "SATURDAY, 28 NOVEMBER 2026", 4, GOLD);
  drawTextCentered(512, 138, "SIX STORIES FROM AROUND THE WORLD", 2, [200, 208, 224]);
}

function drawLead(s: Story): void {
  const x = 24, y = 178, w = 976, h = 252;
  rect(x, y, w, h, CARD);
  hline(x, x + w, y, INK, 3);
  hline(x, x + w, y + h - 3, INK, 3);
  drawArt(s.art, x + 16, y + 16, 300, h - 32);
  const tx = x + 336;
  drawText(tx, y + 18, s.kicker, 2, RED);
  const headLines = wrap(s.headline, 4, w - 336 - 32);
  let hy = y + 48;
  for (const ln of headLines) {
    drawText(tx, hy, ln, 4, INK);
    hy += 36;
  }
  const bodyLines = wrap(s.body, 2, w - 336 - 32);
  let by = hy + 10;
  for (const ln of bodyLines.slice(0, 5)) {
    drawText(tx, by, ln, 2, [40, 40, 44]);
    by += 20;
  }
}

function drawStory(s: Story, x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, CARD);
  hline(x, x + w, y, INK, 2);
  hline(x, x + w, y + h - 2, INK, 2);
  drawArt(s.art, x + 12, y + 12, 150, 116);
  const tx = x + 176;
  drawText(tx, y + 14, s.kicker, 2, RED);
  const headLines = wrap(s.headline, 3, w - 176 - 16);
  let hy = y + 40;
  for (const ln of headLines.slice(0, 2)) {
    drawText(tx, hy, ln, 3, INK);
    hy += 26;
  }
  const bodyLines = wrap(s.body, 2, w - 176 - 16);
  let by = hy + 6;
  for (const ln of bodyLines.slice(0, 4)) {
    drawText(tx, by, ln, 2, [40, 40, 44]);
    by += 19;
  }
}

function drawWideStory(s: Story): void {
  const x = 24, y = 838, w = 976, h = 96;
  rect(x, y, w, h, CARD);
  hline(x, x + w, y, INK, 2);
  hline(x, x + w, y + h - 2, INK, 2);
  drawArt(s.art, x + 12, y + 10, 120, h - 20);
  const tx = x + 148;
  drawText(tx, y + 12, s.kicker, 2, RED);
  drawText(tx, y + 36, s.headline, 3, INK);
  const bodyLines = wrap(s.body, 2, w - 148 - 16);
  drawText(tx, y + 66, bodyLines[0] ?? "", 2, [40, 40, 44]);
}

function drawAlsoToday(): void {
  const x = 24, y = 950, w = 976, h = 50;
  fill(x, y, x + w, y + h, NAVY_DARK);
  const lines = wrap(ALSO_TODAY, 2, w - 24);
  let ly = y + 8;
  for (const ln of lines.slice(0, 2)) {
    drawText(x + 12, ly, ln, 2, WHITE);
    ly += 19;
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
function main(): void {
  fill(0, 0, W, H, PAPER);
  drawMasthead();
  drawLead(LEAD);
  // Four stories in a 2x2 grid.
  const gridY = [446, 636];
  const gridX = [24, 524];
  const gridW = 476;
  const gridH = 178;
  for (let i = 0; i < 4; i++) {
    drawStory(STORIES[i], gridX[i % 2], gridY[Math.floor(i / 2)], gridW, gridH);
  }
  drawWideStory(STORIES[4]);
  drawAlsoToday();

  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "entry.png"), encodePNG());
}

main();
