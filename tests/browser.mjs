import { checkInspector, checkTouchOrdering } from "./inspector-browser.mjs";
import { checkAnonymousLayers } from "./import-selection-browser.mjs";
import { checkImport } from "./import-browser.mjs";
import { checkApps } from "./apps-browser.mjs";
import { checkLarge } from "./large-browser.mjs";
import { checkNodes } from "./nodes-browser.mjs";
import { checkStyles } from "./style-browser.mjs";
import { checkDesign } from "./design-browser.mjs";
import {
  checkInteractions,
  checkInstanceCounters,
} from "./interactions-browser.mjs";
import {
  checkLegacyRecovery,
  checkQuotaRecovery,
  checkLibrary,
  exportedFiles,
  saved,
} from "./storage-browser.mjs";
import { checkProjectFiles } from "./files-browser.mjs";
import { checkPageEditing } from "./pages-browser.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, extname } from "node:path";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { openArchive } from "../src/project.js";
const exported = await mkdtemp(join(tmpdir(), "forma-export-"));
const types = {
  ".json": "application/json",
  ".js": "text/javascript",
  ".png": "image/png",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost"),
    isExport = url.pathname.startsWith("/export/");
  const root = resolve(isExport ? exported : process.env.STUDIO_DIST || "dist");
  const path = resolve(
    root,
    "." +
      (isExport ? url.pathname.slice(7) : url.pathname).replace(
        /\/$/,
        "/index.html",
      ),
  );
  try {
    assert.ok(path.startsWith(root + "/"));
    res.setHeader("Content-Type", types[extname(path)] || "text/plain");
    res.end(await readFile(path));
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
const base = "http://127.0.0.1:" + server.address().port;
const executablePath =
  process.env.CHROMIUM_PATH ||
  (existsSync("/usr/bin/chromium")
    ? "/usr/bin/chromium"
    : chromium.executablePath());
let browser;
try {
  browser = await chromium.launch({ executablePath });
  await checkTouchOrdering(browser, base);
  await checkInspector(browser, base);
  await checkAnonymousLayers(browser, base);
  await checkImport(browser, base, exported);
  await checkApps(browser, base, exported);
  await checkDesign(browser, base);
  await checkLarge(browser, base);
  await checkNodes(browser, base, exported);
  await checkStyles(browser, base, exported);
  await checkInstanceCounters(browser, base, exported);
  const interactions = await checkInteractions(browser, base, exported);
  if (process.env.INTERACTIONS_EXAMPLE)
    await writeFile(process.env.INTERACTIONS_EXAMPLE, interactions);
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  const canvas = page.frameLocator("#canvas");
  await canvas.locator("body").waitFor();
  assert.equal(await canvas.locator("[id]").count(), 0);
  async function draw(name, x, y, w, h) {
    await page
      .locator(".palette")
      .getByRole("button", { name, exact: true })
      .click();
    const box = await page.locator("#canvas").boundingBox();
    const k = box.width / 960;
    await page.mouse.move(box.x + x * k, box.y + y * k);
    await page.mouse.down();
    await page.mouse.move(box.x + (x + w) * k, box.y + (y + h) * k, {
      steps: 5,
    });
    await page.mouse.up();
  }
  await draw("Button", 24, 24, 150, 52);
  await canvas.locator("#button-1").waitFor();
  await page.getByLabel("Text", { exact: true }).fill("Run counter");
  await page.getByLabel("Text", { exact: true }).press("Tab");
  await draw("Text", 210, 100, 140, 44);
  await page.locator("#modes").getByRole("button", { name: "Split" }).click();
  const cm = page.locator(".cm-content");
  const source = (await exportedFiles(page))["index.html"];
  await cm.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(
    source.replace("Your text", "Source edit") + "<!--persist-->",
  );
  assert.equal(await canvas.locator("#text-1").textContent(), "Source edit");
  await page.locator("#modes").getByRole("button", { name: "Logic" }).click();
  await page.getByLabel("When object").selectOption("button-1");
  await page.getByLabel("Target object").selectOption("text-1");
  await page.getByLabel("Action", { exact: true }).selectOption("counter");
  await page.getByRole("button", { name: "Add workflow", exact: true }).click();
  await page.locator("#modes").getByRole("button", { name: "Graph" }).click();
  assert.ok(
    await page
      .locator(".connection")
      .filter({ hasText: "click → counter" })
      .count(),
  );
  await page.locator("#modes").getByRole("button", { name: "Design" }).click();
  await canvas.locator("#button-1").click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  assert.match(await page.locator("#modalContent").textContent(), /workflow/);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Rename ID", exact: true }).click();
  await page.getByLabel("New HTML ID").fill("run-counter");
  await page.getByRole("button", { name: "Review changes" }).click();
  assert.match(await page.locator("#modalContent").textContent(), /app.js/);
  await page.getByRole("button", { name: "Apply rename" }).click();
  await canvas.locator("#run-counter").waitFor();
  await page.locator("#undo").click();
  await canvas.locator("#button-1").waitFor();
  await page.locator("#redo").click();
  await canvas.locator("#run-counter").waitFor();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = page.frameLocator('iframe[title="Running application"]');
  assert.equal(
    await page
      .locator('iframe[title="Running application"]')
      .getAttribute("sandbox"),
    "allow-scripts",
  );
  assert.equal(
    await page.locator("#canvas").getAttribute("sandbox"),
    "allow-same-origin",
  );
  await page
    .locator('iframe[title="Running application"][aria-busy=false]')
    .waitFor();
  assert.notEqual(
    await preview
      .locator("#run-counter")
      .evaluate((n) => n.ownerDocument.readyState),
    "loading",
  );
  await preview.locator("#run-counter").click();
  assert.equal(await preview.locator("#text-1").textContent(), "1");
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.locator("#modes").getByRole("button", { name: "Design" }).click();
  await draw("Container", 72, 230, 230, 120);
  await page
    .getByRole("button", { name: "Create component", exact: true })
    .click();
  await page
    .locator("#leftBody")
    .getByRole("button", { name: "component-1", exact: true })
    .click();
  await canvas.locator("#instance-2").waitFor();
  await page.getByLabel("X", { exact: true }).fill("420px");
  await page.getByLabel("X", { exact: true }).press("Tab");
  await saved(page);
  await page.reload();
  await canvas.locator("#instance-2").waitFor();
  const waitDownload = page.waitForEvent("download");
  await page.locator("#export").click();
  const download = await waitDownload;
  const path = await download.path();
  const data = await readFile(path);
  const restored = await openArchive(data);
  assert.ok(restored.files["index.html"].includes("<!--persist-->"));
  for (const [path, text] of Object.entries(restored.files))
    await writeFile(join(exported, path), text);
  await page.locator("#newProject").click();
  await page.getByRole("button", { name: "Create blank project" }).click();
  await page.waitForFunction(
    () =>
      document.querySelector("#canvas").contentDocument.querySelectorAll("[id]")
        .length === 0,
  );
  assert.equal(await canvas.locator("[id]").count(), 0);
  await page.locator("#fileInput").setInputFiles({
    name: "test.zip",
    mimeType: "application/zip",
    buffer: data,
  });
  await canvas.locator("#instance-2").waitFor();
  const app = await browser.newPage();
  await app.goto(base + "/export/");
  await app.locator("#run-counter").click();
  assert.equal(await app.locator("#text-1").textContent(), "1");
  assert.ok(
    await app
      .locator("#instance-2")
      .evaluate((n) => !!n.shadowRoot?.firstElementChild),
  );
  assert.deepEqual(errors, []);
  const pages = await checkPageEditing(browser, base);
  const twoPage = await openArchive(pages);
  await mkdir(join(exported, "pages"));
  for (const [path, text] of Object.entries(twoPage.files))
    await writeFile(join(exported, "pages", path), text);
  await app.goto(base + "/export/pages/");
  assert.equal(await app.locator("#button-1").textContent(), "Button");
  await app.setViewportSize({ width: 390, height: 844 });
  await app.goto(base + "/export/pages/page-2.html");
  assert.equal(await app.locator("#button-1").textContent(), "Page two");
  assert.equal(
    await app.locator("#button-1").evaluate((n) => getComputedStyle(n).width),
    "390px",
  );
  if (process.env.EXAMPLE_DIR) {
    await mkdir(process.env.EXAMPLE_DIR, { recursive: true });
    await writeFile(join(process.env.EXAMPLE_DIR, "counter.zip"), data);
    await writeFile(join(process.env.EXAMPLE_DIR, "two-pages.zip"), pages);
  }
  const nested = await checkProjectFiles(browser, base, exported);
  if (process.env.NESTED_EXAMPLE)
    await writeFile(process.env.NESTED_EXAMPLE, nested);
  await checkLibrary(browser, base);
  await checkLegacyRecovery(browser, base);
  await checkQuotaRecovery(chromium, executablePath, base);
  console.log(
    "PASS · Body attributes, CSS toggles, compound colors, SVG, reviewed cleanup, inline ID rename, desktop and touch reordering, touch selection on pasted HTML, nested layers, inline JS round trip, exported HTTP request, quote and task apps, layer tree, design handles, freehand and Bézier paths, CSS cascade, variants, animation, media insertion, accessibility checks, graph connections, runtime traces, visual functions, shared callers, code round trips, live input, pointer events, draw, inspector, bidirectional edit, workflow, graph, preview, components, autosave, import and standalone ZIP execution, page isolation, reviewed rename, atomic undo, draft recovery, legacy migration, project library, snapshots, concurrent-tab recovery, quota recovery, nested module execution, asset moves and standalone resource resolution.",
  );
} finally {
  await browser?.close();
  server.close();
}
