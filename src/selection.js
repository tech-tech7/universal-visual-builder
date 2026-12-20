import postcss from "postcss";
import { attribute } from "./objects.js";
import {
  editable,
  declarations,
  escapeAttr,
  patch,
  replaceAttributeValue,
} from "./source.js";

export function layerName(o) {
  if (o.tag === "body") return o.id ? "body#" + o.id : "body";
  if (o.id) return o.id;
  const classes = o.attrs.class?.trim().split(/\s+/).filter(Boolean) || [];
  const heading = o.node.childNodes.find((n) =>
    ["h1", "h2", "h3", "h4", "h5", "h6", "summary", "legend"].includes(
      n.tagName,
    ),
  );
  const text =
    o.node.childNodes.find((n) => n.nodeName === "#text" && n.value.trim())
      ?.value ||
    heading?.childNodes.find((n) => n.nodeName === "#text")?.value ||
    o.attrs.alt ||
    o.attrs["aria-label"] ||
    "";
  const label = text.trim().replace(/\s+/g, " ").slice(0, 60);
  return (
    o.tag + classes.map((c) => "." + c).join("") + (label ? " · " + label : "")
  );
}

function replaceValue(source, range, name, value) {
  const raw = source.slice(range.startOffset, range.endOffset);
  const updated = raw.includes("=")
    ? replaceAttributeValue(source, range, value)
    : name + '="' + escapeAttr(value) + '"';
  return patch(source, range.startOffset, range.endOffset, updated);
}
export function addLayerID(files, ref, id, page) {
  const ix = editable(files, page),
    o = ix.layers.get(ref);
  if (!o || o.id) throw Error("Select an element without an ID.");
  if (!/^[a-zA-Z_][\w-]*$/.test(id) || ix.reservedIds.has(id))
    throw Error("Choose an unused ID starting with a letter or underscore.");
  const source = files[page],
    range = o.loc.attrs?.id;
  const at = o.loc.startTag.startOffset + 1 + o.tag.length;
  const html = range
    ? replaceValue(source, range, "id", id)
    : patch(source, at, at, ' id="' + id + '"');
  return { ...files, [page]: html };
}

// Inline edits stay local even when many imported siblings share a class.
// Reuse declaration validation and keep any other authored declarations.
function readInline(o) {
  const tree = postcss.parse("x{" + (o.attrs.style || "") + "}", {
    from: undefined,
  });
  if (
    tree.nodes.length !== 1 ||
    tree.first.nodes.some((n) => !["decl", "comment"].includes(n.type))
  )
    throw Error("Review the inline style in HTML.");
  return tree;
}
const parsedInline = new WeakMap();
export function inlineValue(o, prop) {
  if (!o?.attrs.style) return;
  if (!parsedInline.has(o)) {
    try {
      const styles = new Map();
      readInline(o).first.walkDecls((d) =>
        styles.set(d.prop, d.raws.value?.raw ?? d.value),
      );
      parsedInline.set(o, styles);
    } catch {
      // Unsupported declarations remain available through HTML.
      parsedInline.set(o, null);
    }
  }
  return parsedInline.get(o)?.get(prop);
}
export function inlineStyles(files, ref, props, page) {
  const o = editable(files, page).layers.get(ref);
  if (!o) throw Error("Select a current element.");
  const tree = readInline(o);
  declarations(tree.first, props);
  const raw = tree.toString().slice(2, -1);
  const range = o.loc.attrs?.style;
  if (range)
    return { ...files, [page]: replaceValue(files[page], range, "style", raw) };
  return attribute(files, ref, "style", raw, page);
}
