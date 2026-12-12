import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { createProject, History } from "../src/project.js";
import { addFlow, readFlows, edges } from "../src/program.js";
import { analyze } from "../src/source.js";
import { planRename } from "../src/refactor.js";
import * as operations from "../src/program.js";

const runtime = await readFile(
  new URL("../src/runtime.js", import.meta.url),
  "utf8",
);
function setup() {
  const p = createProject("Workflows", "Website", runtime);
  p.files["index.html"] = p.files["index.html"].replace(
    "<body>",
    '<body><button id="tap">Tap</button><p id="score">0</p><input id="name">',
  );
  return p;
}
const count = {
  source: "tap",
  event: "click",
  target: "score",
  action: "counter",
  variable: "score",
  initial: 0,
  delta: 1,
};
test("a count belongs to the triggering component instance, with deliberate sharing by page", () => {
  function root() {
    const target = {};
    const source = { id: "tap", getRootNode: () => owner };
    const owner = {
      querySelectorAll: () => [],
      getElementById: () => target,
      addEventListener(type, listener) {
        owner.click = () =>
          listener({ target: source, composedPath: () => [source] });
      },
    };
    return { owner, target, source };
  }
  const a = root(),
    b = root(),
    page = root();
  page.owner.querySelectorAll = () => [
    { shadowRoot: a.owner },
    { shadowRoot: b.owner },
  ];
  const context = { document: page.owner };
  runInNewContext(runtime, context);
  context.startWorkflows([count]);
  a.owner.click();
  a.owner.click();
  b.owner.click();
  assert.equal(a.target.textContent, "2");
  assert.equal(b.target.textContent, "1");
  context.startWorkflows([{ ...count, scope: "page" }]);
  a.owner.click();
  b.owner.click();
  assert.equal(b.target.textContent, "2");
});

test("editing and removing a literal workflow keeps extra properties, comments, adjacent workflows and custom code", () => {
  const p = setup();
  p.files["app.js"] =
    p.files["app.js"].replace(
      "[]",
      '[/* before */ {source:"tap",event:"click",action:"text",target:"score", value: /* label */ "Hi", custom: 13,}, /* next */]',
    ) + "\nfunction keep(){return 42;}";
  const first = readFlows(analyze(p.files)).entries[0];
  const next = operations.updateFlow(p.files, first, {
    ...first.flow,
    value: "Done",
  });
  assert.equal(next["app.js"], p.files["app.js"].replace('"Hi"', '"Done"'));
  assert.throws(
    () => operations.updateFlow(next, first, count),
    /changed|stale/i,
  );
  const more = addFlow(next, count);
  const { entries } = readFlows(analyze(more));
  const result = operations.removeFlow(more, entries[1]);
  assert.equal(readFlows(analyze(result)).entries.length, 1);
  assert.ok(result["app.js"].includes("/* next */"));
  assert.ok(result["app.js"].endsWith("function keep(){return 42;}"));
  const last = operations.removeFlow(
    result,
    readFlows(analyze(result)).entries[0],
  );
  assert.equal(readFlows(analyze(last)).entries.length, 0);
});
test("connections reject destructive text targets and invalid numeric inputs before changing source", () => {
  const { files } = setup();
  files["index.html"] = files["index.html"].replace(
    '<p id="score">0</p>',
    '<section id="score"><p>Keep me</p></section>',
  );
  assert.throws(() => addFlow(files, count), /text|nested/i);
  assert.throws(
    () => addFlow(setup().files, { ...count, delta: Infinity }),
    /finite/i,
  );
});
test("named actions round trip through JavaScript, endpoint rename and history", () => {
  const project = setup(),
    history = new History(project);
  const steps = [
    { object: "target", action: "count" },
    { object: "source", action: "background", value: "#008080" },
  ];
  const flow = { ...count, action: "call", run: "recordTap" };
  const result = operations.saveInteraction(project.files, flow, {
    name: flow.run,
    steps,
  });
  history.editFiles(0, result, "index.html");
  const ix = analyze(result),
    parsed = readFlows(ix);
  assert.equal(parsed.entries[0].flow.run, flow.run);
  assert.deepEqual(parsed.functions.get(flow.run).steps, steps);
  assert.ok(edges(ix).some((e) => e.kind === "calls" && e.to === "recordTap"));
  assert.match(
    result["app.js"],
    /function recordTap\(source, target, value, event\)/,
  );
  const renamed = planRename(result, "index.html", "score", "total").files;
  assert.equal(readFlows(analyze(renamed)).entries[0].flow.target, "total");
  history.undo();
  assert.equal(history.current, project);
  history.redo();
  assert.equal(history.current.files, result);
  const modified = {
    ...result,
    "app.js": result["app.js"].replace("#008080", "#ff0000"),
  };
  assert.equal(
    readFlows(analyze(modified)).functions.get(flow.run).steps[1].value,
    "#ff0000",
  );
  const custom = {
    ...modified,
    "app.js": modified["app.js"].replace(
      "target.textContent",
      "/* custom */ target.textContent",
    ),
  };
  assert.equal(readFlows(analyze(custom)).functions.get(flow.run).steps, null);
  assert.throws(
    () => operations.saveInteraction(custom, flow, { name: flow.run, steps }),
    /already|exists|custom/i,
  );
});

test("editing a shared function checks other pages, and switching actions preserves its declaration", () => {
  const p = setup();
  p.files["other.html"] = p.files["index.html"]
    .replaceAll('id="tap"', 'id="other"')
    .replaceAll('id="score"', 'id="result"')
    .replaceAll('id="name"', 'id="field"');
  const flow = { ...count, action: "call", run: "renderNumber" };
  const steps = [{ object: "target", action: "count" }];
  let files = operations.saveInteraction(p.files, flow, {
    name: flow.run,
    steps,
  });
  files = addFlow(
    files,
    { ...flow, source: "other", target: "result" },
    "other.html",
  );
  const { entries, functions } = readFlows(analyze(files));
  const original = functions.get(flow.run);
  const revised = operations.saveInteraction(
    files,
    flow,
    {
      name: flow.run,
      original,
      steps: [...steps, { object: "source", action: "hide" }],
    },
    entries[0],
  );
  assert.ok(revised["app.js"].includes("source.hidden = true"));
  const simple = operations.updateFlow(files, entries[0], {
    ...count,
    action: "text",
    value: "Hello",
  });
  const result = readFlows(analyze(simple));
  assert.equal(result.entries[0].flow.run, undefined);
  assert.equal(result.entries[1].flow.run, flow.run);
  assert.ok(result.functions.has(flow.run));
});

test("source offsets retain mixed line endings through multiple CodeMirror changes", async () => {
  const { sourceOffsets } = await import("../src/editor.js");
  const { ChangeSet } = await import("@codemirror/state");
  const original = "a\r\nb\nc\r\nd";
  const offsets = sourceOffsets(original);
  for (const ch of "abcd") {
    const editor = "a\nb\nc\nd".indexOf(ch);
    assert.equal(offsets.toEditor(original.indexOf(ch)), editor);
    assert.equal(offsets.toSource(editor), original.indexOf(ch));
  }
  const changes = ChangeSet.of(
    [
      { from: 0, to: 1, insert: "A" },
      { from: 6, to: 7, insert: "D\nE" },
    ],
    7,
  );
  assert.equal(offsets.apply(changes), "A\r\nb\nc\r\nD\r\nE");
});

test("bounded loops recheck conditions and emit scoped traces without leaking outside the owner", () => {
  for (const repeat of [0, 101, 2.5, Infinity])
    assert.throws(() => addFlow(setup().files, { ...count, repeat }), /Repeat/);
  assert.throws(
    () => addFlow(setup().files, { ...count, operation: "divide", delta: 0 }),
    /divisor/,
  );
  const project = setup();
  const flow = {
    ...count,
    repeat: 10,
    initial: 3,
    delta: -1,
    condition: "positive",
  };
  const f = addFlow(project.files, flow);
  assert.equal(readFlows(analyze(f)).entries[0].flow.repeat, 10);
  const trace = [],
    target = {},
    source = { id: "tap", getRootNode: () => doc };
  const doc = {
    querySelectorAll: () => [],
    getElementById: () => target,
    addEventListener(event, fn) {
      this.click = () => fn({ composedPath: () => [source] });
    },
  };
  const ctx = { document: doc, formaWorkflowTrace: (t) => trace.push(t) };
  runInNewContext(runtime, ctx);
  ctx.startWorkflows([flow]);
  doc.click();
  assert.equal(target.textContent, "0");
  assert.deepEqual(
    trace.map((t) => t.value),
    [2, 1, 0],
  );
  ctx.startWorkflows([
    { ...count, operation: "divide", initial: 32, delta: 2, repeat: 3 },
  ]);
  doc.click();
  assert.equal(target.textContent, "4");
  ctx.startWorkflows([{ ...count, repeat: 999 }]);
  assert.throws(() => doc.click(), /Repeat/);
});
