import postcss from "postcss";
import { attribute } from "./objects.js";
import { requireSinglePage } from "./documents.js";
import {
  HTML,
  CSS,
  editable,
  styleRule,
  declarations,
  writeSheet,
} from "./source.js";
import { breakpointGroup } from "./responsive.js";

export const simpleName = (name) =>
  typeof name === "string" && /^-?(?:[_a-zA-Z]|-)[\w-]*$/.test(name);
export const classList = (o) =>
  (o.attrs.class || "").split(/\s+/).filter(Boolean);
export const pseudoStates = [
  "",
  ":hover",
  ":focus",
  ":focus-visible",
  ":active",
  ":disabled",
  ":checked",
];
export function setClasses(files, id, text, page = HTML) {
  const names = [...new Set(text.trim().split(/\s+/).filter(Boolean))];
  return attribute(files, id, "class", names.join(" "), page);
}
export function editStyle(files, id, options, page = HTML) {
  const { path = CSS, scope, state = "", maxWidth, prop, value } = options;
  if (!Object.hasOwn(files, path) || !path.toLowerCase().endsWith(".css"))
    throw Error("Choose an existing stylesheet.");
  const ix = editable(files, page),
    o = ix.layers.get(id);
  if (!o || !pseudoStates.includes(state))
    throw Error("Choose an object and a supported state.");
  if (scope === "#" + id && simpleName(id)) requireSinglePage(ix, id, path);
  else if (scope === ":root") {
    if (!prop.startsWith("--") || state)
      throw Error(
        "Use a custom property such as --brand in the default state.",
      );
  } else if (
    !(scope === "body" && o.tag === "body") &&
    !classList(o).some((c) => simpleName(c) && scope === "." + c)
  )
    throw Error("Choose a class on the object.");
  const sheet =
    path === CSS ? ix.sheet : postcss.parse(files[path], { from: undefined });
  const group = maxWidth == null ? sheet : breakpointGroup(sheet, maxWidth);
  const rule = styleRule(group, scope + state);
  declarations(rule, { [prop]: value });
  if (!rule.nodes.length) rule.remove();
  if (group !== sheet && !group.nodes.length) group.remove();
  return writeSheet(files, sheet, path);
}

export function variantSelector(ix, host, name) {
  const component = host?.attrs["data-instance"],
    definition = ix.templates.get(component);
  const root = definition?.node.content.childNodes.find((n) => n.tagName);
  const id = root?.attrs.find((a) => a.name === "id")?.value;
  if (!component || !id || ![name, id, component].every(simpleName))
    throw Error(
      "Use a simple variant name and a component with an identified root.",
    );
  return (
    ':host([data-instance="' +
    component +
    '"][data-variant="' +
    name +
    '"]) #' +
    id
  );
}
export function variantStyle(files, id, name, props, page = HTML) {
  const ix = editable(files, page),
    host = ix.objects.get(id);
  const selector = variantSelector(ix, host, name);
  requireSinglePage(ix, host.attrs["data-instance"], CSS);
  declarations(styleRule(ix.sheet, selector), props);
  return attribute(writeSheet(files, ix.sheet), id, "data-variant", name, page);
}

export function timeline(ix, id) {
  if (!simpleName(id) || !ix.objects.has(id))
    throw Error("Select an object with a simple HTML ID.");
  requireSinglePage(ix, id, CSS);
  const rules = ix.styles.get(id) || [];
  if (rules.length > 1) throw Error("Resolve competing ID rules in CSS first.");
  const properties = new Map();
  for (const n of rules[0]?.nodes || []) {
    if (n.type !== "decl") continue;
    if (
      n.prop === "animation" ||
      (n.prop.startsWith("animation-") && properties.has(n.prop))
    )
      throw Error("Edit the existing custom animation in CSS.");
    properties.set(n.prop, n.value);
  }
  const name = properties.get("animation-name") || "forma-" + id;
  if (
    !name.startsWith("forma-") ||
    !simpleName(name) ||
    (!properties.has("animation-name") &&
      [...properties.keys()].some((k) => k.startsWith("animation-")))
  )
    throw Error("Edit the existing custom animation in CSS.");
  const groups = ix.sheet.nodes.filter(
    (n) => n.type === "atrule" && n.name === "keyframes" && n.params === name,
  );
  if (groups.length > 1 || (groups.length && !properties.has("animation-name")))
    throw Error("The keyframe name is already in use. Review it in CSS.");
  if (
    properties.has("animation-name") &&
    (!groups.length ||
      !/^([0-9]+(?:\.[0-9]+)?|\.\d+)ms$/.test(
        properties.get("animation-duration"),
      ) ||
      !["infinite", "1"].includes(
        properties.get("animation-iteration-count"),
      ) ||
      properties.get("animation-fill-mode") !== "both" ||
      !properties.has("animation-timing-function"))
  )
    throw Error("Custom timing or missing keyframes. Continue in CSS.");
  const frames = new Map();
  if (groups.length) {
    ix.sheet.walkDecls(/^animation(-name)?$/, (n) => {
      if (n.parent !== rules[0] && n.value.split(/[\s,]+/).includes(name))
        throw Error("Shared animation. Edit keyframes in CSS.");
    });
  }
  for (const node of groups[0]?.nodes || []) {
    if (node.type === "comment") continue;
    if (
      node.type !== "rule" ||
      !/^\d+%$/.test(node.selector) ||
      parseInt(node.selector) > 100 ||
      frames.has(parseInt(node.selector))
    )
      throw Error("Edit custom keyframe selectors in CSS.");
    frames.set(parseInt(node.selector), node);
  }
  return { frames, group: groups[0], name, properties };
}
export function keyframe(files, id, settings, page = HTML) {
  const { at, prop, value, duration, easing, repeat } = settings;
  if (
    !Number.isInteger(at) ||
    at < 0 ||
    at > 100 ||
    !Number.isFinite(duration) ||
    !(duration >= 1 && duration <= 600000)
  )
    throw Error("Use a 0–100% key and duration from 1 to 600000 ms.");
  const ix = editable(files, page);
  const { frames, group, name } = timeline(ix, id);
  if (
    value === null &&
    !frames.get(at)?.nodes.some((n) => n.type === "decl" && n.prop === prop)
  )
    throw Error("Select an existing key and property to remove.");
  if (prop.startsWith("animation"))
    throw Error("Set the appearance at this key, not the animation itself.");
  const rule = styleRule(ix.sheet, "#" + id);
  const keyframes =
    group || postcss.atRule({ name: "keyframes", params: name });
  if (!group) ix.sheet.append(keyframes);
  const frame = frames.get(at) || styleRule(keyframes, at + "%");
  declarations(frame, { [prop]: value });
  if (!frame.nodes.length) {
    frame.remove();
    frames.delete(at);
  } else frames.set(at, frame);
  const props = {
    "animation-name": name,
    "animation-duration": duration + "ms",
    "animation-timing-function": easing,
    "animation-iteration-count": repeat ? "infinite" : "1",
    "animation-fill-mode": "both",
  };
  if (
    ![...frames.values()].some((f) => f.nodes.some((n) => n.type === "decl"))
  ) {
    if (keyframes.nodes.length)
      throw Error(
        "The last key includes custom comments. Edit it directly in CSS.",
      );
    keyframes.remove();
    for (const prop of Object.keys(props)) props[prop] = null;
  }
  declarations(rule, props);
  return writeSheet(files, ix.sheet);
}

// Move only one property. Other tracks at the same instant stay in place.
export function moveKey(files, id, prop, from, to, page = HTML) {
  const ix = editable(files, page),
    { frames, group } = timeline(ix, id);
  if (!Number.isInteger(to) || to < 0 || to > 100 || from === to)
    throw Error("Choose another integer percentage between 0 and 100.");
  const source = frames.get(from),
    decls = source?.nodes.filter((n) => n.type === "decl" && n.prop === prop);
  if (decls?.length !== 1)
    throw Error("Select an existing, unambiguous track key.");
  const target = frames.get(to) || styleRule(group, to + "%");
  if (target.nodes?.some((n) => n.type === "decl" && n.prop === prop))
    throw Error("A key on this track already exists at " + to + "%.");
  target.append(decls[0].clone());
  decls[0].remove();
  if (!source.nodes.length) source.remove();
  return writeSheet(files, ix.sheet);
}
