// The World in One Day — Saturday 28 November 2026
// make.fun news-image-20261128 entry. Written from scratch in this session.
// Node 22 stdlib only. Renders a 1024x1024 newspaper front page to /output/entry.png.
// No network, no clock, no randomness: two runs write identical bytes.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette ---
const PAPER: [number, number, number] = [248, 244, 233];
const INK: [number, number, number] = [24, 24, 22];
const RED: [number, number, number] = [176, 32, 28];
const BLUE: [number, number, number] = [28, 64, 110];
const NAVY: [number, number, number] = [18, 42, 66];
const TEAL: [number, number, number] = [14, 110, 104];
const GOLD: [number, number, number] = [196, 148, 44];
const GREY: [number, number, number] = [96, 92, 84];
const LIGHT: [number, number, number] = [233, 227, 212];
const WHITE: [number, number, number] = [255, 255, 255];
const GREEN: [number, number, number] = [74, 120, 66];
const TAN: [number, number, number] = [214, 196, 150];
const SKY: [number, number, number] = [150, 190, 214];

// ---------------------------------------------------------------- canvas ---
const img = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  img[i * 3] = PAPER[0];
  img[i * 3 + 1] = PAPER[1];
  img[i * 3 + 2] = PAPER[2];
}

type RGB = [number, number, number];

function px(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const o = (y * W + x) * 3;
  img[o] = c[0];
  img[o + 1] = c[1];
  img[o + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  // Quantise to integer pixels: fractional x would shift colour channels
  // when the byte offset (x*3) rounds to an integer 1-2 bytes off.
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w));
  const y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * W + xx) * 3;
      img[o] = c[0];
      img[o + 1] = c[1];
      img[o + 2] = c[2];
    }
  }
}

function hline(x: number, y: number, w: number, c: RGB, th = 1): void {
  rect(x, y, w, th, c);
}

function vline(x: number, y: number, h: number, c: RGB, th = 1): void {
  rect(x, y, th, h, c);
}

function box(x: number, y: number, w: number, h: number, c: RGB, th = 1): void {
  hline(x, y, w, c, th);
  hline(x, y + h - th, w, c, th);
  vline(x, y, h, c, th);
  vline(x + w - th, y, h, c, th);
}

function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    px(x, y, c);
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

function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) px(cx + x, cy + y, c);
    }
  }
}

function ring(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a++) {
    const t = (a * Math.PI) / 180;
    px(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)), c);
  }
}

// ------------------------------------------------------- PNG encoder (own) ---
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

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

function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter none
    raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------- bitmap font (own 5x7) ----
// Each glyph: 7 rows, each a 5-bit number (bit 4 = leftmost pixel).
const GLYPHS: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ",": [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  ":": [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ";": [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  '"': [0x0a, 0x0a, 0x0a, 0, 0, 0, 0],
  "-": [0, 0, 0, 0x1f, 0, 0, 0],
  "/": [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  "%": [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  $: [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  "&": [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  "+": [0, 0x04, 0x04, 0x1f, 0x04, 0x04, 0],
  "=": [0, 0, 0x1f, 0, 0x1f, 0, 0],
  "*": [0, 0x04, 0x15, 0x0e, 0x15, 0x04, 0],
  "#": [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  "@": [0x0e, 0x11, 0x17, 0x15, 0x16, 0x10, 0x0e],
  _: [0, 0, 0, 0, 0, 0, 0x1f],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "[": [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e],
  "]": [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e],
  "<": [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
  ">": [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
};

// Lowercase glyphs (same 5x7 grid, x-height style).
Object.assign(GLYPHS, {
  a: [0, 0x0e, 0x01, 0x0f, 0x11, 0x0f, 0],
  b: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x1e],
  c: [0, 0x0e, 0x11, 0x10, 0x10, 0x11, 0x0e],
  d: [0x01, 0x01, 0x0d, 0x13, 0x11, 0x11, 0x0f],
  e: [0, 0x0e, 0x11, 0x1f, 0x10, 0x11, 0x0e],
  f: [0x06, 0x08, 0x1e, 0x08, 0x08, 0x08, 0x08],
  g: [0, 0x0f, 0x11, 0x11, 0x0f, 0x01, 0x0e],
  h: [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x11],
  i: [0x04, 0, 0x0c, 0x04, 0x04, 0x04, 0x0e],
  j: [0x02, 0, 0x06, 0x02, 0x02, 0x12, 0x0c],
  k: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12],
  l: [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  m: [0, 0x1a, 0x15, 0x15, 0x15, 0x15, 0x15],
  n: [0, 0x16, 0x19, 0x11, 0x11, 0x11, 0x11],
  o: [0, 0x0e, 0x11, 0x11, 0x11, 0x11, 0x0e],
  p: [0, 0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10],
  q: [0, 0x0d, 0x13, 0x11, 0x0f, 0x01, 0x01],
  r: [0, 0x16, 0x19, 0x10, 0x10, 0x10, 0x10],
  s: [0, 0x0f, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  t: [0x08, 0x08, 0x1e, 0x08, 0x08, 0x09, 0x06],
  u: [0, 0x11, 0x11, 0x11, 0x11, 0x13, 0x0d],
  v: [0, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  w: [0, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  x: [0, 0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11],
  y: [0, 0x11, 0x11, 0x11, 0x0f, 0x01, 0x0e],
  z: [0, 0x1f, 0x02, 0x04, 0x08, 0x10, 0x1f],
});

// ------------------------------------------------------------ text drawing ---
function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale; // 5px glyph + 1px gap, no trailing gap
}

function drawText(x: number, y: number, s: string, scale: number, c: RGB): void {
  let cx = Math.round(x);
  for (const ch of s) {
    const g = GLYPHS[ch] ?? GLYPHS["?"];
    if (g) {
      for (let r = 0; r < 7; r++) {
        const row = g[r];
        for (let col = 0; col < 5; col++) {
          if (row & (1 << (4 - col))) rect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCenter(x: number, y: number, w: number, s: string, scale: number, c: RGB): void {
  drawText(Math.round(x + Math.max(0, Math.floor((w - textWidth(s, scale)) / 2))), y, s, scale, c);
}

// Greedy word wrap. Returns lines that fit maxWidth at the given scale.
function wrap(s: string, maxWidth: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? cur + " " + w : w;
    if (textWidth(trial, scale) <= maxWidth || !cur) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Draw wrapped paragraph; returns y just below the last line.
function para(x: number, y: number, s: string, scale: number, c: RGB, maxWidth: number, step: number): number {
  const lines = wrap(s, maxWidth, scale);
  for (const ln of lines) {
    drawText(x, y, ln, scale, c);
    y += step;
  }
  return y;
}

// Small source badge: coloured chip + outlet name (scale 2, readable).
function badge(x: number, y: number, kind: string, outlet: string): number {
  const kc = kind === "OFFICIAL" ? BLUE : kind === "CONFIRMED" ? TEAL : GOLD;
  const w = textWidth(kind, 2) + 10;
  rect(x, y, w, 18, kc);
  drawText(x + 5, y + 2, kind, 2, WHITE);
  drawText(x + w + 6, y + 2, outlet, 2, GREY);
  return x + w + 6 + textWidth(outlet, 2);
}

// ------------------------------------------------------------ story data ----
// All facts from NEWS_DOSSIER.md (Saturday 28 November 2026 only).
// kind: OFFICIAL = named wire/outlet report, CONFIRMED = confirmed by officials,
// REPORTED = reported, not fully confirmed independently.

interface Story {
  n: string;
  head: string;
  body: string;
  kind: string;
  outlet: string;
}

const MAIN: Story[] = [
  {
    n: "1",
    head: "AIRSTRIKE HITS A MYANMAR WEDDING",
    body: "A jet bombed a wedding house in Moe Bye. A second bomb fell as rescuers arrived. 21 killed, 5 children, 40+ hurt.",
    kind: "OFFICIAL",
    outlet: "AFP",
  },
  {
    n: "2",
    head: "TAIWAN VOTES UNDER PRESSURE",
    body: "Voters in 22 cities chose mayors and voted on scrapping the nuclear-free policy. China sent 33 warplanes and 8 warships.",
    kind: "OFFICIAL",
    outlet: "REUTERS",
  },
  {
    n: "3",
    head: "EL NINO FLOODS HIT PERU, ECUADOR",
    body: "Rain left Piura waist-deep and forced 2,000 families to flee. Two rivers burst in Manta. 34 died, 47,000 affected.",
    kind: "OFFICIAL",
    outlet: "AL JAZEERA",
  },
];

const MIDDLE: Story[] = [
  { n: "04", head: "BLAST BESIDE A SCHOOL IN KUNAR", body: "7 pupils killed, up to 99 hurt.", kind: "OFFICIAL", outlet: "AP / REUTERS" },
  { n: "05", head: "RUSSIA CLAIMS 1,246 DRONES DOWNED", body: "Kyiv says Russia fired 162 drones.", kind: "REPORTED", outlet: "REUTERS" },
  { n: "06", head: "SAUDI AIR DEFENCE STOPS MISSILE", body: "Third weapon type fired in 72 hours.", kind: "OFFICIAL", outlet: "SAUDI COALITION" },
  { n: "07", head: "US DISABLES SHIP IN IRAN BLOCKADE", body: "US fire hit the Pacific Archer.", kind: "OFFICIAL", outlet: "US CENTCOM" },
  { n: "08", head: "CONSERVATIVES WIN VICTORIA", body: "Ends 12 years of Labor rule.", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "09", head: "SPAIN HEADS FOR A SNAP ELECTION", body: "Polls put the People's Party ahead.", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "10", head: "GERMANY PASSES EUR 556 BN BUDGET", body: "Passed 317-260; EUR 210.4 bn debt.", kind: "CONFIRMED", outlet: "BUNDESTAG" },
  { n: "11", head: "BLACK FRIDAY SALES HIT $13.1 BN", body: "Beat forecast of $12.9 bn, up 11.1%.", kind: "OFFICIAL", outlet: "ADOBE / REUTERS" },
  { n: "12", head: "ELDRIDGE AGREES $10 BN LUKOIL DEAL", body: "Boehly group in $10 bn share swap.", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "13", head: "SPAIN BEATS ENGLAND IN DAVIS CUP", body: "Spain meets holders Italy on Sunday.", kind: "OFFICIAL", outlet: "BBC / REUTERS" },
];

// ALSO list: terse one-liners, numbered 14-37.
const ALSO: { n: string; head: string; kind: string; outlet: string }[] = [
  { n: "14", head: "Mrauk-U market strike kills 10+", kind: "REPORTED", outlet: "BBC / AFP" },
  { n: "15", head: "Houthis say 11 killed in airstrike", kind: "REPORTED", outlet: "HOUTHI REPORT" },
  { n: "16", head: "Russian strike wrecks Kyiv office, 1 dead", kind: "REPORTED", outlet: "FIELD REPORT" },
  { n: "17", head: "US blocks Iran-linked sanctioned ship", kind: "REPORTED", outlet: "FIELD REPORT" },
  { n: "18", head: "Ukraine, Germany to build scout drones", kind: "CONFIRMED", outlet: "CHRONICLEAI" },
  { n: "19", head: "Kim Jong Un inspects nuclear sites", kind: "REPORTED", outlet: "CHRONICLEAI" },
  { n: "20", head: "Russia 'rejects NATO-style guarantees'", kind: "REPORTED", outlet: "NRB" },
  { n: "21", head: "Zelensky orders new Kerch Bridge attack", kind: "REPORTED", outlet: "FIELD REPORT" },
  { n: "22", head: "Netanyahu offers Eisenkot first PM turn", kind: "REPORTED", outlet: "CHRONICLEAI" },
  { n: "23", head: "Court backs Falklands oil drilling", kind: "OFFICIAL", outlet: "AP" },
  { n: "24", head: "EU delays EUR 45 bn Ukraine aid", kind: "REPORTED", outlet: "FIELD REPORT" },
  { n: "25", head: "Estonia to shut Russia border Dec 1", kind: "REPORTED", outlet: "FIELD REPORT" },
  { n: "26", head: "US Senate probes Vance over Vitol oil deal", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "27", head: "Stocks rally: S&P +1.60%, Nasdaq +2.31%", kind: "REPORTED", outlet: "MARKET REPORT" },
  { n: "28", head: "Binance wins initial Bhutan Asia hub nod", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "29", head: "Fashion brands shift orders out of Bangladesh", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "30", head: "France slips into technical recession", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "31", head: "Norse Atlantic bankrupt, flights halted", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "32", head: "US, Qatar help Venezuela clear arrears", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "33", head: "14 migrants found dead off Canary Isles", kind: "OFFICIAL", outlet: "EFE / AFP" },
  { n: "34", head: "US East Coast blackout after storm", kind: "REPORTED", outlet: "FIELD REPORT" },
  { n: "35", head: "Brentford thrash Man Utd 4-0 away", kind: "OFFICIAL", outlet: "REUTERS" },
  { n: "36", head: "New Zealand beat England 26-8 in rugby", kind: "REPORTED", outlet: "VIRGIN RADIO" },
  { n: "37", head: "'Hunger Games' passes $200m in the US", kind: "OFFICIAL", outlet: "THEWRAP" },
];

const TIMELINE: { t: string; label: string }[] = [
  { t: "09:40", label: "FLOODS HIT ECUADOR" },
  { t: "11:15", label: "CANARY RESCUE" },
  { t: "13:43", label: "MYANMAR STRIKE" },
  { t: "13:56", label: "US-QATAR DEAL" },
  { t: "15:48", label: "BLACK FRIDAY $13.1 BN" },
  { t: "16:00", label: "TAIWAN POLLS CLOSE" },
];

const BIG: { num: string; label: string }[] = [
  { num: "$13.1 BN", label: "US BLACK FRIDAY SALES, UP 11.1%" },
  { num: "1,246", label: "DRONES RUSSIA CLAIMS DOWNED" },
  { num: "47,000", label: "PEOPLE HIT BY ECUADOR FLOODS" },
  { num: "21", label: "KILLED AT A MYANMAR WEDDING" },
];

// ------------------------------------------------------- drawn illustrations --
// 1: explosion over a house silhouette. 2: ballot box + island. 3: flood waves.
function drawBlast(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, NAVY);
  // smoke clouds
  disc(x + 60, y + 34, 26, GREY);
  disc(x + 96, y + 26, 30, LIGHT);
  disc(x + 140, y + 36, 24, GREY);
  // explosion starburst
  const cx = x + Math.floor(w / 2);
  const cy = y + 42;
  for (let a = 0; a < 12; a++) {
    const t = (a * Math.PI) / 6;
    line(cx, cy, Math.round(cx + 52 * Math.cos(t)), Math.round(cy + 52 * Math.sin(t)), GOLD);
    line(cx, cy, Math.round(cx + 30 * Math.cos(t + 0.26)), Math.round(cy + 30 * Math.sin(t + 0.26)), RED);
  }
  disc(cx, cy, 12, RED);
  disc(cx, cy, 6, GOLD);
  // house silhouette
  rect(x + 30, y + h - 34, 110, 34, INK);
  line(x + 22, y + h - 34, x + 85, y + h - 58, INK);
  line(x + 148, y + h - 34, x + 85, y + h - 58, INK);
  rect(x + 190, y + h - 30, 80, 30, INK);
  line(x + 184, y + h - 30, x + 230, y + h - 50, INK);
  line(x + 276, y + h - 30, x + 230, y + h - 50, INK);
  // ground
  hline(x, y + h - 2, w, GOLD, 2);
}

function drawBallot(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, TEAL);
  // island shape
  disc(x + 230, y + 34, 30, TAN);
  disc(x + 252, y + 44, 22, TAN);
  disc(x + 214, y + 48, 18, TAN);
  disc(x + 230, y + 34, 5, RED);
  disc(x + 252, y + 44, 4, RED);
  // ballot box
  rect(x + 40, y + 46, 120, 62, WHITE);
  box(x + 40, y + 46, 120, 62, INK, 2);
  rect(x + 76, y + 38, 48, 10, INK);
  // ballot slip going in
  rect(x + 88, y + 14, 24, 30, PAPER);
  box(x + 88, y + 14, 24, 30, INK, 1);
  line(x + 92, y + 30, x + 98, y + 36, RED);
  line(x + 98, y + 36, x + 108, y + 22, RED);
  // big tick on the box
  line(x + 66, y + 84, x + 86, y + 100, RED);
  line(x + 86, y + 100, x + 128, y + 62, RED);
  hline(x, y + h - 2, w, GOLD, 2);
}

function drawFlood(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  // rain
  for (let i = 0; i < 26; i++) {
    const rx = x + 12 + ((i * 37) % (w - 24));
    const ry = y + 6 + ((i * 23) % 34);
    line(rx, ry, rx - 4, ry + 10, BLUE);
  }
  // rooftops above water
  rect(x + 30, y + 44, 84, 40, RED);
  line(x + 22, y + 44, x + 72, y + 24, INK);
  line(x + 122, y + 44, x + 72, y + 24, INK);
  rect(x + 180, y + 52, 70, 32, INK);
  line(x + 174, y + 52, x + 215, y + 34, INK);
  line(x + 256, y + 52, x + 215, y + 34, INK);
  // water with waves
  rect(x, y + 84, w, h - 84, BLUE);
  for (let wy = y + 92; wy < y + h - 6; wy += 10) {
    for (let wx = x + 8; wx < x + w - 8; wx += 26) {
      line(wx, wy, wx + 8, wy - 4, WHITE);
      line(wx + 8, wy - 4, wx + 16, wy, WHITE);
    }
  }
  hline(x, y + h - 2, w, GOLD, 2);
}

// ---------------------------------------------------------------- layout ----

// Masthead + dateline: y 0-96
function drawMasthead(): void {
  drawTextCenter(0, 12, W, "THE WORLD IN ONE DAY", 6, INK);
  rect(24, 60, 976, 3, RED);
  hline(24, 65, 976, INK, 1);
  drawTextCenter(0, 72, W, "SATURDAY 28 NOVEMBER 2026 - 37 STORIES FROM ONE DAY", 3, INK);
  hline(24, 96, 976, INK, 1);
}

// Timeline strip: y 100-152. Six columns, time + wrapped label each.
function drawTimeline(): void {
  const colW = 162; // integer column width (976/6 rounded down; last column absorbs the rest)
  for (let i = 0; i < TIMELINE.length; i++) {
    const cx = 24 + Math.round((i * 976) / 6);
    drawTextCenter(cx, 104, colW, TIMELINE[i].t, 2, RED);
    const lines = wrap(TIMELINE[i].label, colW - 8, 2).slice(0, 2);
    let ly = 122;
    for (const ln of lines) {
      drawTextCenter(cx, ly, colW, ln, 2, INK);
      ly += 15;
    }
    if (i > 0) vline(Math.round(cx), 102, 48, GREY, 1);
  }
  hline(24, 152, 976, INK, 1);
}

// Big numbers strip: y 158-220. Four boxes.
function drawBig(): void {
  for (let i = 0; i < BIG.length; i++) {
    const x = 24 + i * 245;
    box(x, 158, 238, 62, INK, 1);
    rect(x + 1, 158, 236, 4, RED);
    drawTextCenter(x, 168, 238, BIG[i].num, 3, RED);
    const lines = wrap(BIG[i].label, 226, 2).slice(0, 2);
    let ly = 192;
    for (const ln of lines) {
      drawTextCenter(x, ly, 238, ln, 2, INK);
      ly += 14;
    }
  }
}

// Three main stories: y 226-512. Columns at x=24, 355, 686, width 314.
const DRAW_MAIN = [drawBlast, drawBallot, drawFlood];
function drawMain(): void {
  drawText(24, 228, "TOP STORIES", 2, RED);
  hline(24, 246, 976, INK, 2);
  for (let i = 0; i < MAIN.length; i++) {
    const x = 24 + i * 331;
    const s = MAIN[i];
    DRAW_MAIN[i](x, 252, 314, 100);
    const hl = wrap(s.head, 314, 3).slice(0, 2);
    let y = 360;
    for (const ln of hl) {
      drawText(x, y, ln, 3, INK);
      y += 21;
    }
    const body = wrap(s.body, 314, 2).slice(0, 5);
    y = 406;
    for (const ln of body) {
      drawText(x, y, ln, 2, INK);
      y += 17;
    }
    badge(x, 494, s.kind, s.outlet);
  }
}

// Ten middle stories: y 518-714. Two columns x=24 / 524, width 476, step 34.
function drawMiddle(): void {
  drawText(24, 518, "THE DAY IN TEN", 2, RED);
  hline(24, 538, 976, INK, 2);
  for (let i = 0; i < MIDDLE.length; i++) {
    const col = i < 5 ? 0 : 1;
    const row = i % 5;
    const x = 24 + col * 500;
    const y = 546 + row * 34;
    const s = MIDDLE[i];
    drawText(x, y, s.n, 2, RED);
    drawText(x + 36, y, wrap(s.head, 440, 2).slice(0, 1)[0] ?? "", 2, INK);
    drawText(x + 36, y + 17, wrap(s.body, 440, 2).slice(0, 1)[0] ?? "", 2, GREY);
  }
}

// World map: y 720-846. Navy panel, tan continents, red dots, white labels.
function lonLat(lon: number, lat: number): [number, number] {
  const x = 24 + ((lon + 180) / 360) * 976;
  const y = 746 + ((75 - lat) / 135) * 100;
  return [Math.round(x), Math.round(y)];
}

function discLL(lon: number, lat: number, r: number, c: RGB): void {
  const [x, y] = lonLat(lon, lat);
  disc(x, y, r, c);
}

function drawMap(): void {
  drawText(24, 720, "AROUND THE WORLD - WHERE IT HAPPENED", 2, RED);
  hline(24, 740, 976, INK, 2);
  rect(24, 746, 976, 100, NAVY);
  // continents (stylised blobs)
  const land: [number, number, number][] = [
    [-100, 50, 26], [-95, 40, 24], [-105, 60, 20], [-85, 35, 18], [-120, 45, 16],
    [-42, 74, 10],
    [-60, -10, 20], [-65, -25, 16], [-70, -40, 10],
    [10, 52, 14], [20, 55, 12], [-5, 45, 10], [-2, 54, 6],
    [15, 10, 20], [20, -5, 18], [25, 25, 14], [35, -20, 12],
    [60, 50, 26], [90, 55, 24], [110, 45, 20], [80, 25, 16], [100, 35, 14], [45, 30, 12],
    [105, 10, 12], [115, 0, 10], [138, 37, 8],
    [134, -25, 16], [145, -35, 10],
  ];
  for (const [lo, la, r] of land) discLL(lo, la, r, TAN);
  // story dots: [lon, lat, label, dx, dy]
  const dots: [number, number, string, number, number][] = [
    [96, 21, "MYANMAR", 8, -3],
    [121, 23.5, "TAIWAN", 8, -3],
    [-77, -9, "PERU", -34, -12],
    [-79.5, -1, "ECUADOR", -48, 10],
    [71, 34.5, "KUNAR", 8, -10],
    [37.6, 55.7, "MOSCOW", 8, -10],
    [46.7, 24.6, "RIYADH", 8, 4],
    [30.5, 50.4, "KYIV", -32, -10],
    [58, 24, "", 0, 0],
    [145, -37.8, "VICTORIA", -52, 4],
    [-3.7, 40.4, "", 0, 0],
    [13.4, 52.5, "", 0, 0],
    [-16, 28.3, "CANARY", -42, 8],
    [-1.5, 52, "LONDON", -42, -10],
    [-74, 40.7, "NEW YORK", -52, 8],
    [-59, -51.7, "", 0, 0],
    [24.7, 59.4, "", 0, 0],
    [90.4, 27.5, "BHUTAN", 8, -10],
    [2.3, 48.8, "", 0, 0],
    [11.3, 44.5, "", 0, 0],
    [172, -41, "NZ", 8, -3],
  ];
  for (const [lo, la, label, dx, dy] of dots) {
    const [x, y] = lonLat(lo, la);
    ring(x, y, 6, WHITE);
    disc(x, y, 4, RED);
    if (label) drawText(x + dx, y + dy, label, 1, WHITE);
  }
}

// ALSO list: y 852-1006. Three columns, 8 rows, step 16, scale 1 text.
function drawAlso(): void {
  drawText(24, 852, "ALSO ON SATURDAY 28 NOVEMBER 2026", 2, RED);
  hline(24, 872, 976, INK, 2);
  for (let i = 0; i < ALSO.length; i++) {
    const col = Math.floor(i / 8);
    const row = i % 8;
    const x = 24 + col * 326;
    const y = 880 + row * 16;
    const s = ALSO[i];
    drawText(x, y, s.n, 1, RED);
    drawText(x + 20, y, s.head, 1, INK);
  }
}

// Footer DATE CHECK: single line, y 1008.
function drawFooter(): void {
  hline(24, 1004, 976, INK, 1);
  drawTextCenter(
    0,
    1009,
    W,
    "DATE CHECK: EVERY STORY IN THIS IMAGE IS FROM SATURDAY 28 NOVEMBER 2026.",
    2,
    INK,
  );
}

// ------------------------------------------------------------------ main ----
function main(): void {
  drawMasthead();
  drawTimeline();
  drawBig();
  drawMain();
  drawMiddle();
  drawMap();
  drawAlso();
  drawFooter();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const png = encodePNG();
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
  console.log(`wrote ${path.join(outDir, "entry.png")} ${png.length} bytes`);
}

main();
