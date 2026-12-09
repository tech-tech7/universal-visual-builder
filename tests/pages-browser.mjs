import { exportedFiles, saved } from "./storage-browser.mjs";
import assert from "node:assert/strict";

import { readFile } from "node:fs/promises";

export async function checkPageEditing(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const stored = () => exportedFiles(page);
  const canvas = page.frameLocator("#canvas");
  const source = page.getByLabel("Source editor");
  async function replaceSource(text) {
    await source.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText(text);
  }
  async function draw(x) {
    await page
      .locator(".palette")
      .getByRole("button", { name: "Button", exact: true })
      .click();
    await canvas.locator("body").click({ position: { x, y: 80 } });
  }
  try {
    await page.goto(base);
    await draw(60);
    await canvas.locator("#button-1").waitFor();
    await page.getByRole("button", { name: "Breakpoint override" }).click();
    await page.getByRole("button", { name: "Apply override" }).click();
    await page.getByRole("button", { name: "Mobile", exact: true }).click();
    assert.equal(
      await canvas
        .locator("#button-1")
        .evaluate((n) => getComputedStyle(n).width),
      "390px",
    );
    await page.getByRole("button", { name: "Desktop", exact: true }).click();
    assert.equal(
      await canvas
        .locator("#button-1")
        .evaluate((n) => getComputedStyle(n).width),
      "112px",
    );
    const before = await stored();
    await canvas.locator("body").click({ position: { x: 10, y: 10 } });
    await page.getByRole("button", { name: "Add page", exact: true }).click();
    await page
      .getByRole("button", { name: "Create page", exact: true })
      .click();
    await draw(300);
    const other = canvas.locator("#button-2");
    await other.waitFor();
    const drawn = await stored();
    assert.equal(drawn["index.html"], before["index.html"]);
    assert.ok(drawn["styles.css"].startsWith(before["styles.css"]));
    await page.locator("#undo").click();
    assert.equal(await other.count(), 0);
    assert.equal((await stored())["styles.css"], before["styles.css"]);
    await page.locator("#redo").click();
    await other.waitFor();
    await other.click();
    await page.locator("#modes").getByRole("button", { name: "Split" }).click();
    await replaceSource(
      drawn["page-2.html"].replace('id="button-2"', 'id="button-1"'),
    );
    await canvas.locator("#button-1").waitFor();
    assert.equal(await page.locator(".object-title").textContent(), "button-1");
    await page.getByLabel("X", { exact: true }).fill("777px");
    await page.getByLabel("X", { exact: true }).press("Tab");
    assert.match(
      await page.locator("#toast").textContent(),
      /also exists in index.html/,
    );
    assert.equal((await stored())["styles.css"], drawn["styles.css"]);
    await page.getByLabel("Text", { exact: true }).fill("Page two");
    await page.getByLabel("Text", { exact: true }).press("Tab");
    assert.equal(await canvas.locator("#button-1").textContent(), "Page two");
    assert.equal((await stored())["index.html"], before["index.html"]);
    await saved(page);
    await page.reload();
    assert.equal(await canvas.locator("#button-1").textContent(), "Button");
    await page.getByLabel("Active page").selectOption("page-2.html");
    assert.equal(await canvas.locator("#button-1").textContent(), "Page two");
    await page.locator("#modes").getByRole("button", { name: "Split" }).click();
    await page
      .locator("#leftTabs")
      .getByRole("button", { name: "Layers" })
      .click();
    const valid = (await stored())["page-2.html"];
    const broken = valid.replace(
      "Page two",
      '<span id="button-1">Unfinished</span>',
    );
    await replaceSource(broken);
    assert.equal(await canvas.locator("#button-1").textContent(), "Page two");
    assert.match(await page.locator("#status").textContent(), /Duplicate ID/);
    await saved(page);
    await page.reload();
    await page.getByLabel("Active page").selectOption("page-2.html");
    assert.equal(await canvas.locator("#button-1").textContent(), "Page two");
    assert.equal((await stored())["page-2.html"], broken);
    await page
      .getByRole("button", { name: "Restore last valid page-2.html" })
      .click();
    assert.equal((await stored())["page-2.html"], valid);
    await page.locator("#undo").click();
    assert.equal((await stored())["page-2.html"], broken);
    await page.locator("#redo").click();
    assert.equal((await stored())["page-2.html"], valid);
    const download = page.waitForEvent("download");
    await page.locator("#export").click();
    const data = await readFile(await (await download).path());
    await page.locator("#fileInput").setInputFiles({
      name: "two-pages.zip",
      mimeType: "application/zip",
      buffer: data,
    });
    await page
      .locator("#toast")
      .filter({ hasText: "Project opened." })
      .waitFor();
    await page.getByLabel("Active page").selectOption("page-2.html");
    assert.equal(await canvas.locator("#button-1").textContent(), "Page two");
    assert.deepEqual(errors, []);
    return data;
  } finally {
    await page.close();
  }
}
