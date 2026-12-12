import { HTML, editable, uniqueId, insertHtml, setStyles } from "./source.js";
import { newKeyAttribute } from "./documents.js";

export const round = (n) => Math.round(n * 100) / 100;
export const px = (n) => round(n) + "px";
export function snapAxis(point, size, guides, enabled) {
  if (!enabled) return { point: Math.round(point) };
  let best = 6,
    result = { point: Math.round(point / 8) * 8 };
  for (const guide of guides) {
    for (const offset of [0, size / 2, size]) {
      const distance = Math.abs(guide - offset - point);
      if (distance < best) {
        best = distance;
        result = { point: guide - offset, guide };
      }
    }
  }
  return result;
}
export function boxOf(element) {
  const view = element.ownerDocument.defaultView;
  const style = view.getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const w = element.offsetWidth ?? rect.width,
    h = element.offsetHeight ?? rect.height;
  return {
    id: element.id,
    x: parseFloat(style.left) || 0,
    y: parseFloat(style.top) || 0,
    w,
    h,
    cx: rect.x + rect.width / 2,
    cy: rect.y + rect.height / 2,
    angle: parseFloat(style.rotate) || 0,
    position: style.position,
  };
}
export function resizeBox(box, handle, dx, dy, keepAspect = false) {
  const { w, h, x, y, angle } = box;
  const rad = (angle * Math.PI) / 180,
    cos = Math.cos(rad),
    sin = Math.sin(rad);
  const horizontal = handle.includes("w") ? -1 : 1,
    vertical = handle.includes("n") ? -1 : 1;
  let width = Math.max(4, w + horizontal * (dx * cos + dy * sin));
  let height = Math.max(4, h + vertical * (dy * cos - dx * sin));
  if (keepAspect && w && h) {
    const ratio = Math.max(width / w, height / h);
    width = w * ratio;
    height = h * ratio;
  }
  const sx = (horizontal * (width - w)) / 2,
    sy = (vertical * (height - h)) / 2;
  const props = { width: px(width), height: px(height) };
  if (box.position !== "static") {
    props.left = px(x + sx * cos - sy * sin - (width - w) / 2);
    props.top = px(y + sx * sin + sy * cos - (height - h) / 2);
  }
  return props;
}
export function alignment(boxes, action) {
  const [alignment, axis] = action.split("-");
  if (boxes.length < (alignment === "space" ? 3 : 2))
    throw Error("Select more sibling objects to arrange them.");
  const size = axis === "x" ? "w" : "h",
    property = axis === "x" ? "left" : "top";
  const sorted = boxes.slice().sort((a, b) => a[axis] - b[axis]);
  const low = sorted[0][axis],
    high = Math.max(...boxes.map((b) => b[axis] + b[size]));
  const gap =
    (high - low - boxes.reduce((sum, b) => sum + b[size], 0)) /
    (boxes.length - 1);
  let cursor = low;
  const changes = new Map();
  for (const b of sorted) {
    const point = {
      start: low,
      end: high - b[size],
      center: (low + high - b[size]) / 2,
      space: cursor,
    }[alignment];
    changes.set(b.id, { [property]: px(point) });
    cursor += b[size] + gap;
  }
  return changes;
}

export function pathData(points, kind) {
  if (points.length < 2)
    throw Error("Draw a stroke or place at least two anchors.");
  const bezier = kind === "Pen";
  const control = (p, sign) => ({
    x: p.x + sign * (p.dx || 0),
    y: p.y + sign * (p.dy || 0),
  });
  const segments = [["M", points[0]]];
  for (let i = 1; i < points.length; i++)
    segments.push(
      bezier
        ? ["C", control(points[i - 1], 1), control(points[i], -1), points[i]]
        : ["L", points[i]],
    );
  const coords = segments.flatMap((s) => s.slice(1));
  const x = Math.floor(Math.min(...coords.map((p) => p.x))) - 3,
    y = Math.floor(Math.min(...coords.map((p) => p.y))) - 3;
  const w = Math.ceil(Math.max(...coords.map((p) => p.x))) - x + 3,
    h = Math.ceil(Math.max(...coords.map((p) => p.y))) - y + 3;
  const d = segments
    .map(
      ([cmd, ...ps]) =>
        cmd + ps.map((p) => round(p.x - x) + " " + round(p.y - y)).join(" "),
    )
    .join(" ");
  return { x, y, w, h, d };
}
export function addStroke(files, kind, points, page = HTML) {
  const ix = editable(files, page),
    id = uniqueId(ix, kind.toLowerCase());
  const { x, y, w, h, d } = pathData(points, kind);
  const markup =
    '<svg id="' +
    id +
    '" ' +
    newKeyAttribute() +
    ' viewBox="0 0 ' +
    w +
    " " +
    h +
    '" preserveAspectRatio="none"><path d="' +
    d +
    '"/></svg>';
  const html = insertHtml(files, markup, undefined, page);
  return {
    id,
    files: setStyles(
      html,
      id,
      {
        position: "absolute",
        left: px(x),
        top: px(y),
        width: px(w),
        height: px(h),
        fill: "none",
        stroke: "#684acb",
        "stroke-width": "3",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      },
      page,
    ),
  };
}
