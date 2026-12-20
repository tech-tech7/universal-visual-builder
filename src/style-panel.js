import { colorButton, colorField } from "./colors.js";
import {
  selectorWeight,
  rankCandidates,
  inheritedProperty,
  numericParts,
  compoundValue,
} from "./css-analysis.js";
import postcss from "postcss";
import {
  $,
  el,
  btn,
  input,
  sourceValue,
  sourceField,
  select,
  row,
  choices,
  modal,
  section,
} from "./ui.js";
import { CSS as mainSheet } from "./source.js";
import { attribute } from "./objects.js";
import {
  editStyle,
  classList,
  setClasses,
  simpleName,
  pseudoStates,
  variantStyle,
  variantSelector,
  timeline,
  keyframe,
  moveKey,
} from "./style-tools.js";

const control = (label) => label.lastElementChild;
const field = (name, value, type) => input(name, value, () => {}, type);
function suggestions(label, id, items) {
  const list = el("datalist");
  list.id = id;
  for (const item of items) list.append(new Option(item, item));
  control(label).setAttribute("list", id);
  return list;
}
function check(prop, value) {
  if (!value.trim() || !CSS.supports(prop, value))
    throw Error(
      "The browser does not accept this CSS value for " +
        prop +
        ". Check the unit or use source for custom syntax.",
    );
}
function attempt(error, fn) {
  return () => {
    error.textContent = "";
    try {
      fn();
    } catch (e) {
      error.textContent = e.message;
    }
  };
}
function cssRules(doc) {
  const rules = [];
  function walk(list, file, conditions = []) {
    for (const rule of list) {
      if (rule.selectorText) rules.push({ rule, file, conditions });
      if (rule.cssRules)
        walk(
          rule.cssRules,
          file,
          !rule.conditionText &&
            /Layer|Scope|Container|StyleRule/.test(rule.constructor.name)
            ? [...conditions, { text: rule.constructor.name, active: null }]
            : rule.conditionText
              ? [
                  ...conditions,
                  {
                    text: rule.conditionText,
                    active: rule.media
                      ? doc.defaultView.matchMedia(rule.conditionText).matches
                      : rule.constructor.name === "CSSSupportsRule"
                        ? CSS.supports(rule.conditionText)
                        : null,
                  },
                ]
              : conditions,
        );
    }
  }
  for (const sheet of doc.styleSheets) {
    const file = sheet.ownerNode?.dataset.sourceFile;
    if (!file) continue;
    const text = sheet.media.mediaText;
    walk(
      sheet.cssRules,
      file,
      text ? [{ text, active: doc.defaultView.matchMedia(text).matches }] : [],
    );
  }
  return rules;
}
function cascade(node, prop, rules) {
  const view = node.ownerDocument.defaultView,
    box = el("div", null, "cascade");
  const computed = (n) =>
    view.getComputedStyle(n).getPropertyValue(prop).trim() || "—";
  box.append(el("strong", "Computed · " + computed(node)));
  if (node.parentElement)
    box.append(el("span", "Parent · " + computed(node.parentElement)));
  let inherits = inheritedProperty(prop);
  for (let n = node; n; n = n.parentElement) {
    const entries = [];
    function add(style, source, conditions = [], selector) {
      const value = style?.getPropertyValue(prop);
      if (!value) return;
      const weight = selector
        ? selectorWeight(selector, (s) => n.matches(s))
        : [0, 0, 0];
      entries.push({
        value,
        source,
        conditions,
        weight,
        inline: !selector,
        important: !!style.getPropertyPriority(prop),
        inactive: conditions.some((c) => c.active === false),
        uncertain: conditions.some((c) => c.active === null),
      });
    }
    add(n.style, "inline");
    for (const { rule, file, conditions } of rules) {
      if (!rule.style?.getPropertyValue(prop)) continue;
      try {
        if (n.matches(rule.selectorText))
          add(
            rule.style,
            file + " · " + rule.selectorText,
            conditions,
            rule.selectorText,
          );
      } catch {
        continue;
      }
    }
    const winner = rankCandidates(entries);
    for (const entry of entries) {
      const { weight, value, important, conditions, source, inline } = entry;
      const outcome = entry.inactive
        ? "Inactive"
        : winner === null
          ? "Conditional"
          : entry !== winner
            ? "Overridden"
            : n === node
              ? "Leading author rule"
              : inherits
                ? "Inheritance candidate"
                : "Ancestor only";
      const score = inline ? "inline" : weight ? weight.join("-") : "unknown";
      const line = el(
        "div",
        (n === node ? "" : n.localName + " · ") +
          source +
          " → " +
          value +
          (important ? " !important" : ""),
        "rule-match",
      );
      line.prepend(el("small", outcome + " · " + score));
      if (entry === winner && (n === node || inherits))
        line.classList.add("leading");
      for (const { text, active } of conditions)
        line.append(
          el(
            "small",
            (active === null ? "Conditional" : active ? "Active" : "Inactive") +
              " · " +
              text,
          ),
        );
      box.append(line);
    }
    if (winner)
      inherits =
        (n === node || inherits) &&
        (winner.value === "inherit" ||
          (winner.value === "unset" && inheritedProperty(prop)));
    if (winner === null) inherits = false;
  }
  return box;
}

export function styleDialog(ctx, initial = {}) {
  const { files, ix, o, doc, save, reveal, reopen } = ctx;
  const node = ctx.node || doc.getElementById(o.id);
  const rules = cssRules(doc),
    tokens = new Set();
  for (const { rule } of rules)
    for (const name of rule.style) if (name.startsWith("--")) tokens.add(name);
  const paths = Object.keys(files).filter((p) => /\.css$/i.test(p));
  const scopes = [
    ...(o.tag === "body" ? ["body"] : []),
    ...(o.id ? ["#" + o.id] : []),
    ...classList(o)
      .filter(simpleName)
      .map((c) => "." + c),
    ":root",
  ];
  const classes = field("Classes", o.attrs.class);
  const sheet = select(
    "Stylesheet",
    choices(paths),
    initial.path || mainSheet,
    read,
  );
  const scope = select(
    "Style scope",
    choices(scopes),
    initial.scope || scopes[0],
    () => {
      const root = control(scope).value === ":root";
      if (root) control(state).value = "";
      if (root && !control(prop).value.startsWith("--"))
        control(prop).value = "--brand";
      else if (!root && control(prop).value.startsWith("--"))
        control(prop).value = "color";
      read();
    },
  );
  const state = select(
    "Pseudo-state",
    [["", "Default"], ...choices(pseudoStates.slice(1))],
    initial.state || "",
    read,
  );
  const width = input("Max width (px)", initial.maxWidth || "", read, "number");
  control(width).placeholder = "All widths";
  const prop = input("CSS property", initial.prop || "color", read);
  const names = suggestions(
    prop,
    "css-properties",
    new Set([
      "background",
      "border",
      "transition",
      "flex",
      "grid",
      "padding",
      "margin",
      "gap",
      ...tokens,
      ...doc.defaultView.getComputedStyle(node || doc.body),
    ]),
  );
  const value = field("CSS value", "");
  const vars = suggestions(value, "css-values", [
    "inherit",
    "initial",
    "unset",
    "auto",
    "none",
    "transparent",
    "currentColor",
    ...Array.from(tokens, (t) => "var(" + t + ")"),
  ]);
  const partsPanel = el("div", null, "css-parts");
  let partError = "",
    authored = "";
  function components() {
    if (partError) error.textContent = "";
    partError = "";
    const raw = sourceValue(control(value), authored),
      parts = numericParts(raw);
    partsPanel.replaceChildren();
    if (!parts.length) return;
    const units = [
      "",
      "px",
      "%",
      "em",
      "rem",
      "vw",
      "vh",
      "dvh",
      "ch",
      "fr",
      "deg",
      "turn",
      "rad",
      "ms",
      "s",
    ];
    function update() {
      try {
        control(value).value = compoundValue(raw, parts);
        partError = "";
      } catch (e) {
        partError = e.message;
      } finally {
        error.textContent = partError;
      }
    }
    parts.slice(0, 24).forEach((part, i) => {
      const field = input("Part " + (i + 1), part.number, () => {});
      control(field).oninput = () => {
        part.number = control(field).value;
        update();
      };
      const u = select(
        "Unit " + (i + 1),
        choices([...new Set([...units, part.unit])]),
        part.unit,
        (v) => {
          part.unit = v;
          update();
        },
      );
      const partBox = el("div");
      partBox.append(
        el("small", part.context || "Value " + (i + 1)),
        row(field, u),
      );
      partsPanel.append(partBox);
    });
  }
  control(value).oninput = components;
  const unit = select(
    "Unit",
    [
      ["", "Choose"],
      ...choices(["px", "%", "rem", "em", "vw", "vh", "fr", "deg", "ms", "s"]),
    ],
    "",
    (v) => {
      const i = control(value);
      if (v && /^[+-]?(\d+\.?\d*|\.\d+)([a-z]+|%)?$/i.test(i.value))
        i.value = parseFloat(i.value) + v;
      else if (v)
        error.textContent = "Enter one number before choosing a unit.";
      control(unit).value = "";
      components();
    },
  );
  const color = colorButton({
    label: "Pick CSS color",
    prop: () => control(prop).value,
    read: () => sourceValue(control(value), authored),
    node,
    write: (v) => {
      control(value).value = v;
      components();
    },
  });
  const detail = el("div"),
    error = el("p", null, "inline-error"),
    guide = el("div", null, "hint");
  const settings = () => ({
    path: control(sheet).value,
    scope: control(scope).value,
    state: control(state).value,
    maxWidth:
      control(width).value === "" ? undefined : control(width).valueAsNumber,
    prop: control(prop).value.trim(),
  });
  function read() {
    const opts = settings(),
      selector = opts.scope + opts.state;
    control(state).disabled = opts.scope === ":root";
    detail.replaceChildren();
    authored = "";
    control(value).value = "";
    partsPanel.replaceChildren();
    error.textContent = "";
    const media = Number.isFinite(opts.maxWidth)
      ? "(max-width: " + opts.maxWidth + "px)"
      : "";
    guide.textContent =
      selector +
      " · " +
      doc.defaultView.innerWidth +
      "px" +
      (media
        ? " · " +
          (doc.defaultView.matchMedia(media).matches
            ? "Active "
            : "Inactive ") +
          media
        : "") +
      (opts.scope[0] === "#" ? "" : " · Shared wherever this sheet applies");
    try {
      const css =
        opts.path === mainSheet
          ? ix.sheet
          : postcss.parse(files[opts.path], { from: undefined });
      const parents = media
        ? css.nodes.filter(
            (n) =>
              n.type === "atrule" && n.name === "media" && n.params === media,
          )
        : [css];
      const matches = parents
        .flatMap((x) => x.nodes || [])
        .filter((n) => n.type === "rule" && n.selector === selector);
      for (const rule of matches) {
        const decl = rule.nodes
          .filter((d) => d.type === "decl" && d.prop === opts.prop)
          .at(-1);
        if (decl) authored = decl.raws.value?.raw ?? decl.value;
        detail.append(
          btn(
            "View rule · line " + rule.source.start.line,
            () => {
              $("modal").close();
              reveal(
                opts.path,
                rule.source.start.offset,
                rule.source.end.offset,
              );
            },
            "outline",
          ),
        );
      }
      control(value).replaceWith(control(sourceField("CSS value", authored)));
      control(value).oninput = components;
      if (control(value).tagName === "INPUT")
        control(value).setAttribute("list", vars.id);
      components();
      detail.prepend(
        el(
          "p",
          "Authored · " + (control(value).value || "No declaration"),
          "mono",
        ),
      );
      if (node) detail.append(cascade(node, opts.prop, rules));
      else
        detail.append(
          el("p", "Select a live element to inspect computed values.", "hint"),
        );
    } catch (e) {
      error.textContent = e.message;
    }
  }
  function apply(remove) {
    const opts = settings(),
      v = sourceValue(control(value), authored).trim();
    if (!remove && partError) throw Error(partError);
    if (!remove) check(opts.prop, v);
    if (control(width).validity.badInput || opts.maxWidth === 0)
      throw Error("Enter a breakpoint or leave the field empty.");
    save(
      editStyle(
        files,
        o.id || o.ref,
        { ...opts, value: remove ? null : v },
        ix.page,
      ),
    );
    reopen(opts);
  }
  const panel = el("div", null, "style-editor");
  panel.append(
    row(
      classes,
      btn(
        "Update classes",
        attempt(error, () => {
          const text = control(classes).value.trim();
          save(setClasses(files, o.id || o.ref, text, ix.page));
          const name = text.split(/\s+/).filter(simpleName).at(-1);
          reopen({ ...settings(), scope: name ? "." + name : scopes[0] });
        }),
        "outline",
      ),
    ),
    row(sheet, scope),
    row(state, width),
    guide,
    row(prop, value),
    names,
    vars,
    partsPanel,
    row(
      color,
      unit,
      btn(
        "Remove value",
        attempt(error, () => apply(true)),
        "outline",
      ),
      btn(
        "Apply CSS",
        attempt(error, () => apply(false)),
        "primary",
      ),
    ),
    error,
    detail,
    el(
      "p",
      "Ranked by importance, inline style, specificity and order. Computed values include browser defaults and animation. Test hover and focus in Preview.",
      "hint",
    ),
  );
  modal("Style editor · " + (o.id || o.tag), panel);
  read();
}

export function variantControls({ files, ix, o, save, node }) {
  const name = field("Variant name", o.attrs["data-variant"]);
  const options = new Set(
    [...ix.objects.values()]
      .filter((n) => n.attrs["data-instance"] === o.attrs["data-instance"])
      .map((n) => n.attrs["data-variant"])
      .filter(Boolean),
  );
  const choicesList = suggestions(name, "variants", options);
  const prop = field("Variant property", "background");
  const value = field("Variant value", "");
  const error = el("p", null, "inline-error");
  const current = () => control(name).value.trim();
  function read() {
    control(value).value = "";
    if (!simpleName(current())) return;
    const selector = variantSelector(ix, o, current());
    const matches = ix.sheet.nodes.filter(
      (n) => n.type === "rule" && n.selector === selector,
    );
    control(value).value =
      matches
        .at(-1)
        ?.nodes.filter(
          (n) => n.type === "decl" && n.prop === control(prop).value,
        )
        .at(-1)?.value || "";
  }
  control(prop).onchange = control(name).onchange = attempt(error, read);
  attempt(error, read)();
  return section(
    "Component · " + o.attrs["data-instance"],
    name,
    choicesList,
    btn(
      "Use variant",
      attempt(error, () => {
        if (current() && !simpleName(current()))
          throw Error("Use a simple variant name.");
        save(attribute(files, o.id, "data-variant", current(), ix.page));
      }),
      "outline",
    ),
    row(
      prop,
      colorField(
        value,
        () => control(prop).value,
        node,
        (v) => (control(value).value = v),
        "Pick variant color",
      ),
    ),
    btn(
      "Save shared variant",
      attempt(error, () => {
        const key = control(prop).value,
          v = control(value).value;
        check(key, v);
        save(variantStyle(files, o.id, current(), { [key]: v }, ix.page));
      }),
      "outline",
    ),
    error,
    el(
      "p",
      "Use an empty name to return to default. Shared styles apply to this component’s root.",
      "hint",
    ),
  );
}

export function animationPanel(ctx, previous, remember) {
  const { o, ix, files, doc, save } = ctx;
  const panel = el("details", null, "motion");
  panel.append(el("summary", "Animation timeline"));
  panel.open = !!previous;
  let track;
  try {
    track = timeline(ix, o.id);
  } catch (e) {
    panel.append(el("p", e.message, "hint"));
    return panel;
  }
  const { name, frames, properties } = track;
  const error = el("p", null, "inline-error");
  const at = field("Key (%)", previous?.at ?? 0, "number"),
    prop = field("Animated property", previous?.prop || "opacity"),
    value = field("Key value", "");
  const duration = field(
    "Duration (ms)",
    parseFloat(properties.get("animation-duration") || "1000ms"),
    "number",
  );
  const easing = field(
    "Easing",
    properties.get("animation-timing-function") || "ease",
  );
  const repeat = select(
    "Iterations",
    [
      ["1", "Once"],
      ["infinite", "Loop"],
    ],
    properties.get("animation-iteration-count") || "1",
    () => {},
  );
  const rail = field("Scrub animation", control(at).value, "range");
  control(rail).min = "0";
  control(rail).max = "100";
  const marks = el("div", null, "keymarks");
  const animation = () =>
    doc
      .getElementById(o.id)
      ?.getAnimations()
      .find((a) => a.animationName === name);
  function load(seek) {
    const pct = control(at).valueAsNumber;
    control(rail).value = pct;
    const node = frames.get(pct);
    if (node && !node.nodes.some((n) => n.prop === control(prop).value) && seek)
      control(prop).value =
        node.nodes.find((n) => n.type === "decl")?.prop || "opacity";
    control(value).value =
      node?.nodes.find((n) => n.prop === control(prop).value)?.value || "";
    if (seek) {
      const anim = animation();
      if (anim) {
        anim.pause();
        anim.currentTime = (anim.effect.getTiming().duration * pct) / 100;
      }
    }
  }
  control(at).onchange = () => load(true);
  control(prop).onchange = () => load(false);
  control(rail).oninput = () => {
    control(at).value = control(rail).value;
    load(true);
  };
  const lanes = new Map();
  for (const percent of [...frames.keys()].sort((a, b) => a - b)) {
    for (const declaration of frames.get(percent).nodes) {
      if (declaration.type !== "decl") continue;
      const property = declaration.prop;
      if (!lanes.has(property)) {
        const lane = el("div", null, "track-lane");
        lane.append(el("strong", property));
        lanes.set(property, lane);
        marks.append(lane);
      }
      const b = btn(
        percent + "%",
        () => {
          control(at).value = percent;
          control(prop).value = property;
          load(true);
        },
        "outline",
      );
      b.title = declaration.toString();
      lanes.get(property).append(b);
    }
  }
  const destination = field("Move key to (%)", "", "number");
  if (frames.size)
    marks.append(
      row(
        destination,
        btn(
          "Move key",
          attempt(error, () => {
            const target = control(destination).valueAsNumber,
              property = control(prop).value;
            const next = moveKey(
              files,
              o.id,
              property,
              control(at).valueAsNumber,
              target,
              ix.page,
            );
            remember({ prop: property, at: target });
            save(next);
          }),
          "outline",
        ),
      ),
    );
  function update(remove) {
    const settings = {
      at: control(at).valueAsNumber,
      prop: control(prop).value.trim(),
      value: remove ? null : control(value).value.trim(),
      duration: control(duration).valueAsNumber,
      easing: control(easing).value,
      repeat: control(repeat).value === "infinite",
    };
    if (!remove) check(settings.prop, settings.value);
    check("animation-timing-function", settings.easing);
    const next = keyframe(files, o.id, settings, ix.page);
    remember(settings);
    save(next);
  }
  panel.ontoggle = () => {
    if (panel.isConnected)
      remember(
        panel.open
          ? { at: control(at).valueAsNumber, prop: control(prop).value }
          : null,
      );
  };
  panel.append(
    rail,
    marks,
    row(at, duration),
    prop,
    colorField(
      value,
      () => control(prop).value,
      doc.getElementById(o.id),
      (v) => (control(value).value = v),
      "Pick animation color",
    ),
    row(easing, repeat),
    row(
      btn(
        "Set key",
        attempt(error, () => update(false)),
        "primary",
      ),
      btn(
        "Remove key value",
        attempt(error, () => update(true)),
        "outline",
      ),
    ),
    error,
  );
  if (frames.size)
    panel.append(
      row(
        btn(
          "Replay",
          attempt(error, () => {
            const anim = animation();
            if (!anim)
              throw Error("No active animation for this object on the canvas.");
            anim.currentTime = 0;
            anim.play();
          }),
          "outline",
          "play",
        ),
        btn("Pause", () => animation()?.pause(), "outline"),
      ),
    );
  load(false);
  return panel;
}
