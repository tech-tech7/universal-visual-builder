import test from "node:test";
import assert from "node:assert/strict";
import {
  createProject,
  History,
  archive,
  openArchive,
  validate,
} from "../src/project.js";
import { designSources } from "../src/drafts.js";
import { addObject } from "../src/objects.js";

function project() {
  const p = createProject("Drafts", "Website", "");
  p.files["other.html"] = p.files["index.html"];
  p.files = addObject(p.files, "Button").files;
  return p;
}
test("a visual transaction validates its result and cannot partially commit or overwrite a later revision", () => {
  const p = project(),
    h = new History(p),
    base = h.revision;
  const proposed = addObject(p.files, "Text").files;
  const invalid = { ...proposed, "styles.css": "#bad {" };
  assert.throws(() => h.editFiles(base, invalid, "index.html"), /CSS/);
  assert.equal(h.current, p);
  assert.equal(h.past.length, 0);
  h.editFiles(base, proposed, "index.html");
  h.undo();
  assert.equal(h.current, p);
  assert.throws(() => h.editFiles(base, proposed, "index.html"), /changed/i);
  assert.throws(
    () => h.editSource(base, "app.js", "// stale format"),
    /changed/i,
  );
  h.redo();
  assert.equal(h.current.files, proposed);
});
test("invalid files keep their first recoverable source across edits, ZIP, undo and redo", async () => {
  const p = project(),
    h = new History(p);
  const css = p.files["styles.css"];
  h.editSource(h.revision, "styles.css", "#unfinished {");
  h.editSource(h.revision, "styles.css", "#still-unfinished {");
  h.editSource(h.revision, "index.html", '<body><p id="x"><p id="x"></body>');
  const saved = await openArchive(await archive(h.current));
  assert.equal(saved.files["styles.css"], "#still-unfinished {");
  assert.equal(designSources(saved, "index.html")["styles.css"], css);
  assert.equal(
    designSources(saved, "index.html")["index.html"],
    p.files["index.html"],
  );
  assert.equal(
    designSources(saved, "other.html")["other.html"],
    p.files["other.html"],
  );
  assert.throws(
    () => h.editFiles(h.revision, p.files, "index.html"),
    /CSS|HTML|Duplicate/,
  );
  h.editSource(h.revision, "styles.css", css + "/* repaired */");
  assert.equal(h.current.recovery["styles.css"], undefined);
  assert.equal(
    designSources(h.current, "index.html")["styles.css"],
    css + "/* repaired */",
  );
  h.editSource(h.revision, "index.html", p.files["index.html"]);
  assert.equal(h.current.recovery, undefined);
  h.undo();
  assert.equal(h.current.recovery["index.html"], p.files["index.html"]);
  h.redo();
  assert.equal(h.current.recovery, undefined);
});
test("invalid imported source without a checkpoint remains recoverable in source", () => {
  const p = project();
  p.files["index.html"] = "<";
  const h = new History(p);
  h.editSource(h.revision, "index.html", "<p");
  assert.equal(h.current.recovery, undefined);
  assert.equal(h.current.files["index.html"], "<p");
  assert.throws(
    () => validate({ ...p, recovery: { "missing.html": "bad" } }),
    /recovery/i,
  );
});
