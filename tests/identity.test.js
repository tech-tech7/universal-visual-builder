import { test } from "node:test";
import assert from "node:assert/strict";
import { createProject, archive, openArchive } from "../src/project.js";
import { addObject, duplicate } from "../src/objects.js";
import { analyze, setStyles, changeText, adoptKeys } from "../src/source.js";
import { breakpointStyle } from "../src/responsive.js";
import { addFlow, component, instantiate } from "../src/program.js";

const page = "about.html";
function fixture() {
  const project = createProject("Two pages", "Website", "");
  project.files[page] = project.files["index.html"];
  return project;
}
test("drawing on a second page preserves the first document and its shared CSS rule", () => {
  const first = addObject(fixture().files, "Button", { x: 8 });
  const second = addObject(first.files, "Button", { x: 320 }, undefined, page);
  assert.notEqual(second.id, first.id);
  assert.equal(second.files["index.html"], first.files["index.html"]);
  assert.ok(second.files["styles.css"].startsWith(first.files["styles.css"]));
  assert.deepEqual(
    [...analyze(second.files, page).objects.keys()],
    [second.id],
  );
  assert.equal(analyze(second.files, page).objects.get(second.id).page, page);
});
test("identical authored IDs in distinct pages allow local edits and guard shared resources", () => {
  const { files } = fixture();
  for (const path of [page, "index.html"])
    files[path] = files[path].replace(
      "<body>",
      '<body><p id="title">First</p>',
    );
  assert.deepEqual(analyze(files, page).issues, []);
  assert.equal(
    changeText(files, "title", "Second", page)["index.html"],
    files["index.html"],
  );
  assert.throws(
    () => setStyles(files, "title", { color: "red" }, page),
    /index.html/,
  );
  assert.throws(
    () => breakpointStyle(files, "title", 600, "width", "50%", page),
    /index.html/,
  );
  assert.throws(
    () => addFlow(files, { source: "title", target: "title" }, page),
    /index.html/,
  );
});
test("explicit key adoption preserves old projects, offsets, comments and foreign pages", async () => {
  const p = fixture();
  const legacy = p.files[page].replace(
    "<body>",
    "<body><!-- keep --><p id='a'>One</p><p id='b'>Two</p>",
  );
  p.files[page] = legacy;
  const files = adoptKeys(p.files, page);
  const keys = [...analyze(files, page).objects.values()].map((o) => o.key);
  assert.equal(new Set(keys).size, 2);
  assert.ok(keys.every(Boolean));
  assert.equal(files[page].replace(/ data-forma-key="[^"]+"/g, ""), legacy);
  assert.equal(files["index.html"], p.files["index.html"]);
  assert.equal(adoptKeys(files, page), files);
  const restored = await openArchive(await archive({ ...p, files }));
  assert.equal(restored.files[page], files[page]);
  const renamed = {
    ...files,
    [page]: files[page].replace("id='a'", "id='renamed'"),
  };
  assert.equal(analyze(renamed, page).objects.get("renamed").key, keys[0]);
  const ambiguous = { ...files, [page]: files[page].replace(keys[1], keys[0]) };
  assert.match(analyze(ambiguous, page).issues.join(" "), /duplicate.*key/i);
});
test("drawing, component extraction, instancing and subtree duplication allocate distinct keys", () => {
  const first = addObject(fixture().files, "Container", {}, undefined, page);
  const child = addObject(first.files, "Text", {}, first.id, page);
  const copy = duplicate(child.files, first.id, page);
  const def = component(copy.files, copy.id, page);
  const inst = instantiate(def.files, "component-1", page);
  const ix = analyze(inst.files, page);
  assert.deepEqual(ix.issues, []);
  const keys = [...ix.objects.values()].map((o) => o.key);
  assert.ok(keys.every(Boolean));
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(
    ix.objects.get(child.id).key,
    analyze(child.files, page).objects.get(child.id).key,
  );
  assert.equal(analyze(inst.files).objects.size, 0);
});
test("copied internal labels and fragments point inside their copy and external IDs survive", () => {
  const project = fixture();
  project.files[page] = project.files[page].replace(
    "<body>",
    '<body><section id="box"><label for="field">Name</label><input id="field" aria-describedby="outside note"><p id="note"><a href="#field">Input</a></p></section><p id="outside">Help</p>',
  );
  const { id, files } = duplicate(project.files, "box", page);
  const ix = analyze(files, page);
  const root = ix.objects.get(id);
  const copy = files[page].slice(root.loc.startOffset, root.loc.endOffset);
  assert.match(copy, /for="field-copy-1"/);
  assert.match(copy, /href="#field-copy-1"/);
  assert.match(copy, /aria-describedby="outside note-copy-1"/);
  assert.deepEqual(ix.issues, []);
});
test("duplicating keeps conditional rules, priorities and comments in their authored cascade", () => {
  const { files } = fixture();
  files[page] = files[page].replace("<body>", '<body><p id="box">Test</p>');
  files["styles.css"] =
    "#box { color: red !important; /* comment */ }\n@media (max-width: 480px) { #box { color: blue } }";
  const result = duplicate(files, "box", page);
  const { sheet } = analyze(result.files, page);
  const copies = [];
  sheet.walkRules("#" + result.id, (r) => copies.push(r));
  assert.equal(copies.length, 2);
  assert.equal(copies[0].nodes[0].important, true);
  assert.equal(copies[0].nodes[1].text, "comment");
  assert.equal(copies[1].parent.params, "(max-width: 480px)");
});
