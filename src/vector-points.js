import { applyRanges } from "./module-source.js";
import { editable, HTML, replaceAttributeValue, patch } from "./source.js";
import { round, px } from "./geometry.js";
import { btn, el } from "./ui.js";

// Deliberately accept the absolute path subset emitted by Forma. Preserve
// command spelling, whitespace and untouched numbers when dragging points.
export function pathPoints(data) {
  const number = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/iy;
  let pos = 0,
    command,
    anchor = -1;
  const points = [],
    links = [];
  const invalid = () => {
    throw Error(
      "Edit this path in Code. Point editing supports absolute M, L, Q, C and Z.",
    );
  };
  function space() {
    while (pos < data.length && /\s/.test(data[pos])) pos++;
  }
  function scalar(first) {
    space();
    if (!first && data[pos] === ",") {
      pos++;
      space();
    }
    number.lastIndex = pos;
    const token = number.exec(data);
    if (!token || !Number.isFinite(+token[0])) invalid();
    const start = pos;
    pos = number.lastIndex;
    return { start, end: pos, value: +token[0] };
  }
  space();
  while (pos < data.length) {
    const explicit = "MLQCZz".includes(data[pos]);
    if (explicit) command = data[pos++].toUpperCase();
    if (!command || (!points.length && command !== "M")) invalid();
    if (command === "Z") {
      command = null;
      space();
      continue;
    }
    const count = command === "C" ? 3 : command === "Q" ? 2 : 1;
    const begin = points.length;
    for (let j = 0; j < count; j++) {
      const x = scalar(explicit && j === 0),
        y = scalar(false);
      points.push({
        x: x.value,
        y: y.value,
        ranges: [x, y],
        control: j < count - 1,
      });
      if (points.length > 12000)
        throw Error("Edit paths over 12,000 points in Code.");
    }
    if (count > 1)
      links.push([anchor, begin], [begin + count - 1, begin + count - 2]);
    anchor = points.length - 1;
    if (command === "M") command = "L";
    space();
  }
  if (!points.length) invalid();
  return { data, points, links };
}
export function targetPath(o) {
  if (o?.tag === "path") return o.node;
  const paths = o?.node.childNodes.filter((n) => n.tagName === "path");
  if (o?.tag !== "svg" || paths.length !== 1)
    throw Error(
      "Select one path with an ID or an SVG with a single direct path.",
    );
  return paths[0];
}
export function readPath(o) {
  const path = targetPath(o);
  return pathPoints(path.attrs.find((a) => a.name === "d")?.value || "");
}
export function movePoint(model, i, x, y) {
  const origin = model.points[i];
  if (!origin || ![x, y].every(Number.isFinite))
    throw Error("Use finite point coordinates.");
  const linked = new Set([
    i,
    ...model.links.filter(([a]) => a === i).map(([, b]) => b),
  ]);
  const edits = [];
  for (const j of linked) {
    const point = model.points[j];
    const next = [point.x + x - origin.x, point.y + y - origin.y];
    for (let k = 0; k < 2; k++) {
      const { start, end, value } = point.ranges[k];
      if (value === next[k]) continue;
      let text = String(round(next[k]));
      // A minus sign can itself separate coordinates. Explicitly retain
      // separation if changing the sign or a leading decimal point.
      if (start && /[.0-9]/.test(model.data[start - 1])) text = " " + text;
      if (end < model.data.length && model.data[end] === ".") text += " ";
      edits.push({ start, end, text });
    }
  }
  return applyRanges(model.data, edits);
}
export function pointEdit(files, id, model, index, x, y, page = HTML) {
  const ix = editable(files, page),
    path = targetPath(ix.objects.get(id));
  if (path.attrs.find((a) => a.name === "d")?.value !== model.data)
    throw Error("The path changed. Reopen Edit points.");
  const value = movePoint(model, index, x, y);
  if (pathPoints(value).points.length !== model.points.length)
    throw Error("Ambiguous vector edit.");
  const loc = path.sourceCodeLocation.attrs.d;
  return {
    ...files,
    [page]: patch(
      files[page],
      loc.startOffset,
      loc.endOffset,
      replaceAttributeValue(files[page], loc, value),
    ),
  };
}
export function vectorOverlay(host, doc, id, model, scale, save, reset) {
  const svg = doc.getElementById(id);
  const path =
    svg?.localName === "path" ? svg : svg?.querySelector(":scope > path");
  const matrix = path?.getScreenCTM();
  if (!matrix || path.getAttribute("d") !== model.data) return;
  host.replaceChildren();
  const inv = matrix.inverse();
  const screen = (p) => new DOMPoint(p.x, p.y).matrixTransform(matrix);
  const guides = el("div");
  host.append(guides);
  function place(data) {
    const coords = data.points.map(screen);
    coords.forEach((p, i) => {
      const grip = grips[i];
      grip.style.left = px(p.x * scale);
      grip.style.top = px(p.y * scale);
    });
    guides.replaceChildren();
    for (const [a, b] of data.links) {
      const line = el("i", null, "control-line");
      const dx = coords[b].x - coords[a].x,
        dy = coords[b].y - coords[a].y;
      Object.assign(line.style, {
        left: px(coords[a].x * scale),
        top: px(coords[a].y * scale),
        width: px(Math.hypot(dx, dy) * scale),
        rotate: Math.atan2(dy, dx) + "rad",
      });
      guides.append(line);
    }
  }
  const grips = model.points.map((p, index) => {
    const label = (p.control ? "Curve handle " : "Anchor ") + (index + 1);
    const b = btn("", null, "point-grip" + (p.control ? " control" : ""));
    b.title = label;
    b.setAttribute("aria-label", label);
    host.append(b);
    b.onkeydown = (e) => {
      const dir = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowDown: [0, 1],
        ArrowUp: [0, -1],
      }[e.key];
      if (!dir) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      save(index, p.x + step * dir[0], p.y + step * dir[1]);
      requestAnimationFrame(() =>
        host.querySelector('[aria-label="' + label + '"]')?.focus(),
      );
    };
    b.onpointerdown = (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      let last;
      b.onpointermove = (event) => {
        const delta = new DOMPoint(
          (event.clientX - e.clientX) / scale,
          (event.clientY - e.clientY) / scale,
          0,
          0,
        ).matrixTransform(inv);
        if (![delta.x, delta.y].every(Number.isFinite)) return;
        last = { x: p.x + delta.x, y: p.y + delta.y };
        const data = movePoint(model, index, last.x, last.y);
        path.setAttribute("d", data);
        place(pathPoints(data));
      };
      b.onpointerup = () => {
        b.onpointermove = null;
        if (last) save(index, last.x, last.y);
      };
      b.onpointercancel = () => {
        b.onpointermove = null;
        reset();
      };
    };
    return b;
  });
  place(model);
}
