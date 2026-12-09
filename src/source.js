import { parse as htmlParse } from "parse5";
import postcss from "postcss";
import { parse as jsParse } from "acorn";
import { simple } from "acorn-walk";

export const HTML = "index.html",
  CSS = "styles.css",
  JS = "app.js";
export const escapeText = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export const escapeAttr = (value) =>
  escapeText(value).replaceAll('"', "&quot;");
export function patch(text, start, end, value) {
  return text.slice(0, start) + value + text.slice(end);
}
export function analyze(files) {
  const issues = [],
    objects = new Map(),
    templates = new Map(),
    references = [],
    styles = new Map();
  const doc = htmlParse(files[HTML], {
    sourceCodeLocationInfo: true,
    onParseError: (e) => {
      if (e.code !== "missing-doctype")
        issues.push("HTML line " + e.startLine + " · " + e.code);
    },
  });
  let body;
  function visit(node, parent = null, inBody = false, definition = null) {
    const loc = node.sourceCodeLocation;
    if (node.tagName === "body") {
      body = node;
      inBody = true;
    }
    const attrs = Object.fromEntries(
      (node.attrs || []).map((a) => [a.name, a.value]),
    );
    let owner = parent;
    if (node.tagName && inBody && loc && attrs.id) {
      if (objects.has(attrs.id))
        issues.push(
          'Duplicate ID "' + attrs.id + '". Rename one occurrence in HTML.',
        );
      const obj = {
        id: attrs.id,
        tag: node.tagName,
        attrs,
        loc,
        parent,
        definition,
        node,
      };
      objects.set(attrs.id, obj);
      owner = obj.id;
      if (node.tagName === "template") {
        templates.set(obj.id, obj);
        definition = obj.id;
      }
      if (attrs["data-instance"])
        references.push({
          from: obj.id,
          to: attrs["data-instance"],
          kind: "instance",
          file: HTML,
          at: loc.startOffset,
        });
    }
    for (const c of (node.content || node).childNodes || [])
      visit(c, owner, inBody, definition);
  }
  visit(doc);
  if (!body?.sourceCodeLocation?.endTag)
    issues.push("Add an explicit <body> and </body> to edit the canvas.");
  let sheet, ast;
  try {
    sheet = postcss.parse(files[CSS], { from: undefined });
    sheet.walkRules((rule) => {
      for (const selector of rule.selectors) {
        if (selector[0] !== "#" || !objects.has(selector.slice(1))) continue;
        const id = selector.slice(1);
        references.push({
          from: CSS,
          to: id,
          kind: "selector",
          file: CSS,
          at: rule.source.start.offset,
        });
        if (rule.parent === sheet && rule.selector === "#" + id)
          styles.set(id, [...(styles.get(id) || []), rule]);
      }
    });
  } catch (e) {
    issues.push("CSS · " + e.reason + " (line " + e.line + ")");
  }
  try {
    ast = jsParse(files[JS], {
      ecmaVersion: "latest",
      sourceType: "script",
      locations: true,
    });
    simple(ast, {
      CallExpression(n) {
        const arg = n.arguments[0],
          property = n.callee.property?.name;
        if (
          arg?.type === "Literal" &&
          typeof arg.value === "string" &&
          ["querySelector", "getElementById"].includes(property)
        ) {
          const id =
            property === "querySelector" ? arg.value.slice(1) : arg.value;
          if (
            objects.has(id) &&
            (property !== "querySelector" || arg.value[0] === "#")
          )
            references.push({
              from: JS,
              to: id,
              kind: "literal lookup",
              file: JS,
              at: n.start,
            });
        }
      },
    });
  } catch (e) {
    issues.push("JavaScript · " + e.message);
  }
  return { issues, objects, templates, references, styles, body, sheet, ast };
}
export function editable(files) {
  const ix = analyze(files);
  if (ix.issues.length) throw Error(ix.issues.join("\n"));
  return ix;
}
export function uniqueId(ix, base) {
  let i = 1;
  while (ix.objects.has(base + "-" + i)) i++;
  return base + "-" + i;
}
export function insertHtml(files, fragment, parent) {
  const ix = editable(files),
    node = parent ? ix.objects.get(parent)?.node : ix.body;
  const at = node?.sourceCodeLocation?.endTag?.startOffset;
  if (at == null)
    throw Error("Choose a container with an explicit closing tag.");
  return {
    ...files,
    [HTML]: patch(files[HTML], at, at, "\n" + fragment + "\n"),
  };
}
export function changeText(files, id, text) {
  const o = editable(files).objects.get(id);
  if (!o?.loc.endTag || o.node.childNodes.some((c) => c.nodeName !== "#text"))
    throw Error("Edit nested content and comments in HTML source.");
  return {
    ...files,
    [HTML]: patch(
      files[HTML],
      o.loc.startTag.endOffset,
      o.loc.endTag.startOffset,
      escapeText(text),
    ),
  };
}
export function setStyles(files, id, props) {
  const ix = editable(files);
  if (!ix.objects.has(id) || !/^[-_a-zA-Z][\w-]*$/.test(id))
    throw Error("Visual style editing requires a simple unique ID.");
  const rules = ix.styles.get(id) || [];
  if (rules.length > 1)
    throw Error(
      "Multiple #" + id + " rules. Resolve the cascade in CSS source.",
    );
  let rule = rules[0];
  if (!rule) {
    rule = postcss.rule({ selector: "#" + id });
    ix.sheet.append(rule);
  }
  for (const [prop, value] of Object.entries(props)) {
    const matches = (rule.nodes || []).filter(
      (n) => n.type === "decl" && n.prop === prop,
    );
    if (matches.length > 1)
      throw Error("Multiple declarations for " + prop + ". Edit CSS source.");
    if (matches.length) matches[0].value = String(value);
    else rule.append({ prop, value: String(value) });
  }
  const css = ix.sheet.toString();
  postcss.parse(css);
  return { ...files, [CSS]: css };
}
export function nodeSource(files, id) {
  const o = editable(files).objects.get(id);
  if (!o) throw Error("Select an object.");
  return files[HTML].slice(o.loc.startOffset, o.loc.endOffset);
}
export function remove(files, id) {
  const o = editable(files).objects.get(id);
  return {
    ...files,
    [HTML]: patch(files[HTML], o.loc.startOffset, o.loc.endOffset, ""),
  };
}
export function moveInto(files, id, parent) {
  const ix = editable(files),
    o = ix.objects.get(id),
    dest = ix.objects.get(parent);
  if (!o || (parent && !dest)) throw Error("Unknown object.");
  if (
    dest &&
    dest.loc.startOffset >= o.loc.startOffset &&
    dest.loc.endOffset <= o.loc.endOffset
  )
    throw Error("Choose a container outside the selection.");
  return insertHtml(remove(files, id), nodeSource(files, id), parent);
}
