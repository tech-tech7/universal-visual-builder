import postcss from "postcss";
import { parseFragment } from "parse5";
import { decodeHTMLAttribute } from "entities";
import { importReference } from "./css-urls.js";
import { resolveFile } from "./files.js";
import { attribute } from "./objects.js";
import {
  declarations,
  escapeAttr,
  patch,
  replaceAttributeValue,
} from "./source.js";
import { keyAttribute } from "./documents.js";

// Only ASCII hex travels inside the CSS comment or the HTML attribute.
// Even a closing comment, quotes and HTML raw-text delimiters stay inert.
function encode(text) {
  return Array.from(new TextEncoder().encode(text), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
function decode(text) {
  if (!/^(?:[0-9a-f]{2})+$/.test(text)) throw Error("Invalid disabled value.");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    Uint8Array.from(text.match(/../g), (v) => parseInt(v, 16)),
  );
}
const attrPrefix = "data-forma-off-";
function readAttribute(raw) {
  const errors = [];
  const fragment = parseFragment("<div " + raw + "></div>", {
    sourceCodeLocationInfo: true,
    onParseError: (e) => errors.push(e),
  });
  const node = fragment.childNodes[0],
    a = node?.attrs?.[0],
    loc = node?.sourceCodeLocation?.attrs?.[a?.name];
  if (
    errors.length ||
    node?.attrs?.length !== 1 ||
    loc?.startOffset !== 5 ||
    loc.endOffset !== 5 + raw.length ||
    !allowedName(a.name)
  )
    throw Error("Invalid attribute marker.");
  return a;
}
function allowedName(name) {
  return (
    /^[a-z_][\w:.-]*$/i.test(name) &&
    ![keyAttribute, "id"].includes(name.toLowerCase()) &&
    !name.toLowerCase().startsWith(attrPrefix)
  );
}
export function attributesOf(files, o) {
  const rows = [];
  for (const [key, value] of Object.entries(o.attrs)) {
    const loc = o.loc.attrs?.[key.toLowerCase()];
    if (!loc) continue;
    if (key.startsWith(attrPrefix)) {
      try {
        const raw = decode(value),
          a = readAttribute(raw);
        if (key === attrPrefix + encode(a.name))
          rows.push({ ...a, loc, disabled: true, raw });
      } catch {
        /* Unknown data attributes stay in source. */
      }
    } else if (allowedName(key)) {
      rows.push({
        name: key,
        value,
        loc,
        raw: files[o.page].slice(loc.startOffset, loc.endOffset),
      });
    }
  }
  return rows;
}
export function changeAttribute(files, o, name, operation, value = "") {
  if (!allowedName(name))
    throw Error("Choose a valid attribute. Use Rename ID for identity.");
  const page = o.page,
    source = files[page],
    rows = attributesOf(files, o);
  const matches = rows.filter(
    (r) => r.name.toLowerCase() === name.toLowerCase(),
  );
  if (matches.length > 1) throw Error("Resolve competing attributes in HTML.");
  const a = matches[0];
  if (!a) {
    if (operation !== "set") throw Error("Reopen this attribute.");
    return attribute(files, o.ref || o.id, name, value, page);
  }
  let text = "";
  if (operation === "set") {
    const raw = a.raw.includes("=")
      ? replaceAttributeValue(
          a.raw,
          { startOffset: 0, endOffset: a.raw.length },
          value,
        )
      : name + '="' + escapeAttr(value) + '"';
    text = a.disabled
      ? attrPrefix + encode(a.name) + '="' + encode(raw) + '"'
      : raw;
  } else if (operation === "toggle") {
    text = a.disabled
      ? a.raw
      : attrPrefix + encode(name.toLowerCase()) + '="' + encode(a.raw) + '"';
  } else if (operation !== "delete")
    throw Error("Unknown attribute operation.");
  return {
    ...files,
    [page]: patch(source, a.loc.startOffset, a.loc.endOffset, text),
  };
}

export function propertyGroup(prop) {
  if (prop.startsWith("--")) return "Custom properties";
  for (const [group, pattern] of [
    ["Animation", /^(animation|transition|scroll-timeline|view-timeline)/],
    ["Border", /^(border|outline|column-rule)/],
    [
      "Effects",
      /shadow|filter|opacity|blend|mask|clip|transform|rotate|scale|translate|perspective/,
    ],
    [
      "Spacing",
      /^(margin|padding|gap|row-gap|column-gap|scroll-margin|scroll-padding)/,
    ],
    [
      "Dimensions",
      /width|height|block-size|inline-size|aspect-ratio|box-sizing/,
    ],
    [
      "Typography",
      /^(font|text-|line-height|letter-|word-|white-space|vertical-align|writing-mode|direction|list-style)/,
    ],
    [
      "Layout",
      /^(display|position|inset|left|right|top|bottom|z-index|order|flex|grid|align|justify|place|float|clear|overflow|columns?|contain)/,
    ],
  ])
    if (pattern.test(prop)) return group;
  return "Appearance";
}

// Enumerate original sources, before resource expansion in the iframe.
export function styleSources(files, ix, onError = () => {}) {
  const sources = [],
    seen = new Map();
  function collect(file, start, end, condition, embedded = false) {
    const key = JSON.stringify([file, start]);
    if (seen.has(key)) {
      seen.get(key).conditions.add(condition);
      return;
    }
    let text = files[file].slice(start, end);
    if (text.startsWith("\uFEFF")) {
      start++;
      text = text.slice(1);
    }
    let root;
    try {
      root = postcss.parse(text, { from: undefined });
    } catch (e) {
      onError(file, e.message);
      return;
    }
    const sheet = {
      file,
      start,
      end,
      text,
      root,
      embedded,
      conditions: new Set([condition]),
    };
    seen.set(key, sheet);
    sources.push(sheet);
    for (const rule of root.nodes) {
      if (rule.type !== "atrule" || rule.name.toLowerCase() !== "import")
        continue;
      const link = importReference(rule.params);
      if (link)
        follow(
          file,
          link.ref,
          [condition, link.condition].filter(Boolean).join(" · "),
        );
    }
  }
  function follow(from, href, condition) {
    const file = resolveFile(from, href);
    if (file && /\.css$/i.test(file) && typeof files[file] === "string")
      collect(file, 0, files[file].length, condition);
  }
  function walk(n) {
    if (n.tagName === "template") return;
    const loc = n.sourceCodeLocation;
    if (n.tagName === "style" || n.tagName === "link") {
      const a = Object.fromEntries(n.attrs.map((a) => [a.name, a.value]));
      const media = a.media || "";
      if (
        n.tagName === "style" &&
        loc?.endTag &&
        (!a.type || a.type === "text/css")
      )
        collect(
          ix.page,
          loc.startTag.endOffset,
          loc.endTag.startOffset,
          media,
          true,
        );
      if (a.href && a.rel?.toLowerCase().split(/\s+/).includes("stylesheet"))
        follow(ix.page, a.href, media);
    }
    for (const child of n.childNodes || []) walk(child);
  }
  walk(ix.root);
  return sources;
}

// Map offsets in parse5's decoded style string back to authored HTML bytes.
// Unsupported entity spellings abort rather than rewrite adjacent source.
function inlineMap(raw) {
  const prefix = raw.match(/^[^=]+=\s*["']?/)?.[0];
  if (!prefix) throw Error("Review the inline style in HTML.");
  const quoted = /["']$/.test(prefix),
    body = raw.slice(prefix.length, quoted ? -1 : undefined);
  const offsets = [prefix.length];
  let value = "";
  for (const m of body.matchAll(
    /&(?:#(?:[xX][\da-fA-F]+|\d+)|[a-zA-Z][a-zA-Z0-9]*);?|\r\n?|[\s\S]/g,
  )) {
    const decoded = m[0][0] === "\r" ? "\n" : decodeHTMLAttribute(m[0]);
    value += decoded;
    for (let i = 1; i <= decoded.length; i++)
      offsets.push(
        prefix.length + m.index + (i === decoded.length ? m[0].length : i),
      );
  }
  return { value, offsets, quoted, quote: quoted ? prefix.at(-1) : null };
}
const parseInline = (text) =>
  postcss.parse("x{" + text + "}", { from: undefined });
function oneDeclaration(text) {
  const tree = parseInline(text);
  const d = tree.first.first;
  if (
    tree.nodes.length !== 1 ||
    tree.first.nodes.length !== 1 ||
    d?.type !== "decl" ||
    d.source.start.offset !== 2 ||
    d.source.end.offset !== text.length + 2
  )
    throw Error("Expected one declaration.");
  return d;
}
const marker = /^\/\*forma-off:v1:([0-9a-f]+)(?::([0-9a-f]+))?\*\/$/;

export function propertyList(
  files,
  ix,
  o,
  matches,
  all = false,
  onError = () => {},
) {
  const rows = [];
  function visit(sheet) {
    const { file, root, text, start, inline } = sheet;
    root.walk((n) => {
      if (!["decl", "comment"].includes(n.type)) return;
      const parent = n.parent,
        context = [];
      for (let p = parent; p && p !== root; p = p.parent) {
        if (p.type === "atrule") context.unshift("@" + p.name + " " + p.params);
        if (p.type === "rule" && p !== parent) context.unshift(p.selector);
      }
      const selector = inline ? "Inline style" : parent.selector;
      if (!inline && !all && (!selector || !matches(selector))) return;
      const from = n.source.start.offset - (inline ? 2 : 0),
        to = n.source.end.offset - (inline ? 2 : 0);
      const raw = text.slice(from, to);
      let d = n,
        original = raw,
        html,
        disabled = n.type === "comment";
      if (disabled) {
        const data = raw.match(marker);
        if (!data || (parent.type !== "rule" && parent.type !== "atrule"))
          return;
        try {
          original = decode(data[1]);
          d = oneDeclaration(original);
          if (inline && data[2]) {
            const candidate = decode(data[2]);
            if (
              decodeHTMLAttribute(candidate.replace(/\r\n?/g, "\n")) ===
                original &&
              (inline.quote
                ? !candidate.includes(inline.quote)
                : !/[\s"\x60'<>]/.test(candidate))
            )
              html = candidate;
          }
        } catch {
          return;
        }
      }
      rows.push({
        sheet,
        file,
        selector,
        context: [...sheet.conditions, ...context].filter(Boolean).join(" · "),
        from,
        to,
        at: inline ? start + inline.offsets[from] : start + from,
        until: inline ? start + inline.offsets[to] : start + to,
        raw,
        original,
        html,
        disabled,
        prop: d.prop,
        value: d.raws.value?.raw ?? d.value,
        important: !!d.important,
        group: propertyGroup(d.prop),
        next: n.next(),
      });
    });
  }
  if (o.attrs.style && o.loc.attrs?.style) {
    try {
      const { startOffset: start, endOffset: end } = o.loc.attrs.style;
      const inline = inlineMap(files[ix.page].slice(start, end)),
        text = inline.value;
      if (text !== o.attrs.style)
        throw Error("Review HTML character references in Code.");
      const root = parseInline(text);
      if (
        root.nodes.length !== 1 ||
        root.first.nodes.some((n) => !["comment", "decl"].includes(n.type))
      )
        throw Error("Review the inline declarations in Code.");
      visit({ file: ix.page, start, end, inline, text, root, conditions: [] });
    } catch (e) {
      onError(ix.page, e.message);
    }
  }
  for (const sheet of styleSources(files, ix, onError)) visit(sheet);
  return rows;
}
export function changeDeclaration(files, row, op, value) {
  const { sheet, from, to, original, disabled, file, raw } = row;
  const source = files[file];
  let next = original;
  if (op === "set") {
    const d = oneDeclaration(original);
    if (!value.trim()) throw Error("Use Delete to remove a declaration.");
    declarations(d.parent, { [row.prop]: value });
    const offset = d.prop.length + d.raws.between.length;
    if (original.slice(offset, offset + row.value.length) !== row.value)
      throw Error("Review this property in Code.");
    const comments =
      row.value.match(/(?:\s*\/\*(?:[^*]|\*(?!\/))*\*\/\s*)+$/)?.[0] || "";
    next = patch(
      original,
      offset,
      offset + row.value.length,
      value + (comments && !value.includes(comments) ? comments : ""),
    );
    oneDeclaration(next);
  } else if (op !== "toggle" && op !== "delete")
    throw Error("Unknown CSS operation.");
  const off = op === "toggle" ? !disabled : disabled;
  if (op === "delete") next = "";
  else if (off) {
    const markup =
      sheet.inline && op === "toggle" ? source.slice(row.at, row.until) : next;
    next =
      "/*forma-off:v1:" +
      encode(next) +
      (markup !== next ? ":" + encode(markup) : "") +
      "*/";
  } else if (row.next && !next.endsWith(";")) next += ";";
  const updated = patch(sheet.text, from, to, next);
  let start = sheet.start + from,
    end = sheet.start + to;
  if (sheet.inline) {
    const { offsets, quoted } = sheet.inline;
    start = sheet.start + offsets[from];
    end = sheet.start + offsets[to];
    if (
      decodeHTMLAttribute(source.slice(start, end).replace(/\r\n?/g, "\n")) !==
      raw
    )
      throw Error("Stale inline declaration.");
    parseInline(updated);
    if (op === "toggle" && disabled && row.html)
      next = row.html + next.slice(original.length);
    else next = escapeAttr(next).replaceAll("'", "&#39;");
    if (!quoted && /[\s="'\x60]/.test(next))
      next = next.replace(/[\s=\x60]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  } else {
    if (source.slice(start, end) !== raw) throw Error("Reopen the stylesheet.");
    if (sheet.embedded && /<\/style[\s/>]/i.test(updated))
      throw Error("Escape closing style tags.");
    postcss.parse(updated, { from: undefined });
  }
  return { ...files, [file]: patch(source, start, end, next) };
}
