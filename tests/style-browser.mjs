import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { exportedFiles, saved } from "./storage-browser.mjs";
export async function checkStyles(browser, base, root) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  const canvas = page.frameLocator("#canvas");
  const field = (name) => page.getByLabel(name, { exact: true });
  const click = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).click();
  const edit = async (name, text) => {
    await field(name).fill(text);
    await field(name).press("Tab");
  };
  const draw = async (name, x, y) => {
    await click(name, page.locator(".palette"));
    await canvas.locator("body").click({ position: { x, y } });
  };
  const style = (node, prop) =>
    node.evaluate((n, key) => getComputedStyle(n).getPropertyValue(key), prop);
  try {
    await page.goto(base);
    await draw("Text", 60, 80);
    const text = canvas.locator("#text-1");
    await click("Style editor");
    await field("Classes").fill("headline");
    await click("Update classes");
    assert.equal(await field("Style scope").inputValue(), ".headline");
    await text.evaluate((n) => (window.testOriginal = n));
    await field("Style scope").selectOption(":root");
    await field("CSS value").fill("#123456");
    await click("Apply CSS");
    await field("Style scope").selectOption(".headline");
    await field("CSS value").fill("var(--brand)");
    await click("Apply CSS");
    assert.match(
      await page.locator(".cascade").innerText(),
      /Computed · rgb\(18, 52, 86\)/,
    );
    assert.equal(await text.evaluate((n) => n === window.testOriginal), true);
    assert.match(
      await page.locator(".cascade").innerText(),
      /Leading author rule · 0-1-0/,
    );
    await edit("CSS property", "padding");
    await field("CSS value").fill("clamp(1px, 2vw, 15px) 1rem");
    await field("Part 3").fill("-");
    await click("Apply CSS");
    assert.equal(await field("Part 3").inputValue(), "-");
    assert.match(
      await page.locator(".style-editor .inline-error").innerText(),
      /number and unit/,
    );
    await field("Part 3").fill("18");
    await field("Unit 4").selectOption("em");
    assert.equal(
      await field("CSS value").inputValue(),
      "clamp(1px, 2vw, 18px) 1em",
    );
    await click("Apply CSS");
    await edit("CSS property", "color");
    await field("Pseudo-state").selectOption(":hover");
    await field("CSS value").fill("red");
    await click("Apply CSS");
    await field("Pseudo-state").selectOption("");
    await edit("Max width (px)", "600");
    await field("CSS value").fill("blue");
    await click("Apply CSS");
    assert.match(await page.locator(".cascade").innerText(), /Inactive/);
    await click("Close dialog");
    await click("Mobile");
    assert.equal(await style(text, "color"), "rgb(0, 0, 255)");
    await click("Desktop");
    await edit("Transition", "transform 120ms ease");
    await click("Create component");
    await field("Variant name").fill("accent");
    await field("Variant value").fill("var(--brand)");
    await click("Save shared variant");
    await click("component-1", page.locator("#leftBody"));
    const component = (frame, index) =>
      frame.locator("#instance-" + index).locator("#text-1");
    assert.equal(
      await style(component(canvas, 2), "background-color"),
      "rgba(0, 0, 0, 0)",
    );
    await field("Variant name").fill("accent");
    await click("Use variant");
    assert.equal(await field("Variant value").inputValue(), "var(--brand)");

    await field("Variant value").fill("plum");
    await click("Save shared variant");
    await edit("Instance text override", "Second");
    const liveInstance = await component(canvas, 1).elementHandle();
    await edit("X", "220px");
    assert.equal(await liveInstance.evaluate((n) => n.isConnected), true);
    for (const i of [1, 2])
      assert.equal(
        await style(component(canvas, i), "background-color"),
        "rgb(221, 160, 221)",
      );
    await draw("Container", 380, 220);
    await field("Direction").selectOption("column");
    await field("Display").selectOption("grid");
    await edit("Grid columns", "repeat(2, 1fr)");
    assert.match(
      await style(canvas.locator("#container-1"), "grid-template-columns"),
      /px \d+px/,
    );
    await field("Inspector CSS scope").selectOption("390");
    await edit("Grid columns", "1fr");
    assert.doesNotMatch(
      await style(canvas.locator("#container-1"), "grid-template-columns"),
      /px .*px/,
    );
    await click("Desktop");
    assert.match(
      await style(canvas.locator("#container-1"), "grid-template-columns"),
      /px .*px/,
    );
    await page.locator(".motion summary").click();
    await field("Key value").fill("0.2");
    await field("Easing").fill("linear");
    await click("Set key");
    await edit("Key (%)", "100");
    await field("Key value").fill("1");
    await click("Set key");
    await field("Move key to (%)").fill("85");
    await click("Move key");
    await click("85%");
    assert.equal(await field("Key value").inputValue(), "1");
    await field("Move key to (%)").fill("100");
    await click("Move key");
    await click("Replay");
    await click("Pause");
    await field("Scrub animation").fill("50");
    assert.ok(
      Math.abs(
        Number(await style(canvas.locator("#container-1"), "opacity")) - 0.6,
      ) < 0.01,
    );
    await saved(page);
    await page.reload();
    await canvas.locator("#container-1").waitFor();
    await canvas.locator("#container-1").click();
    if (!(await page.locator(".motion").evaluate((n) => n.open)))
      await page.locator(".motion summary").click();
    await click("0%");
    assert.equal(await field("Key value").inputValue(), "0.2");
    await draw("Heading", 420, 495);
    await click("Create component");
    await field("Public name").fill("headline");
    await click("Expose text");
    await click("component-2", page.locator("#leftBody"));
    await edit("Override headline", "Independent");
    await edit("Shared headline", "Default");
    const readSlot = (frame, i) =>
      frame.locator("#instance-" + i).evaluate((host) => {
        const slot = host.shadowRoot.querySelector("slot");
        return slot
          .assignedNodes({ flatten: true })
          .map((n) => n.textContent)
          .join("");
      });
    assert.equal(await readSlot(canvas, 3), "Default");
    assert.equal(await readSlot(canvas, 4), "Independent");
    await click("Reset headline");
    assert.equal(await readSlot(canvas, 4), "Default");
    await page.locator("#undo").click();
    assert.equal(await readSlot(canvas, 4), "Independent");
    await click("Preview");
    const preview = page.frameLocator('iframe[title="Running application"]');
    assert.equal(await readSlot(preview, 4), "Independent");
    await click("Close dialog");
    const data = await exportedFiles(page);
    assert.match(data["styles.css"], /\.headline:hover/);
    assert.match(data["styles.css"], /transition: transform 120ms ease/);
    await mkdir(join(root, "style"));
    await Promise.all(
      Object.entries(data).map(([path, text]) =>
        writeFile(join(root, "style", path), text),
      ),
    );
    await page.goto(base + "/export/style/");
    assert.equal(await component(page, 2).textContent(), "Second");
    assert.equal(await readSlot(page, 3), "Default");
    assert.equal(await readSlot(page, 4), "Independent");
    assert.equal(
      await style(component(page, 1), "background-color"),
      "rgb(221, 160, 221)",
    );
    assert.equal(
      await style(page.locator("#container-1"), "animation-name"),
      "forma-container-1",
    );
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(
      errors,
      await page.locator(".inline-error").allTextContents(),
    );
    throw e;
  } finally {
    await page.close();
  }
}
