// Generates every Awaz logo file from one set of shapes.
// Run from the project root:  node brand/build-brand.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(join(here, "../frontend/package.json"))("sharp");
const out = join(here, "logo");
const png = join(here, "png");
mkdirSync(out, { recursive: true });
mkdirSync(png, { recursive: true });

const C = {
  ink: "#07080C",
  violet: "#6C4DFF",
  deep: "#3F24C9",
  saffron: "#FFA621",
  paper: "#F7F5FF",
  white: "#FFFFFF",
};

// The mark: a bold "A" whose crossbar is a voice. The saffron bar is the speaker.
const glyph = (stroke, bar, accent) => `
  <path d="M112 398 256 108l144 290" fill="none" stroke="${stroke}" stroke-width="60" stroke-linecap="round" stroke-linejoin="round"/>
  <g stroke-width="32" stroke-linecap="round">
    <path d="M211 340v34" stroke="${bar}"/>
    <path d="M256 270v128" stroke="${accent}"/>
    <path d="M301 340v34" stroke="${bar}"/>
  </g>`;

const tile = (id) => `
  <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8167FF"/><stop offset=".55" stop-color="${C.violet}"/><stop offset="1" stop-color="${C.deep}"/>
  </linearGradient></defs>
  <rect width="512" height="512" rx="128" fill="url(#${id})"/>`;

// Custom lowercase wordmark, 482 x 100, drawn as strokes so it needs no font.
const word = (color) => `
  <g fill="none" stroke="${color}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="50" cy="50" r="38"/><path d="M88 12v76"/>
    <path d="M136 12l22 76 26-54 26 54 22-76"/>
    <circle cx="316" cy="50" r="38"/><path d="M354 12v76"/>
    <path d="M400 12h70l-70 76h70"/>
  </g>`;

const svg = (w, h, body, label = "Awaz") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}">${body}\n</svg>\n`;

// Horizontal lockup: 160px mark, 48px gap, wordmark centred on the mark.
const lockup = (markBody, color) =>
  svg(690, 160, `<g transform="scale(.3125)">${markBody}</g><g transform="translate(208 30)">${word(color)}</g>`);

const files = {
  "awaz-mark": [svg(512, 512, tile("a") + glyph(C.white, C.white, C.saffron)), 1024],
  "awaz-mark-black": [svg(512, 512, glyph(C.ink, C.ink, C.ink)), 1024],
  "awaz-mark-white": [svg(512, 512, glyph(C.white, C.white, C.white)), 1024],
  "awaz-logo-on-dark": [lockup(tile("b") + glyph(C.white, C.white, C.saffron), C.white), 2070],
  "awaz-logo-on-light": [lockup(tile("c") + glyph(C.white, C.white, C.saffron), C.ink), 2070],
  "awaz-wordmark-black": [svg(482, 100, word(C.ink)), 1446],
  "awaz-wordmark-white": [svg(482, 100, word(C.white)), 1446],
};

for (const [name, [markup, width]] of Object.entries(files)) {
  writeFileSync(join(out, `${name}.svg`), markup);
  const { width: w } = await sharp(Buffer.from(markup)).metadata();
  await sharp(Buffer.from(markup), { density: (72 * width) / w }).resize({ width }).png().toFile(join(png, `${name}.png`));
}

// App favicon (Next.js picks up src/app/icon.svg automatically).
writeFileSync(join(here, "../frontend/src/app/icon.svg"), files["awaz-mark"][0]);

// 1200x630 social / submission cover.
const cover = svg(
  1200,
  630,
  `<rect width="1200" height="630" fill="${C.ink}"/>
   <g transform="translate(255 235)">${files["awaz-logo-on-dark"][0].replace(/^<svg[^>]*>|<\/svg>\s*$/g, "")}</g>`,
);
await sharp(Buffer.from(cover)).png().toFile(join(png, "awaz-cover-1200x630.png"));

console.log(`Wrote ${Object.keys(files).length} SVGs, ${Object.keys(files).length + 1} PNGs and the app icon.`);
