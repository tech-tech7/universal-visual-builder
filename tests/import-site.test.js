import test from "node:test";
import assert from "node:assert/strict";
import {
  openHTML,
  scriptsOf,
  scriptMode,
  inlineEdit,
  linkResource,
} from "../src/import-site.js";
import { analyze, HTML, CSS, JS } from "../src/source.js";
import { archive, openArchive, History } from "../src/project.js";
import { packFiles } from "../src/zip.js";
const html =
  '\ufeff<!doctype html>\r\n<html><head><title>Mine</title><style> /* retained */ .x{color: teal} </style></head><body><div id="page">Hello</div><script type="application/json">{"id":1}</script><script>/* hi */ const x = 2;</script></body></html>';
test("plain HTML and arbitrary web archives retain authored bytes until an explicit edit", async () => {
  const p = openHTML("Imported", new TextEncoder().encode(html));
  const h = new History(p);
  assert.equal(p.files[HTML], html);
  const ix = analyze(p.files),
    scripts = scriptsOf(ix);
  assert.equal(scripts.length, 1);
  assert.throws(
    () => inlineEdit(p.files, ix, scripts[0], 'const end="</script>";'),
    /boundaries/,
  );
  const next = inlineEdit(p.files, ix, scripts[0], "/* hi */ const x = 3;");
  assert.equal(next[HTML], html.replace("x = 2", "x = 3"));
  h.editFiles(0, next, HTML);
  h.undo();
  assert.equal(h.current.files[HTML], html);
  const linked = linkResource(p.files, ix, CSS);
  assert.equal(
    linked[HTML],
    html.replace(
      "</head>",
      '<link rel="stylesheet" href="styles.css">\r\n</head>',
    ),
  );
  assert.throws(() => linkResource(linked, analyze(linked), CSS), /already/);
  const files = {
    [HTML]: html,
    "lib/module.mjs": "export const n=1;",
    "theme/site.css": ".x{color:blue}",
  };
  const imported = await openArchive(await packFiles({ ...p, files }));
  const round = (await openArchive(await archive(imported))).files;
  for (const [k, v] of Object.entries(files)) assert.equal(round[k], v);
  assert.equal(round[JS], "");
  assert.equal(round[CSS], "");
});

test("blocks use each linked or embedded script's declared grammar", () => {
  const ix = analyze({
    [HTML]:
      '<html><body><script type="module" src="app.js"></script><script src="classic.mjs"></script><script type="module">await run();</script><script type="application/javascript">let x;</script></body></html>',
    [CSS]: "",
    [JS]: "",
  });
  const scripts = scriptsOf(ix);
  assert.equal(scriptMode(scripts, JS), "module");
  assert.equal(scriptMode(scripts, "classic.mjs"), "script");
  assert.equal(scriptMode(scripts, scripts[2].key), "module");
  assert.equal(scriptMode(scripts, scripts[3].key), "script");
  assert.equal(scriptMode(scripts, "other.js"), undefined);
  assert.throws(
    () => scriptMode([...scripts, { source: JS, type: "" }], JS),
    /both/,
  );
});
