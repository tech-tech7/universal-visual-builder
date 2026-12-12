const paths = {
  pen: "M4 20l3-10 7-7 7 7-7 7zM4 20l7-7M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  freehand: "M2 16Q9-4 10 10T16 12T22 9",
  visible: "M2 12Q12 -3 22 12Q12 27 2 12M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  hidden: "M3 3l18 18M2 12Q12 -3 22 12Q12 27 2 12",
  locked: "M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4",
  unlocked: "M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0",
  heading: "M5 4v16M19 4v16M5 12h14",
  paragraph: "M4 5h16M4 10h15M4 15h16M4 20h10",
  textarea: "M3 4h18v16H3zM6 8h12M6 12h8",
  checkbox: "M3 3h18v18H3zM6 12l4 4 8-8",
  divider: "M3 12h18",
  audio: "M4 10h4l5-5v14l-5-5H4zM17 7q5 5 0 10",
  pointer: "M5 3l14 10-7 1-3 7z",
  rectangle: "M4 5h16v14H4z",
  ellipse: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  polygon: "M12 3l9 17H3z",
  line: "M4 20L20 4",
  text: "M3 5h18M12 5v15M8 20h8",
  button: "M3 7h18v10H3zM8 12h8",
  input: "M3 6h18v12H3zM7 9v6",
  container: "M3 4h18v16H3zM3 9h18M9 9v11",
  image: "M3 4h18v16H3zM4 17l5-5 4 3 3-5 5 7",
  video: "M3 6h12v12H3zM15 10l6-4v12l-6-4",
  form: "M5 3h14v18H5zM8 8h8M8 12h8M8 16h4",
  vector: "M3 18C9-5 15 27 21 4M2 17h3v3H2zM19 3h3v3h-3z",
  design: "M4 4h16v16H4zM4 10h16M10 10v10",
  code: "M8 6l-6 6 6 6m8-12l6 6-6 6m-3-15l-3 18",
  logic: "M4 4h5v5H4zM15 15h5v5h-5zM7 9v8h8",
  graph: "M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM12 8v4M5 16v-4h14v4",
  laptop: "M4 4h16v13H4zM2 20h20",
  tablet: "M5 3h14v18H5zM11 18h2",
  phone: "M7 2h10v20H7zM11 18h2",
  undo: "M8 4L3 9l5 5M4 9h10a6 6 0 010 12",
  redo: "M16 4l5 5-5 5M20 9H10a6 6 0 000 12",
  play: "M6 3l15 9-15 9z",
  export: "M12 3v13m-5-5l5 5 5-5M4 16v5h16v-5",
  layers: "M12 3l10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
  file: "M5 2h9l5 5v15H5zM14 2v6h5",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  box: "M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10",
  move: "M12 2v20M2 12h20m-13-7l3-3 3 3m-6 14l3 3 3-3",
  settings: "M3 6h18M3 12h18M3 18h18M8 3v6m9 0v6M9 15v6",
};
export const icon = (name, size = 16) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  (paths[name.toLowerCase()] || paths.box) +
  '"/></svg>';
export const $ = (id) => document.getElementById(id);
export function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
export function btn(text, fn, cls, ico) {
  const b = el("button", null, cls);
  if (ico) b.innerHTML = icon(ico);
  b.append(document.createTextNode(text));
  b.onclick = fn;
  return b;
}
export function input(label, value, fn, type = "text") {
  const l = el("label", label, "field"),
    i = el("input");
  i.setAttribute("aria-label", label);
  i.type = type;
  i.value = value ?? "";
  i.onchange = () => fn(i.value);
  l.append(i);
  return l;
}
// Plain inputs strip newlines. For authored snippets keep an editable,
// wrapping control and map the browser's LF normalization back on commit.
export function sourceField(label, raw, multiline = false) {
  const group = input(label, raw, () => {});
  const breaks = raw.match(/\r\n?|\n/g) || [];
  if (!multiline && !breaks.length && raw.length < 56) return group;
  const area = el("textarea");
  area.rows = Math.min(
    10,
    Math.max(2, breaks.length + 1, Math.ceil(raw.length / 36)),
  );
  area.setAttribute("aria-label", label);
  area.spellcheck = false;
  area.value = raw;
  group.lastElementChild.replaceWith(area);
  return group;
}
export function sourceValue(control, raw) {
  if (control.tagName !== "TEXTAREA") return control.value;
  const breaks = raw.match(/\r\n?|\n/g) || [];
  let i = 0;
  return control.value.replace(/\n/g, () => breaks[i++] ?? breaks[0] ?? "\n");
}
export function select(label, options, value, fn) {
  const l = el("label", label, "field"),
    s = el("select");
  s.setAttribute("aria-label", label);
  for (const [v, t] of options) {
    const o = el("option", t);
    o.value = v;
    s.append(o);
  }
  s.value = value;
  s.onchange = () => fn(s.value);
  l.append(s);
  return l;
}
export const choices = (arr) => arr.map((x) => [x, x]);
export function section(title, ...children) {
  const s = el("section", null, "group");
  s.append(el("h3", title), ...children);
  return s;
}
export function row(...children) {
  const r = el("div", null, "row");
  r.append(...children);
  return r;
}
export function modal(title, ...children) {
  const m = $("modal");
  $("modalContent").replaceChildren(el("h2", title), ...children);
  if (!m.open) m.showModal();
}
export function download(name, data, type) {
  const a = el("a");
  const url = URL.createObjectURL(new Blob([data], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
