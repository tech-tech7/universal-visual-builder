import { layerName } from "./selection.js";
import { HTML, editable, uniqueId, patch, setManyStyles } from "./source.js";
import { attribute } from "./objects.js";
import { newKeyAttribute } from "./documents.js";
import { applyRanges } from "./module-source.js";
import { px } from "./geometry.js";
import { el, btn } from "./ui.js";

import { relocate, canContain, unlockable } from "./ordering.js";
export { canContain, unlockable };
export function visibility(files, id, page = HTML) {
  const o = editable(files, page).layers.get(id),
    loc = o.loc.attrs?.hidden;
  if (!loc) return attribute(files, id, "hidden", "", page);
  const source = files[page];
  const start =
    source[loc.startOffset - 1] === " " ? loc.startOffset - 1 : loc.startOffset;
  return { ...files, [page]: patch(source, start, loc.endOffset, "") };
}
export function shiftLayer(files, id, target, zone, page = HTML) {
  return relocate(files, id, target, zone, page).files;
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
    const ref = [...next].at(-1);
    const changed = !selected.has(ref);
    selected = new Set(next);
    if (changed && ref) {
      let expand = false;
      for (let o = ix.layers.get(ref); o?.parent; o = ix.layers.get(o.parent))
        if (state.closed.delete(o.parent)) expand = true;
      if (expand) render();
      rows.get(ref)?.scrollIntoView({ block: "nearest" });
    }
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
      if (!id || ix.layers.get(id)?.tag === "body") return "inside";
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
      if (item) actions.drop(JSON.parse(item), id, zone(e));
    };
  }
  function render() {
    const q = search.value.trim().toLowerCase();
    state.search = search.value;
    rows.clear();
    list.replaceChildren();
    const folders = new Set(),
      visible = new Set();
    for (const o of ix.layers.values()) {
      if (o.parent) folders.add(o.parent);
      if (
        q &&
        (
          layerName(o) +
          " " +
          o.tag +
          " " +
          (o.attrs.class || "") +
          " " +
          (o.node.childNodes.find(
            (n) => n.nodeName === "#text" && n.value.trim(),
          )?.value || "")
        )
          .toLowerCase()
          .includes(q)
      ) {
        for (let n = o; n && !visible.has(n.ref); n = ix.layers.get(n.parent))
          visible.add(n.ref);
      }
    }
    const root = btn("Artboard", () => actions.pick("", false), "layer-root");
    dropZone(root, "", true);
    list.append(root);
    const hidden = new Set(),
      depth = new Map();
    for (const o of ix.layers.values()) {
      if (q && !visible.has(o.ref)) continue;
      if (!q && (hidden.has(o.parent) || state.closed.has(o.parent))) {
        hidden.add(o.ref);
        continue;
      }
      const level = (depth.get(o.parent) ?? -1) + 1;
      depth.set(o.ref, level);
      const item = el(
        "div",
        null,
        "layer" + (selected.has(o.ref) ? " chosen" : ""),
      );
      rows.set(o.ref, item);
      item.style.paddingLeft = Math.min(level, 5) * 10 + "px";
      const name = layerName(o),
        body = o.tag === "body";
      if (body)
        item.className = "body-layer" + (selected.has(o.ref) ? " chosen" : "");
      item.draggable = !body && unlockable(ix, o.ref);
      item.ondragstart = (e) =>
        e.dataTransfer.setData("text/x-forma-layer", JSON.stringify(o.ref));
      dropZone(item, o.ref, canContain(o));
      const closed = state.closed.has(o.ref);
      const fold = btn(closed ? "›" : "⌄", () => {
        if (closed) state.closed.delete(o.ref);
        else state.closed.add(o.ref);
        render();
      });
      fold.setAttribute(
        "aria-label",
        (closed ? "Expand " : "Collapse ") + name,
      );
      fold.setAttribute("aria-expanded", String(!closed));
      if (!folders.has(o.ref)) fold.style.visibility = "hidden";
      const label = btn(
        name,
        (e) => actions.pick(o.ref, e.shiftKey),
        body ? "body-name" : "layer-name",
      );
      label.title = o.id ? o.tag + " · " + o.id : name;
      const locked = o.attrs["data-locked"] === "true",
        off = Object.hasOwn(o.attrs, "hidden");
      const lock = btn(
        "",
        () => actions.lock(o.ref, !locked),
        "",
        locked ? "locked" : "unlocked",
      );
      const eye = btn(
        "",
        () => actions.visibility(o.ref),
        "",
        off ? "hidden" : "visible",
      );
      lock.title = (locked ? "Unlock " : "Lock ") + name;
      eye.title = (off ? "Show " : "Hide ") + name;
      for (const b of [eye, lock]) b.setAttribute("aria-label", b.title);
      item.append(fold, label);
      if (!body) item.append(eye, lock);
      function rename() {
        if (item.querySelector("input")) return;
        const box = el("div", null, "layer-edit"),
          field = el("input"),
          msg = el("small");
        field.value = o.id || uniqueId(ix, o.tag);
        field.setAttribute("aria-label", "Layer HTML ID");
        msg.setAttribute("role", "status");
        function validate() {
          const value = field.value;
          const issue = actions.check(o, value);
          field.setAttribute("aria-invalid", String(!!issue));
          msg.replaceChildren(issue?.message || "");
          if (issue?.suggestion)
            msg.append(
              btn(
                "Use " + issue.suggestion,
                () => {
                  field.value = issue.suggestion;
                  validate();
                  field.focus();
                },
                "outline",
              ),
            );
          return !issue;
        }
        function submit() {
          if (!validate()) return;
          try {
            actions.rename(o, field.value);
            render();
          } catch (e) {
            msg.textContent = e.message;
          }
        }
        box.append(
          field,
          msg,
          btn(o.id ? "Review" : "Add ID", submit, "outline"),
          btn("Cancel", render),
        );
        field.oninput = validate;
        field.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === "Escape") render();
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        };
        item.draggable = false;
        item.replaceChildren(box);
        item.classList.add("editing");
        field.focus();
        field.select();
      }
      if (!o.definition) {
        label.ondblclick = rename;
        label.onkeydown = (e) => {
          if (e.key === "F2") {
            e.preventDefault();
            rename();
          }
        };
        label.oncontextmenu = (e) => {
          e.preventDefault();
          const menu = el("div", null, "layer-menu");
          const action = btn(o.id ? "Rename ID" : "Add ID", () => {
            action.onblur = null;
            menu.remove();
            rename();
          });
          menu.append(action);
          item.append(menu);
          action.focus();
          action.onblur = () => menu.remove();
          action.onkeydown = (e) => {
            if (e.key === "Escape") label.focus();
          };
        };
        if (matchMedia("(pointer: coarse)").matches) {
          const edit = btn("", rename, "", "pen");
          edit.setAttribute("aria-label", "Edit ID of " + name);
          item.append(edit);
        }
        item.startRename = rename;
      }
      list.append(item);
    }
    if (q && !visible.size) list.append(el("p", "No matching layers.", "hint"));
  }
  panel.renameSelected = () => rows.get([...selected].at(-1))?.startRename?.();
  search.oninput = render;
  render();
  return panel;
}
