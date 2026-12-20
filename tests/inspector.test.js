import test from "node:test";
import assert from "node:assert/strict";
import {
  createProject,
  History,
  archive,
  openArchive,
} from "../src/project.js";
import { analyze, HTML, CSS, JS } from "../src/source.js";
import {
  propertyList,
  changeDeclaration,
  changeAttribute,
  attributesOf,
} from "../src/properties.js";
import { colorParts, formatColor, toHsl, toRgb } from "../src/colors.js";
import { relocate } from "../src/ordering.js";
import { planDeletion } from "../src/deletion.js";
import { planRename } from "../src/refactor.js";
import { addFlow, readFlows } from "../src/program.js";

function site(body, css = "", js = "") {
  const p = createProject("Inspector", "Website", "");
  p.files[HTML] = p.files[HTML].replace("<body>", "<body>" + body);
  p.files[CSS] = css;
  p.files[JS] += js;
  return p;
}
function props(files) {
  const ix = analyze(files);
  return propertyList(files, ix, ix.layers.get("x"), () => true);
}
test("PostCSS edits target one occurrence including duplicate fallback, BOM, nested media, important and raw-text CSS", async () => {
  const p = site(
    '<p id="x" style="font-family:&quot;A&quot;;color:blue">X</p><style>#x{margin:1px}</style>',
    '@import "theme.css" screen;',
  );
  p.files["theme.css"] =
    '\uFEFF/* keep */\r\n@media(max-width:500px){.a,#x{ color:red; color : rgb(1 2 3) /* retain */ !important; --value:"*/";padding:0 }}';
  const original = props(p.files);
  assert.equal(original.length, 7);
  const r = original.find((r) => r.important);
  assert.match(r.context, /screen.*@media/);
  assert.equal(r.selector, ".a,#x");
  for (const [i, entry] of original.entries()) {
    const off = changeDeclaration(p.files, entry, "toggle");
    const disabled = props(off)[i];
    assert.ok(disabled.disabled);
    assert.equal(disabled.value, entry.value);
    const restored = changeDeclaration(off, disabled, "toggle");
    assert.deepEqual(restored, p.files);
  }
  const off = changeDeclaration(p.files, r, "toggle"),
    h = new History(p);
  h.editFiles(0, off, HTML);
  const saved = await openArchive(await archive(h.current));
  assert.equal(props(saved.files).filter((r) => r.disabled).length, 1);
  h.undo();
  assert.deepEqual(h.current, p);
  h.redo();
  assert.deepEqual(h.current.files, off);
  const updated = changeDeclaration(p.files, r, "set", "blue");
  assert.ok(
    updated["theme.css"].includes(
      "color:red; color : blue /* retain */ !important;",
    ),
  );
  const deleted = changeDeclaration(p.files, r, "delete");
  assert.deepEqual(
    deleted["theme.css"],
    p.files["theme.css"].replace(r.raw, ""),
  );
  assert.throws(() =>
    changeDeclaration(p.files, original.at(-1), "set", "2px; color:red"),
  );
  assert.throws(() =>
    changeDeclaration(
      p.files,
      original.find((r) => r.prop === "margin"),
      "set",
      '"</style>"',
    ),
  );
});
test("body attributes retain author spelling and quotes through disable, restore, edit and delete", () => {
  const p = site("<div>Hello</div>");
  const source = (p.files[HTML] = p.files[HTML].replace(
    "<body>",
    "<body CLASS = 'a &amp; b' hidden>",
  ));
  const body = (f) => {
    const ix = analyze(f);
    return ix.layers.get(ix.layerRefs.get(ix.body));
  };
  const off = changeAttribute(p.files, body(p.files), "class", "toggle");
  assert.ok(!body(off).attrs.class);
  assert.equal(attributesOf(off, body(off))[0].value, "a & b");
  assert.equal(
    changeAttribute(off, body(off), "class", "toggle")[HTML],
    source,
  );
  const title = changeAttribute(off, body(off), "title", "set", "x < y");
  assert.equal(body(title).attrs.title, "x < y");
  assert.equal(
    body(changeAttribute(title, body(title), "hidden", "delete")).attrs.hidden,
    undefined,
  );
  assert.throws(() => changeAttribute(title, body(title), "id", "set", "test"));
});
test("color tokens ignore var, advanced color spaces, quoted text and currentColor", () => {
  const text =
    'linear-gradient(#abc, var(--a, red), hsl(10 10% 15% / .1), currentColor, color-mix(in srgb, green, red)), url("#000")';
  assert.deepEqual(
    colorParts(text, () => true).map((p) => p.text),
    ["#abc", "hsl(10 10% 15% / .1)"],
  );
  assert.deepEqual(
    colorParts(
      "0 1px 3px #123a, inset 0 0 0 rgb(0 0 0 / 20%)",
      (s) => s.startsWith("#") || s.startsWith("rgb"),
    ).map((p) => p.text),
    ["#123a", "rgb(0 0 0 / 20%)"],
  );
  const c = toHsl([255, 0, 0, 0.5]);
  assert.deepEqual(toRgb(c), [255, 0, 0, 0.5]);
  assert.equal(formatColor(c, "HEX"), "#ff000080");
  assert.equal(formatColor(c, "HSL"), "hsl(0 100% 50% / 0.5)");
  assert.equal(formatColor(c, "RGB"), "rgb(255 0 0 / 0.5)");
});
test("anonymous reordering and reparenting preserve source, transform and selection without creating IDs", () => {
  const p = site(
    '<main><p>A</p><!-- middle --><p style="transform:scale(.9)">B</p></main><section></section>',
    "p { order:1 }",
  );
  const ix = analyze(p.files),
    [a, b] = [...ix.layers.values()].filter((o) => o.tag === "p");
  const before = relocate(p.files, b.ref, a.ref, "before");
  assert.equal(before.files[CSS], p.files[CSS]);
  assert.equal(
    analyze(before.files).layers.get(before.id).node.childNodes[0].value,
    "B",
  );
  const section = [...ix.layers.values()].find((o) => o.tag === "section");
  const moved = relocate(before.files, before.id, section.ref, "inside");
  assert.match(
    moved.files[HTML],
    /<section><p style="transform:scale\(\.9\)">B<\/p><\/section>/,
  );
  assert.equal(analyze(moved.files).ids.size, 0);
  assert.throws(() => relocate(p.files, a.parent, b.ref, "inside"));
});
test("safe cleanup affects only owned references and preserves other endpoints, handlers, classes and comments", () => {
  const p = site(
    '<section id="group"><button id="x" class="card">X</button></section><label for="x">Name</label><p id="keep" aria-controls="keep x"></p><a href="#x">jump</a><style>#group{padding:0}</style><script>document.querySelector("#x").addEventListener("click", fn);</script>',
    "/* keep */.card {color:red} #x, #keep{color:red} @media screen { #x{padding:0} } .future{display:grid}",
    'function fn(){} function bind(){const x=document.getElementById("x"); x.addEventListener("click",fn);}\nconst ref=document.getElementById("x"); consume(ref); document.querySelector(dynamic);',
  );
  for (const source of ["group", "x", "keep"])
    p.files = addFlow(p.files, {
      source,
      target: "keep",
      event: "click",
      action: "text",
      value: "ok",
    });
  const plan = planDeletion(p.files, HTML, "group");
  const only = plan.apply(false);
  assert.equal(only[CSS], p.files[CSS]);
  assert.equal(only[JS], p.files[JS]);
  const clean = plan.apply(true);
  assert.match(clean[CSS], /\.card .*#x, #keep.*\.future/);
  assert.doesNotMatch(clean[CSS], /#x\{padding/);
  assert.doesNotMatch(clean[HTML], /for="x"|href="#x"|addEventListener|#group/);
  assert.match(clean[HTML], /aria-controls="keep /);
  assert.doesNotMatch(clean[JS], /addEventListener/);
  assert.match(clean[JS], /function fn\(\).*const ref=.*consume\(ref\)/s);
  assert.equal(readFlows(analyze(clean)).entries.length, 1);
  assert.ok(plan.records.some((r) => r.label.includes("Dynamic")));
  const h = new History(p);
  h.editFiles(0, clean, HTML);
  h.undo();
  assert.deepEqual(h.current, p);
  h.redo();
  assert.deepEqual(h.current.files, clean);
});
test("deletion protects shared IDs, template consumers, shadowed document and runtime-created IDs", () => {
  const p = site(
    '<p id="x"></p><template id="card"><div></div></template><div data-instance="card"></div>',
    "#x{color:red}",
    'document.getElementById("x").addEventListener("click",handler);',
  );
  assert.throws(() => planDeletion(p.files, HTML, "card").apply(true));
  for (const extra of [
    { "two.html": '<body><p id="x"></p></body>' },
    { [JS]: p.files[JS] + "make().id=nextId;" },
  ]) {
    const files = { ...p.files, ...extra },
      next = planDeletion(files, HTML, "x").apply(true);
    assert.equal(files[CSS], next[CSS]);
    assert.equal(files[JS], next[JS]);
  }
  const f = { ...p.files, [JS]: "function f(document){" + p.files[JS] + "}" };
  assert.equal(planDeletion(f, HTML, "x").apply(true)[JS], f[JS]);
});
test("rename patches inline and linked selectors and scripts, leaves unrelated strings and reports computed lookups", () => {
  const p = site(
    '<label for="x">X</label><input id="x"><style>#x:hover{color:#abc}</style><script>document.querySelector("main > #x");document.getElementById(key)</script><script type="module" src="other.js"></script>',
  );
  p.files["other.js"] = 'import "./init.js"; const unrelated="x";';
  p.files["init.js"] = 'document.getElementById("x");';
  const plan = planRename(p.files, HTML, "x", "fresh");
  assert.match(plan.files[HTML], /for="fresh".*#fresh:hover.*main > #fresh/);
  assert.match(plan.files["init.js"], /"fresh"/);
  assert.equal(plan.files["other.js"], p.files["other.js"]);
  assert.ok(plan.warnings.some((w) => w.includes("Dynamic")));
});
test("SVG fragments and explicit ID selectors update without rewriting quoted CSS strings or hex colors", () => {
  const p = site(
    '<svg><defs><linearGradient id="abc"></linearGradient></defs><rect fill="url(#abc)"/></svg>',
    '[id="abc"]{fill:url("#abc");color:#abc;content:"url(#abc)"}',
  );
  const result = planRename(p.files, HTML, "abc", "ocean").files;
  assert.match(result[HTML], /fill="url\(#ocean\)"/);
  assert.equal(
    result[CSS],
    '[id="ocean"]{fill:url("#ocean");color:#abc;content:"url(#abc)"}',
  );
});
