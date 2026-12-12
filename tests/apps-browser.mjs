import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { saved } from "./storage-browser.mjs";
import { openArchive } from "../src/project.js";

const theme =
  "* { box-sizing: border-box; }\nbody { background: #f2f3ed; color: #133831; font: 16px/1.5 system-ui; margin: 0; padding: clamp(16px, 5vw, 72px); }\nmain { max-width: 680px; margin: auto; background: white; padding: clamp(16px, 5vw, 44px); border-radius: 24px; }\nh1 { margin: 8px 0 24px; line-height: 1.1; font-size: clamp(28px, 5vw, 44px); }\nsmall { font-weight: 700; color: #497462; letter-spacing: .14em; }\nlabel { font-weight: 600; display: grid; gap: 6px; }\ninput, select, button { font: inherit; min-width: 0; border-radius: 10px; border: 1px solid #bdcfc8; padding: 10px; background: white; color: inherit; }\nbutton { background: #175645; color: white; cursor: pointer; }\nbutton:hover { background: #29745e; }\nform, .grid {display: grid; grid-template-columns: repeat(2,minmax(0,1fr));gap: 14px;}\n#summary { background: #e7f6de; padding: 18px; border-radius: 10px; font-size: 20px; font-weight: 650; }\n@media(max-width:520px){ form, .grid {grid-template-columns: 1fr;} }";
const quote = {
  name: "studio-quote",
  title: "Studio quote",
  html: '<small>FREELANCE · ESTIMATOR</small><h1 id="heading">Project quote</h1><div class="grid" id="fields"><label>Hours<input id="hours" type="number" min="0" step="any" value="8" required></label><label>Hourly rate ($)<input id="rate" type="number" min="0" step="any" value="75" required></label><label>Expenses ($)<input id="cost" type="number" min="0" step="any" value="50" required></label><label>Tax (%)<input id="tax" type="number" min="0" max="100" step="any" value="10" required></label></div><p id="summary" aria-live="polite">Total</p><p>Includes billable hours, expenses and sales tax.</p>',
  heading: "Estimate a project",
  js: '// Recalculate on every edit.\nconst fields = document.getElementById("fields");\nconst amount = id => document.getElementById(id).valueAsNumber;\nfunction update() {\n  const invalid = fields.querySelector(":invalid");\n  const label = invalid ? "Check the highlighted numbers" : "$" + price(amount("hours"), amount("rate"), amount("cost"), amount("tax")).toFixed(2);\n}\n',
  async build({ block, select, body, program }) {
    await block("Function", {
      Name: "price",
      Parameters: "hours, rate, expenses, tax",
    });
    await body("function price");
    await block("Variable", {
      Name: "subtotal",
      "Initial value": "hours * rate + expenses",
    });
    await block("Return", { Expression: "subtotal * (1 + tax / 100)" });
    await body("function update");
    await block("Display", { "Element ID": "summary", Expression: "label" });
    await program();
    await block("Event", {
      "Element ID": "fields",
      "Event type": "input",
      Handler: "update",
    });
    await block("Call", { "Function or method": "update" });
  },
  async run(frame) {
    const summary = frame.locator("#summary");
    assert.equal(await summary.innerText(), "$715.00");
    await frame.locator("#hours").fill("-1");
    assert.match(await summary.innerText(), /Check/);
    await frame.locator("#hours").fill("2");
    assert.equal(await summary.innerText(), "$220.00");
  },
};
const tasks = {
  name: "local-tasks",
  title: "Local tasks",
  heading: "Today's work",
  html: '<small>PERSONAL · QUEUE</small><h1 id="heading">Tasks</h1><form id="entry"><label>New task<input id="draft" required maxlength="120"></label><button type="submit">Add task</button></form><p id="summary" aria-live="polite"></p><label>View<select id="filter"><option>All</option><option>Open</option><option>Done</option></select></label><ul id="tasks"></ul><p id="persistence">Saved in this browser.</p>',
  css: "\n#entry { align-items: end; }\nul { list-style: none; padding: 0; }\nli { display:flex; gap: 8px; align-items:center; margin: 12px 0; }\nli input[type=text] { flex:1; }\nli input:checked + input { text-decoration: line-through; }\nli button {background:#f9ece2;color:#883721; font-size:13px;}\nli button:hover{background:#fad8bd}",
  js: '// Storage is unavailable inside the isolated Preview.\nconst byId = id => document.getElementById(id);\nlet tasks = [];\ntry { tasks = JSON.parse(localStorage.getItem("formaTasks")) || []; } catch { byId("persistence").textContent = "Preview only · changes stay in memory."; }\nfunction render() {\n  const list = byId("tasks");\n  list.replaceChildren();\n  const filter = byId("filter").value;\n  for (const item of tasks) {\n    if (filter !== "All" && item.done !== (filter === "Done")) continue;\n    const row = document.createElement("li");\n    const check = document.createElement("input");\n    check.type = "checkbox"; check.checked = item.done;\n    check.setAttribute("aria-label", "Complete " + item.title);\n    check.onchange = () => { item.done = check.checked; render(); };\n    const label = document.createElement("input");\n    label.type = "text"; label.value = item.title; label.maxLength = 120; label.setAttribute("aria-label","Edit task");\n    label.onchange = () => { item.title = label.value.trim() || item.title; render(); };\n    const remove = document.createElement("button");\n    remove.textContent = "Delete";\n    remove.onclick = () => { tasks = tasks.filter(t => t !== item); render(); };\n    row.append(check, label, remove); list.append(row);\n  }\n  try { localStorage.setItem("formaTasks", JSON.stringify(tasks)); } catch { byId("persistence").textContent = "Changes stay in memory."; }\n}\nfunction add(event) {\n  event.preventDefault();\n  const title = byId("draft").value.trim();\n  if (!title) return;\n  tasks.push({title, done:false});\n  byId("draft").value = "";\n  render();\n}\n',
  async build({ block, body, program }) {
    await body("function render");
    await block("Display", {
      "Element ID": "summary",
      Expression:
        'tasks.filter(t => !t.done).length + " open of " + tasks.length',
    });
    await program();
    await block("Event", {
      "Element ID": "entry",
      "Event type": "submit",
      Handler: "add",
    });
    await block("Event", {
      "Element ID": "filter",
      "Event type": "change",
      Handler: "render",
    });
    await block("Call", { "Function or method": "render" });
  },
  async run(frame, standalone) {
    const input = frame.locator("#draft"),
      list = frame.locator("#tasks li");
    for (const t of ["Review brief", "Buy supplies"]) {
      await input.fill(t);
      await input.press("Enter");
    }
    assert.equal(await list.count(), 2);
    await frame.getByLabel("Edit task").first().fill("Review notes");
    await frame.getByLabel("Edit task").first().press("Tab");
    await list.first().locator('input[type="checkbox"]').check();
    assert.equal(await frame.locator("#summary").innerText(), "1 open of 2");
    await frame.locator("#filter").selectOption({ label: "Open" });
    assert.equal(await list.count(), 1);
    await list.getByRole("button").click();
    assert.equal(await list.count(), 0);
    await frame.locator("#filter").selectOption({ label: "Done" });
    if (standalone) await frame.reload();
    assert.equal(
      await frame.getByLabel("Edit task").inputValue(),
      "Review notes",
    );
  },
};

export function blockControls(page) {
  const field = (name) => page.getByLabel(name, { exact: true });
  const click = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true }).click();
  async function block(kind, values) {
    await field("Block kind").selectOption(kind);
    for (const [name, value] of Object.entries(values)) {
      const control = page
        .locator("#inspector")
        .getByLabel(name, { exact: true });
      if (await control.evaluate((n) => n.tagName === "SELECT"))
        await control.selectOption(value);
      else await control.fill(value);
    }
    await click("Review block");
    await click("Apply block");
  }
  async function body(title) {
    const button = page
      .locator(".block-title")
      .filter({ hasText: title })
      .first();
    await button.click();
    await button
      .locator("../..")
      .locator(".block-title")
      .filter({ hasText: "Statements ·" })
      .first()
      .click();
  }
  const program = () => click("Program", page.locator(".block-tree"));
  return { block, body, program };
}

export async function checkApps(browser, base, root) {
  for (const app of [quote, tasks]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const field = (name) => page.getByLabel(name, { exact: true });
    const click = (name, scope = page) =>
      scope.getByRole("button", { name, exact: true }).click();
    const canvas = page.frameLocator("#canvas");
    async function replace(path, code) {
      await click(path, page.locator("#fileTabs"));
      await field("Source editor").press("Control+a");
      await page.keyboard.insertText(code);
    }
    try {
      await page.goto(base);
      await page.locator("#newProject").click();
      await page.locator("#modalContent input").first().fill(app.title);
      await click("Create blank project");
      await click("Split");
      await replace(
        "index.html",
        '<!doctype html>\n<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
          app.title +
          '</title><link rel="stylesheet" href="styles.css"></head><body>\n<main id="main">' +
          app.html +
          '</main>\n<script defer src="app.js"></script></body></html>',
      );
      await replace("styles.css", theme + (app.css || ""));
      await replace("app.js", app.js);
      await canvas.locator("#heading").click();
      await field("Text").fill(app.heading);
      await field("Text").press("Tab");
      assert.equal(await canvas.locator("#heading").innerText(), app.heading);
      await click("Logic");
      await click("JavaScript blocks");
      await app.build(blockControls(page));
      await page.locator("#undo").click();
      await page.locator("#redo").click();
      await click("Preview");
      await app.run(
        page.frameLocator('iframe[title="Running application"]'),
        false,
      );
      await click("Close dialog");
      await saved(page);
      await page.reload();
      assert.equal(await canvas.locator("#heading").innerText(), app.heading);
      const download = page.waitForEvent("download");
      await page.locator("#export").click();
      const bytes = await readFile(await (await download).path());
      const { files } = await openArchive(bytes);
      assert.ok(files["app.js"].startsWith(app.js.slice(0, 25)));
      if (process.env.SAVE_APPS)
        await writeFile(join("examples", app.name + ".zip"), bytes);
      const dir = join(root, app.name);
      await mkdir(dir);
      for (const [path, data] of Object.entries(files))
        await writeFile(join(dir, path), data);
      await page.setViewportSize({ width: 390, height: 850 });
      await page.goto(base + "/export/" + app.name + "/");
      await app.run(page, true);
      assert.ok(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
      assert.deepEqual(errors, []);
    } catch (error) {
      console.error(
        app.name,
        errors,
        await page.locator("#inspector .inline-error").allTextContents(),
      );
      throw error;
    } finally {
      await page.close();
    }
  }
}
