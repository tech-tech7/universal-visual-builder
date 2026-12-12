import assert from "node:assert/strict";
import { test } from "node:test";
import { auditPage } from "../src/audit.js";
import { indexDocument } from "../src/documents.js";
test("accessibility findings point to exact authored tags and respect template label boundaries", () => {
  const html =
    '<!doctype html><html lang="en"><title>Site</title><body><h1>Welcome</h1><h3>Skipped</h3><label for="name">Name</label><input id="name"><img alt=""><img id="picture"><label>Surname<input></label><span id="caption">Send</span><button aria-labelledby="caption"></button><a href="/"></a><template id="card"><button aria-labelledby="caption"></button></template></body></html>';
  const issues = auditPage(indexDocument("index.html", html));
  assert.deepEqual(
    issues.map(({ start, end }) => html.slice(start, end)),
    [
      "<h3>",
      '<img id="picture">',
      '<a href="/">',
      '<button aria-labelledby="caption">',
      '<button aria-labelledby="caption">',
    ],
  );
});
test("a missing language, title and unlabeled inputs are reported", () => {
  const html =
    '<html><body><textarea placeholder="Hi"></textarea><input type="hidden"><input type="text"></body></html>';
  const findings = auditPage(indexDocument("index.html", html));
  assert.equal(findings.length, 4);
});
