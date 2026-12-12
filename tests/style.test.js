import { test } from "node:test";
import assert from "node:assert/strict";
import { createProject, History } from "../src/project.js";
import { analyze, CSS, HTML, JS } from "../src/source.js";
import { addObject } from "../src/objects.js";
import { component, instantiate } from "../src/program.js";
import {
  editStyle,
  setClasses,
  variantStyle,
  timeline,
  keyframe,
} from "../src/style-tools.js";

const id = "text-1";
function fixture() {
  const p = createProject("Scope", "Website", "");
  p.files = addObject(p.files, "Text").files;
  p.files[CSS] += "\n/* custom */ .custom > p {color: purple !important;}\n";
  p.files[JS] += "// preserve me\n";
  return p;
}
test("attached class, state, token and media edits preserve unrelated rules and refuse ambiguous targets", () => {
  const p = fixture(),
    path = "theme/x.css";
  p.files[path] = "\ufeff/* keep */\n.title { color: red; }\n";
  let f = setClasses(p.files, id, "title title second");
  assert.equal(analyze(f).objects.get(id).attrs.class, "title second");
  const edit = (opts) =>
    editStyle(f, id, {
      path,
      scope: ".title",
      prop: "color",
      value: "blue",
      ...opts,
    });
  f = edit({});
  assert.equal(f[path], p.files[path].replace("red", "blue"));
  f = edit({ scope: ":root", prop: "--ink", value: "red" });
  f = edit({ state: ":hover", maxWidth: 660, value: "var(--ink)" });
  assert.match(
    f[path],
    /@media \(max-width: 660px\)[^]*\.title:hover[^]*color: var\(--ink\)/,
  );
  assert.equal(f[CSS], p.files[CSS]);
  assert.equal(f[JS], p.files[JS]);
  assert.throws(() => edit({ scope: ".other" }), /class/);
  assert.throws(() => edit({ value: "red; display:none" }));
  assert.throws(() => edit({ state: ", body" }));
  f[path] += ".title { color: green }";
  assert.throws(() => edit({}), /Multiple/);
  f["other.html"] = f[HTML];
  assert.throws(() => edit({ scope: "#" + id }), /other.html/);
});
test("variants style only the chosen component and undo CSS and HTML together", () => {
  const p = fixture();
  const a = component(p.files, id),
    b = instantiate(a.files, "component-1");
  p.files = b.files;
  const h = new History(p);
  const f = variantStyle(p.files, b.id, "accent", { background: "var(--ink)" });
  h.editFiles(0, f, HTML);
  assert.equal(analyze(f).objects.get(a.id).attrs["data-variant"], undefined);
  assert.equal(analyze(f).objects.get(b.id).attrs["data-variant"], "accent");
  assert.match(
    f[CSS],
    /:host\(\[data-instance="component-1"\]\[data-variant="accent"\]\) #text-1/,
  );
  assert.throws(() => variantStyle(f, b.id, "test]{}", {}));
  h.undo();
  assert.equal(h.current, p);
  h.redo();
  assert.equal(h.current.files, f);
});
test("timeline reads CSS edits, preserves foreign animations and removes only the chosen key value", () => {
  const p = fixture();
  let f = p.files;
  const key = (at, value, prop = "opacity") =>
    keyframe(f, id, {
      at,
      prop,
      value,
      duration: 1200,
      easing: "linear",
      repeat: false,
    });
  f = key(0, "0");
  f = key(100, "1");
  f = key(100, "red", "color");
  f[CSS] = f[CSS].replace("opacity: 1", "opacity: 0.7");
  assert.equal(timeline(analyze(f), id).frames.get(100).first.value, "0.7");
  f = key(100, null);
  assert.equal(timeline(analyze(f), id).frames.get(100).first.value, "red");
  f = key(100, null, "color");
  f = key(0, null);
  assert.doesNotMatch(f[CSS], /animation-|@keyframes/);
  assert.match(f[CSS], /\/\* custom \*\/ .custom > p/);
  f[CSS] = p.files[CSS].replace("#text-1 {", "#text-1 { animation: mine 1s;");
  assert.throws(() => key(25, ".5"), /custom animation/);
});

test("read-only validation view never shares a writable tree with style transactions", () => {
  const p = fixture(),
    h = new History(p),
    ix = h.inspect();
  const before = ix.sheet.toString();
  const next = editStyle(p.files, id, {
    scope: "#" + id,
    prop: "color",
    value: "red",
  });
  assert.equal(h.inspect(), ix);
  assert.equal(ix.sheet.toString(), before);
  h.editFiles(h.revision, next, HTML);
  assert.equal(h.inspect().sheet.toString(), next[CSS]);
  h.undo();
  assert.equal(h.inspect().sheet.toString(), before);
  h.redo();
  assert.equal(h.inspect().sheet.toString(), next[CSS]);
  h.current.files[CSS] += "invalid {";
  assert.ok(h.inspect().issues.length);
  assert.throws(() => h.editFiles(h.revision, p.files, HTML), /CSS/);
});

test("unsupported source timing and empty breakpoint values never become silent rewrites", () => {
  const p = fixture();
  const settings = {
    at: 0,
    prop: "opacity",
    value: "0",
    duration: 500,
    easing: "linear",
    repeat: false,
  };
  const files = keyframe(p.files, id, settings);
  files[CSS] = files[CSS].replace(
    "animation-duration: 500ms",
    "animation-duration: 2s",
  );
  assert.throws(() => keyframe(files, id, { ...settings, at: 50 }), /timing/);
  assert.throws(
    () =>
      editStyle(files, id, {
        prop: "color",
        value: "red",
        scope: "#" + id,
        maxWidth: 0,
      }),
    /breakpoint/,
  );
  assert.match(files[CSS], /animation-duration: 2s/);
});

test("retiming a property preserves siblings, refuses collisions and is reversible", async () => {
  const { moveKey } = await import("../src/style-tools.js");
  const settings = {
    duration: 800,
    easing: "linear",
    repeat: true,
    at: 0,
    prop: "opacity",
    value: "0",
  };
  let files = keyframe(fixture().files, id, settings);
  files = keyframe(files, id, { ...settings, prop: "color", value: "blue" });
  files = keyframe(files, id, { ...settings, at: 90, value: "1" });
  assert.throws(() => moveKey(files, id, "opacity", 0, 90), /already/);
  files = moveKey(files, id, "opacity", 0, 40);
  const { frames } = timeline(analyze(files), id);
  assert.equal(frames.get(0).first.prop, "color");
  assert.equal(frames.get(40).first.prop, "opacity");
});
