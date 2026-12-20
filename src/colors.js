import parser from "postcss-value-parser";
import { btn, el, input, row, select, choices } from "./ui.js";
import { patch } from "./source.js";

export const colorProperty = (name) =>
  /color|^background($|-image$)|^border($|-(top|bottom|left|right|inline|block)(-start|-end)?$)|^(outline|column-rule|text-decoration|text-emphasis|text-shadow|box-shadow|filter|backdrop-filter|fill|stroke|bgcolor|text|link|alink|vlink|accent|caret|mask-image|border-image)$|^--/i.test(
    name,
  );

// Only descend into color-bearing containers. In particular var fallbacks,
// URLs, relative colors and color-mix expressions are opaque.
export function colorParts(
  value,
  accepts = (text) => CSS.supports("color", text),
) {
  const parts = [];
  parser(value).walk((n) => {
    if (!["word", "function"].includes(n.type)) return false;
    if (
      n.type === "function" &&
      /^(?:[-\w]*gradient|drop-shadow)$/i.test(n.value)
    )
      return true;
    const text = value.slice(n.sourceIndex, n.sourceEndIndex);
    if (
      n.type === "function" &&
      (!/^(rgb|hsl)a?$/i.test(n.value) ||
        n.unclosed ||
        /[a-z(]/i.test(
          text.slice(text.indexOf("(") + 1).replace(/deg|grad|turn|rad/gi, ""),
        ))
    )
      return false;
    if (n.type === "word" && !/^(?:#[a-f0-9]{3,8}|[a-z]+)$/i.test(text))
      return false;
    if (
      !/^(currentcolor|inherit|unset|revert|initial)$/i.test(text) &&
      accepts(text)
    )
      parts.push({ start: n.sourceIndex, end: n.sourceEndIndex, text });
    return false;
  });
  return parts;
}
export function toHsl([r, g, b, a]) {
  r /= 255;
  g /= 255;
  b /= 255;
  const high = Math.max(r, g, b),
    low = Math.min(r, g, b),
    d = high - low,
    l = (high + low) / 2;
  const h = !d
    ? 0
    : high === r
      ? (g - b) / d
      : high === g
        ? 2 + (b - r) / d
        : 4 + (r - g) / d;
  return [
    (h * 60 + 360) % 360,
    d ? (100 * d) / (1 - Math.abs(2 * l - 1)) : 0,
    l * 100,
    a,
  ];
}
export function toRgb([h, s, l, a]) {
  l /= 100;
  const c = (s / 100) * Math.min(l, 1 - l);
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - c * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [channel(0), channel(8), channel(4), a];
}
const round = (n) => Math.round(n * 1000) / 1000;
export function formatColor(hsla, format) {
  const [h, s, l, a] = hsla.map(round),
    rgb = toRgb(hsla).slice(0, 3);
  const alpha = a === 1 ? "" : " / " + a;
  if (format === "HSL")
    return "hsl(" + h + " " + s + "% " + l + "%" + alpha + ")";
  if (format === "RGB") return "rgb(" + rgb.join(" ") + alpha + ")";
  if (a !== 1) rgb.push(Math.round(a * 255));
  return "#" + rgb.map((n) => n.toString(16).padStart(2, "0")).join("");
}
function parseColor(text) {
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.fillStyle = text;
  const color = ctx.fillStyle;
  if (color.startsWith("#"))
    return toHsl([
      ...color
        .slice(1)
        .match(/../g)
        .map((n) => parseInt(n, 16)),
      1,
    ]);
  const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number);
  return toHsl([r, g, b, a]);
}
function preview(node, prop, attr) {
  if (!node || (attr && !colorProperty(prop))) return () => {};
  const key = attr ? prop : "style",
    initial = node.getAttribute(key);
  return (v) => {
    if (v === undefined) {
      if (initial === null) node.removeAttribute(key);
      else node.setAttribute(key, initial);
    } else if (attr) node.setAttribute(prop, v);
    else node.style.setProperty(prop, v, "important");
  };
}
export function colorButton({ prop, read, write, node, attr = false, label }) {
  const button = btn(
    "",
    () => {
      const name = typeof prop === "function" ? prop() : prop;
      const source = read(),
        parts = colorParts(source);
      if (!source.trim())
        parts.push({ start: 0, end: source.length, text: "#664bc4" });
      const dialog = el("dialog", null, "color-picker");
      const close = () => {
        previewValue();
        dialog.close();
        dialog.remove();
      };
      const previewValue = preview(node, name, attr);
      dialog.oncancel = (e) => {
        e.preventDefault();
        close();
      };
      const cancel = btn("Cancel", close, "outline");
      dialog.append(el("h2", "Color · " + name));
      if (!parts.length) {
        dialog.append(
          el(
            "p",
            "No editable color literal. Keep variables, currentColor and advanced expressions intact, or edit the value in the source field.",
            "hint",
          ),
          cancel,
        );
        document.body.append(dialog);
        dialog.showModal();
        return;
      }
      let index = 0,
        hsla,
        format = "HEX",
        draft = source;
      const swatches = el("div", null, "color-stops"),
        sample = el("div", null, "color-sample"),
        result = el("code"),
        error = el("div", null, "inline-error");
      const manual = input("Color value", "", () => {}).lastElementChild;
      const mode = select(
        "Format",
        choices(["HEX", "RGB", "HSL"]),
        format,
        (v) => {
          format = v;
          update();
        },
      );
      const sliders = ["Hue", "Saturation", "Lightness", "Alpha"].map(
        (name, i) => {
          const line = el("label", name, "color-line"),
            track = el("input"),
            amount = el("input");
          track.type = "range";
          amount.type = "number";
          for (const field of [track, amount]) {
            field.min = 0;
            field.max = i === 0 ? 360 : 100;
            field.step = i === 3 ? "0.1" : "1";
            field.setAttribute(
              "aria-label",
              name + (field === track ? "" : " value"),
            );
            field.oninput = () => {
              if (field.value === "" || !field.validity.valid) return;
              hsla[i] = +field.value / (i === 3 ? 100 : 1);
              update(field);
            };
          }
          line.append(track, amount);
          return { line, track, amount };
        },
      );
      const rgb = ["Red", "Green", "Blue"].map((name, i) => {
        const field = input(name, 0, () => {}, "number"),
          c = field.lastElementChild;
        c.min = 0;
        c.max = 255;
        c.oninput = () => {
          if (!c.value || !c.validity.valid) return;
          const channels = toRgb(hsla);
          channels[i] = +c.value;
          hsla = toHsl(channels);
          update(c);
        };
        return field;
      });
      const apply = btn(
        "Apply color",
        () => {
          close();
          button.style.setProperty("--swatch", manual.value);
          write(draft);
        },
        "primary",
      );
      function update(active, literal = formatColor(hsla, format)) {
        const part = parts[index];
        draft = patch(source, part.start, part.end, literal);
        if (active !== manual) manual.value = literal;
        mode.lastElementChild.value = format;
        error.textContent = "";
        apply.disabled = false;
        result.textContent = draft;
        sample.style.backgroundColor = literal;
        const [h, s, l] = hsla;
        sliders.forEach(({ track, amount }, i) => {
          const v =
            i === 3 ? Math.round(hsla[i] * 1000) / 10 : Math.round(hsla[i]);
          if (track !== active) track.value = v;
          if (amount !== active) amount.value = v;
        });
        sliders[1].track.style.background =
          "linear-gradient(to right,hsl(" +
          h +
          " 0% " +
          l +
          "%),hsl(" +
          h +
          " 100% " +
          l +
          "%))";
        sliders[2].track.style.background =
          "linear-gradient(to right,black,hsl(" + h + " " + s + "% 50%),white)";
        sliders[3].track.style.background =
          "linear-gradient(to right,transparent,hsl(" +
          h +
          " " +
          s +
          "% " +
          l +
          "%))";
        const channels = toRgb(hsla);
        rgb.forEach((f, i) => {
          if (f.lastElementChild !== active)
            f.lastElementChild.value = channels[i];
        });
        previewValue(draft);
      }
      manual.setAttribute("aria-label", "Color value");
      manual.oninput = () => {
        const val = manual.value.trim();
        if (colorParts(val)[0]?.text !== val) {
          apply.disabled = true;
          error.textContent = "Enter one HEX, RGB, HSL or named color.";
          return;
        }
        hsla = parseColor(val);
        format = /^hsl/i.test(val) ? "HSL" : /^rgb/i.test(val) ? "RGB" : "HEX";
        update(manual, val);
      };
      function choose(i) {
        index = i;
        for (const [j, b] of [...swatches.children].entries())
          b.setAttribute("aria-pressed", String(j === i));
        manual.value = parts[i].text;
        manual.oninput();
      }
      parts.forEach((p, i) => {
        const b = btn(p.text, () => choose(i), "outline");
        b.style.setProperty("--swatch", p.text);
        swatches.append(b);
      });
      const field = el("label", "Color value", "field");
      field.append(manual);
      dialog.append(
        swatches,
        sample,
        row(mode, field),
        ...sliders.map((s) => s.line),
        row(...rgb),
        result,
        error,
        row(cancel, apply),
      );
      document.body.append(dialog);
      dialog.showModal();
      choose(0);
    },
    "color-button outline",
  );
  button.title = label || "Pick color";
  button.setAttribute("aria-label", button.title);
  button.style.setProperty(
    "--swatch",
    colorParts(read())[0]?.text || "#664bc4",
  );
  return button;
}
export function colorField(field, prop, node, write, label) {
  const wrap = el("div", null, "color-field");
  wrap.append(
    field,
    colorButton({
      prop,
      node,
      label,
      read: () => field.lastElementChild.value,
      write,
    }),
  );
  return wrap;
}
