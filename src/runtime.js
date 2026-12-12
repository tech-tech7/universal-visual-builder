// Exported as plain JavaScript in each generated application.
function mountComponents(root = document, stack = []) {
  for (const host of root.querySelectorAll("[data-instance]")) {
    const name = host.dataset.instance;
    const template = document.getElementById(name);
    if (
      !(template instanceof HTMLTemplateElement) ||
      stack.includes(name) ||
      host.shadowRoot
    )
      continue;
    const shadow = host.attachShadow({ mode: "open" });
    for (const style of document.querySelectorAll(
      'link[rel="stylesheet"], style',
    ))
      shadow.append(style.cloneNode(true));
    const copy = template.content.cloneNode(true);
    if (copy.firstElementChild) {
      Object.assign(copy.firstElementChild.style, {
        position: "relative",
        left: "auto",
        top: "auto",
        width: "100%",
        height: "100%",
      });
      if (
        host.hasAttribute("data-text") &&
        !copy.firstElementChild.children.length
      )
        copy.firstElementChild.textContent = host.dataset.text;
    }
    shadow.append(copy);
    mountComponents(shadow, [...stack, name]);
  }
}
function startWorkflows(list) {
  const states = new WeakMap();
  function handle(flow, event, root) {
    const source = event.composedPath().find((el) => el.id === flow.source);
    if (!source || source.getRootNode() !== root) return;
    if (
      ["pointerenter", "pointerleave"].includes(flow.event) &&
      event.target !== source
    )
      return;
    const target =
      root.getElementById(flow.target) || document.getElementById(flow.target);
    if (!target) return;
    const owner =
      flow.scope === "page"
        ? document
        : flow.scope === "object"
          ? source
          : root;
    if (!states.has(owner)) states.set(owner, new Map());
    const state = states.get(owner);
    const repeat = flow.repeat ?? 1;
    if (!Number.isInteger(repeat) || repeat < 1 || repeat > 100)
      throw Error("Repeat must be a whole number from 1 to 100.");
    for (let iteration = 1; iteration <= repeat; iteration++) {
      const previous = Number(state.get(flow.variable) ?? flow.initial ?? 0);
      if (flow.condition === "positive" && previous <= 0) return;
      if (flow.condition === "zero" && previous !== 0) return;
      if (flow.condition === "filled" && !source.value?.trim()) return;
      if (flow.condition === "empty" && source.value?.trim()) return;
      const amount = Number(flow.delta ?? 0);
      let value = previous + amount;
      if (flow.operation === "set") value = amount;
      if (flow.operation === "multiply") value = previous * amount;
      if (flow.operation === "divide") value = previous / amount;
      if (flow.operation === "remainder") value = previous % amount;
      if (!Number.isFinite(value))
        throw Error("Invalid number for " + flow.variable);
      if (flow.variable !== undefined || flow.action === "counter")
        state.set(flow.variable, value);
      switch (flow.action) {
        case "text":
          target.textContent = flow.value;
          break;
        case "counter":
          target.textContent = String(value);
          break;
        case "color":
          target.style.backgroundColor = flow.value;
          break;
        case "copy":
          target.textContent = source.value;
          break;
        case "toggle":
          target.hidden = !target.hidden;
          break;
        case "show":
          target.hidden = false;
          break;
        case "hide":
          target.hidden = true;
          break;
        case "call":
          flow.run(source, target, value, event);
          break;
      }
      if (typeof globalThis.formaWorkflowTrace === "function") {
        globalThis.formaWorkflowTrace({
          source: flow.source,
          target: flow.target,
          action: flow.action,
          event: flow.event,
          variable: flow.variable,
          scope: flow.scope ?? "instance",
          instance: root.host?.id,
          iteration,
          repeat,
          previous,
          value,
        });
      }
    }
  }
  function listen(root) {
    for (const flow of list) {
      const capture = ["pointerenter", "pointerleave"].includes(flow.event);
      root.addEventListener(
        flow.event,
        (event) => handle(flow, event, root),
        capture,
      );
    }
    // Non-composed events like change stay inside their component.
    for (const host of root.querySelectorAll("[data-instance]")) {
      if (host.shadowRoot) listen(host.shadowRoot);
    }
  }
  listen(document);
}
