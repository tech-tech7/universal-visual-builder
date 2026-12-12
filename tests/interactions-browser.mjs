import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { exportedFiles, saved } from "./storage-browser.mjs";
import { openArchive } from "../src/project.js";

export async function checkInteractions(browser, base, root) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const canvas = page.frameLocator("#canvas");
  const preview = page.frameLocator('iframe[title="Running application"]');
  const cards = page.locator(".workflow-item");
  async function draw(kind, x, y) {
    await page
      .locator(".palette")
      .getByRole("button", { name: kind, exact: true })
      .click();
    await canvas.locator("body").click({ position: { x, y } });
  }
  async function replaceSource(code) {
    await field("Source editor").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText(code);
  }
  async function run(frame) {
    await frame.getByRole("button", { name: "Count taps" }).press("Enter");
    assert.equal(await frame.locator("#text-1").textContent(), "2");
    assert.equal(
      await frame
        .locator("#rectangle-1")
        .evaluate((n) => getComputedStyle(n).backgroundColor),
      "rgb(18, 52, 86)",
    );
    await frame.locator("#button-1").click();
    assert.equal(await frame.locator("#text-1").textContent(), "5");
    await frame.locator("#input-1").fill("Live from a field");
    assert.equal(
      await frame.locator("#text-1").textContent(),
      "Live from a field",
    );
    await frame.locator("#button-1").hover();
    assert.equal(
      await frame
        .locator("#text-1")
        .evaluate((n) => getComputedStyle(n).backgroundColor),
      "rgb(0, 128, 128)",
    );
  }
  try {
    await page.goto(base);
    await draw("Rectangle", 40, 48);
    await draw("Text", 310, 50);
    await draw("Button", 40, 220);
    await draw("Input", 310, 220);
    await click("Add interaction");
    assert.equal(await field("Action").inputValue(), "copy");
    assert.equal(await field("Event").inputValue(), "input");
    assert.equal(await field("Target object").inputValue(), "text-1");
    await click("Add workflow");
    await click("Back to canvas");
    await canvas.locator("#rectangle-1").click();
    await click("Make button");
    await page.getByLabel("Button label").fill("Count taps");
    await click("Convert to button");
    await canvas.getByRole("button", { name: "Count taps" }).waitFor();
    await click("HTML");
    await page.getByLabel("Source editor").press("Control+z");
    assert.equal(
      await canvas.locator("#rectangle-1").evaluate((n) => n.tagName),
      "DIV",
    );
    await page.getByLabel("Source editor").press("Control+Shift+z");
    await canvas.getByRole("button", { name: "Count taps" }).waitFor();
    await click("Add interaction");
    await field("Action").selectOption("call");
    await field("Function name").fill("countAndPaint");
    await field("Change by").fill("2");
    await click("Add step");
    await field("Apply to").nth(1).selectOption("source");
    await field("Step color").fill("#ff0000");
    await click("Test workflow");
    await preview.locator("#rectangle-1").click();
    assert.equal(await preview.locator("#text-1").textContent(), "2");
    await click("Close dialog");
    assert.ok(!(await exportedFiles(page))["app.js"].includes("countAndPaint"));
    assert.equal(await field("Function name").inputValue(), "countAndPaint");
    await click("Add workflow");
    assert.equal(await cards.count(), 2);
    const script = (await exportedFiles(page))["app.js"];
    assert.match(script, /function countAndPaint/);
    await cards.last().getByRole("button", { name: "Source" }).click();
    const canvasNode = await canvas.locator("#text-1").elementHandle();
    await replaceSource(
      script.replace("#ff0000", "#123456") +
        "\n// Both buttons update the same number.\n",
    );
    assert.ok(await canvasNode.evaluate((n) => n.isConnected));
    await canvas.locator("#rectangle-1").click();
    assert.equal(
      await page.locator("#fileTabs button.active").textContent(),
      "app.js",
    );
    await field("Source editor").press("ArrowLeft");
    await field("Source editor").press("ArrowRight");
    assert.equal(
      await page.locator(".object-title").textContent(),
      "rectangle-1",
    );
    await replaceSource(script + "\nfunction invalid(");
    assert.match(await page.locator("#status").textContent(), /JavaScript/);
    await replaceSource(
      script.replace("#ff0000", "#123456") +
        "\n// Both buttons update the same number.\n",
    );
    assert.equal(
      await page.locator(".object-title").textContent(),
      "rectangle-1",
    );
    await click("Logic");
    await cards.last().getByRole("button", { name: "Edit" }).click();
    assert.equal(await field("Step color").inputValue(), "#123456");
    await field("Step color").fill("#ff0000");
    await click("Save workflow");
    assert.match((await exportedFiles(page))["app.js"], /#ff0000/);
    await page.locator("#undo").click();
    assert.match((await exportedFiles(page))["app.js"], /#123456/);
    await field("When object").selectOption("button-1");
    await field("Action").selectOption("call");
    await field("Function").selectOption("countAndPaint");
    await field("Change by").fill("9");
    await click("Add workflow");
    await cards.last().getByRole("button", { name: "Edit" }).click();
    await field("Change by").fill("3");
    await click("Save workflow");
    await field("When object").selectOption("button-1");
    await field("Event").selectOption("pointerenter");
    await field("Action").selectOption("color");
    await field("Target object").selectOption("text-1");
    await field("Background color").fill("teal");
    await click("Add workflow");
    assert.equal(await cards.count(), 4);
    await cards.first().getByRole("button", { name: "Remove" }).click();
    assert.equal(await cards.count(), 3);
    await page.locator("#undo").click();
    assert.equal(await cards.count(), 4);
    await page.locator("#redo").click();
    assert.equal(await cards.count(), 3);
    await page.locator("#undo").click();
    await saved(page);
    await page.reload();
    await canvas.locator("#rectangle-1").waitFor();
    await click("Preview");
    await run(preview);
    await click("Close dialog");
    const download = page.waitForEvent("download");
    await click("Export");
    const bytes = await readFile(await (await download).path());
    const { files } = await openArchive(bytes);
    assert.match(files["app.js"], /\/\/ Both buttons update the same number/);
    assert.equal(files["app.js"].split("function countAndPaint").length, 2);
    const path = join(root, "interactions");
    await mkdir(path);
    for (const [name, content] of Object.entries(files))
      await writeFile(join(path, name), content);
    await page.goto(base + "/export/interactions/");
    await run(page);
    assert.deepEqual(errors, []);
    return bytes;
  } finally {
    await page.close();
  }
}

export async function checkInstanceCounters(browser, base, root) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(6000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const canvas = page.frameLocator("#canvas");
  const preview = page.frameLocator('iframe[title="Running application"]');
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  async function check(frame) {
    const first = frame.locator("#instance-1").locator("#button-1");
    const second = frame.locator("#instance-2").locator("#button-1");
    await first.click();
    await first.click();
    await second.click();
    assert.equal(await first.textContent(), "2");
    assert.equal(await second.textContent(), "1");
  }
  try {
    await page.goto(base);
    await saved(page);
    const legacy = await readFile(
      new URL("../examples/two-pages.zip", import.meta.url),
    );
    await page.locator("#fileInput").setInputFiles({
      name: "old.zip",
      mimeType: "application/zip",
      buffer: legacy,
    });
    await canvas.locator("#button-1").waitFor();
    await click("Logic");
    await click("Update workflow runtime");
    const runtime = await readFile(
      new URL("../src/runtime.js", import.meta.url),
      "utf8",
    );
    assert.equal((await exportedFiles(page))["runtime.js"], runtime);
    await page.locator("#undo").click();
    assert.equal(
      (await exportedFiles(page))["runtime.js"],
      (await openArchive(legacy)).files["runtime.js"],
    );
    await page.locator("#newProject").click();
    await click("Create blank project");
    await canvas.locator("#button-1").waitFor({ state: "detached" });
    await page
      .locator(".palette")
      .getByRole("button", { name: "Button", exact: true })
      .click();
    await canvas.locator("body").click({ position: { x: 80, y: 80 } });
    await click("Add interaction");
    await page.getByLabel("Action", { exact: true }).selectOption("counter");
    await click("Add workflow");
    await click("Back to canvas");
    await click("Create component");
    await page
      .locator("#leftBody")
      .getByRole("button", { name: "component-1", exact: true })
      .click();
    await page.getByLabel("X", { exact: true }).fill("340px");
    await page.getByLabel("X", { exact: true }).press("Tab");
    await click("Preview");
    await check(preview);
    await click("Close dialog");
    await saved(page);
    await page.reload();
    await canvas.locator("#instance-2").waitFor();
    const files = await exportedFiles(page);
    const path = join(root, "instances");
    await mkdir(path);
    for (const [name, content] of Object.entries(files))
      await writeFile(join(path, name), content);
    await page.goto(base + "/export/instances/");
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
