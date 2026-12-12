import { HTML, editable, uniqueId, patch, setManyStyles } from "./source.js";
import { attribute } from "./objects.js";
import { newKeyAttribute } from "./documents.js";
import { applyRanges } from "./module-source.js";
import { px } from "./geometry.js";
import { el, btn } from "./ui.js";

export function unlockable(ix, id) {
  for (let o = ix.objects.get(id); o; o = ix.objects.get(o.parent)) {
    if (o.attrs["data-locked"] === "true") return false;
  }
  return true;
}
export function visibility(files, id, page = HTML) {
  const o = editable(files, page).objects.get(id),
    loc = o.loc.attrs?.hidden;
  if (!loc) return attribute(files, id, "hidden", "", page);
  const source = files[page];
  const start =
    source[loc.startOffset - 1] === " " ? loc.startOffset - 1 : loc.startOffset;
  return { ...files, [page]: patch(source, start, loc.endOffset, "") };
}
const containers = new Set([
  "div",
  "section",
  "article",
  "main",
  "header",
  "footer",
  "nav",
  "aside",
  "form",
  "li",
  "figure",
]);
export function canContain(o) {
  return o?.loc.endTag && containers.has(o.tag) && !o.attrs["data-instance"];
}
export function shiftLayer(files, id, target, zone, page = HTML) {
  const ix = editable(files, page),
    o = ix.objects.get(id),
    dest = ix.objects.get(target);
  if (!o || id === target || (!dest && target))
    throw Error("Choose a different destination.");
  if (!unlockable(ix, id) || !unlockable(ix, target))
    throw Error("Unlock this layer first.");
  const parent = zone === "inside" ? dest : ix.objects.get(dest.parent);
  if (parent && !canContain(parent)) throw Error("Drop into a container.");
  if (
    o.definition ||
    o.tag === "template" ||
    dest?.definition ||
    parent?.definition
  )
    throw Error("Edit template structure in source.");
  const at =
    zone === "inside"
      ? (parent?.loc || ix.body.sourceCodeLocation).endTag.startOffset
      : zone === "before"
        ? dest.loc.startOffset
        : dest.loc.endOffset;
  const { startOffset: start, endOffset: end } = o.loc;
  if (at > start && at < end) throw Error("A layer cannot contain its parent.");
  const source = files[page],
    fragment = source.slice(start, end);
  const html = applyRanges(source, [
    { start, end, text: "" },
    { start: at, end: at, text: "\n" + fragment + "\n" },
  ]);
  const next = { ...files, [page]: html };
  const parentId = parent?.id ?? null;
  if (editable(next, page).objects.get(id)?.parent !== parentId)
    throw Error("This parent does not accept the selected HTML element.");
  if (parentId === o.parent) return next;
  return setManyStyles(
    next,
    [
      [
        id,
        { position: parent ? "relative" : "absolute", left: "0px", top: "0px" },
      ],
    ],
    page,
  );
}
export function groupLayers(files, boxes, layout, page = HTML) {
  const ix = editable(files, page),
    id = uniqueId(ix, "group");
  const members = boxes
    .map((b) => ix.objects.get(b.id))
    .sort((a, b) => a.loc.startOffset - b.loc.startOffset);
  if (
    !members.length ||
    members.some(
      (o) =>
        o.node.parentNode !== members[0].node.parentNode ||
        o.definition ||
        o.tag === "template" ||
        !unlockable(ix, o.id),
    )
  )
    throw Error("Choose unlocked siblings in the same container.");
  const parent = members[0].node.parentNode;
  if (
    parent.tagName !== "body" &&
    !canContain(ix.objects.get(members[0].parent))
  )
    throw Error("Group items under a container.");
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y));
  const w = Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h = Math.max(...boxes.map((b) => b.y + b.h)) - y;
  const source = files[page],
    fragments = members.map((o) =>
      source.slice(o.loc.startOffset, o.loc.endOffset),
    );
  const markup =
    '<div id="' +
    id +
    '" ' +
    newKeyAttribute() +
    ">\n" +
    fragments.join("\n") +
    "\n</div>";
  const next = {
    ...files,
    [page]: applyRanges(
      source,
      members.map((o, i) => ({
        start: o.loc.startOffset,
        end: o.loc.endOffset,
        text: i ? "" : markup,
      })),
    ),
  };
  const free = layout === "free";
  const props = {
    position: boxes[0].position === "relative" ? "relative" : "absolute",
    left: px(x),
    top: px(y),
    width: px(w),
    height: free ? px(h) : "auto",
  };
  if (!free)
    Object.assign(props, {
      display: "flex",
      "flex-direction": layout,
      gap: "12px",
      "max-width": "100%",
      "flex-wrap": "wrap",
    });
  return {
    id,
    files: setManyStyles(
      next,
      [
        [id, props],
        ...boxes.map((b) => [
          b.id,
          {
            position: free ? "absolute" : "relative",
            left: px(free ? b.x - x : 0),
            top: px(free ? b.y - y : 0),
          },
        ]),
      ],
      page,
    ),
  };
}

export function layerPanel(ix, selected, state, actions) {
  selected = new Set(selected);
  const rows = new Map();
  actions.onReady((next) => {
    for (const id of selected)
      if (!next.has(id)) rows.get(id)?.classList.remove("chosen");
    for (const id of next) rows.get(id)?.classList.add("chosen");
    selected = new Set(next);
  });
  const panel = el("div", null, "layer-tree");
  const search = el("input");
  search.type = "search";
  search.placeholder = "Find a layer";
  search.value = state.search;
  search.setAttribute("aria-label", "Find a layer");
  const list = el("div");
  panel.append(search, list);
  function dropZone(node, id, inside) {
    function zone(event) {
      if (!id) return "inside";
      const rect = node.getBoundingClientRect(),
        fraction = (event.clientY - rect.top) / rect.height;
      return inside && fraction > 0.27 && fraction < 0.73
        ? "inside"
        : fraction < 0.5
          ? "before"
          : "after";
    }
    node.ondragover = (e) => {
      e.preventDefault();
      node.dataset.drop = zone(e);
    };
    node.ondragleave = () => delete node.dataset.drop;
    node.ondrop = (e) => {
      e.preventDefault();
      delete node.dataset.drop;
      const item = e.dataTransfer.getData("text/x-forma-layer");
      if (item) actions.drop(item, id, zone(e));
    };
  }
  function render() {
    const q = search.value.trim().toLowerCase();
    state.search = search.value;
    rows.clear();
    list.replaceChildren();
    const folders = new Set(),
      visible = new Set();
    for (const o of ix.objects.values()) {
      if (o.parent) folders.add(o.parent);
      if (
        q &&
        (o.id + " " + o.tag + " " + (o.attrs.class || ""))
          .toLowerCase()
          .includes(q)
      ) {
        for (let n = o; n && !visible.has(n.id); n = ix.objects.get(n.parent))
          visible.add(n.id);
      }
    }
    const root = el("div", "Artboard", "layer-root");
    dropZone(root, "", true);
    list.append(root);
    const hidden = new Set(),
      depth = new Map();
    for (const o of ix.objects.values()) {
      if (q && !visible.has(o.id)) continue;
      if (!q && (hidden.has(o.parent) || state.closed.has(o.parent))) {
        hidden.add(o.id);
        continue;
      }
      const level = (depth.get(o.parent) ?? -1) + 1;
      depth.set(o.id, level);
      const item = el(
        "div",
        null,
        "layer" + (selected.has(o.id) ? " chosen" : ""),
      );
      rows.set(o.id, item);
      item.style.paddingLeft = Math.min(level, 5) * 10 + "px";
      item.draggable = unlockable(ix, o.id);
      item.ondragstart = (e) =>
        e.dataTransfer.setData("text/x-forma-layer", o.id);
      dropZone(item, o.id, canContain(o));
      const closed = state.closed.has(o.id);
      const fold = btn(closed ? "›" : "⌄", () => {
        if (closed) state.closed.delete(o.id);
        else state.closed.add(o.id);
        render();
      });
      fold.setAttribute(
        "aria-label",
        (closed ? "Expand " : "Collapse ") + o.id,
      );
      fold.setAttribute("aria-expanded", String(!closed));
      if (!folders.has(o.id)) fold.style.visibility = "hidden";
      const label = btn(
        o.id,
        (e) => actions.pick(o.id, e.shiftKey),
        "layer-name",
      );
      label.title = o.tag + " · " + o.id;
      const locked = o.attrs["data-locked"] === "true",
        off = Object.hasOwn(o.attrs, "hidden");
      const lock = btn(
        "",
        () => actions.lock(o.id, !locked),
        "",
        locked ? "locked" : "unlocked",
      );
      const eye = btn(
        "",
        () => actions.visibility(o.id),
        "",
        off ? "hidden" : "visible",
      );
      lock.title = (locked ? "Unlock " : "Lock ") + o.id;
      eye.title = (off ? "Show " : "Hide ") + o.id;
      for (const b of [eye, lock]) b.setAttribute("aria-label", b.title);
      item.append(fold, label, eye, lock);
      list.append(item);
    }
    if (q && !visible.size) list.append(el("p", "No matching layers.", "hint"));
  }
  search.oninput = render;
  render();
  return panel;
}
