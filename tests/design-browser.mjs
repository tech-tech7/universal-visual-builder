import assert from "node:assert/strict";
import { exportedFiles, saved } from "./storage-browser.mjs";
export async function checkDesign(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const canvas = page.frameLocator("#canvas"),
    layer = page.locator(".layer-tree");
  const field = (name) => page.getByLabel(name, { exact: true });
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const click = (name, scope) => button(name, scope).click();
  const tool = (name) => click(name, page.locator(".palette"));
  async function drag(x, y, dx, dy) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
  }
  async function dragGrip(name, dx, dy) {
    const rect = await field(name).boundingBox();
    await drag(rect.x + rect.width / 2, rect.y + rect.height / 2, dx, dy);
  }
  async function draw(name, x, y) {
    await tool(name);
    await canvas.locator("body").click({ position: { x, y } });
  }
  try {
    await page.goto(base);
    await field("Find tools or components").fill("rect");
    assert.equal(await page.locator(".palette button:visible").count(), 1);
    await draw("Rectangle", 48, 64);
    await field("Resize se").waitFor();
    await dragGrip("Resize se", 48, 24);
    const rectangle = canvas.locator("#rectangle-1");
    assert.ok(await rectangle.evaluate((n) => n.offsetWidth > 180));
    await dragGrip("Rotate selection", 64, 35);
    assert.ok(
      await rectangle.evaluate(
        (n) => parseFloat(getComputedStyle(n).rotate) > 10,
      ),
    );
    await page.locator("#undo").click();
    await draw("Button", 350, 200);
    await draw("Text", 550, 270);
    await canvas.locator("#text-1").dblclick();
    await field("Edit canvas text").fill("Design <&> code");
    await field("Edit canvas text").press("Enter");
    assert.equal(
      await canvas.locator("#text-1").textContent(),
      "Design <&> code",
    );
    await tool("Freehand");
    const board = await page.locator("#canvas").boundingBox();
    const k = board.width / 960;
    await drag(board.x + 120 * k, board.y + 350 * k, 110, 70);
    await canvas.locator("#freehand-1 path").waitFor();
    await tool("Pen");
    await drag(board.x + 340 * k, board.y + 330 * k, 25, 60);
    await drag(board.x + 480 * k, board.y + 480 * k, 40, 10);
    await click("Finish");
    assert.match(await canvas.locator("#pen-1 path").getAttribute("d"), /C/);
    const curve = canvas.locator("#pen-1 path");
    const original = await curve.getAttribute("d");
    await click("Edit points");
    await dragGrip("Curve handle 2", 16, -8);
    const changed = await curve.getAttribute("d");
    assert.notEqual(changed, original);
    await page.locator("#undo").click();
    assert.equal(await curve.getAttribute("d"), original);
    await page.locator("#redo").click();
    assert.equal(await curve.getAttribute("d"), changed);
    await field("Anchor 1").press("ArrowRight");
    assert.notEqual(await curve.getAttribute("d"), changed);
    await click("Finish points");
    await click("Layers");
    await field("Find a layer").fill("button");
    assert.equal(await layer.locator(".layer-name").count(), 1);
    await field("Find a layer").fill("");
    await click("Hide button-1", layer);
    assert.ok(await canvas.locator("#button-1").isHidden());
    await click("Show button-1", layer);
    await click("Lock button-1", layer);
    await field("Resize se").waitFor({ state: "hidden" });
    await click("Unlock button-1", layer);
    await layer.evaluate((n) => (window.layerTree = n));
    await click("rectangle-1", layer);
    assert.equal(await layer.evaluate((n) => n === window.layerTree), true);
    await button("button-1", layer).click({ modifiers: ["Shift"] });
    await click("Top");
    assert.equal(
      await rectangle.evaluate((e) => e.offsetTop),
      await canvas.locator("#button-1").evaluate((e) => e.offsetTop),
    );
    const buttonNode = canvas.locator("#button-1");
    const start = await rectangle.evaluate((n) => n.offsetLeft);
    const buttonStart = await buttonNode.evaluate((n) => n.offsetLeft);
    const area = await rectangle.boundingBox();
    await drag(area.x + 15, area.y + 15, 30, 30);
    const distance = (await rectangle.evaluate((n) => n.offsetLeft)) - start;
    assert.ok(distance > 10);
    assert.equal(
      (await buttonNode.evaluate((n) => n.offsetLeft)) - buttonStart,
      distance,
    );
    await page.locator("#undo").click();
    assert.equal(await rectangle.evaluate((n) => n.offsetLeft), start);
    assert.equal(await buttonNode.evaluate((n) => n.offsetLeft), buttonStart);
    assert.equal(await layer.locator(".layer.chosen").count(), 2);
    await click("Group selected");
    await canvas.locator("#group-1 #button-1").waitFor();
    await click("Collapse group-1");
    assert.equal(await button("button-1", layer).count(), 0);
    await click("Expand group-1");
    await button("text-1", layer).dragTo(button("group-1", layer));
    await canvas.locator("#group-1 #text-1").waitFor();
    const files = await exportedFiles(page);
    assert.match(files["index.html"], /preserveAspectRatio="none"/);
    await saved(page);
    await page.reload();
    await canvas.locator("#group-1 #text-1").waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
