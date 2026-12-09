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
  const state = Object.create(null);
  for (const flow of list) {
    document.addEventListener(flow.event, (event) => {
      const source = event.composedPath().find((el) => el.id === flow.source);
      if (!source) return;
      const value = Number(state[flow.variable] ?? flow.initial ?? 0);
      if (flow.condition === "positive" && value <= 0) return;
      state[flow.variable] = value + Number(flow.delta || 0);
      const target =
        source.getRootNode().getElementById(flow.target) ||
        document.getElementById(flow.target);
      if (!target) return;
      if (flow.action === "text") target.textContent = flow.value;
      if (flow.action === "counter")
        target.textContent = String(state[flow.variable]);
      if (flow.action === "color") target.style.backgroundColor = flow.value;
      if (flow.action === "toggle") target.hidden = !target.hidden;
    });
  }
}
