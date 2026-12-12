import test from "node:test";
import assert from "node:assert/strict";
import { createProject, History } from "../src/project.js";
import { contract, setSlot, exposeText } from "../src/slots.js";
import { analyze } from "../src/source.js";
import { duplicate } from "../src/objects.js";

test("native text slots keep defaults, independent overrides, copies, escaping and comments", () => {
  const p = createProject("Cards", "Website", "");
  p.files["index.html"] = p.files["index.html"].replace(
    "<body>",
    '<body><template id="card"><article id="body"><h2 id="name">Team &amp; co</h2><!-- Keep --><p id="note">Latest</p></article></template><div id="a" data-instance="card"></div><div id="b" data-instance="card"></div>',
  );
  const h = new History(p);
  let f = exposeText(p.files, "a", "name", "title");
  f = exposeText(f, "a", "note", "subtitle");
  assert.match(f["index.html"], /Team &amp; co<\/slot><\/h2><!-- Keep -->/);
  f = setSlot(f, "b", "title", "override", "<No HTML>");
  assert.match(f["index.html"], /&lt;No HTML&gt;/);
  f = setSlot(f, "a", "title", "default", "New title");
  const get = (id) => {
    const ix = analyze(f);
    return contract(ix, ix.objects.get(id)).fields.get("title");
  };
  assert.equal(get("a").initial, "New title");
  assert.equal(get("b").override, "<No HTML>");
  const copy = duplicate(f, "b");
  f = copy.files;
  assert.equal(get(copy.id).override, "<No HTML>");
  f = setSlot(f, "b", "title", "reset");
  assert.equal(get("b").override, undefined);
  assert.equal(get(copy.id).override, "<No HTML>");
  h.editFiles(0, f, "index.html");
  h.undo();
  assert.equal(h.current, p);
  f["index.html"] = f["index.html"].replace(
    '<span slot="title">',
    '<span title="authored" slot="title">',
  );
  assert.throws(() => setSlot(f, copy.id, "title", "reset"), /custom/);
});
