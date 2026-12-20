import { boxOf, px, resizeBox, snapAxis, pathData, round } from "./geometry.js";
import { unlockable } from "./layers.js";
import { el, btn } from "./ui.js";

export function moveGuides(element, doc, ignore) {
  const x = [
      0,
      doc.documentElement.clientWidth / 2,
      doc.documentElement.clientWidth,
    ],
    y = [0];
  for (const other of element.parentElement.children) {
    if (
      other === element ||
      !other.id ||
      ignore?.has(other.id) ||
      !other.getClientRects().length
    )
      continue;
    const r = other.getBoundingClientRect();
    x.push(r.left, r.left + r.width / 2, r.right);
    y.push(r.top, r.top + r.height / 2, r.bottom);
  }
  return { x, y, rect: element.getBoundingClientRect() };
}
export function moveDelta(d, dx, dy, snap, overlay, scale) {
  const { x, y, rect } = d.guides;
  const a = snapAxis(rect.left + dx, rect.width, x, snap),
    b = snapAxis(rect.top + dy, rect.height, y, snap);
  overlay.replaceChildren();
  for (const [axis, value] of [
    ["left", a.guide],
    ["top", b.guide],
  ]) {
    if (value === undefined) continue;
    const guide = el("i", null, "smart-guide " + axis);
    guide.style[axis] = px(value * scale);
    overlay.append(guide);
  }
  return { x: a.point - rect.left, y: b.point - rect.top };
}
export function handles({
  overlay,
  doc,
  resolveNode,
  touch,
  ids,
  selected,
  ix,
  scale,
  save,
  cancel,
}) {
  overlay.replaceChildren();
  if (!doc?.body || !selected || ix.issues.length) return;
  for (const id of ids) {
    const node = resolveNode(id);
    if (!node?.getClientRects().length) continue;
    const box = boxOf(node);
    const frame = el("div", null, "selection-box");
    const position = (b) => {
      Object.assign(frame.style, {
        left: px((b.cx - b.w / 2) * scale),
        top: px((b.cy - b.h / 2) * scale),
        width: px(b.w * scale),
        height: px(b.h * scale),
        rotate: b.angle + "deg",
      });
    };
    position(box);
    overlay.append(frame);
    if (node === doc.body || id !== selected || !unlockable(ix, id)) continue;
    if (matchMedia("(pointer: coarse)").matches && ids.size === 1) {
      const grip = btn("", null, "touch-move", "move");
      if ((box.cx + box.w / 2) * scale + 46 < overlay.clientWidth)
        grip.style.right = "-44px";
      else if ((box.cx - box.w / 2) * scale > 46) {
        grip.style.right = "auto";
        grip.style.left = "-44px";
      }
      frame.append(grip);
      touch(grip, node, id);
    }
    for (const edge of ["nw", "ne", "sw", "se", "rotate"]) {
      const name = edge === "rotate" ? "Rotate selection" : "Resize " + edge;
      const grip = btn("", null, "grip " + edge);
      grip.setAttribute("aria-label", name);
      grip.title = name;
      frame.append(grip);
      grip.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        grip.setPointerCapture(e.pointerId);
        const rect = overlay.getBoundingClientRect();
        const angle = (event) =>
          (Math.atan2(
            (event.clientY - rect.top) / scale - box.cy,
            (event.clientX - rect.left) / scale - box.cx,
          ) *
            180) /
          Math.PI;
        const initial = angle(e);
        let props;
        grip.onpointermove = (event) => {
          if (edge === "rotate") {
            const value = box.angle + angle(event) - initial;
            props = {
              rotate:
                (event.shiftKey ? Math.round(value / 15) * 15 : round(value)) +
                "deg",
            };
          } else
            props = resizeBox(
              box,
              edge,
              (event.clientX - e.clientX) / scale,
              (event.clientY - e.clientY) / scale,
              event.shiftKey,
            );
          Object.assign(node.style, props);
          position(boxOf(node));
        };
        grip.onpointerup = () => {
          grip.onpointermove = null;
          if (props) save(id, props);
        };
        grip.onpointercancel = () => {
          grip.onpointermove = null;
          cancel();
        };
      };
    }
  }
}

export function vectorTool(host, finish) {
  let points = [],
    kind;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("sketch");
  host.append(svg);
  function reset() {
    points = [];
    svg.replaceChildren();
    kind = null;
  }
  function submit() {
    if (points.length < 2) return;
    const stroke = points;
    const type = kind;
    reset();
    finish(type, stroke);
  }
  function paint() {
    svg.replaceChildren();
    function shape(tag, attrs) {
      const node = document.createElementNS(svg.namespaceURI, tag);
      for (const [name, value] of Object.entries(attrs))
        node.setAttribute(name, value);
      svg.append(node);
    }
    if (points.length > 1) {
      const { x, y, d } = pathData(points, kind);
      shape("path", {
        d,
        transform: "translate(" + x + " " + y + ")",
        fill: "none",
        stroke: "#684acb",
        "stroke-width": 3,
      });
    }
    if (kind === "Pen")
      for (const { x, y, dx, dy } of points) {
        if (dx || dy) {
          shape("line", {
            x1: x - dx,
            y1: y - dy,
            x2: x + dx,
            y2: y + dy,
            stroke: "#4574e7",
          });
          shape("circle", { cx: x + dx, cy: y + dy, r: 3, fill: "#4574e7" });
        }
        shape("circle", {
          cx: x,
          cy: y,
          r: 4,
          fill: "white",
          stroke: "#684acb",
        });
      }
  }
  function start(event, tool, doc) {
    kind = tool;
    const point = {
      x: event.clientX + doc.defaultView.scrollX,
      y: event.clientY + doc.defaultView.scrollY,
      dx: 0,
      dy: 0,
    };
    if (
      kind === "Pen" &&
      points.length > 1 &&
      Math.hypot(point.x - points.at(-1).x, point.y - points.at(-1).y) < 3
    ) {
      submit();
      return;
    }
    points.push(point);
    paint();
    doc.documentElement.setPointerCapture(event.pointerId);
    function move(e) {
      const x = e.clientX + doc.defaultView.scrollX,
        y = e.clientY + doc.defaultView.scrollY;
      if (tool === "Pen") {
        point.dx = x - point.x;
        point.dy = y - point.y;
      } else if (
        Math.hypot(x - points.at(-1).x, y - points.at(-1).y) > 1.5 &&
        points.length < 4096
      )
        points.push({ x, y });
      paint();
    }
    function up(e) {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", up);
      if (e.type === "pointercancel") reset();
      else if (tool === "Freehand") {
        if (points.length > 1) submit();
        else reset();
      }
    }
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", up);
  }
  return {
    start,
    reset,
    submit,
    resize(scale, w, h, view) {
      svg.setAttribute(
        "viewBox",
        [view?.scrollX || 0, view?.scrollY || 0, w, h].join(" "),
      );
      svg.style.width = px(w * scale);
      svg.style.height = px(h * scale);
    },
  };
}

// Keep content editing outside the sandbox projection. Only the accepted text
// goes through the same escaped leaf edit used by the inspector.
export function editOnCanvas(host, node, o, scale, save) {
  if (
    !o?.loc.endTag ||
    o.attrs["data-instance"] ||
    ![
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "button",
      "p",
      "span",
      "label",
      "a",
      "div",
      "strong",
      "em",
      "li",
      "textarea",
      "blockquote",
      "summary",
      "legend",
      "td",
      "th",
      "small",
      "b",
      "i",
      "code",
      "pre",
    ].includes(o.tag) ||
    o.node.childNodes.some((n) => n.nodeName !== "#text")
  )
    return;
  const editor = el("textarea", null, "canvas-text");
  const rect = node.getBoundingClientRect(),
    style = node.ownerDocument.defaultView.getComputedStyle(node);
  const original = o.node.childNodes.map((n) => n.value).join("");
  editor.setAttribute("aria-label", "Edit canvas text");
  editor.title =
    "Enter to apply · Shift+Enter for a new line · Escape to cancel";
  editor.value = original;
  const w = Math.min(Math.max(148, rect.width * scale), host.clientWidth);
  Object.assign(editor.style, {
    width: px(w),
    height: px(Math.max(48, rect.height * scale + 12)),
    left: px(Math.min(Math.max(0, rect.left * scale), host.clientWidth - w)),
    top: px(Math.max(0, rect.top * scale)),
    fontFamily: style.fontFamily,
    fontSize: px(Math.max(14, parseFloat(style.fontSize) * scale)),
    fontWeight: style.fontWeight,
  });
  function finish(apply) {
    editor.onblur = null;
    editor.remove();
    if (apply && editor.value !== original) save(editor.value);
  }
  editor.onkeydown = (e) => {
    if (e.isComposing || e.shiftKey || !["Escape", "Enter"].includes(e.key))
      return;
    e.preventDefault();
    e.stopPropagation();
    finish(e.key === "Enter");
  };
  editor.onblur = () => finish(true);
  host.append(editor);
  editor.focus();
  editor.select();
}
