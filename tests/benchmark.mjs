// A repeatable source/transaction benchmark. Durations are informational,
// never pass/fail thresholds. Run with node tests/benchmark.mjs.
import { createProject, History } from "../src/project.js";
import { HTML, CSS, setStyles } from "../src/source.js";
import assert from "node:assert/strict";

for (const size of [100, 1000, 2500]) {
  const project = createProject("Benchmark", "Website", "");
  const ids = Array.from({ length: size }, (_, i) => "item-" + i);
  project.files[HTML] = project.files[HTML].replace(
    "<body>",
    "<body>" + ids.map((id) => '<div id="' + id + '">Item</div>').join("\n"),
  );
  project.files[CSS] += ids
    .map((id) => "#" + id + " { width: 120px; height: 24px; color: teal; }")
    .join("\n");
  const history = new History(project);
  const started = performance.now();
  const inspect = () => history.inspect();
  assert.equal(inspect().objects.size, size);
  const cold = performance.now() - started;
  const samples = [];
  for (let i = 0; i < 9; i++) {
    const next = 200 + i + "px";
    const start = performance.now();
    const files = setStyles(history.current.files, ids[i], { width: next });
    history.editFiles(history.revision, files, HTML);
    const ix = inspect();
    samples.push(performance.now() - start);
    assert.equal(ix.styles.get(ids[i])[0].first.value, next);
  }
  const median = samples.sort((a, b) => a - b)[4];
  console.log(
    size +
      " objects · cold index " +
      cold.toFixed(1) +
      " ms · median CSS transaction and reindex " +
      median.toFixed(1) +
      " ms · heap used " +
      (process.memoryUsage().heapUsed / 1048576).toFixed(1) +
      " MiB",
  );
}
