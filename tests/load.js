// Loads the DATA, RULES, CODE and FINDER blocks from public/index.html so tests run the exact code that ships.
const fs = require("fs");
const path = require("path");

function load(extraData = {}) {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const block = html.match(/\/\* DATA:START[\s\S]*?\/\* FINDER:END \*\//);
  if (!block) throw new Error("DATA/RULES/CODE/FINDER blocks not found in index.html");
  const run = new Function("extraData", `${block[0]}\nObject.assign(DATA, extraData);\nreturn { DATA, Rules, Code, Finder };`);
  return run(extraData);
}

/** Look up a course's code index by column and exact name. */
function idx(DATA, colId, name) {
  const i = DATA.columns.find(c => c.id === colId).courses.findIndex(c => c.name === name);
  if (i < 0) throw new Error(`${name} not found in column ${colId}`);
  return i + 1;
}

module.exports = { load, idx };
