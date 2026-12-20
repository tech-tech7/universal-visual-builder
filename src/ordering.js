import { editable, HTML } from "./source.js";
import { applyRanges } from "./module-source.js";
import { el } from "./ui.js";

const containers = new Set(
  "body div section article main header footer nav aside form li figure figcaption details fieldset blockquote address ul ol dl dt dd td th".split(
    " ",
  ),
);
export function canContain(o) {
  return !!o?.loc.endTag && containers.has(o.tag) && !o.attrs["data-instance"];
}
export function unlockable(ix, id) {
  if (ix.issues.length) return false;
  for (let o = ix.layers.get(id); o; o = ix.layers.get(o.parent)) {
    if (o.attrs["data-locked"] === "true") return false;
  }
  return true;
}
export function relocate(files, ref, target, zone, page = HTML) {
  const ix = editable(files, page);
  const o = ix.layers.get(ref),
    dest = ix.layers.get(target || ix.layerRefs.get(ix.body));
  if (
    !o ||
    !dest ||
    o === dest ||
    o.tag === "body" ||
    !["inside", "before", "after"].includes(zone)
  )
    throw Error("Choose a different destination.");
  if (!unlockable(ix, ref) || !unlockable(ix, dest.ref))
    throw Error("Unlock this layer first.");
  const parent = zone === "inside" ? dest : ix.layers.get(dest.parent);
  if (
    !parent ||
    (zone === "inside" && !canContain(parent)) ||
    (zone !== "inside" && dest.node.parentNode !== parent.node)
  )
    throw Error("Choose a supported HTML container.");
  if (
    o.definition ||
    o.tag === "template" ||
    dest.definition ||
    parent.definition ||
    parent.attrs["data-instance"] ||
    (!o.node.namespaceURI.endsWith("xhtml") && o.tag !== "svg")
  )
    throw Error("Edit template, slot and SVG structure in Code.");
  if (
    (o.tag === "li" && !["ul", "ol"].includes(parent.tag)) ||
    (["ul", "ol"].includes(parent.tag) && o.tag !== "li")
  )
    throw Error("Keep list items inside lists.");
  const { startOffset: start, endOffset: end } = o.loc;
  const at =
    zone === "inside"
      ? parent.loc.endTag.startOffset
      : zone === "before"
        ? dest.loc.startOffset
        : dest.loc.endOffset;
  if (
    (parent.loc.startOffset >= start && parent.loc.startOffset < end) ||
    (at > start && at < end)
  )
    throw Error("A layer cannot contain its parent.");
  if (at === start || at === end) return { files, id: ref };
  const source = files[page],
    fragment = source.slice(start, end);
  const html = applyRanges(source, [
    { start, end, text: "" },
    { start: at, end: at, text: fragment },
  ]);
  const next = { ...files, [page]: html },
    after = editable(next, page);
  const position = at > start ? at - fragment.length : at;
  const moved = [...after.layers.values()].find(
    (x) => x.loc.startOffset === position,
  );
  const parentAt =
    parent.loc.startOffset -
    (parent.loc.startOffset >= end ? fragment.length : 0);
  if (
    !moved ||
    moved.tag !== o.tag ||
    moved.loc.endOffset !== position + fragment.length ||
    moved.node.parentNode?.sourceCodeLocation?.startOffset !== parentAt ||
    after.layers.size !== ix.layers.size
  )
    throw Error(
      "This move would change HTML structure. Choose another destination.",
    );
  return { files: next, id: moved.ref };
}

// Resolve a structural drop against real boxes, ignoring the selection's
// subtree and walking back up from nested text to a sibling when possible.
export function dropAt(ix, ref, doc, x, y, hitRef) {
  const hit = doc.elementFromPoint(x, y);
  if (!hit) return;
  const selected = ix.layers.get(ref);
  let target, element;
  for (let el = hit; el; el = el.parentElement) {
    if (el === doc.documentElement) break;
    const id = hitRef(el);
    if (!id) continue;
    const o = ix.layers.get(id);
    if (o === selected) return;
    if (!target || o.parent === selected.parent) {
      target = o;
      element = el;
    }
    if (o.parent === selected.parent) break;
  }
  if (!target || !unlockable(ix, target.ref)) return;
  const rect = element.getBoundingClientRect();
  const style = doc.defaultView.getComputedStyle(element.parentElement);
  const horizontal = style.display.includes("flex")
    ? style.flexDirection.startsWith("row")
    : style.display.includes("grid")
      ? !style.gridAutoFlow.startsWith("column")
      : doc.defaultView.getComputedStyle(element).display.startsWith("inline");
  const reverse =
    (horizontal && style.direction === "rtl") !==
    (style.display.includes("flex") && style.flexDirection.endsWith("reverse"));
  const ratio = horizontal
    ? (x - rect.left) / rect.width
    : (y - rect.top) / rect.height;
  let zone = ratio < 0.5 !== reverse ? "before" : "after";
  if (
    target.tag === "body" ||
    (canContain(target) && ratio > 0.28 && ratio < 0.72)
  )
    zone = "inside";
  return { target: target.ref, zone, rect, horizontal, reverse };
}
export function dropIndicator(overlay, drop, scale) {
  overlay.replaceChildren();
  if (!drop) return;
  const { rect, zone, horizontal, reverse } = drop;
  const inside = zone === "inside",
    end = (zone === "after") !== reverse;
  const marker = el("div", null, "drop-indicator");
  const x = rect.left + (!inside && horizontal && end ? rect.width : 0);
  const y = rect.top + (!inside && !horizontal && end ? rect.height : 0);
  marker.append(el("span", zone[0].toUpperCase() + zone.slice(1)));
  Object.assign(marker.style, {
    left: x * scale + "px",
    top: y * scale + "px",
    width: (inside || !horizontal ? rect.width * scale : 1) + "px",
    height: (inside || horizontal ? rect.height * scale : 1) + "px",
  });
  overlay.append(marker);
}
