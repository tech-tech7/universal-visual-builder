import test from "node:test";
import assert from "node:assert/strict";
import {
  createProject,
  History,
  archive,
  openArchive,
} from "../src/project.js";
import { analyze } from "../src/source.js";
test("history and ZIP retain authored source exactly", async () => {
  const p = createProject("Example", "Website", "//runtime"),
    h = new History(p);
  h.commit({ ...p, files: { ...p.files, "app.js": "// custom\n" } });
  h.undo();
  assert.equal(h.current, p);
  h.redo();
  const restored = await openArchive(await archive(h.current));
  assert.deepEqual({ ...restored.files }, h.current.files);
  assert.deepEqual(analyze(restored.files).issues, []);
});
test("each target exports its required configuration", () => {
  assert.ok(createProject("A", "PWA", "").files["sw.js"]);
  assert.ok(
    createProject("A", "Mobile application", "").files["capacitor.config.json"],
  );
});
