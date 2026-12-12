import { relativePath } from "./files.js";
import { idRefs, keyAttribute, newKeyAttribute } from "./documents.js";
import {
  editable,
  HTML,
  CSS,
  uniqueId,
  insertHtml,
  setStyles,
  escapeAttr,
  escapeText,
  patch,
} from "./source.js";
export const tools = {
  Link: ["a", 120, 30, { color: "#6551c9" }, "Link"],
  Rectangle: [
    "div",
    144,
    88,
    { background: "#a99cf1", "border-radius": "8px" },
  ],
  Ellipse: ["div", 96, 96, { background: "#edac91", "border-radius": "50%" }],
  Polygon: [
    "div",
    110,
    96,
    { background: "#86b3a0", "clip-path": "polygon(50% 0,100% 100%,0 100%)" },
  ],
  Line: ["div", 140, 3, { background: "#49445b" }],
  Text: ["p", 150, 42, { "font-size": "24px", margin: "0" }, "Your text"],
  Button: [
    "button",
    112,
    42,
    {
      background: "#6551c9",
      color: "white",
      border: "0",
      "border-radius": "8px",
    },
    "Button",
  ],
  Input: [
    "input",
    180,
    42,
    { border: "1px solid #bab5ca", "border-radius": "6px", padding: "8px" },
  ],
  Container: [
    "section",
    240,
    160,
    { display: "flex", gap: "12px", padding: "16px", background: "#f0edf8" },
  ],
  Image: ["img", 160, 110, { "object-fit": "cover" }],
  Video: ["video", 240, 150, { background: "#272535" }],
  Form: [
    "form",
    230,
    140,
    { display: "grid", gap: "8px", padding: "16px", background: "#efedf4" },
  ],
  Heading: ["h1", 270, 56, { "font-size": "36px", margin: "0" }, "Heading"],
  Paragraph: [
    "p",
    260,
    80,
    { "line-height": "1.5", margin: "0" },
    "Write your paragraph here.",
  ],
  Textarea: ["textarea", 230, 92, { padding: "8px", "border-radius": "6px" }],
  Checkbox: ["input", 22, 22, { "accent-color": "#6551c9" }],
  Audio: ["audio", 270, 54, {}],
  Divider: ["hr", 240, 2, { border: "0", background: "#dedde5", margin: "0" }],
  Vector: ["svg", 120, 100, { fill: "#7760c6" }],
};
export function addObject(files, kind, box = {}, parent, page = HTML) {
  const ix = editable(files, page),
    [tag, w, h, style, text = ""] = tools[kind],
    id = uniqueId(ix, kind.toLowerCase());
  const attrs =
    kind === "Checkbox"
      ? ' type="checkbox" aria-label="Checkbox"'
      : kind === "Audio"
        ? " controls"
        : kind === "Link"
          ? ' href="' + relativePath(page, HTML) + '"'
          : kind === "Input"
            ? ' placeholder="Enter text"'
            : kind === "Video"
              ? " controls"
              : kind === "Image"
                ? ' alt="Image"'
                : kind === "Vector"
                  ? ' viewBox="0 0 100 100"'
                  : "";
  const content =
    kind === "Vector" ? '<path d="M5 85 Q25 0 55 45 T95 15 L95 90 Z"/>' : text;
  const fragment =
    "<" +
    tag +
    ' id="' +
    id +
    '" ' +
    newKeyAttribute() +
    attrs +
    (["input", "img", "hr"].includes(tag)
      ? ">"
      : ">" + content + "</" + tag + ">");
  const result = insertHtml(files, fragment, parent, page);
  return {
    id,
    files: setStyles(
      result,
      id,
      {
        position: parent ? "relative" : "absolute",
        left: (box.x ?? 32) + "px",
        top: (box.y ?? 32) + "px",
        width: (box.w ?? w) + "px",
        height: (box.h ?? h) + "px",
        ...style,
      },
      page,
    ),
  };
}
export function attribute(files, id, name, value, page = HTML) {
  if (["id", keyAttribute].includes(name.toLowerCase()))
    throw Error("Edit identity and its references in HTML source.");
  if (!/^[\w:-]+$/.test(name)) throw Error("Invalid attribute name.");
  const o = editable(files, page).objects.get(id),
    attr = o.loc.attrs?.[name];
  const text = name + '="' + escapeAttr(value) + '"';
  const at = o.loc.startTag.startOffset + 1 + o.tag.length;
  return {
    ...files,
    [page]: attr
      ? patch(files[page], attr.startOffset, attr.endOffset, text)
      : patch(files[page], at, at, " " + text),
  };
}
export function canMakeButton(o) {
  if (
    o.tag !== "div" ||
    !o.loc.endTag ||
    o.node.childNodes.some((c) => c.nodeName !== "#text")
  )
    return false;
  if (
    ["data-instance", "role", "type", "contenteditable", "tabindex"].some(
      (name) => Object.hasOwn(o.attrs, name),
    )
  )
    return false;
  for (let node = o.node.parentNode; node; node = node.parentNode)
    if (["button", "a", "label"].includes(node.tagName)) return false;
  return true;
}
export function makeButton(files, id, label, page = HTML) {
  const ix = editable(files, page),
    o = ix.objects.get(id);
  if (!o || !canMakeButton(o))
    throw Error("Choose a simple shape without nested content.");
  if (!label.trim()) throw Error("Enter a visible button label.");
  const { startTag, endTag } = o.loc;
  const attrs = files[page].slice(
    startTag.startOffset + 1 + o.tag.length,
    startTag.endOffset,
  );
  const replacement =
    '<button type="button"' + attrs + escapeText(label) + "</button>";
  const next = {
    ...files,
    [page]: patch(
      files[page],
      startTag.startOffset,
      endTag.endOffset,
      replacement,
    ),
  };
  const rule = ix.styles.get(id)?.at(-1);
  const style = {};
  if (
    !rule?.nodes.some(
      (n) => n.prop?.startsWith("border") && n.prop !== "border-radius",
    )
  )
    style.border = "0";
  if (!rule?.nodes.some((n) => n.prop === "cursor")) style.cursor = "pointer";
  return Object.keys(style).length ? setStyles(next, id, style, page) : next;
}
export function duplicate(files, id, page = HTML) {
  const ix = editable(files, page),
    obj = ix.objects.get(id),
    base = obj.loc.startOffset;
  let fragment = files[page].slice(base, obj.loc.endOffset);
  const ids = new Map(),
    edits = [];
  for (const o of ix.objects.values()) {
    if (o.loc.startOffset < base || o.loc.endOffset > obj.loc.endOffset)
      continue;
    ids.set(o.id, uniqueId(ix, o.id + "-copy"));
  }
  function visit(node) {
    const loc = node.sourceCodeLocation;
    const attrs = Object.fromEntries(
      (node.attrs || []).map((a) => [a.name, a.value]),
    );
    if (loc?.attrs) {
      for (const [name, value] of Object.entries(attrs)) {
        const range = loc.attrs[name];
        if (!range) continue;
        let text;
        if (name === keyAttribute) text = newKeyAttribute();
        else if (name === "id" && ids.has(value)) {
          text = 'id="' + escapeAttr(ids.get(value)) + '"';
          if (!Object.hasOwn(attrs, keyAttribute))
            text += " " + newKeyAttribute();
        } else {
          const mapped = remapLocalReference(name, value, ids);
          if (mapped !== value) text = name + '="' + escapeAttr(mapped) + '"';
        }
        if (text !== undefined) edits.push({ range, text });
      }
    }
    for (const child of (node.content || node).childNodes || []) visit(child);
  }
  visit(obj.node);
  edits.sort((a, b) => b.range.startOffset - a.range.startOffset);
  for (const { range, text } of edits)
    fragment = patch(
      fragment,
      range.startOffset - base,
      range.endOffset - base,
      text,
    );
  // Clone exact-ID rules in their original cascade context, including media
  // queries, declaration priority, fallbacks, and comments.
  const rules = [];
  ix.sheet.walkRules((rule) => {
    if (rule.selector.startsWith("#") && ids.has(rule.selector.slice(1)))
      rules.push(rule);
  });
  for (const rule of rules) {
    const oldId = rule.selector.slice(1);
    const copy = rule.cloneAfter({ selector: "#" + ids.get(oldId) });
    if (
      oldId !== id ||
      rule.parent !== ix.sheet ||
      !copy.nodes.some((n) => n.prop === "position" && n.value === "absolute")
    )
      continue;
    copy.walkDecls(/^(left|top)$/, (decl) => {
      if (/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(decl.value))
        decl.value = parseFloat(decl.value) + 16 + "px";
    });
  }
  return {
    id: ids.get(id),
    files: {
      ...files,
      [page]: patch(
        files[page],
        obj.loc.endOffset,
        obj.loc.endOffset,
        "\n" + fragment,
      ),
      [CSS]: ix.sheet.toString(),
    },
  };
}

function remapLocalReference(name, value, ids) {
  if (name === "href" && value.startsWith("#") && ids.has(value.slice(1)))
    return "#" + ids.get(value.slice(1));
  if (idRefs.has(name))
    return value.replace(/[^\t\n\f\r ]+/g, (id) => ids.get(id) ?? id);
  return value;
}
