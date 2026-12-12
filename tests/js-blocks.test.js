import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import {
  changeBlock,
  javascriptView,
  makeStatement,
} from "../src/js-blocks.js";
import {
  History,
  createProject,
  openArchive,
  archive,
} from "../src/project.js";
const path = "app.js",
  view = (f) => javascriptView(f[path], path);
const edit = (f, route, change) => changeBlock(f, view(f), route, change).files;
const insert = (f, route, block, fields = {}) =>
  edit(f, route, { kind: "insert", block, fields });
test("nested blocks build an executable accumulator with branches, parameters and editable collections", async () => {
  const p = createProject("Catalog", "Website", "");
  const h = new History(p);
  let f = { ...p.files, [path]: "// external comment\r\n" };
  f = insert(f, [], "Variable", { Name: "cart", "Initial value": "[2, 5]" });
  f = edit(f, ["body", 0, "declarations", 0, "init"], {
    kind: "append",
    value: "-5",
  });
  f = insert(f, [], "Function", { Name: "price", Parameters: "items" });
  f = edit(f, ["body", 1], { kind: "append", value: "tax = 1" });
  const body = ["body", 1, "body"];
  f = insert(f, body, "Variable");
  f = insert(f, body, "For each");
  const loop = [...body, "body", 1, "body"];
  f = insert(f, loop, "If / else", { Test: "item > 0" });
  f = insert(f, [...loop, "body", 0, "consequent"], "Set value", {
    Operator: "+=",
    Expression: "item",
  });
  f = insert(f, body, "Return", { Expression: "total * tax" });
  h.editFiles(0, f, "index.html");
  assert.equal(runInNewContext(f[path] + "\nprice(cart, 2)"), 14);
  assert.equal(f[path].replaceAll("\r\n", "").includes("\n"), false);
  h.undo();
  assert.equal(h.current, p);
  h.redo();
  assert.deepEqual(
    { ...(await openArchive(await archive(h.current))).files },
    f,
  );
});
test("edits never swallow adjacent fields, comments or unsupported nodes", () => {
  const f = {
    [path]:
      "/* authored */ const result = 4 /* cost */ + 3 * 2;\ncustom?.(result);",
  };
  const expr = ["body", 0, "declarations", 0, "init"];
  assert.equal(
    edit(f, expr, { kind: "operator", value: "-" })[path],
    f[path].replace("+", "-"),
  );
  assert.throws(
    () => edit(f, expr, { kind: "operator", value: "*" }),
    /precedence/,
  );
  assert.throws(
    () => edit(f, expr, { kind: "replace", value: "0" }),
    /comments/,
  );
  assert.throws(() =>
    edit(f, [...expr, "left"], { kind: "replace", value: "1; alert(1);2" }),
  );
  assert.throws(
    () =>
      changeBlock({ [path]: "" }, view(f), expr, {
        kind: "replace",
        value: "2",
      }),
    /Stale/,
  );
  assert.throws(() => insert(f, [], "Return"), /return/);
  assert.throws(() =>
    insert(f, [], "Variable", { "Initial value": "0; const other = 1" }),
  );
  for (let i = 0; i < 64; i++) {
    const next = edit(f, [...expr, "left"], {
      kind: "replace",
      value: String(i),
    });
    assert.equal(next[path], f[path].replace("4", String(i)));
  }
});
test("async requests handle HTTP errors, persist data, and keep imports and export syntax", async () => {
  let f = { [path]: "async function load(){\n}\n" };
  f = insert(f, ["body", 0, "body"], "Request JSON", {
    Endpoint: "/items",
    "HTTP method": "POST",
    "JSON body": "{label:'Book'}",
  });
  f = insert(f, ["body", 0, "body"], "Save state", { Expression: "data" });
  f = insert(f, ["body", 0, "body"], "Return", { Expression: "data.length" });
  let saved;
  const ctx = {
    fetch: async (path, init) => {
      assert.equal(path, "/items");
      assert.equal(init.body, '{"label":"Book"}');
      return { ok: true, json: async () => [1, 2] };
    },
    localStorage: { setItem: (_, value) => (saved = value) },
  };
  assert.equal(await runInNewContext(f[path] + "\nload()", ctx), 2);
  assert.equal(saved, "[1,2]");
  ctx.fetch = async () => ({ ok: false, status: 429 });
  await assert.rejects(runInNewContext(f[path] + "\nload()", ctx), /HTTP 429/);
  assert.throws(
    () =>
      makeStatement("Request JSON", {
        Endpoint: "https://user:pass@localhost/",
      }),
    /credentials/,
  );
  const module = { [path]: "export const price = 2;" };
  assert.equal(view(module).ast.sourceType, "module");
  assert.match(
    insert(module, [], "Variable")[path],
    /^export const price = 2;/,
  );
});

test("one expression field cannot create another binding or change the intended call target", () => {
  assert.throws(
    () => makeStatement("Variable", { "Initial value": "1, hidden = 2" }),
    /expression/,
  );
  assert.throws(
    () => makeStatement("Set value", { Destination: "a, b" }),
    /expression/,
  );
  assert.throws(
    () => makeStatement("Call", { "Function or method": "ok ? yes : no" }),
    /parentheses/,
  );
  assert.equal(
    makeStatement("Call", { "Function or method": "(ok ? yes : no)" }),
    "(ok ? yes : no)();",
  );
  assert.throws(
    () => makeStatement("Return", { Expression: "\n7" }),
    /line break/,
  );
  assert.throws(() =>
    makeStatement("Request JSON", { Endpoint: "https:\n//example.com" }),
  );
});
