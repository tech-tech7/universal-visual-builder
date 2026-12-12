import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  archive,
  createProject,
  blankPage,
  openArchive,
} from "../src/project.js";
import { exportedFiles, saved } from "./storage-browser.mjs";

export async function checkProjectFiles(browser, base, exportRoot) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jqZkAAAAASUVORK5CYII=",
    "base64",
  );
  const project = createProject(
    "Nested site",
    "Website",
    await readFile(new URL("../src/runtime.js", import.meta.url), "utf8"),
  );
  const about = "pages/about.html",
    moved = "assets/icons/logo.png";
  const sources = project.files;
  sources["index.html"] = sources["index.html"].replace(
    "<body>",
    '<body><a id="enter" href="pages/about.html">About</a>',
  );
  sources[about] = blankPage("About", about)
    .replace(
      "</head>",
      '<link rel="stylesheet" href="../theme/main.css"></head>',
    )
    .replace(
      "<body>",
      '<body><!-- authored --><img id="logo" alt="Logo" width="50" height="50" src="../images/logo.png"><p id="result">Waiting</p><button id="run">Run</button><a id="back" href="../index.html">Home</a><script type="module" src="../scripts/start.mjs"></script>',
    );
  sources["theme/main.css"] =
    '@import "./palette/ink.css" screen;\n#result { background-image: url("../images/logo.png"); }';
  sources["theme/palette/ink.css"] = "#result { color: rgb(1, 72, 96); }";
  sources["scripts/start.mjs"] =
    'import {message} from "./lib/values.mjs";\ndocument.querySelector("#run").onclick=async ()=>{ const {suffix}=await import("./lib/suffix.mjs"); document.querySelector("#result").textContent=message+suffix; };';
  sources["scripts/lib/values.mjs"] = 'export {message} from "./message.mjs";';
  sources["scripts/lib/message.mjs"] = 'export const message="Module";';
  sources["scripts/lib/suffix.mjs"] = 'export const suffix=" loaded";';
  sources["images/logo.png"] = new Uint8Array(png);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const canvas = page.frameLocator("#canvas");
  async function assets(frame) {
    await frame.locator("#logo").evaluate(async (img) => {
      await img.decode();
    });
    assert.equal(
      await frame.locator("#logo").evaluate((img) => img.naturalWidth),
      1,
    );
    return frame.locator("#result").evaluate((n) => ({
      color: getComputedStyle(n).color,
      background: getComputedStyle(n).backgroundImage,
    }));
  }
  async function run(frame) {
    await frame.locator("#run").click();
    await frame.getByText("Module loaded", { exact: true }).waitFor();
    assert.equal((await assets(frame)).color, "rgb(1, 72, 96)");
  }
  try {
    await page.goto(base);
    await saved(page);
    await page.locator("#fileInput").setInputFiles({
      name: "nested.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(await archive(project)),
    });
    await canvas.locator("#enter").waitFor();
    await page.getByLabel("Active page").selectOption(about);
    await click("Media library");
    await page.getByLabel("Search project media").fill("logo");
    await click("images/logo.png");
    await canvas.locator("#image-1").evaluate((img) => img.decode());
    await click("Accessibility");
    await page
      .getByRole("button", {
        name: /Replace the placeholder image description/,
      })
      .click();
    await page.getByLabel("Source editor").waitFor();
    await page.getByLabel("Alternative text").fill("Team logo");
    await page.getByLabel("Alternative text").press("Tab");
    await click("Accessibility");
    assert.match(await page.locator(".audit-list").innerText(), /No findings/);
    await click("Close dialog");
    const withImage = await exportedFiles(page);
    assert.match(
      withImage[about],
      /src="..\/images\/logo.png"[^>]*id="image-1"/,
    );
    await page.locator("#undo").click();
    await page.locator("#undo").click();
    assert.equal((await exportedFiles(page))[about], sources[about]);
    assert.deepEqual(await assets(canvas), {
      color: "rgb(1, 72, 96)",
      background: 'url("data:image/png;base64,' + png.toString("base64") + '")',
    });
    await page
      .locator("#leftTabs")
      .getByRole("button", { name: "Files" })
      .click();
    const filesPane = page.locator("#leftBody");
    await page.getByLabel("Search files").fill("theme");
    assert.equal(
      await filesPane.getByRole("button", { name: "images/logo.png" }).count(),
      0,
    );
    await page.getByLabel("Search files").fill("");
    await filesPane
      .getByRole("button", { name: "theme/main.css", exact: true })
      .click();
    await page.getByLabel("Source editor").fill(".unfinished {");
    assert.equal((await assets(canvas)).color, "rgb(1, 72, 96)");
    await click("Restore last valid theme/main.css");
    await filesPane
      .getByRole("button", { name: "images/logo.png", exact: true })
      .click();
    assert.match(await page.locator("#assetDetails").innerText(), /image\/png/);
    const download = page.waitForEvent("download");
    await click("Download asset");
    assert.deepEqual(await readFile(await (await download).path()), png);
    await click("File actions");
    await page.getByLabel("Destination path").fill(moved);
    await click("Move or rename");
    assert.match(
      await page.locator("#modalContent").textContent(),
      /theme\/main.css/,
    );
    await click("Apply file change");
    const changed = await exportedFiles(page);
    assert.equal(
      changed[about],
      sources[about].replace("../images/logo.png", "../" + moved),
    );
    assert.equal(
      changed["theme/main.css"],
      sources["theme/main.css"].replace("../images/logo.png", "../" + moved),
    );
    await page.locator("#undo").click();
    assert.deepEqual({ ...(await exportedFiles(page)) }, sources);
    await page.locator("#redo").click();
    await click("Import file");
    await page
      .getByLabel("Local file")
      .setInputFiles({ name: "mark.png", mimeType: "image/png", buffer: png });
    await page.getByLabel("Project path").fill("brand/mark.png");
    await click("Add file");
    await filesPane
      .getByRole("button", { name: "brand/mark.png", exact: true })
      .waitFor();
    await canvas.locator("#logo").click();
    await page.getByLabel("Project asset").selectOption("brand/mark.png");
    await click("New file");
    await page.getByLabel("Project path").fill("notes/design.txt");
    await click("Create file");
    await page.getByLabel("Source editor").fill("Retain this nested note.");
    await saved(page);
    await page.reload();
    await canvas.locator("#enter").waitFor();
    await click("Preview");
    const preview = page.frameLocator('iframe[title="Running application"]');
    await preview.locator("#enter").click();
    await run(preview);
    await preview.locator("#back").click();
    await preview.locator("#enter").waitFor();
    await click("Close dialog");
    const result = page.waitForEvent("download");
    await page.locator("#export").click();
    const bytes = await readFile(await (await result).path());
    const { files } = await openArchive(bytes);
    assert.equal(files["notes/design.txt"], "Retain this nested note.");
    assert.deepEqual(files["brand/mark.png"], new Uint8Array(png));
    assert.deepEqual(files[moved], new Uint8Array(png));
    assert.match(files[about], /src="\.\.\/brand\/mark\.png"/);
    assert.equal(files["scripts/start.mjs"], sources["scripts/start.mjs"]);
    for (const [path, data] of Object.entries(files)) {
      const dest = join(exportRoot, "nested", path);
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, data);
    }
    await page.goto(base + "/export/nested/");
    await page.locator("#enter").click();
    await run(page);
    assert.match((await assets(page)).background, /assets\/icons\/logo\.png/);
    assert.deepEqual(errors, []);
    return bytes;
  } finally {
    await page.close();
  }
}
