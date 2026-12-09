import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { openArchive, createProject } from "../src/project.js";

// Read through the same export action that a user can use to take their files
// to an external editor. Waiting for the save indicator also verifies durability.
export async function saved(page) {
  await page
    .locator("#saveState")
    .getByText("Saved locally", { exact: true })
    .waitFor();
}
export async function exportedFiles(page) {
  await saved(page);
  const result = page.waitForEvent("download");
  await page.locator("#export").click();
  const archive = await readFile(await (await result).path());
  return (await openArchive(archive)).files;
}

export async function checkLibrary(browser, base) {
  const legacy = createProject(
    "Legacy design",
    "Website",
    "// imported runtime",
  );
  const valid = legacy.files["index.html"].replace(
    "<body>",
    '<body><p id="legacy">Original</p>',
  );
  legacy.files["index.html"] = valid.replace(
    "Original",
    '<b id="legacy">invalid</b>',
  );
  legacy.recovery = { "index.html": valid };
  const raw = JSON.stringify(legacy);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: base,
          localStorage: [{ name: "forma-studio-project-v1", value: raw }],
        },
      ],
    },
  });
  const errors = [];
  context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
  try {
    const a = await context.newPage(),
      b = await context.newPage();
    for (const p of [a, b]) p.setDefaultTimeout(6000);
    await Promise.all([a.goto(base), b.goto(base)]);
    await Promise.all([saved(a), saved(b)]);
    await a.bringToFront();
    assert.equal(
      await a.frameLocator("#canvas").locator("#legacy").textContent(),
      "Original",
    );
    await a
      .getByRole("button", { name: "Restore last valid index.html" })
      .click();
    await saved(a);
    const menu = async (p) => p.locator("#projectName").click();
    const action = (p, name) =>
      p.getByRole("button", { name, exact: true }).click();
    await menu(a);
    await action(a, "Version history");
    await a.getByLabel("Snapshot name").fill("Repaired legacy");
    await action(a, "Save named snapshot");
    await a
      .getByRole("button", { name: /Repaired legacy · Revision/ })
      .waitFor();
    await action(a, "Close dialog");
    // The second tab still has its own draft and an old persistence token.
    await b.bringToFront();
    await menu(b);
    await b.getByLabel("Name", { exact: true }).fill("My tab");
    await b.getByLabel("Name", { exact: true }).press("Tab");
    await action(b, "Save my copy");
    await b
      .getByRole("button", { name: "My tab (copy) ▾", exact: true })
      .waitFor();
    await b.reload();
    await saved(b);
    assert.equal(
      await b.frameLocator("#canvas").locator("#legacy").textContent(),
      "Original",
    );
    assert.equal(
      (await exportedFiles(b))["index.html"],
      legacy.files["index.html"],
    );
    await a.bringToFront();
    await menu(a);
    await action(a, "Duplicate project");
    await a
      .getByRole("button", { name: "Legacy design (copy) ▾", exact: true })
      .waitFor();
    await a.locator("#newProject").click();
    await a.getByLabel("Project name").fill("Dashboard test");
    await action(a, "Create blank project");
    await a
      .getByRole("button", { name: "Dashboard test ▾", exact: true })
      .waitFor();
    await menu(a);
    await action(a, "Project library");
    await action(a, "Move Legacy design (copy) to Trash");
    await action(a, "Restore project");
    await a
      .getByRole("button", { name: "Legacy design (copy)", exact: true })
      .waitFor();
    await action(a, "Legacy design");
    await a
      .getByRole("button", { name: "Legacy design ▾", exact: true })
      .waitFor();
    assert.equal((await exportedFiles(a))["index.html"], valid);
    await menu(a);
    await action(a, "Version history");
    await action(a, "Revision 1");
    await a.getByRole("button", { name: "Revision 3", exact: true }).waitFor();
    await action(a, "Close dialog");
    assert.equal(
      (await exportedFiles(a))["index.html"],
      legacy.files["index.html"],
    );
    await a.reload();
    await saved(a);
    assert.equal(
      await a.frameLocator("#canvas").locator("#legacy").textContent(),
      "Original",
    );
    assert.equal(
      await a.evaluate(() => localStorage.getItem("forma-studio-project-v1")),
      raw,
    );
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

export async function checkQuotaRecovery(chromium, executablePath, base) {
  // A disk-backed profile exercises Chromium's quota manager. Restarting the
  // browser releases the space reservation from the initial successful save.
  const profile = await mkdtemp(join(tmpdir(), "forma-quota-"));
  const launch = () =>
    chromium.launchPersistentContext(profile, {
      executablePath,
      headless: true,
      acceptDownloads: true,
    });
  let context;
  try {
    context = await launch();
    const original = await context.newPage();
    await original.goto(base);
    const code = (await exportedFiles(original))["app.js"];
    await context.close();
    context = await launch();
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(base);
    await saved(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Storage.overrideQuotaForOrigin", {
      origin: base,
      quotaSize: 1,
    });
    await page
      .locator("#modes")
      .getByRole("button", { name: "Code", exact: true })
      .click();
    await page
      .locator("#fileTabs")
      .getByRole("button", { name: "app.js", exact: true })
      .click();
    await page.getByLabel("Source editor").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText(code + "\n// retained after quota failure");
    await page.locator("#saveState").filter({ hasText: "Unsaved" }).waitFor();
    const downloading = page.waitForEvent("download");
    await page.locator("#export").click();
    const draft = await openArchive(
      await readFile(await (await downloading).path()),
    );
    assert.equal(
      draft.files["app.js"],
      code + "\n// retained after quota failure",
    );
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: base });
    await page.locator("#projectName").click();
    await page.getByRole("button", { name: "Retry save", exact: true }).click();
    await saved(page);
    await page.reload();
    assert.equal((await exportedFiles(page))["app.js"], draft.files["app.js"]);
  } finally {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
  }
}

export async function checkLegacyRecovery(browser, base) {
  const raw = '{"damaged save":';
  const context = await browser.newContext({
    storageState: {
      cookies: [],
      origins: [
        {
          origin: base,
          localStorage: [{ name: "forma-studio-project-v1", value: raw }],
        },
      ],
    },
  });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await saved(page);
    await page.locator("#projectName").click();
    const download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download pre-upgrade save", exact: true })
      .click();
    assert.equal(await readFile(await (await download).path(), "utf8"), raw);
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    assert.equal(await page.frameLocator("#canvas").locator("[id]").count(), 0);
  } finally {
    await context.close();
  }
}
