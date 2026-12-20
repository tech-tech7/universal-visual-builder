import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, HTML, changeText } from "../src/source.js";
import { attribute } from "../src/objects.js";
import { History, createProject } from "../src/project.js";
import { layerName, addLayerID, inlineStyles } from "../src/selection.js";
import { unlockable } from "../src/layers.js";

const card =
  '<article class="card"><h3>Active Recall</h3><p>Remember</p></article>';
const page =
  '<!doctype html><body><main><section id="methods"><div class="card-grid">' +
  card +
  card +
  "</div></section></main><script>const untouched = 1;</script></body>";
function site(html = page) {
  const project = createProject("LearnLab", "Website", "");
  project.files[HTML] = html;
  return project;
}
test("nested layers distinguish repeated class-only siblings without leaking references into the document", () => {
  const project = site();
  const history = new History(project);
  const ix = history.inspect(HTML);
  const layers = [...ix.layers.values()];
  assert.deepEqual([...ix.objects.keys()], ["methods"]);
  assert.equal(layers.length, 10);
  assert.equal(layers[0].tag, "body");
  const [first, second] = layers.filter((o) => o.tag === "h3");
  assert.notEqual(first.ref, second.ref);
  const article = ix.layers.get(second.parent);
  assert.match(layerName(article), /article\.card/);
  assert.match(layerName(second), /Active Recall/);
  assert.equal(ix.layers.get(article.parent).attrs.class, "card-grid");
  assert.equal(project.files[HTML], page);
  const changed = changeText(project.files, second.ref, "A & B", HTML);
  assert.equal(
    changed[HTML],
    page.slice(0, page.lastIndexOf(card)) +
      page.slice(page.lastIndexOf(card)).replace("Active Recall", "A &amp; B"),
  );
  history.editFiles(0, changed, HTML);
  const locked = attribute(changed, article.ref, "data-locked", "true");
  assert.equal(unlockable(analyze(locked), second.ref), false);
  assert.equal(unlockable(analyze(locked), first.ref), true);
  history.undo();
  assert.equal(history.current.files[HTML], page);
});
test("inline appearance and optional ID work on just one layer and preserve unrelated styles", () => {
  const files = site(
    '<body><h3 id="title">Other</h3><p class="x" style="color: teal; /* keep */ margin: 0">Copy</p></body>',
  ).files;
  const layer = [...analyze(files).layers.values()].at(-1);
  const styled = inlineStyles(files, layer.ref, { "font-size": "22px" }, HTML);
  assert.match(
    styled[HTML],
    /color: teal; \/\* keep \*\/ margin: 0; font-size: 22px/,
  );
  assert.throws(() => addLayerID(files, layer.ref, "title", HTML));
  const promoted = addLayerID(styled, layer.ref, "description", HTML);
  assert.equal(analyze(promoted).objects.get("description").attrs.class, "x");
  assert.equal(
    promoted[HTML],
    styled[HTML].replace("<p ", '<p id="description" '),
  );
});
