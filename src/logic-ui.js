import { btn, choices, el, row, section, select } from "./ui.js";
import { functionEditor, valueField, makeStep } from "./step-editor.js";
import { readFlows } from "./workflows.js";
import {
  acceptsInput,
  acceptsText,
  removeFlow,
  saveInteraction,
} from "./interaction-edits.js";
const actions = {
  text: "Set text",
  counter: "Update a counter",
  color: "Set background",
  toggle: "Toggle visibility",
  copy: "Mirror input",
  show: "Show",
  hide: "Hide",
  call: "Run a function",
};
const events = {
  click: "Click",
  dblclick: "Double-click",
  pointerenter: "Pointer enters",
  pointerleave: "Pointer leaves",
  input: "While typing",
  change: "Value changes",
};
const conditions = {
  always: "Always",
  positive: "Number is positive",
  zero: "Number is zero",
  filled: "Input has text",
  empty: "Input is empty",
};
const functionRuntimeHash =
  "140366ffdf06d4ebeda75063cba9ecf9e1331c2f2cc6f25af94ec41e15f718a9";
const legacyHash =
  "71ef4ad95fca34a68d275cb7c5292ace9b9c9726bfe18aea078daa62af4f3061";
async function runtimeNotice(panel, files, runtime, apply) {
  const original = files["runtime.js"];
  if (original === runtime) return;
  const note = el("div", null, "warn");
  note.append(
    el(
      "p",
      "This project uses a different runtime.js. Check its supported actions in source.",
    ),
  );
  panel.append(note);
  if (!original || !crypto.subtle) return;
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(original),
  );
  const hash = Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (![legacyHash, functionRuntimeHash].includes(hash)) return;
  note.replaceChildren(
    el(
      "p",
      "Update the original runtime.js for loop nodes, new math operations and runtime traces. Undo restores the previous file.",
    ),
    btn(
      "Update workflow runtime",
      () => apply({ ...files, "runtime.js": runtime }),
      "outline",
    ),
  );
  return hash;
}
function accessibleTargets(objects, source) {
  return objects.filter(
    (o) => !o.definition || o.definition === source?.definition,
  );
}
function recommendedTarget(objects, source) {
  const targets = accessibleTargets(objects, source);
  const other = targets.filter((o) => o !== source && acceptsText(o));
  return (
    other.find((o) => ["p", "span", "label"].includes(o.tag)) ||
    other[0] ||
    source
  );
}
function newFlow(objects, source, modern) {
  const target = recommendedTarget(objects, source);
  const field = acceptsInput(source);
  return {
    source: source.id,
    event: field ? "input" : "click",
    target: target.id,
    action: acceptsText(target) ? (field && modern ? "copy" : "text") : "color",
    condition: "always",
    value: acceptsText(target) ? "Hello" : "#6551c9",
  };
}
function options(values, current) {
  const pairs = Object.entries(values);
  if (current != null && !Object.hasOwn(values, current))
    pairs.unshift([current, current + " · check source"]);
  return pairs;
}
export function workflowTitle(flow) {
  return (
    (events[flow.event] || flow.event) +
    " → " +
    (flow.action === "call"
      ? flow.run + "()"
      : actions[flow.action] || flow.action)
  );
}
export async function logicPanel({
  blocks,
  panel,
  inspector,
  ix,
  files,
  selected,
  editAt,
  runtime,
  commit,
  source,
  canvas,
  test,
}) {
  inspector.replaceChildren();
  panel.replaceChildren();
  const workspace = el("div", null, "logic-workspace");
  panel.append(workspace);
  const title = el("div", null, "logic-title");
  title.append(
    el("h2", "Interactions"),
    btn("JavaScript blocks", blocks, "outline", "code"),
    btn("Back to canvas", canvas, "outline", "design"),
  );
  workspace.append(title);
  let flows;
  try {
    flows = readFlows(ix);
  } catch (e) {
    workspace.append(
      el("p", e.message, "warn"),
      btn("Edit JavaScript", () => source(0), "outline"),
    );
    return;
  }
  const { entries, functions } = flows;
  const latest = files["runtime.js"] === runtime;
  const notice = el("div"),
    composer = el("div", null, "composer"),
    list = el("div", null, "interaction-list");
  const error = el("p", null, "warn");
  error.hidden = true;
  error.setAttribute("role", "alert");
  function attempt(change) {
    try {
      change();
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      error.scrollIntoView({ block: "nearest" });
    }
  }
  workspace.append(notice, composer, error, list);
  const modern =
    latest ||
    (await runtimeNotice(notice, files, runtime, (next) =>
      attempt(() => commit(next)),
    )) === functionRuntimeHash;
  if (!workspace.isConnected) return;
  const objects = [...ix.objects.values()].filter(
    (o) => !["template", "script", "style"].includes(o.tag),
  );
  const current = objects.find((o) => o.id === selected) || objects[0];
  const local = entries.filter(
    (e) =>
      ix.objects.has(e.flow.source) ||
      (!ix.pagesById.has(e.flow.source) &&
        (!ix.pagesById.has(e.flow.target) || ix.objects.has(e.flow.target))),
  );
  if (!objects.length) {
    composer.append(
      el(
        "p",
        "Choose a shape, field or button on the canvas to attach an event.",
        "hint",
      ),
      btn("Open canvas", canvas, "primary"),
    );
  }
  function compose(entry) {
    if (!current) return;
    let flow = entry ? { ...entry.flow } : newFlow(objects, current, modern);
    let definition = null;
    let pristine = !entry;
    let choice = flow.run || "";
    const drafts = new Map();
    let portsOpen = false;
    function draw() {
      composer.replaceChildren();
      error.hidden = true;
      const origin = ix.objects.get(flow.source),
        field = acceptsInput(origin);
      const targets = accessibleTargets(objects, origin);
      const selectObject = (label, items, key, change) => {
        const pairs = items.map((o) => [o.id, o.id + " · " + o.tag]);
        if (!items.some((o) => o.id === flow[key]))
          pairs.unshift([flow[key], "Missing · " + flow[key]]);
        return select(label, pairs, flow[key], change);
      };
      const triggerOptions = { ...events },
        available = { ...actions },
        when = { ...conditions };
      if (!field) {
        delete triggerOptions.input;
        delete triggerOptions.change;
        delete available.copy;
        delete when.filled;
        delete when.empty;
      }
      if (!modern) {
        for (const key of ["call", "show", "hide", "copy"])
          delete available[key];
        delete triggerOptions.pointerleave;
        for (const key of ["zero", "filled", "empty"]) delete when[key];
      }
      const heading = el("div", null, "logic-title");
      heading.append(el("strong", entry ? "Edit workflow" : "New workflow"));
      heading.classList.add("workflow-bar");
      if (entry) heading.append(btn("Cancel edit", () => compose(), "outline"));
      composer.append(heading);
      const trigger = section(
        "When",
        row(
          selectObject("When object", objects, "source", (id) => {
            const next = ix.objects.get(id);
            const suggested = newFlow(objects, next, modern);
            if (pristine) flow = suggested;
            else {
              flow.source = id;
              if (
                !acceptsInput(next) &&
                ["input", "change"].includes(flow.event)
              )
                flow.event = "click";
              if (
                !acceptsInput(next) &&
                ["empty", "filled"].includes(flow.condition)
              )
                flow.condition = "always";
              if (
                !accessibleTargets(objects, next).some(
                  (o) => o.id === flow.target,
                )
              )
                flow.target = suggested.target;
            }
            draw();
          }),
          select(
            "Event",
            options(triggerOptions, flow.event),
            flow.event,
            (v) => (flow.event = v),
          ),
          select(
            "Condition",
            options(when, flow.condition),
            flow.condition || "always",
            (v) => {
              flow.condition = v;
              draw();
            },
          ),
        ),
      );
      const condition = trigger.querySelector(
        '[aria-label="Condition"]',
      ).parentElement;
      const gate = section("Condition", row(condition));
      if (latest) {
        const times = valueField(
          "Repeat",
          flow.repeat ?? 1,
          (v) => (flow.repeat = v),
          "number",
        );
        times.lastElementChild.min = 1;
        times.lastElementChild.max = 100;
        gate.lastElementChild.append(times);
        gate.append(
          el("small", "Check before every iteration · 1–100 passes", "hint"),
        );
      }
      const then = section(
        "Then",
        row(
          selectObject(
            "Target object",
            targets,
            "target",
            (id) => (flow.target = id),
          ),
          select(
            "Action",
            options(available, flow.action),
            flow.action,
            (v) => {
              const previous = flow.action;
              flow.action = v;
              if (v === "color" && !CSS.supports("color", flow.value || ""))
                flow.value = "#6551c9";
              if (v === "text" && previous === "color") flow.value = "Hello";
              if (
                ["counter", "copy", "text"].includes(v) &&
                !acceptsText(ix.objects.get(flow.target))
              )
                flow.target =
                  recommendedTarget(objects, origin)?.id || flow.target;
              if (["counter", "call"].includes(v) && !flow.variable)
                flow.delta = 1;
              draw();
            },
          ),
        ),
      );
      composer.append(trigger, gate);
      const usesNumber =
        ["counter", "call"].includes(flow.action) ||
        ["positive", "zero"].includes(flow.condition) ||
        flow.variable !== undefined;
      if (usesNumber) {
        const state = section(
          "Number",
          row(
            valueField(
              "State variable",
              flow.variable ?? "counter",
              (v) => (flow.variable = v.trim()),
            ),
            valueField(
              "Initial number",
              flow.initial ?? 0,
              (v) => (flow.initial = v),
              "number",
            ),
          ),
        );
        const controls = row();
        if (modern)
          controls.append(
            select(
              "Operation",
              [
                ["add", "Add"],
                ["multiply", "Multiply by"],
                ...(latest
                  ? [
                      ["divide", "Divide by"],
                      ["remainder", "Remainder"],
                    ]
                  : []),
                ["set", "Set to"],
              ],
              flow.operation ?? "add",
              (v) => (flow.operation = v),
            ),
          );
        controls.append(
          valueField(
            "Change by",
            flow.delta ?? (flow.action === "counter" ? 1 : 0),
            (v) => (flow.delta = v),
            "number",
          ),
        );
        if (modern)
          controls.append(
            select(
              "State scope",
              [
                ["instance", "Component or page"],
                ["object", "This object"],
                ["page", "Whole page"],
              ],
              flow.scope ?? "instance",
              (v) => (flow.scope = v),
            ),
          );
        state.append(controls);
        composer.append(state);
      }
      composer.append(then);
      if (objects.length > 1)
        connectObjects(
          composer,
          trigger,
          then,
          objects,
          targets,
          () => portsOpen,
          (v) => (portsOpen = v),
        );
      definition = null;
      if (flow.action === "text" || flow.action === "color") {
        then.append(
          valueField(
            flow.action === "text" ? "Text to display" : "Background color",
            flow.value ?? "",
            (v) => (flow.value = v),
            flow.action === "color" ? "paint" : "text",
          ),
        );
      }
      if (flow.action === "call") {
        const names = [...functions.keys()];
        then.append(
          select(
            "Function",
            [["", "Create a function"], ...choices(names)],
            choice,
            (v) => {
              choice = v;
              draw();
            },
          ),
        );
        const original = functions.get(choice);
        if (choice && !original)
          then.append(
            el(
              "p",
              "Missing function. Select another or repair app.js.",
              "warn",
            ),
          );
        else if (original && !original.steps)
          then.append(
            el("p", "Custom function. Edit its body in JavaScript.", "hint"),
          );
        else {
          if (!drafts.has(choice)) {
            let name = choice || "updateResult";
            for (let i = 2; !choice && functions.has(name); i++)
              name = "updateResult" + i;
            drafts.set(choice, {
              name,
              original,
              steps: original
                ? structuredClone(original.steps)
                : [makeStep("count")],
            });
          }
          definition = drafts.get(choice);
          functionEditor(
            then,
            definition,
            entries.filter((e) => e.flow.run === choice).length,
          );
        }
        if (original)
          then.append(
            btn(
              "View function",
              () => source(original.start, original.end),
              "outline",
            ),
          );
      }
      function candidate() {
        const next = { ...flow };
        if (usesNumber) {
          next.variable ??= "counter";
          next.initial ??= 0;
          next.delta ??= next.action === "counter" ? 1 : 0;
          if (!next.variable) throw Error("Name the number variable.");
        }
        if (next.action === "call") next.run = definition?.name || choice;
        else delete next.run;
        if (next.action === "color" && !CSS.supports("color", next.value))
          throw Error("Enter a CSS color, such as #6551c9.");
        for (const step of definition?.steps || [])
          if (
            ["color", "background"].includes(step.action) &&
            !CSS.supports("color", step.value)
          )
            throw Error("Enter a CSS color for the step.");
        if (next.action === "text") next.value ??= "";
        if (!entry && !["text", "color"].includes(next.action))
          delete next.value;
        return saveInteraction(files, next, definition, entry, ix.page);
      }
      heading.append(
        btn(
          "Test workflow",
          () => attempt(() => test(candidate())),
          "outline",
          "play",
        ),
        btn(
          entry ? "Save workflow" : "Add workflow",
          () => attempt(() => commit(candidate(), flow.source)),
          "primary",
          "logic",
        ),
      );
      const summary = el("div", null, "workflow-description");
      const details = el("div", null, "stack");
      function describe() {
        const target = ix.objects.get(flow.target);
        const event = events[flow.event] || flow.event;
        const number = flow.variable ?? "counter";
        const op =
          { set: "=", multiply: "×", divide: "÷", remainder: "%" }[
            flow.operation
          ] || "+";
        const value = flow.delta ?? (flow.action === "counter" ? 1 : 0);
        summary.replaceChildren(el("strong", event + " · " + flow.source));
        if (flow.condition && flow.condition !== "always")
          summary.append(
            el("span", conditions[flow.condition] || flow.condition),
          );
        if (flow.repeat > 1)
          summary.append(el("span", "Repeat × " + flow.repeat));
        if (usesNumber)
          summary.append(el("span", number + " " + op + " " + value));
        summary.append(
          el(
            "strong",
            (flow.action === "call"
              ? (definition?.name || choice) + "()"
              : actions[flow.action] || flow.action) +
              " → " +
              flow.target,
          ),
        );
        details.replaceChildren();
        if (!target || !origin)
          details.append(
            el("p", "Reconnect missing objects before saving.", "warn"),
          );
        else if (
          ["counter", "copy", "text"].includes(flow.action) &&
          !acceptsText(target)
        )
          details.append(
            el(
              "p",
              "Choose a text target to keep nested elements intact.",
              "warn",
            ),
          );
        if (usesNumber) {
          const related = local.filter(
            (e) => e !== entry && e.flow.variable === number,
          );
          if (related.length)
            details.append(
              el(
                "p",
                "Other workflows using " +
                  number +
                  " · " +
                  related.map((e) => e.flow.source).join(", "),
                "hint",
              ),
            );
        }
      }
      composer.oninput = (e) => {
        if (e.target.getAttribute("aria-label") !== "When object")
          pristine = false;
        queueMicrotask(describe);
      };
      composer.onchange = () => queueMicrotask(describe);
      const links = el("div", null, "stack");
      for (const e of local)
        links.append(
          btn(
            e.flow.source + " · " + workflowTitle(e.flow),
            () => compose(e),
            entry === e ? "active" : "",
            "logic",
          ),
        );
      inspector.replaceChildren(
        section("Current interaction", summary, details),
      );
      if (local.length) inspector.append(section("Edit a workflow", links));
      describe();
    }
    draw();
    panel.scrollTop = 0;
  }
  compose(local.find((e) => e.start === editAt));
  if (local.length) list.append(el("h3", "Page workflows"));
  for (const entry of local) {
    const { flow, start, end } = entry;
    const card = el("div", null, "workflow-item");
    const description = el("div");
    description.append(
      el("strong", workflowTitle(flow)),
      el("div", flow.source + " → " + flow.target, "mono"),
    );
    if (!ix.objects.has(flow.source) || !ix.objects.has(flow.target))
      description.append(
        el("small", "Missing object · reconnect or remove", "warn"),
      );
    if (flow.action === "call" && !functions.has(flow.run))
      description.append(
        el("small", "Check the function declaration in app.js.", "warn"),
      );
    card.append(
      description,
      btn("Edit", () => compose(entry), "outline"),
      btn("Source", () => source(start, end), "outline"),
      btn(
        "Remove",
        () => attempt(() => commit(removeFlow(files, entry, ix.page))),
        "outline",
      ),
    );
    list.append(card);
  }
}

// Wiring a node uses the same change handlers and validation as the compact
// editor. No second graph or detached workflow draft is persisted.
function connectObjects(
  composer,
  trigger,
  then,
  objects,
  targets,
  opened,
  remember,
) {
  const graph = el("details", null, "wire-objects");
  const nodes = el("div", null, "object-nodes");
  const info = el(
    "p",
    "Choose or drag an object, then connect its event or action port.",
    "hint",
  );
  info.setAttribute("role", "status");
  graph.append(el("summary", "Connect object nodes"), info, nodes);
  graph.open = opened();
  graph.ontoggle = () => {
    if (graph.isConnected) remember(graph.open);
  };
  composer.insertBefore(graph, trigger);
  const type = "application/x-forma-object";
  let chosen;
  const ports = [];
  function selectObject(o) {
    chosen = o;
    for (const b of nodes.children)
      b.setAttribute("aria-pressed", String(b.dataset.object === o.id));
    info.textContent = o.id + " selected · choose a compatible port.";
    for (const { button, valid } of ports) button.disabled = !valid(o.id);
  }
  for (const o of objects) {
    const b = btn(o.id, () => selectObject(o), "object-node", "box");
    b.dataset.object = o.id;
    b.draggable = true;
    b.ondragstart = (e) => {
      e.dataTransfer.setData(type, o.id);
      selectObject(o);
    };
    nodes.append(b);
  }
  function port(host, label, title, allowed) {
    const field = host.querySelector('[aria-label="' + label + '"]');
    const valid = (id) => allowed.some((o) => o.id === id);
    function connect(id) {
      if (!valid(id)) return;
      remember(true);
      field.value = id;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
      info.textContent = "Connected " + id + " · " + title;
    }
    const button = btn(title, () => connect(chosen?.id), "connect-port");
    button.disabled = true;
    ports.push({ button, valid });
    host.querySelector("h3").append(button);
    host.ondragover = (e) => {
      if (e.dataTransfer.types.includes(type) && valid(chosen?.id)) {
        e.preventDefault();
        host.classList.add("connecting");
      }
    };
    host.ondragleave = () => host.classList.remove("connecting");
    host.ondrop = (e) => {
      host.classList.remove("connecting");
      if (!e.dataTransfer.types.includes(type)) return;
      e.preventDefault();
      connect(e.dataTransfer.getData(type));
    };
  }
  port(trigger, "When object", "Connect event", objects);
  port(then, "Target object", "Connect action", targets);
}
