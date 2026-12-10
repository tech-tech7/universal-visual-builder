import test from "node:test";
import assert from "node:assert/strict";
import { resources } from "../src/resources.js";
const files = {
  "pages/start.html": "<body></body>",
  "css/site.css":
    '@import "./theme/palette.css" screen;\n.card{background:url("../media/a.png#x")}',
  "css/theme/palette.css": '@import "../site.css"; .card {color: teal}',
  "media/a.png": new Uint8Array([137, 80, 78, 71]),
  "js/start.mjs":
    'import { value } from "./lib/value.mjs"; export const msg=value;',
  "js/lib/value.mjs":
    'export { msg } from "../start.mjs"; export const value="hi";',
};
test("CSS imports keep media conditions, break cycles and resolve assets from the containing stylesheet", () => {
  const r = resources(files);
  const css = r.stylesheet("css/site.css");
  assert.match(css, /@media screen/);
  assert.match(css, /color: teal/);
  assert.match(css, /data:image\/png;base64,iVBORw==#x/);
  assert.equal(files["css/site.css"].startsWith("@import"), true);
});
test("module projections handle shared and cyclic modules without changing source", () => {
  const r = resources(files);
  const url = r.moduleURL("js/start.mjs");
  const map = r.imports;
  assert.equal(Object.keys(map).length, 2);
  assert.equal(url, map["forma-file:js/start.mjs"]);
  assert.match(
    decodeURIComponent(url.split(",").slice(1).join(",")),
    /forma-file:js\/lib\/value.mjs/,
  );
  assert.match(files["js/start.mjs"], /from "\.\/lib/);
});
