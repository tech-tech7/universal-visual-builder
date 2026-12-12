import assert from "node:assert/strict";
import { exportedFiles, saved } from "./storage-browser.mjs";

const sample = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>LearnLab</title><link rel="stylesheet" href="styles.css"></head>
<body>
<header class="navbar"><a class="logo">Learn<span>Lab.</span></a></header>
<main>
<section class="hero"><h1>The Science of Learning</h1></section>
<section id="methods" class="section">
<div class="card-grid">
<article class="card"><h3>Active Recall</h3><p>One</p></article>
<article class="card"><h3>Spaced Repetition</h3><p>Two</p></article>
</div></section>
<section id="comparison"><blockquote>Learn by doing</blockquote>
<table><thead><tr><th>Method</th></tr></thead><tbody><tr><td>Retention</td></tr></tbody></table>
</section>
<div style="height: 900px"></div>
<section id="faq"><details><summary>Common questions</summary><p>Read this answer</p></details></section>
<form id="quiz-form"><fieldset><legend>Choose</legend><label class="option"><input type="radio">Active Recall</label></fieldset></form>
</main></body></html>`;

export async function checkAnonymousLayers(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const canvas = page.frameLocator("#canvas");
  const field = (name) => page.getByLabel(name, { exact: true });
  const tap = async (name) =>
    page.getByRole("button", { name, exact: true }).tap();
  const current = page.locator("#layerPath [aria-current]");
  try {
    await page.goto(base);
    await saved(page);
    await tap("Code");
    await field("Source editor").press("Control+a");
    await page.keyboard.insertText(sample);
    await tap("Design");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const heading = canvas.locator("article h3").nth(1);
    await heading.tap();
    assert.equal(await current.innerText(), "h3");
    assert.equal(await canvas.locator("article [id], article[id]").count(), 0);
    await page
      .locator("#layerPath button")
      .filter({ hasText: "article.card" })
      .tap();
    assert.equal(await current.innerText(), "article.card");
    await tap("Inspector");
    assert.equal(await field("Classes").inputValue(), "card");
    await tap("Inspector");
    await tap("Layers");
    await field("Find a layer").fill("Spaced Repetition");
    await page
      .locator(".layer-name")
      .filter({ hasText: "h3 · Spaced Repetition" })
      .tap();
    assert.equal(await current.innerText(), "h3");
    assert.equal((await exportedFiles(page))["index.html"], sample);
    await tap("Inspector");
    await field("Text").fill("New <title>");
    await field("Text").press("Tab");
    await tap("Inspector");
    assert.equal(await heading.innerText(), "New <title>");
    assert.equal(
      await canvas.locator("article h3").first().innerText(),
      "Active Recall",
    );
    assert.equal(
      (await exportedFiles(page))["index.html"],
      sample.replace("Spaced Repetition", "New &lt;title&gt;"),
    );
    await page.locator("#undo").tap();
    assert.equal(await heading.innerText(), "Spaced Repetition");
    await page.locator("#redo").tap();
    assert.equal(await heading.innerText(), "New <title>");
    await heading.tap();
    await tap("Inspector");
    await field("Font size").fill("26px");
    await field("Font size").press("Tab");
    await field("Text align").selectOption("center");
    await tap("Inspector");
    assert.equal(
      await heading.evaluate((n) => getComputedStyle(n).fontSize),
      "26px",
    );
    assert.equal(
      await heading.evaluate((n) => getComputedStyle(n).textAlign),
      "center",
    );
    await tap("Inspector");
    await field("HTML ID").fill("second-title");
    await tap("Add ID");
    assert.equal(await field("Font size").inputValue(), "26px");
    await field("Font size").fill("24px");
    await field("Font size").press("Tab");
    await tap("Inspector");
    assert.equal(
      await heading.evaluate((n) => getComputedStyle(n).fontSize),
      "24px",
    );
    for (const name of ["blockquote", "th", "td"]) {
      await canvas.locator(name).tap();
      assert.equal(await current.innerText(), name);
    }
    const session = await page.context().newCDPSession(page);
    const board = await page.locator("#canvas").boundingBox();
    const x = board.x + 60,
      y = board.y + board.height - 70;
    const swipe = (type, dy) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y: y - dy }],
      });
    await swipe("touchStart", 0);
    for (let dy = 12; dy <= 180; dy += 12) await swipe("touchMove", dy);
    await swipe("touchEnd", 180);
    // Wait until inertial scrolling stops before the next tap. Mobile Chromium
    // consumes taps during a fling to stop the viewport.
    await page.waitForFunction(() => {
      const offset = document.getElementById("canvas").contentWindow.scrollY;
      if (!offset) return false;
      if (window.swipeY !== offset) {
        window.swipeY = offset;
        window.lastScrollTime = performance.now();
      }
      return performance.now() - window.lastScrollTime > 180;
    });
    assert.equal(await current.innerText(), "td");
    await tap("Layers");
    await field("Find a layer").fill("Read this answer");
    await page
      .locator(".layer-name")
      .filter({ hasText: "Read this answer" })
      .tap();
    await canvas.locator("details p").waitFor();
    assert.equal(await current.innerText(), "p");
    await canvas.locator("legend").tap();
    assert.equal(await current.innerText(), "legend");
    await tap("Inspector");
    await field("HTML ID").fill("question");
    await tap("Add ID");
    await tap("Inspector");
    await saved(page);
    await page.reload();
    await canvas.locator("#question").waitFor({ state: "attached" });
    assert.equal(await heading.innerText(), "New <title>");
    const html = (await exportedFiles(page))["index.html"];
    assert.ok(html.includes("<details><summary>"));
    assert.ok(html.includes('<legend id="question">Choose</legend>'));
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(
      "Touch selection",
      await page.locator("#layerPath").innerText(),
      errors,
    );
    await page.screenshot({ path: "/tmp/forma-selection-failure.png" });
    throw e;
  } finally {
    await page.close();
  }
}
