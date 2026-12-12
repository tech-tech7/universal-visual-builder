import { test } from "node:test";
import assert from "node:assert/strict";
import {
  numericParts,
  compoundValue,
  selectorWeight,
  rankCandidates,
} from "../src/css-analysis.js";
test("compound numbers can be edited inside functions without changing colors, comments, strings or URLs", () => {
  const css =
    'clamp(1rem, calc(5vw + var(--space, 4px)), 120px) /* keep */ 0 2px #123, url("5.jpg")';
  const parts = numericParts(css);
  assert.deepEqual(
    parts.map((p) => p.number),
    ["1", "5", "4", "120", "0", "2"],
  );
  assert.equal(parts[2].context, "clamp › calc › var");
  parts[2].number = "3.25";
  parts[2].unit = "em";
  assert.equal(compoundValue(css, parts), css.replace("4px", "3.25em"));
});
test("specificity compares the matching branch only and counts nested pseudo functions", () => {
  assert.deepEqual(
    selectorWeight("main.card:hover #title > a, button.x"),
    [1, 2, 2],
  );
  assert.deepEqual(
    selectorWeight(
      "main.card:hover #title > a, button.x",
      (s) => s === "button.x",
    ),
    [0, 1, 1],
  );
  assert.deepEqual(
    selectorWeight(":where(#hero) h2:is(.x, #title):focus"),
    [1, 1, 1],
  );
  assert.deepEqual(selectorWeight("button:not(.x):has(> p.active)"), [0, 2, 2]);
  assert.deepEqual(selectorWeight("p[data-v]::before"), [0, 1, 2]);
  const entries = [
    { inline: true, important: false, weight: [0, 0, 0] },
    { inline: false, important: true, weight: [0, 1, 0] },
  ];
  assert.equal(rankCandidates(entries), entries[1]);
  entries[1].inactive = true;
  assert.equal(rankCandidates(entries), entries[0]);
  entries[0].uncertain = true;
  assert.equal(rankCandidates(entries), null);
});
