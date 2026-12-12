import {
  indexDocument,
  projectIds,
  newKeyAttribute,
  requireSinglePage,
} from "./documents.js";
import { readFlows } from "./workflows.js";
import postcss from "postcss";
import { parseModule } from "./module-source.js";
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
export function replaceAttributeValue(source, range, value) {
  const raw = source.slice(range.startOffset, range.endOffset),
    equal = raw.indexOf("=");
  const prefix =
    raw.slice(0, equal + 1) + (raw.slice(equal + 1).match(/^\s*/)?.[0] || "");
  const quote = raw[prefix.length] === "'" ? "'" : '"';
  return prefix + quote + escapeAttr(value).replaceAll("'", "&#39;") + quote;
}
export function patch(text, start, end, value) {
  return text.slice(0, start) + value + text.slice(end);
}
export function isDesignSourceValid(path, source) {
  if (path.toLowerCase().endsWith(".html"))
    return indexDocument(path, source).issues.length === 0;
  try {
    if (/\.css$/i.test(path)) parseSheet(source);
    if (path === JS) parseScript(source);
    else if (/\.m?js$/i.test(path)) parseModule(source, /\.js$/i.test(path));
    return true;
  } catch {
    return false;
  }
}
const parseSheet = (source) => postcss.parse(source, { from: undefined });
const parseScript = (source) => {
  const comments = [];
  const ast = jsParse(source, {
    onComment: comments,
    ecmaVersion: "latest",
    sourceType: "script",
    locations: true,
  });
  ast.comments = comments;
  return ast;
};

export function analyze(files, page = HTML) {
  const document = indexDocument(page, files[page]);
  const { objects } = document;
  const issues = [...document.issues],
    references = [...document.references],
    styles = new Map();
  const pagesById = projectIds(files),
    reservedIds = new Set(pagesById.keys());
  let sheet, ast;
  try {
    sheet = parseSheet(files[CSS]);
    sheet.walkRules((rule) => {
      for (const selector of rule.selectors) {
        if (selector[0] !== "#") continue;
        reservedIds.add(selector.slice(1));
        if (!objects.has(selector.slice(1))) continue;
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
    ast = parseScript(files[JS]);
    try {
      for (const { flow } of readFlows({ ast }).entries) {
        reservedIds.add(flow.source);
        reservedIds.add(flow.target);
      }
    } catch {
      /* Custom workflows remain opaque to visual authoring. */
    }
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
          reservedIds.add(id);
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
  return {
    ...document,
    issues,
    references,
    styles,
    sheet,
    ast,
    pagesById,
    reservedIds,
  };
}
export function editable(files, page = HTML) {
  const ix = analyze(files, page);
  if (ix.issues.length) throw Error(ix.issues.join("\n"));
  return ix;
}
export function uniqueId(ix, base) {
  let i = 1;
  while (ix.reservedIds.has(base + "-" + i)) i++;
  return base + "-" + i;
}
// Explicit, undoable adoption for authored or legacy HTML.
export function adoptKeys(files, page = HTML) {
  let source = files[page];
  const objects = [...editable(files, page).objects.values()].reverse();
  for (const object of objects) {
    if (object.key) continue;
    const at = object.loc.attrs.id.endOffset;
    source = patch(source, at, at, " " + newKeyAttribute());
  }
  return source === files[page] ? files : { ...files, [page]: source };
}
export function insertHtml(files, fragment, parent, page = HTML) {
  const ix = editable(files, page),
    node = parent ? ix.objects.get(parent)?.node : ix.body;
  const at = node?.sourceCodeLocation?.endTag?.startOffset;
  if (at == null)
    throw Error("Choose a container with an explicit closing tag.");
  return {
    ...files,
    [page]: patch(files[page], at, at, "\n" + fragment + "\n"),
  };
}
export function changeText(files, id, text, page = HTML) {
  const o = editable(files, page).objects.get(id);
  if (!o?.loc.endTag || o.node.childNodes.some((c) => c.nodeName !== "#text"))
    throw Error("Edit nested content and comments in HTML source.");
  return {
    ...files,
    [page]: patch(
      files[page],
      o.loc.startTag.endOffset,
      o.loc.endTag.startOffset,
      escapeText(text),
    ),
  };
}
export function styleRule(parent, selector) {
  const matches = (parent.nodes || []).filter(
    (n) => n.type === "rule" && n.selector === selector,
  );
  if (matches.length > 1)
    throw Error(
      "Multiple " + selector + " rules. Resolve the cascade in CSS source.",
    );
  if (matches.length) return matches[0];
  const rule = postcss.rule({ selector });
  parent.append(rule);
  return rule;
}
export function declarations(rule, props) {
  for (const [prop, value] of Object.entries(props)) {
    if (!/^[-_a-zA-Z][\w-]*$/.test(prop))
      throw Error("Use a CSS property name.");
    const matches = (rule.nodes || []).filter(
      (n) => n.type === "decl" && n.prop === prop,
    );
    if (matches.length > 1)
      throw Error("Multiple declarations for " + prop + ". Edit CSS source.");
    if (value === null) {
      matches[0]?.remove();
      continue;
    }
    const candidate = postcss.parse("x{" + prop + ":" + String(value) + "}", {
      from: undefined,
    });
    const parsed = candidate.first.first;
    if (
      candidate.nodes.length !== 1 ||
      candidate.first.nodes.length !== 1 ||
      parsed?.type !== "decl" ||
      parsed.important
    )
      throw Error("Enter one CSS value. Edit priorities in source.");
    if (matches.length) matches[0].value = String(value);
    else rule.append({ prop, value: String(value) });
  }
}
export function writeSheet(files, sheet, path = CSS) {
  const result = sheet.toString();
  const css =
    files[path].startsWith("\uFEFF") && !result.startsWith("\uFEFF")
      ? "\uFEFF" + result
      : result;
  postcss.parse(css, { from: undefined });
  return { ...files, [path]: css };
}
export function setManyStyles(files, changes, page = HTML) {
  const ix = editable(files, page);
  for (const [id, props] of changes) {
    if (!ix.objects.has(id) || !/^[-_a-zA-Z][\w-]*$/.test(id))
      throw Error("Visual style editing requires a simple unique ID.");
    requireSinglePage(ix, id, CSS);
    const rules = ix.styles.get(id) || [];
    if (rules.length > 1)
      throw Error(
        "Multiple #" + id + " rules. Resolve the cascade in CSS source.",
      );
    declarations(rules[0] || styleRule(ix.sheet, "#" + id), props);
  }
  return writeSheet(files, ix.sheet);
}
export function setStyles(files, id, props, page = HTML) {
  return setManyStyles(files, [[id, props]], page);
}
export function nodeSource(files, id, page = HTML) {
  const o = editable(files, page).objects.get(id);
  if (!o) throw Error("Select an object.");
  return files[page].slice(o.loc.startOffset, o.loc.endOffset);
}
export function remove(files, id, page = HTML) {
  const o = editable(files, page).objects.get(id);
  return {
    ...files,
    [page]: patch(files[page], o.loc.startOffset, o.loc.endOffset, ""),
  };
}
export function moveInto(files, id, parent, page = HTML) {
  const ix = editable(files, page),
    o = ix.objects.get(id),
    dest = ix.objects.get(parent);
  if (!o || (parent && !dest)) throw Error("Unknown object.");
  if (
    dest &&
    dest.loc.startOffset >= o.loc.startOffset &&
    dest.loc.endOffset <= o.loc.endOffset
  )
    throw Error("Choose a container outside the selection.");
  return insertHtml(
    remove(files, id, page),
    nodeSource(files, id, page),
    parent,
    page,
  );
}
