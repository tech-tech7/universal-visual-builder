import test from "node:test";
import assert from "node:assert/strict";
import {
  analyze,
  setStyles,
  insertHtml,
  changeText,
  moveInto,
} from "../src/source.js";
const files = {
  "index.html":
    '<!doctype html><html><body><!--keep--><section id="a"></section><p id="b">Hello</p></body></html>',
  "styles.css": "/*keep*/\n#b { color: red; }",
  "app.js": "// untouched",
};
test("range edits preserve untouched syntax and relationships", () => {
  const next = moveInto(
    changeText(setStyles(files, "b", { color: "blue" }), "b", "A & B"),
    "b",
    "a",
  );
  assert.equal(analyze(next).objects.get("b").parent, "a");
  assert.equal(next["styles.css"], "/*keep*/\n#b { color: blue; }");
  assert.match(
    next["index.html"],
    /<!--keep--><section id="a">\n<p id="b">A &amp; B/,
  );
  assert.equal(next["app.js"], files["app.js"]);
});
test("conflicts protect custom content", () => {
  assert.throws(() =>
    changeText(insertHtml(files, "<!--custom-->", "a"), "a", "x"),
  );
  assert.throws(() =>
    setStyles({ ...files, "styles.css": "#b{} #b{}" }, "b", { color: "red" }),
  );
  assert.throws(() =>
    insertHtml({ ...files, "app.js": "const =" }, "<div></div>"),
  );
  assert.ok(analyze(insertHtml(files, '<p id="b">x</p>')).issues.length);
});
