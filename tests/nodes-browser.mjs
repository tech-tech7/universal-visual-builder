import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { exportedFiles } from "./storage-browser.mjs";
export async function checkNodes(browser, base, root) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const canvas = page.frameLocator("#canvas"),
    preview = page.frameLocator('iframe[title="Running application"]');
  try {
    await page.goto(base);
    for (const [kind, x] of [
      ["Text", 60],
      ["Button", 320],
      ["Rectangle", 540],
    ]) {
      await click(kind, page.locator(".palette"));
      await canvas.locator("body").click({ position: { x, y: 60 } });
    }
    await click("Add interaction");
    await page.locator(".wire-objects summary").click();
    const nodes = page.locator(".object-nodes");
    await click("button-1", nodes);
    await click("Connect event");
    assert.equal(await field("When object").inputValue(), "button-1");
    await nodes
      .getByRole("button", { name: "text-1" })
      .dragTo(
        page
          .locator(".composer .group")
          .filter({ has: field("Target object") }),
      );
    assert.equal(await field("Target object").inputValue(), "text-1");
    await field("Action").selectOption("counter");
    await field("Initial number").fill("32");
    await field("Operation").selectOption("divide");
    await field("Change by").fill("2");
    await field("Repeat").fill("101");
    await click("Add workflow");
    assert.match(await page.getByRole("alert").innerText(), /Repeat/);
    await field("Repeat").fill("3");
    await click("Test workflow");
    await preview.locator("#button-1").click();
    assert.equal(await preview.locator("#text-1").textContent(), "4");
    await page.locator(".trace summary").click();
    await page.locator("#workflowTrace p").nth(2).waitFor();
    assert.match(
      await page.locator("#workflowTrace").innerText(),
      /3\/3.*counter 8 → 4/,
    );
    await click("Close dialog");
    await click("Add workflow");
    const first = await exportedFiles(page);
    await click("Source", page.locator(".workflow-item"));
    await field("Source editor").press("Control+a");
    await page.keyboard.insertText(
      first["app.js"].replace('"repeat":3', '"repeat":2') +
        "\n// Custom loop note\n",
    );
    await click("Logic", page.locator("#modes"));
    await click("Edit", page.locator(".workflow-item"));
    assert.equal(await field("Repeat").inputValue(), "2");
    await field("Repeat").fill("4");
    await click("Save workflow");
    const files = await exportedFiles(page);
    assert.match(files["app.js"], /Custom loop note/);
    await mkdir(join(root, "loops"));
    for (const [path, data] of Object.entries(files))
      await writeFile(join(root, "loops", path), data);
    await page.goto(base + "/export/loops/");
    await page.locator("#button-1").click();
    assert.equal(await page.locator("#text-1").textContent(), "2");
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(errors);
    throw e;
  } finally {
    await page.close();
  }
}
