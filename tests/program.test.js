import test from "node:test";
import assert from "node:assert/strict";
import {
  programSource,
  addFlow,
  readFlows,
  component,
  instantiate,
  edges,
} from "../src/program.js";
import { analyze } from "../src/source.js";
const files = {
  "index.html":
    '<!doctype html><html><body><button id="a">Tap</button><p id="b">Hi</p></body></html>',
  "styles.css": "#a {width: 80px}",
  "app.js": programSource(),
};
test("workflow AST supports round trips and preserves custom functions", () => {
  const f = addFlow(
    { ...files, "app.js": files["app.js"] + "// keep" },
    { event: "click", source: "a", target: "b", action: "counter", delta: -1 },
  );
  assert.equal(readFlows(analyze(f)).entries[0].flow.delta, -1);
  assert.ok(edges(analyze(f)).some((e) => e.from === "a" && e.to === "b"));
  assert.ok(f["app.js"].endsWith("// keep"));
  assert.throws(() =>
    addFlow({ ...files, "app.js": "const workflows = getFlows();" }, {}),
  );
});
test("shared templates retain definition source and instances refer to one definition", () => {
  const { files: f } = component(files, "a");
  const next = instantiate(f, "component-1");
  const ix = analyze(next.files);
  assert.equal(ix.objects.get("a").definition, "component-1");
  assert.equal(edges(ix).filter((e) => e.kind === "instance").length, 2);
});
