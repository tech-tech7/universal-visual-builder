import test from "node:test";
import assert from "node:assert/strict";
import { createProject } from "../src/project.js";
import { addObject, duplicate, attribute } from "../src/objects.js";
import { analyze } from "../src/source.js";
test("create, nest, duplicate and edit source attributes", () => {
  let { files, id } = addObject(
    createProject("A", "Website", "").files,
    "Container",
  );
  files = addObject(files, "Text", {}, id).files;
  const copy = duplicate(files, id);
  const ix = analyze(attribute(copy.files, copy.id, "title", 'A "copy"'));
  assert.equal(ix.objects.size, 4);
  assert.equal(ix.objects.get(copy.id).attrs.title, 'A "copy"');
  assert.ok(ix.styles.get(copy.id));
  assert.equal(ix.objects.get("text-1-copy-1").parent, copy.id);
});
