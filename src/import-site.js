import { indexDocument } from "./documents.js";
import { HTML, CSS, JS, patch } from "./source.js";
import { relativePath, resolveFile, maxEntries } from "./files.js";
import { linkedStyles } from "./css-urls.js";

export function importSite(project) {
  const { files } = project;
  if (typeof files[HTML] !== "string")
    throw Error(
      "Import a site with index.html at the root or choose a single HTML file.",
    );
  // Empty, unlinked companion files preserve the editor's version-one contract
  // without mutating or executing the imported document.
  if (Object.hasOwn(files, CSS) && Object.hasOwn(files, JS)) return project;
  const next = { [CSS]: "", [JS]: "", ...files };
  if (Object.keys(next).length >= maxEntries)
    throw Error(
      "Allow space for the editor's empty styles.css, app.js and project metadata.",
    );
  return { ...project, files: next };
}
export function openHTML(name, bytes) {
  const html = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
  return importSite({
    version: 1,
    name,
    type: "Website",
    files: { [HTML]: html },
  });
}
export function scriptsOf(ix) {
  const scripts = [];
  function visit(node) {
    if (node.tagName === "script") {
      const attrs = Object.fromEntries(
        node.attrs.map((a) => [a.name, a.value]),
      );
      const type = (attrs.type || "").trim().toLowerCase(),
        loc = node.sourceCodeLocation;
      if (
        ["", "text/javascript", "application/javascript", "module"].includes(
          type,
        ) &&
        loc
      ) {
        const source = Object.hasOwn(attrs, "src")
          ? resolveFile(ix.page, attrs.src)
          : null;
        if (source) scripts.push({ source, type });
        else if (!Object.hasOwn(attrs, "src") && loc.endTag) {
          const key =
            ix.page +
            "#inline-" +
            (scripts.length + 1) +
            (type === "module" ? ".mjs" : ".js");
          scripts.push({
            key,
            type,
            start: loc.startTag.endOffset,
            end: loc.endTag.startOffset,
          });
        }
      }
    }
    for (const c of node.childNodes || []) visit(c);
  }
  visit(ix.root);
  return scripts;
}
// Preserve the grammar specified by the active document even for a .js
// module with no imports. Unlinked files can still use extension inference.
export function scriptMode(scripts, path) {
  const modes = new Set(
    scripts
      .filter((s) => (s.key ?? s.source) === path)
      .map((s) => (s.type === "module" ? "module" : "script")),
  );
  if (modes.size > 1)
    throw Error(
      "This file is linked as both a module and a classic script. Review the script tags in HTML.",
    );
  return modes.values().next().value;
}
export function inlineEdit(files, ix, script, code) {
  const source = files[ix.page];
  const location = scriptsOf(ix).find((s) => s.key === script.key);
  if (
    !location ||
    location.start !== script.start ||
    location.end !== script.end
  )
    throw Error("Reopen this script.");
  const html = patch(source, script.start, script.end, code);
  const next = indexDocument(ix.page, html);
  const after = scriptsOf(next).find((s) => s.key === script.key);
  if (
    next.issues.length ||
    !after ||
    after.start !== script.start ||
    html.slice(after.start, after.end) !== code
  )
    throw Error(
      "The script changed HTML boundaries. Escape closing script tags in Code.",
    );
  return { ...files, [ix.page]: html };
}
export function linkResource(files, ix, path) {
  if (![CSS, JS].includes(path))
    throw Error("Choose the primary stylesheet or script.");
  const html = files[ix.page];
  if (ix.issues.length) throw Error("Repair this document first.");
  function find(n, tag) {
    if (n.tagName === tag) return n;
    for (const child of n.childNodes || []) {
      const match = find(child, tag);
      if (match) return match;
    }
  }
  if (find(ix.root, "base"))
    throw Error("Review base URLs in source before linking.");
  if (
    path === CSS
      ? linkedStyles(files, ix).has(CSS)
      : scriptsOf(ix).some((s) => s.source === JS)
  )
    throw Error(path + " is already linked.");
  const head = find(ix.root, "head"),
    url = relativePath(ix.page, path);
  const at =
    path === CSS
      ? head?.sourceCodeLocation?.endTag?.startOffset
      : ix.body?.sourceCodeLocation?.endTag?.startOffset;
  if (at == null)
    throw Error("Add explicit closing head and body tags in HTML first.");
  const markup =
    path === CSS
      ? '<link rel="stylesheet" href="' + url + '">'
      : '<script defer src="' + url + '"></script>';
  const newline = html.includes("\r\n") ? "\r\n" : "\n";
  return { ...files, [ix.page]: patch(html, at, at, markup + newline) };
}
