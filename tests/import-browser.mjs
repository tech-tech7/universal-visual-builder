import assert from "node:assert/strict";
import { saved, exportedFiles } from "./storage-browser.mjs";
export async function checkImport(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    await page.goto(base);
    await saved(page);
    const html =
      '\ufeff<!doctype html>\r\n<html lang="en"><head><title>Sale</title><style>/* old */ #sale{color:red}</style></head><body><p id="sale">Price</p><script>\r\n// Keep me\r\nconst price = 7;\r\ndocument.getElementById("sale").textContent = "$"+price;\r\n</script></body></html>';
    await page.locator("#fileInput").setInputFiles({
      name: "sale.html",
      mimeType: "text/html",
      buffer: Buffer.from(html),
    });
    await page.frameLocator("#canvas").locator("#sale").waitFor();
    assert.equal((await exportedFiles(page))["index.html"], html);
    await click("Link styles.css");
    await page.locator("#undo").click();
    await click("Logic");
    await click("JavaScript blocks");
    await page.getByLabel("Script file").selectOption("index.html#inline-1.js");
    for (const title of ["Variable ·", "VariableDeclarator ·", "Literal · 7"])
      await page
        .locator(".block-title")
        .filter({ hasText: title })
        .first()
        .click();
    await page.getByLabel("New expression").fill("19");
    await click("Review expression");
    await click("Apply block");
    assert.equal(
      (await exportedFiles(page))["index.html"],
      html.replace("price = 7", "price = 19"),
    );
    await click("Preview");
    assert.equal(
      await page
        .frameLocator('iframe[title="Running application"]')
        .locator("#sale")
        .innerText(),
      "$19",
    );
    await click("Close dialog");
    await click("Reveal source");
    assert.match(await page.locator(".cm-content").innerText(), /price = 19/);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
