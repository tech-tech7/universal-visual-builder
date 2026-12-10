import test from "node:test";
import assert from "node:assert/strict";
import { createProject, History } from "../src/project.js";
import { planFileOperation } from "../src/file-operations.js";
import { planRename } from "../src/refactor.js";
import { designSources } from "../src/drafts.js";

function fixture() {
  const p = createProject("Files", "Website", "");
  Object.assign(p.files, {
    "pages/café.html":
      "<body><!-- keep --><script type=module>import '../js/mod.js'</script><img SRC = '../media/p.png?v=2#part'><a href='café.html#pic' id='pic'>Link</a><div data-src='../media/p.png' src='../media/p.png'></div></body>",
    "media/p.png": new Uint8Array([0, 80, 128, 255]),
    "css/main.css":
      "\uFEFF/* keep */ @import './palette.css';\n.pic{background: red /* keep value */ url('../media/p.png?v=1')}",
    "css/palette.css": ".pic{color:teal}",
    "js/mod.js":
      'export {thing} from "./lib.mjs"; // keep ./lib.mjs\nconst note="./lib.mjs";',
    "js/lib.mjs": "export const thing=1;",
  });
  return p;
}
test("a reviewed move retargets confirmed URL attributes and CSS tokens together, retaining custom code, comments and binary content", () => {
  const p = fixture(),
    h = new History(p);
  const plan = planFileOperation(p, "move", "media/p.png", "brand/logo.png");
  assert.equal(plan.changes.length, 2);
  assert.equal(
    plan.project.files["pages/café.html"],
    p.files["pages/café.html"].replace(
      "SRC = '../media/p.png",
      "SRC = '../brand/logo.png",
    ),
  );
  const css = plan.project.files["css/main.css"];
  assert.ok(css.startsWith("\uFEFF/* keep */"));
  assert.match(
    css,
    /red \/\* keep value \*\/ url\("\.\.\/brand\/logo.png\?v=1"\)/,
  );
  assert.equal(plan.project.files["js/mod.js"], p.files["js/mod.js"]);
  assert.deepEqual(
    plan.project.files["brand/logo.png"],
    p.files["media/p.png"],
  );
  h.commit(plan.project);
  h.undo();
  assert.equal(h.current, p);
  h.redo();
  assert.equal(h.current, plan.project);
});
test("moving modules updates incoming imports and rebases outgoing specifiers, including modules whose names begin with a dot", () => {
  const p = fixture();
  const first = planFileOperation(
    p,
    "move",
    "js/mod.js",
    "shared/code/mod.js",
  ).project;
  assert.match(
    first.files["shared/code/mod.js"],
    /from "\.\.\/\.\.\/js\/lib.mjs"/,
  );
  assert.match(
    first.files["pages/café.html"],
    /import "\.\.\/shared\/code\/mod.js"/,
  );
  const next = planFileOperation(
    p,
    "move",
    "js/lib.mjs",
    "js/.private.mjs",
  ).project;
  assert.equal(
    next.files["js/mod.js"],
    p.files["js/mod.js"].replace('from "./lib.mjs"', 'from "./.private.mjs"'),
  );
});
test("duplicate rebases local links and self-references, and keeps the original intact", () => {
  const p = fixture(),
    copy = planFileOperation(
      p,
      "duplicate",
      "pages/café.html",
      "copy.html",
    ).project;
  assert.equal(copy.files["pages/café.html"], p.files["pages/café.html"]);
  assert.match(copy.files["copy.html"], /href='copy.html#pic'/);
  assert.match(copy.files["copy.html"], /import "\.\/js\/mod.js"/);
  assert.match(copy.files["copy.html"], /SRC = 'media\/p.png\?v=2#part'/);
  const other = planRename(p.files, "pages/café.html", "pic", "image");
  assert.match(other.files["pages/café.html"], /href='café.html#image'/);
});
test("deletion and moves reject consumers, destination conflicts, protected entries and recovery checkpoints without mutation", () => {
  const p = fixture();
  assert.throws(
    () => planFileOperation(p, "delete", "media/p.png"),
    /still refers/,
  );
  assert.throws(
    () => planFileOperation(p, "move", "css/palette.css", "styles.css"),
    /exists/,
  );
  assert.throws(
    () => planFileOperation(p, "delete", "runtime.js"),
    /entry point/,
  );
  const history = new History(p);
  history.editSource(0, "css/main.css", "a{");
  assert.equal(
    designSources(history.current, "index.html")["css/main.css"],
    p.files["css/main.css"],
  );
  assert.throws(
    () => planFileOperation(history.current, "move", "media/p.png", "logo.png"),
    /draft/,
  );
  assert.equal(history.current.files["media/p.png"], p.files["media/p.png"]);
  const next = planFileOperation(p, "delete", "pages/café.html").project;
  assert.ok(!Object.hasOwn(next.files, "pages/café.html"));
  assert.deepEqual(next.files["media/p.png"], p.files["media/p.png"]);
});

test("malformed HTML with ambiguous attribute locations blocks a file move and preserves the draft", () => {
  const p = fixture();
  p.files["pages/café.html"] =
    "<body><img src='one.png' src='../media/p.png'></body>";
  assert.throws(
    () => planFileOperation(p, "move", "media/p.png", "logo.png"),
    /duplicate-attribute/,
  );
  assert.ok(Object.hasOwn(p.files, "media/p.png"));
  assert.ok(!Object.hasOwn(p.files, "logo.png"));
});
