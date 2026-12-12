import test from "node:test";
import assert from "node:assert/strict";
import {
  movePoint,
  pathPoints,
  readPath,
  pointEdit,
} from "../src/vector-points.js";
import { createProject } from "../src/project.js";
import { analyze } from "../src/source.js";

test("editing an anchor translates its attached tangents, keeping unrelated numbers and quotes intact", () => {
  const f = createProject("Artwork", "Website", "").files;
  const d = "M1,2 C 3 4 5 6 7 8 C9 10 11 12 13.000 14 Z";
  f["index.html"] = f["index.html"].replace(
    "<body>",
    "<body><!-- preserved --><svg id='icon'><path d='" + d + "'/></svg>",
  );
  const model = readPath(analyze(f).objects.get("icon"));
  const next = pointEdit(f, "icon", model, 3, 9, 10);
  assert.equal(
    next["index.html"],
    f["index.html"].replace("5 6 7 8 C9 10", "7 8 9 10 C11 12"),
  );
  assert.throws(() => pointEdit(next, "icon", model, 3, 2, 2), /changed/);
  assert.equal(movePoint(model, 1, 10, 10), d.replace("3 4", "10 10"));
});
test("unsupported paths are source-only and sign-separated coordinates remain separate", () => {
  for (const s of ["m0 0l1 2", "M0 1 A 1 2 3 4 5 6 7", "M1", "M0 0H3"])
    assert.throws(() => pathPoints(s));
  const m = pathPoints("M10-5L.5 .9 Q2,3 4,6Z");
  assert.equal(movePoint(m, 0, 10, 4), "M10 4L.5 .9 Q2,3 4,6Z");
});
