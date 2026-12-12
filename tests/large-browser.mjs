import { archive, createProject } from "../src/project.js";
import { saved } from "./storage-browser.mjs";
import assert from "node:assert/strict";

// Track real interaction times separately from source indexing. Compare DOM
// identity to detect full-tree regressions without hardcoding machine speeds.
export async function checkLarge(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(base);
    const p = createProject("Large page", "Website", "");
    const ids = Array.from({ length: 1000 }, (_, i) => "row-" + i);
    p.files["index.html"] = p.files["index.html"].replace(
      "<body>",
      "<body>" + ids.map((id) => '<p id="' + id + '">Item</p>').join(""),
    );
    p.files["styles.css"] += ids
      .map((id) => "#" + id + " {height:18px;margin:0;color:teal}")
      .join("\n");
    await saved(page);
    await page.locator("#fileInput").setInputFiles({
      name: "large.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(await archive(p)),
    });
    const canvas = page.frameLocator("#canvas");
    await canvas.locator("#row-999").waitFor({ state: "attached" });
    await page
      .locator("#leftTabs")
      .getByRole("button", { name: "Layers" })
      .click();
    assert.equal(await page.locator(".layer").count(), ids.length);
    const timing = await page.evaluate(async () => {
      const doc = document.getElementById("canvas").contentDocument;
      const before = doc.getElementById("row-999"),
        tree = document.querySelector(".layer-tree");
      const settle = () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
      await settle();
      const start = performance.now();
      tree.querySelector(".layer-name").click();
      await settle();
      const selected = performance.now();
      const field = document.querySelector('input[aria-label="Text color"]');
      field.value = "tomato";
      field.dispatchEvent(new Event("change", { bubbles: true }));
      await settle();
      return {
        select: Math.round(selected - start),
        style: Math.round(performance.now() - selected),
        stable:
          tree === document.querySelector(".layer-tree") &&
          before === doc.getElementById("row-999"),
      };
    });
    assert.equal(timing.stable, true);
    assert.equal(
      await canvas.locator("#row-0").evaluate((n) => getComputedStyle(n).color),
      "rgb(255, 99, 71)",
    );
    console.log(
      "Chromium · 1,000 objects with Layers open · select " +
        timing.select +
        " ms · edit to second frame " +
        timing.style +
        " ms",
    );
    const original = await canvas.locator("#row-999").elementHandle();
    const text = page.getByLabel("Text", { exact: true });
    await text.fill("New value");
    await text.press("Tab");
    assert.equal(await canvas.locator("#row-0").textContent(), "New value");
    assert.equal(await original.evaluate((n) => n.isConnected), true);
    await saved(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
