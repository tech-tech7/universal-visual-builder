import { requireSinglePage } from "./documents.js";
import {
  $,
  btn,
  el,
  input,
  row,
  select,
  modal,
  sourceField,
  sourceValue,
} from "./ui.js";
import {
  attributesOf,
  changeAttribute,
  propertyList,
  changeDeclaration,
} from "./properties.js";
import { inlineStyles } from "./selection.js";
import { colorButton, colorParts, colorProperty } from "./colors.js";

function matches(node, selector) {
  if (!node) return false;
  try {
    return (
      node.matches(selector) ||
      node.matches(
        selector.replace(
          /:(?:hover|active|focus(?:-visible|-within)?|visited|target)\b|::(?:before|after|marker|placeholder)\b/gi,
          "",
        ),
      )
    );
  } catch {
    return false;
  }
}

export function propertyDialog(
  ctx,
  attrs = false,
  state = { closed: new Set(), open: new Set(), view: "groups", search: "" },
) {
  const { ix, o, files, node, save, reopen, reveal } = ctx;
  const panel = el("div", null, "property-panel"),
    list = el("div"),
    warning = el("p", null, "inline-error");
  const run = (fn) => () => {
    try {
      warning.textContent = "";
      fn();
    } catch (e) {
      warning.textContent = e.message;
      warning.scrollIntoView({ block: "nearest" });
    }
  };
  function apply(next) {
    const scroll = $("modal").scrollTop;
    save(next);
    reopen(attrs, state);
    $("modal").scrollTop = scroll;
  }
  const name = input(
    attrs ? "Name" : "New inline property",
    attrs ? "title" : "",
    () => {},
  ).lastElementChild;
  const value = sourceField(
    attrs ? "Value" : "New inline value",
    "",
  ).lastElementChild;
  const add = el("details", null, "add-property");
  add.open = attrs;
  const pair = row(name, value);
  name.placeholder = attrs ? "Attribute" : "Property";
  value.placeholder = "Value";
  const extra = el("div");
  const updateExtra = () => {
    extra.replaceChildren();
    if (colorProperty(name.value) || (!attrs && colorParts(value.value).length))
      extra.append(
        colorButton({
          node,
          prop: () => name.value,
          attr: attrs,
          read: () => value.value,
          write: (v) => {
            value.value = v;
            updateExtra();
          },
        }),
      );
  };
  value.oninput = name.oninput = updateExtra;
  add.append(
    el("summary", attrs ? "Add or update attribute" : "Add inline declaration"),
    pair,
    row(
      extra,
      btn(
        attrs ? "Apply attribute" : "Add property",
        run(() => {
          const key = name.value.trim(),
            v = value.value;
          if (attrs) {
            save(changeAttribute(files, o, key, "set", v));
            $("modal").close();
          } else {
            if (!v.trim() || !CSS.supports(key, v))
              throw Error("Enter a supported property and value.");
            if (
              attributesOf(files, o).some(
                (a) => a.name === "style" && a.disabled,
              )
            )
              throw Error("Enable the style attribute first.");
            apply(inlineStyles(files, o.ref || o.id, { [key]: v }, ix.page));
          }
        }),
        "primary",
      ),
    ),
  );
  const search = input(
    attrs ? "Find attribute" : "Find property",
    state.search,
    () => {},
  ).lastElementChild;
  search.type = "search";
  search.placeholder = attrs
    ? "Find attribute"
    : "Filter by name, value or selector";
  search.oninput = () => {
    state.search = search.value;
    render();
  };
  const view = select(
    "View",
    [
      ["groups", "Groups"],
      ["all", "All properties"],
      ["sheet", "All stylesheet rules"],
    ],
    state.view,
    (v) => {
      state.view = v;
      read();
    },
  );
  panel.append(add, attrs ? search : row(search, view));
  if (!attrs)
    panel.append(
      el(
        "p",
        "Each switch changes one declaration at its source. Shared rules affect every match. Expand a property to edit or delete it.",
        "hint",
      ),
    );
  panel.append(warning, list);
  let rows;
  function read() {
    rows = attrs
      ? attributesOf(files, o)
      : propertyList(
          files,
          ix,
          o,
          (s) => matches(node, s),
          state.view === "sheet",
          (file, err) => (warning.textContent += file + " · " + err),
        );
    render();
  }
  function card(r, i) {
    const key = attrs ? r.name : r.prop,
      disabled = !!r.disabled;
    const line = el("div", null, "property-line" + (disabled ? " off" : ""));
    const details = el("details"),
      summary = el("summary");
    const label = key + (r.important ? " !important" : "");
    summary.append(el("strong", label), el("code", r.value || "(empty)"));
    details.append(summary);
    const id = state.view + "-" + i + "-" + key;
    function edit(op, v) {
      return run(() => {
        if (!attrs && r.file !== ix.page)
          for (const match of r.selector?.matchAll(/#([a-z_][\w-]*)/gi) || [])
            requireSinglePage(ix, match[1], r.file);
        apply(
          attrs
            ? changeAttribute(files, o, key, op, v)
            : changeDeclaration(files, r, op, v),
        );
      })();
    }
    function expand() {
      if (details.childElementCount > 1) return;
      const field = sourceField("Edit " + key, r.value),
        control = field.lastElementChild;
      const val = () => sourceValue(control, r.value);
      const actions = row(
        btn("Save value", () => edit("set", val()), "primary"),
        btn("Delete", () => edit("delete"), "danger"),
      );
      if (colorProperty(key) || (!attrs && colorParts(r.value).length))
        actions.prepend(
          colorButton({
            node: disabled ? null : node,
            prop: key,
            attr: attrs,
            label: "Pick color for " + key,
            read: val,
            write: (v) => edit("set", v),
          }),
        );
      const at = attrs ? r.loc.startOffset : r.at;
      details.append(
        field,
        actions,
        btn(
          "Reveal source",
          () => {
            $("modal").close();
            reveal(
              attrs ? ix.page : r.file,
              at,
              attrs ? r.loc.endOffset : r.until,
            );
          },
          "outline",
        ),
      );
    }
    details.ontoggle = () => {
      if (details.open) {
        state.open.add(id);
        expand();
      } else state.open.delete(id);
    };
    if (state.open.has(id)) {
      details.open = true;
      expand();
    }
    const toggle = btn(disabled ? "Off" : "On", () => edit("toggle"), "switch");
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-checked", String(!disabled));
    toggle.setAttribute(
      "aria-label",
      (disabled ? "Enable " : "Disable ") + key,
    );
    line.append(toggle, details);
    if (!attrs) {
      const meta = [
        r.file + " · " + files[r.file].slice(0, r.at).split("\n").length,
        r.context,
        r.selector,
      ]
        .filter(Boolean)
        .join(" · ");
      line.append(el("small", meta));
    }
    return line;
  }
  function render() {
    list.replaceChildren();
    const groups = new Map();
    const query = state.search.toLowerCase().trim();
    rows.forEach((r, i) => {
      if (
        query &&
        ![r.name, r.prop, r.value, r.selector, r.context, r.file, r.group]
          .join(" ")
          .toLowerCase()
          .includes(query)
      )
        return;
      const group = attrs || state.view !== "groups" ? "" : r.group;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push([r, i]);
    });
    if (!groups.size)
      list.append(
        el(
          "p",
          attrs
            ? "No editable attributes. Identity is managed in the inspector."
            : "No matching declarations. Try All stylesheet rules or add a property.",
          "hint",
        ),
      );
    for (const [name, entries] of groups) {
      const group = name ? el("details", null, "property-group") : list;
      if (name) {
        group.open = !state.closed.has(name);
        group.append(el("summary", name + " · " + entries.length));
        group.ontoggle = () =>
          group.open ? state.closed.delete(name) : state.closed.add(name);
        list.append(group);
      }
      let count = 0;
      const more = btn("Show more", draw, "outline");
      function draw() {
        more.remove();
        for (const [r, i] of entries.slice(count, count + 100))
          group.append(card(r, i));
        count += 100;
        if (count < entries.length) group.append(more);
      }
      draw();
    }
  }
  read();
  modal(
    (attrs ? "HTML attributes" : "CSS properties") +
      " · " +
      (o.id ? "#" + o.id : o.tag),
    panel,
  );
}
