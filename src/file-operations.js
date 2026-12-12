import { htmlInput } from "./documents.js";
import { parse } from "parse5";
import postcss from "postcss";
import { rewriteCssUrls } from "./css-urls.js";
import {
  checkPath,
  relativePath,
  resolveFile,
  validateFiles,
  maxEntries,
} from "./files.js";
import { rewriteModule, applyRanges } from "./module-source.js";
import { replaceAttributeValue } from "./source.js";

const reserved = new Set(["index.html", "styles.css", "app.js", "runtime.js"]);
const urlElements = {
  href: new Set(["a", "area", "link"]),
  src: new Set([
    "img",
    "source",
    "video",
    "audio",
    "iframe",
    "embed",
    "script",
    "input",
    "track",
  ]),
  poster: new Set(["video"]),
  action: new Set(["form"]),
  formaction: new Set(["button", "input"]),
  data: new Set(["object"]),
};
function stylesheet(source, rewrite) {
  const sheet = postcss.parse(source, { from: undefined });
  sheet.walkDecls((n) => {
    const raw = n.raws.value?.raw ?? n.value,
      next = rewriteCssUrls(raw, rewrite);
    if (next !== raw) n.value = next;
  });
  sheet.walkAtRules(/^import$/i, (n) => {
    const raw = n.raws.params?.raw ?? n.params,
      next = rewriteCssUrls(raw, rewrite, true);
    if (next !== raw) n.params = next;
  });
  const output = sheet.toString();
  return source.startsWith("\uFEFF") && !output.startsWith("\uFEFF")
    ? "\uFEFF" + output
    : output;
}
function html(source, rewrite) {
  const edits = [];
  function walk(n) {
    const attrs = Object.fromEntries(
      (n.attrs || []).map((a) => [a.name, a.value]),
    );
    if (n.tagName === "base" && "href" in attrs)
      throw Error(
        "Review the document base URL in source before moving files.",
      );
    for (const a of n.attrs || []) {
      const loc = n.sourceCodeLocation?.attrs?.[a.name];
      if (!loc || a.namespace) continue;
      let next = a.value;
      if (a.name === "style") next = rewriteCssUrls(next, rewrite);
      else if (
        Object.hasOwn(urlElements, a.name) &&
        urlElements[a.name].has(n.tagName)
      )
        next = rewrite(next);
      if (next !== a.value)
        edits.push({
          start: loc.startOffset,
          end: loc.endOffset,
          text: replaceAttributeValue(source, loc, next),
        });
    }
    const loc = n.sourceCodeLocation;
    if (
      loc?.endTag &&
      ((n.tagName === "style" &&
        (!attrs.type || attrs.type.toLowerCase() === "text/css")) ||
        (n.tagName === "script" &&
          attrs.type?.trim().toLowerCase() === "module"))
    ) {
      const start = loc.startTag.endOffset,
        end = loc.endTag.startOffset;
      const raw = source.slice(start, end);
      const next =
        n.tagName === "style"
          ? stylesheet(raw, rewrite)
          : rewriteModule(raw, (ref) => rewrite(ref, true));
      if (next !== raw) edits.push({ start, end, text: next });
    }
    for (const child of (n.content || n).childNodes || []) walk(child);
  }
  const errors = [];
  const root = parse(htmlInput(source), {
    sourceCodeLocationInfo: true,
    onParseError(error) {
      if (error.code !== "missing-doctype") errors.push(error);
    },
  });
  if (errors.length)
    throw Error(
      "Repair HTML at line " +
        errors[0].startLine +
        " before reviewing file references (" +
        errors[0].code +
        ").",
    );
  walk(root);
  return applyRanges(source, edits);
}

function rewriteSource(path, source, rewrite) {
  const ext = path.split(".").pop().toLowerCase();
  try {
    if (ext === "html") return html(source, rewrite);
    if (ext === "css") return stylesheet(source, rewrite);
    if (ext === "js" || ext === "mjs")
      return rewriteModule(source, (ref) => rewrite(ref, true), ext === "js");
    return source;
  } catch (e) {
    throw Error(path + " · " + e.message);
  }
}

// These plans operate on one immutable project revision. Dynamic lookups and
// hosting-specific references remain authored source and need manual review.
export function planFileOperation(project, operation, from, to) {
  if (!Object.hasOwn(project.files, from))
    throw Error("Select an existing project file.");
  if (!["move", "duplicate", "delete"].includes(operation))
    throw Error("Unknown file operation.");
  if (operation !== "duplicate" && reserved.has(from))
    throw Error("This file is a Forma Studio entry point.");
  if (operation !== "delete") {
    checkPath(to);
    if (Object.hasOwn(project.files, to))
      throw Error("The destination already exists.");
    if (
      from.split(".").pop().toLowerCase() !== to.split(".").pop().toLowerCase()
    )
      throw Error("Keep the file extension when changing its path.");
  }
  if (
    operation === "duplicate" &&
    Object.keys(project.files).length >= maxEntries - 1
  )
    throw Error("Too many project files.");
  if (operation !== "duplicate")
    for (const [path, source] of Object.entries(project.recovery || {})) {
      if (path === from) continue;
      rewriteSource(path, source, (ref) => {
        if (resolveFile(path, ref) === from)
          throw Error(
            "Repair the draft before changing a file referenced by its recovery checkpoint.",
          );
        return ref;
      });
    }
  const files = { ...project.files },
    changes = [];
  for (const [path, source] of Object.entries(project.files)) {
    if (operation === "duplicate" && path !== from) continue;
    if (operation === "delete" && path === from) continue;
    if (typeof source !== "string") continue;
    const output = path === from && operation !== "delete" ? to : path;
    function rewrite(ref, isModule = false) {
      const target = resolveFile(path, ref);
      if (!target) return ref;
      const pointsHere = target === from;
      if (operation === "delete" && pointsHere)
        throw Error(
          path +
            " still refers to " +
            from +
            ". Update that reference before deleting.",
        );
      if (output === path && !pointsHere) return ref;
      if (!pointsHere && !Object.hasOwn(project.files, target)) return ref;
      const dest = pointsHere ? to : target;
      if (operation === "delete") return ref;
      if (
        path.split("/").slice(0, -1).join("/") ===
          output.split("/").slice(0, -1).join("/") &&
        dest === target
      )
        return ref;
      let relative = relativePath(output, dest);
      if (isModule && !/^\.\.?\//.test(relative)) relative = "./" + relative;
      const value = relative + (ref.match(/[?#][\s\S]*$/)?.[0] || "");
      if (value !== ref) changes.push({ file: path, from: ref, to: value });
      return value;
    }
    const before = changes.length;
    let next = rewriteSource(path, source, rewrite);
    if (before === changes.length) next = source;
    if (next !== source && Object.hasOwn(project.recovery || {}, path))
      throw Error(
        "Repair the draft in " + path + " before changing its references.",
      );
    if (next !== source || output !== path) files[output] = next;
  }
  if (operation !== "delete" && !Object.hasOwn(files, to))
    files[to] = project.files[from];
  if (operation !== "duplicate") delete files[from];
  validateFiles(files);
  const next = { ...project, files };
  if (project.recovery && Object.hasOwn(project.recovery, from)) {
    if (operation !== "delete")
      throw Error("Repair the draft before moving or copying this file.");
    next.recovery = { ...project.recovery };
    delete next.recovery[from];
    if (!Object.keys(next.recovery).length) delete next.recovery;
  }
  return { project: next, changes };
}
