import { $, btn, el } from "./ui.js";
import { layerName } from "./selection.js";

export const mobile = matchMedia("(max-width: 720px)");
export function closeDrawers() {
  for (const id of ["left", "right"]) $(id).classList.remove("drawer-open");
  for (const button of $("mobilePanels").children)
    button.setAttribute("aria-expanded", "false");
}

export function mobilePanels(openTab) {
  for (const title of ["Insert", "Layers", "Files", "Inspector"]) {
    const side = title === "Inspector" ? "right" : "left";
    const button = btn(title, () => {
      const open = button.getAttribute("aria-expanded") !== "true";
      closeDrawers();
      if (!open) return;
      const panel = $(side);
      if (panel.classList.contains("collapsed")) $(side + "Hide").click();
      if (side === "left") openTab(title);
      panel.classList.add("drawer-open");
      panel.scrollTop = 0;
      button.setAttribute("aria-expanded", "true");
      if (title === "Layers")
        panel.querySelector(".chosen")?.scrollIntoView({ block: "nearest" });
    });
    button.setAttribute("aria-controls", side);
    button.setAttribute("aria-expanded", "false");
    $("mobilePanels").append(button);
  }
  mobile.addEventListener("change", closeDrawers);
}

export function renderPath(index, ref, visual, choose) {
  const path = $("layerPath");
  path.replaceChildren();
  path.hidden = !visual;
  if (!visual) return;
  if (!ref || index.issues.length) {
    path.append(el("span", "Select an element to see its containers"));
    return;
  }
  const trail = [];
  for (let o = index.layers.get(ref); o; o = index.layers.get(o.parent))
    trail.push(o);
  for (const o of trail.reverse()) {
    if (path.childElementCount) path.append(el("span", "›"));
    const label = o.id ? "#" + o.id : layerName(o).split(" · ")[0];
    const button = btn(label, () => choose(o.ref));
    button.title = layerName(o);
    button.setAttribute("aria-label", "Select layer " + layerName(o));
    if (o.ref === ref) button.setAttribute("aria-current", "true");
    path.append(button);
  }
  path.scrollLeft = path.scrollWidth;
}

// Open collapsed details in the design projection only. Nested iframe scroll
// is independent of the stage scroll when zoomed in.
export function revealLayer(node) {
  if (!node || $("stage").hidden) return;
  for (
    let ancestor = node.parentElement;
    ancestor;
    ancestor = ancestor.parentElement
  )
    if (ancestor.localName === "details") ancestor.open = true;
  node.scrollIntoView({ block: "nearest", inline: "nearest" });
}
