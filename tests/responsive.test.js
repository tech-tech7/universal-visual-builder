import test from "node:test";
import assert from "node:assert/strict";
import { breakpointStyle } from "../src/responsive.js";
import { createProject } from "../src/project.js";
import { addObject } from "../src/objects.js";
test("responsive rules update a single breakpoint and preserve base styles", () => {
  const { files, id } = addObject(
    createProject("A", "Website", "").files,
    "Container",
  );
  const a = breakpointStyle(files, id, 600, "display", "grid");
  const b = breakpointStyle(a, id, 600, "display", "flex");
  assert.match(b["styles.css"], /@media \(max-width: 600px\)/);
  assert.ok(b["styles.css"].startsWith(files["styles.css"]));
  assert.equal(b["styles.css"].split("@media").length, 2);
});
