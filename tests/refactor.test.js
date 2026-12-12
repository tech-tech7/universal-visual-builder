import test from "node:test";
import assert from "node:assert/strict";
import { createProject, History } from "../src/project.js";
import { planRename } from "../src/refactor.js";
import { analyze } from "../src/source.js";
import { addFlow } from "../src/program.js";

function fixture() {
  const p = createProject("Rename", "Website", "");
  p.files["index.html"] = p.files["index.html"].replace(
    "<body>",
    '<body><!-- save --><label for="count">Counter</label><button id="count" data-forma-key="a">count</button><a href="#count">Go</a>',
  );
  p.files["help.html"] = p.files["index.html"].replace(
    /<body>[\s\S]*?<\/body>/,
    '<body><a href="./index.html#count">Home</a><a href="#count">Local</a></body>',
  );
  p.files["styles.css"] =
    "/* #count */ #count:hover, main > #count { color: #abc }";
  p.files["app.js"] +=
    "\nfunction bind() { return document.getElementById('count'); }\nconst label = 'count';";
  p.files = addFlow(p.files, {
    source: "count",
    target: "count",
    event: "click",
    action: "text",
    value: "count",
  });
  return p;
}
test("reviewed rename updates supported source ranges atomically and preserves unrelated bytes", () => {
  const p = fixture(),
    h = new History(p);
  const plan = planRename(p.files, "index.html", "count", "total");
  assert.deepEqual(
    new Set(plan.changes.map((c) => c.file)),
    new Set(["index.html", "help.html", "styles.css", "app.js"]),
  );
  assert.equal(analyze(plan.files).objects.get("total").key, "a");
  assert.match(plan.files["index.html"], /for="total"/);
  assert.match(plan.files["index.html"], /href="#total"/);
  assert.match(plan.files["index.html"], />count<\/button>/);
  assert.match(plan.files["help.html"], /index.html#total/);
  assert.match(plan.files["help.html"], /href="#count"/);
  assert.equal(
    plan.files["styles.css"],
    "/* #count */ #total:hover, main > #total { color: #abc }",
  );
  assert.match(plan.files["app.js"], /getElementById\('total'\)/);
  assert.match(plan.files["app.js"], /"target":"total"/);
  assert.match(plan.files["app.js"], /"value":"count"/);
  assert.match(plan.files["app.js"], /const label = 'count'/);
  h.editFiles(h.revision, plan.files, "index.html");
  h.undo();
  assert.deepEqual(h.current, p);
  h.redo();
  assert.equal(h.current.files, plan.files);
});
test("rename refuses shared selectors, occupied destinations and shadowed DOM lookups", () => {
  const { files } = fixture();
  const shared = {
    ...files,
    "help.html": files["help.html"].replace(
      "<body>",
      '<body><p id="count">Help</p>',
    ),
  };
  assert.throws(
    () => planRename(shared, "index.html", "count", "newid"),
    /help.html/,
  );
  assert.throws(
    () => planRename(files, "index.html", "count", "abc xyz"),
    /simple/i,
  );
  assert.throws(
    () =>
      planRename(
        { ...files, "styles.css": "#total {color:blue}" },
        "index.html",
        "count",
        "total",
      ),
    /total/,
  );
  assert.throws(
    () =>
      planRename(
        {
          ...files,
          "app.js":
            files["app.js"] +
            "function f(document){ return document.getElementById('count') }",
        },
        "index.html",
        "count",
        "total",
      ),
    /document/i,
  );
});
test("a template rename keeps instances attached and an HTML-only rename stays document-local", () => {
  const p = createProject("Components", "Website", "");
  const page = "other.html";
  p.files[page] = p.files["index.html"].replace(
    "<body>",
    '<body><template id="card"><p id="name">Label</p></template><div id="first" data-instance="card"></div>',
  );
  p.files["index.html"] = p.files[page];
  const plan = planRename(p.files, page, "card", "tile");
  assert.equal(plan.files["index.html"], p.files["index.html"]);
  assert.equal(
    analyze(plan.files, page).objects.get("first").attrs["data-instance"],
    "tile",
  );
  assert.throws(() => planRename(p.files, page, "name", "inner"), /template/i);
});
test("deletion considers nested event sources, targets and component consumers", async () => {
  const { deleteObject } = await import("../src/program.js");
  const p = fixture();
  p.files["index.html"] = p.files["index.html"]
    .replace("<body>", '<body><section id="group">')
    .replace("</body>", "</section></body>");
  assert.throws(() => deleteObject(p.files, "group"), /Disconnect/);
  const files = {
    ...p.files,
    "app.js": "const workflows = [];",
    "index.html":
      '<body><template id="card"><p>Hi</p></template><div data-instance="card" id="ins"></div></body>',
  };
  assert.throws(() => deleteObject(files, "card"), /instance/);
  const removed = deleteObject(files, "ins");
  assert.ok(!analyze(removed).objects.has("ins"));
  assert.ok(analyze(removed).templates.has("card"));
});
test("renames preserve the selected key and invert cleanly beyond the document cache size", () => {
  const p = fixture();
  for (let i = 0; i < 20; i++)
    p.files["extra-" + i + ".html"] = "<body></body>";
  let files = p.files;
  for (let i = 0; i < 12; i++) {
    const id = "total-" + i;
    const renamed = planRename(files, "index.html", "count", id);
    assert.equal(analyze(renamed.files).objects.get(id).key, "a");
    files = planRename(renamed.files, "index.html", id, "count").files;
    assert.deepEqual(files, p.files);
  }
});

test("linked styles and variant selectors participate in reviewed rename without touching unrelated files", () => {
  const { files } = fixture();
  files["styles.css"] = '@import "./theme/sub.css";\n' + files["styles.css"];
  files["theme/sub.css"] =
    '@import "../styles.css"; /* #count */ #count:hover { color: #abc; }';
  files["theme/unlinked.css"] = files["theme/sub.css"];
  const next = planRename(files, "index.html", "count", "tally").files;
  assert.equal(
    next["theme/sub.css"],
    files["theme/sub.css"].replace("#count:hover", "#tally:hover"),
  );
  assert.equal(next["theme/unlinked.css"], files["theme/unlinked.css"]);
  const p = createProject("Variants", "Website", "");
  p.files["index.html"] = p.files["index.html"].replace(
    "<body>",
    '<body><template id="card"><p id="title">Hi</p></template><div id="first" data-instance="card"></div>',
  );
  p.files["styles.css"] +=
    ':host([data-instance="card"][data-variant="card"]) #title{background:blue}';
  const result = planRename(p.files, "index.html", "card", "tile").files;
  assert.match(
    result["styles.css"],
    /data-instance="tile"\]\[data-variant="card"/,
  );
  assert.equal(
    analyze(result).objects.get("first").attrs["data-instance"],
    "tile",
  );
});
