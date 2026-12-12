import { test } from "node:test";
import assert from "node:assert/strict";
import { createProject, History } from "../src/project.js";
import { addObject, attribute } from "../src/objects.js";
import { analyze } from "../src/source.js";
import {
  shiftLayer,
  groupLayers,
  unlockable,
  visibility,
} from "../src/layers.js";
import {
  alignment,
  snapAxis,
  resizeBox,
  pathData,
  addStroke,
} from "../src/geometry.js";
const fixture = () => {
  const p = createProject("Site", "Website", "");
  for (const [kind, x] of [
    ["Container", 12],
    ["Text", 72],
    ["Button", 350],
    ["Rectangle", 490],
  ])
    p.files = addObject(p.files, kind, { x }).files;
  return p;
};
test("layer reorder and nesting preserve markup, respect locks and undo as one edit", () => {
  const p = fixture(),
    h = new History(p),
    ix = analyze(p.files);
  const reordered = shiftLayer(p.files, "button-1", "text-1", "before");
  assert.deepEqual(
    [...analyze(reordered).objects.keys()],
    ["container-1", "button-1", "text-1", "rectangle-1"],
  );
  const next = shiftLayer(reordered, "button-1", "container-1", "inside");
  h.editFiles(0, next, "index.html");
  const obj = analyze(next).objects.get("button-1");
  assert.equal(obj.parent, "container-1");
  assert.equal(obj.key, ix.objects.get("button-1").key);
  assert.throws(() => shiftLayer(next, "container-1", "button-1", "after"));
  const locked = attribute(next, "container-1", "data-locked", "true");
  assert.throws(
    () => shiftLayer(locked, "button-1", "text-1", "after"),
    /lock/i,
  );
  assert.equal(unlockable(analyze(locked), "button-1"), false);
  assert.equal(
    visibility(visibility(next, "button-1"), "button-1")["index.html"],
    next["index.html"],
  );
  h.undo();
  assert.equal(h.current, p);
  h.redo();
  assert.equal(h.current.files, next);
});
test("group geometry and auto layout are derived from the ordered selection", () => {
  const p = fixture();
  const boxes = [
    { id: "text-1", x: 72, y: 32, w: 150, h: 42 },
    { id: "button-1", x: 350, y: 32, w: 112, h: 42 },
  ];
  const result = groupLayers(p.files, boxes, "free");
  const ix = analyze(result.files);
  assert.equal(ix.objects.get("text-1").parent, result.id);
  assert.match(result.files["styles.css"], /width: 390px/);
  assert.match(
    groupLayers(p.files, boxes, "column").files["styles.css"],
    /flex-direction: column/,
  );
  assert.equal(
    alignment(
      [...boxes, { id: "end", x: 500, y: 32, w: 80, h: 30 }],
      "space-x",
    ).get("button-1").left,
    "305px",
  );
});
test("smart snaps use the nearest edge, resize anchors and cubic strokes are precise", () => {
  assert.deepEqual(snapAxis(37, 20, [60], true), { point: 40, guide: 60 });
  assert.equal(snapAxis(37, 20, [60], false).point, 37);
  assert.equal(
    resizeBox({ x: 32, y: 40, w: 80, h: 30, angle: 0 }, "nw", 10, 10).left,
    "42px",
  );
  const points = [
    { x: 15, y: 10, dx: 10, dy: 20 },
    { x: 85, y: 90, dx: 10, dy: 15 },
  ];
  assert.match(pathData(points, "Pen").d, /C/);
  const stroke = addStroke(fixture().files, "Pen", points);
  assert.match(stroke.files["index.html"], /<svg[^>]+viewBox=/);
  assert.equal(analyze(stroke.files).issues.length, 0);
});
