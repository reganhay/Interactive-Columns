#!/usr/bin/env node
// Builds embed/embed.html: a compact copy of public/index.html to paste into
// Google Sites (Insert → Embed → Embed code). Same page, minified.
//
// One-time setup:  (cd tools && npm install)
// Build:           node tools/build_embed.js
const fs = require("fs");
const path = require("path");
const { minify } = require("html-minifier-terser");

const root = path.join(__dirname, "..");
const SRC = path.join(root, "public", "index.html");
const OUT = path.join(root, "embed", "embed.html");

const OPTIONS = {
  collapseWhitespace: true,
  conservativeCollapse: false,
  removeComments: true,
  removeRedundantAttributes: true,
  removeScriptTypeAttributes: true,
  removeStyleLinkTypeAttributes: true,
  useShortDoctype: true,
  removeAttributeQuotes: true,
  collapseBooleanAttributes: true,
  minifyCSS: { level: 2 },
  minifyJS: { compress: { passes: 3 }, mangle: { toplevel: true }, toplevel: true, format: { comments: false } },
};

/** Courses with only a name become plain strings: { "name": "H Maths" } → "H Maths". Rules turns them back. */
function compactData(html) {
  return html.replace(/\/\* DATA:START[\s\S]*?\/\* DATA:END \*\//, block =>
    block.replace(/\{ "name": ("(?:[^"\\]|\\.)*") \}/g, "$1"));
}

async function build(html) {
  return (await minify(compactData(html), OPTIONS)).trim() + "\n";
}

async function main() {
  const html = fs.readFileSync(SRC, "utf8");
  const out = await build(html);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, out);
  const kb = n => (n / 1024).toFixed(1) + " KB";
  console.log(`Wrote embed/embed.html: ${kb(Buffer.byteLength(out))} (from ${kb(Buffer.byteLength(html))})`);
}

module.exports = { build, SRC, OUT };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
