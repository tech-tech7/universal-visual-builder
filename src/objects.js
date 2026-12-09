import {
  editable,
  HTML,
  uniqueId,
  insertHtml,
  setStyles,
  escapeAttr,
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
  Vector: ["svg", 120, 100, { fill: "#7760c6" }],
};
export function addObject(files, kind, box = {}, parent) {
  const ix = editable(files),
    [tag, w, h, style, text = ""] = tools[kind],
    id = uniqueId(ix, kind.toLowerCase());
  const attrs =
    kind === "Link"
      ? ' href="index.html"'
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
    '"' +
    attrs +
    (["input", "img"].includes(tag) ? ">" : ">" + content + "</" + tag + ">");
  const result = insertHtml(files, fragment, parent);
  return {
    id,
    files: setStyles(result, id, {
      position: parent ? "relative" : "absolute",
      left: (box.x ?? 32) + "px",
      top: (box.y ?? 32) + "px",
      width: (box.w ?? w) + "px",
      height: (box.h ?? h) + "px",
      ...style,
    }),
  };
}
export function attribute(files, id, name, value) {
  if (!/^[\w:-]+$/.test(name)) throw Error("Invalid attribute name.");
  const o = editable(files).objects.get(id),
    attr = o.loc.attrs?.[name];
  const text = name + '="' + escapeAttr(value) + '"';
  const at = o.loc.startTag.startOffset + 1 + o.tag.length;
  return {
    ...files,
    [HTML]: attr
      ? patch(files[HTML], attr.startOffset, attr.endOffset, text)
      : patch(files[HTML], at, at, " " + text),
  };
}
export function duplicate(files, id) {
  const ix = editable(files),
    obj = ix.objects.get(id),
    base = obj.loc.startOffset;
  let fragment = files[HTML].slice(base, obj.loc.endOffset),
    result = files;
  const children = [...ix.objects.values()]
    .filter(
      (o) => o.loc.startOffset >= base && o.loc.endOffset <= obj.loc.endOffset,
    )
    .reverse();
  const ids = new Map();
  for (const o of children) {
    const newid = uniqueId(ix, o.id + "-copy"),
      attr = o.loc.attrs.id;
    ids.set(o.id, newid);
    fragment = patch(
      fragment,
      attr.startOffset - base,
      attr.endOffset - base,
      'id="' + escapeAttr(newid) + '"',
    );
  }
  result = {
    ...files,
    [HTML]: patch(
      files[HTML],
      obj.loc.endOffset,
      obj.loc.endOffset,
      "\n" + fragment,
    ),
  };
  for (const [oldId, newId] of ids) {
    const rules = ix.styles.get(oldId) || [];
    if (rules.length > 1)
      throw Error("Duplicate ID rules require resolving in CSS first.");
    const props = Object.fromEntries(
      (rules[0]?.nodes || [])
        .filter((n) => n.type === "decl")
        .map((n) => [n.prop, n.value]),
    );
    if (oldId === id && props.position === "absolute")
      for (const prop of ["left", "top"])
        if (props[prop]?.endsWith("px"))
          props[prop] = parseFloat(props[prop]) + 16 + "px";
    result = setStyles(result, newId, props);
  }
  return { id: ids.get(id), files: result };
}
