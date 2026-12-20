import assert from "node:assert/strict";
import { archive, createProject } from "../src/project.js";
import { exportedFiles, saved } from "./storage-browser.mjs";

export async function checkInspector(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 990 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5500);
  const canvas = page.frameLocator("#canvas"),
    modal = page.locator("#modal");
  const field = (name) => page.getByLabel(name, { exact: true });
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const click = async (name, scope) => button(name, scope).click();
  const close = () => click("Close dialog");
  const edit = async (name, value) => {
    await field(name).fill(value);
    await field(name).press("Tab");
  };
  const css = (locator, key) =>
    locator.evaluate(
      (n, key) => getComputedStyle(n).getPropertyValue(key),
      key,
    );
  const history = async (direction) => page.locator("#" + direction).click();
  const upload = async (p) => {
    await saved(page);
    await page.locator("#fileInput").setInputFiles({
      name: "source.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(await archive(p)),
    });
    await canvas.locator("#run").waitFor();
  };
  const p = createProject("Properties", "Website", "");
  p.files["index.html"] = p.files["index.html"].replace(
    "<body>",
    '<body title="Authored" style="padding: 20px"><main id="list"><button class="card" id="run">Run</button><p>Second</p><p id="last">Third</p></main><div id="dest"></div><label for="run">Action</label><svg width="80" height="60"><rect width="70" height="50" fill="#00aa00"/></svg><script>document.getElementById("run").addEventListener("click", fn);document.querySelector(dynamic);</script>',
  );
  p.files["styles.css"] +=
    "\nmain{display:flex;flex-direction:column;width:400px}main>*{height:55px;margin:0}#dest{height:40px;width:200px}.card{padding:5px}#run{color:red;background:linear-gradient(#fff,var(--brand, blue),#000);transform:scale(.98)}@media (max-width: 980px){ #run {color:green !important} }";
  try {
    await page.goto(base);
    await upload(p);
    const body = canvas.locator("body"),
      run = canvas.locator("#run");
    await body.click({ position: { x: 520, y: 80 } });
    await click("Edit attributes");
    await modal.getByRole("switch", { name: "Disable title" }).click();
    assert.equal(await body.getAttribute("title"), null);
    await modal.getByRole("switch", { name: "Enable title" }).click();
    assert.equal(await body.getAttribute("title"), "Authored");
    await field("Name").fill("dir");
    await field("Value").fill("rtl");
    await click("Apply attribute");
    assert.equal(await body.getAttribute("dir"), "rtl");
    await history("undo");
    await click("CSS properties");
    await modal.getByRole("switch", { name: "Disable padding" }).click();
    assert.equal(await css(body, "padding-left"), "0px");
    await close();
    await click("Layers", page.locator("#leftTabs"));
    await click("body", page.locator(".layer-tree"));
    await click("CSS properties");
    await modal.getByRole("switch", { name: "Enable padding" }).click();
    await close();
    assert.equal(await css(body, "padding-left"), "20px");
    await run.click();
    await click("CSS properties");
    assert.equal((await modal.locator(".property-group").count()) > 1, true);
    await field("View").selectOption("all");
    const media = modal.locator(".property-line").filter({ hasText: "@media" });
    await media.locator("summary").click();
    await media.locator("summary").click();
    assert.equal(await css(run, "color"), "rgb(0, 128, 0)");
    await media.getByRole("switch", { name: "Disable color" }).click();
    assert.equal(await css(run, "color"), "rgb(255, 0, 0)");
    await close();
    const off = await exportedFiles(page);
    assert.match(off["styles.css"], /forma-off:v1/);
    await page.reload();
    await run.waitFor();
    assert.equal(await css(run, "color"), "rgb(255, 0, 0)");
    await upload({ ...p, name: "Reopened", files: off });
    await page
      .locator("#projectName")
      .getByText("Reopened", { exact: false })
      .waitFor();
    await run.click();
    await click("CSS properties");
    await modal.getByRole("switch", { name: "Enable color" }).click();
    assert.equal(await css(run, "color"), "rgb(0, 128, 0)");
    const bg = modal
      .locator(".property-line")
      .filter({ hasText: "linear-gradient" });
    await bg.locator("summary").click();
    await click("Pick color for background");
    const picker = page.locator(".color-picker");
    await click("#000", picker);
    await field("Color value").fill("#ff0000");
    await field("Alpha value").fill("50");
    await field("Format").selectOption("HSL");
    assert.match(await css(run, "background-image"), /255, 0, 0, 0.5/);
    await click("Apply color", picker);
    await close();
    const changed = await exportedFiles(page);
    assert.match(
      changed["styles.css"],
      /linear-gradient\(#fff,var\(--brand, blue\),hsl\(0 100% 50% \/ 0.5\)\)/,
    );
    await history("undo");
    assert.equal(
      (await exportedFiles(page))["styles.css"],
      p.files["styles.css"],
    );
    await history("redo");
    await canvas.locator("rect").click();
    await click("Edit attributes");
    await modal
      .locator(".property-line")
      .filter({ hasText: "#00aa00" })
      .locator("summary")
      .click();
    await click("Pick color for fill");
    await field("Color value").fill("rgb(10 20 30)");
    await click("Apply color", picker);
    await close();
    assert.equal(await css(canvas.locator("rect"), "fill"), "rgb(10, 20, 30)");
    await click("Layers", page.locator("#leftTabs"));
    const tree = page.locator(".layer-tree");
    await button("run", tree).dblclick();
    await field("Layer HTML ID").fill("last");
    await button("Use last-1", tree).waitFor();
    await field("Layer HTML ID").fill("start");
    await field("Layer HTML ID").press("Enter");
    await click("Apply rename");
    await canvas.locator("#start").waitFor();
    assert.match(
      (await exportedFiles(page))["index.html"],
      /for="start".*getElementById\("start"\)/,
    );
    await history("undo");
    await tree.locator(".chosen").getByText("run", { exact: true }).waitFor();
    await history("redo");
    await button("start", tree).press("F2");
    await field("Layer HTML ID").press("Escape");
    await button("start", tree).click({ button: "right" });
    await click("Rename ID", tree);
    await field("Layer HTML ID").press("Escape");
    const start = canvas.locator("#start"),
      last = canvas.locator("#last");
    const source = await start.boundingBox(),
      target = await last.boundingBox();
    await page.mouse.move(source.x + 50, source.y + 20);
    await page.mouse.down();
    await page.mouse.move(target.x + 50, target.y + target.height - 5, {
      steps: 6,
    });
    assert.equal(await page.locator(".drop-indicator").innerText(), "After");
    await page.mouse.up();
    await canvas.locator("#list > #start:last-child").waitFor();
    assert.match(
      (await exportedFiles(page))["styles.css"],
      /transform:scale\(\.98\)/,
    );
    await edit("Layout order", "-1");
    await edit("Stacking order", "4");
    assert.equal(await css(start, "order"), "-1");
    assert.equal(await css(start, "z-index"), "4");
    await click("Reorder / Reparent");
    await modal
      .locator("strong")
      .filter({ hasText: "dest" })
      .locator("xpath=following-sibling::div[1]")
      .getByText("Inside")
      .click();
    await canvas.locator("#dest > #start").waitFor();
    const before = await exportedFiles(page);
    await click("Delete");
    await click("Review Dependencies");
    assert.match(await modal.innerText(), /Dynamic DOM lookup/);
    await click("Delete Element Only");
    await start.waitFor({ state: "detached" });
    assert.equal(
      (await exportedFiles(page))["styles.css"],
      before["styles.css"],
    );
    await history("undo");
    await click("Delete");
    await click("Delete & Safe Cleanup");
    const clean = await exportedFiles(page);
    assert.doesNotMatch(clean["styles.css"], /#start/);
    assert.match(clean["styles.css"], /\.card/);
    assert.doesNotMatch(clean["index.html"], /addEventListener/);
    await history("undo");
    assert.deepEqual(await exportedFiles(page), before);
    await history("redo");
    assert.deepEqual(await exportedFiles(page), clean);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(
      "Inspector",
      errors,
      await page
        .locator("#modalContent")
        .innerText()
        .catch(() => ""),
      await page.locator("#toast").textContent(),
    );
    throw e;
  } finally {
    await page.close();
  }
}

export async function checkTouchOrdering(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  const frame = page.frameLocator("#canvas");
  const tap = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).tap();
  try {
    await page.goto(base);
    await saved(page);
    await page.locator("#fileInput").setInputFiles({
      name: "touch.html",
      mimeType: "text/html",
      buffer: Buffer.from(
        "<style>p{height:64px;margin:0}</style><body><p>One</p><p>Two</p></body>",
      ),
    });
    await frame.locator("p").first().tap();
    const grip = page.getByRole("button", { name: "Drag to reorder" });
    const from = await grip.boundingBox(),
      to = await frame.locator("p").last().boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    await touch("touchStart", from.x + 16, from.y + 16);
    for (let i = 1; i <= 10; i++)
      await touch(
        "touchMove",
        from.x + 16 + ((to.x + 50 - from.x - 16) * i) / 10,
        from.y + 16 + ((to.y + to.height - 6 - from.y - 16) * i) / 10,
      );
    await page.locator(".drop-indicator").waitFor();
    // Hold briefly over the visible target before releasing the finger.
    await page.waitForTimeout(300);
    await touch("touchEnd");
    await cdp.detach();
    assert.deepEqual(await frame.locator("p").allInnerTexts(), ["Two", "One"]);
    assert.equal(await frame.locator("[id]").count(), 0);
    await saved(page);
    await tap("Layers");
    await tap("Edit ID of p · One");
    const id = page.getByLabel("Layer HTML ID");
    await id.fill("first");
    await tap("Add ID", page.locator(".layer-edit"));
    await frame.locator("#first").waitFor();
    await tap("Inspector");
    await tap("CSS properties");
    await page.getByRole("switch", { name: "Disable height" }).tap();
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector("#modal").scrollWidth <=
          document.querySelector("#modal").clientWidth,
      ),
    );
    await tap("Close dialog");
    assert.match((await exportedFiles(page))["index.html"], /forma-off:v1/);
  } finally {
    await page.close();
  }
}
