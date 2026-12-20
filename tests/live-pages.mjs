// Only run after a push to the production branch. The built Pages site can
// lag behind CI while GitHub publishes the docs directory.
import { readFile, readdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

const site = "https://tech-tech7.github.io/universal-visual-builder/";
const revision = process.env.GITHUB_SHA;
const paths = [
  "index.html",
  ...(await readdir("docs/assets")).map((path) => "assets/" + path),
];
for (let attempt = 1; ; attempt++) {
  try {
    for (const path of paths) {
      const url = new URL(path === "index.html" ? "" : path, site);
      url.searchParams.set("revision", revision + "-" + attempt);
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      assert.equal(response.status, 200, path + " HTTP " + response.status);
      const deployed = Buffer.from(await response.arrayBuffer());
      const expected = await readFile("docs/" + path);
      assert.ok(
        expected.equals(deployed),
        path + " differs from docs at " + revision,
      );
    }
    console.log(site, revision, "matched", paths.length, "published files");
    break;
  } catch (error) {
    if (attempt === 20) throw error;
    console.log("Waiting for Pages", error.message);
    await sleep(15000);
  }
}
