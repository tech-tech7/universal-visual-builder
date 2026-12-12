import { parse } from "parse5";

export const keyAttribute = "data-forma-key";

export function newKeyAttribute() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return keyAttribute + '="' + key + '"';
}

// Source ranges belong to this exact file revision. Retain at most one revision
// per cached page, independently of the undo stack.
const recent = new Map();

// An already-decoded BOM would otherwise open the body before the doctype.
// One ignored space keeps every source offset in the original coordinate system.
export const htmlInput = (source) =>
  source.startsWith("\uFEFF") ? " " + source.slice(1) : source;

export function indexDocument(page, source) {
  const cached = recent.get(page);
  if (cached && cached.source === source) return cached.index;
  const issues = [],
    objects = new Map(),
    templates = new Map(),
    references = [];
  const ids = new Set(),
    keys = new Set(),
    byKey = new Map();
  const doc = parse(htmlInput(source), {
    sourceCodeLocationInfo: true,
    onParseError(e) {
      if (e.code !== "missing-doctype")
        issues.push(page + " line " + e.startLine + " · " + e.code);
    },
  });
  let body;
  function visit(node, parent = null, inBody = false, definition = null) {
    if (node.tagName === "body") {
      body = node;
      inBody = true;
    }
    const loc = node.sourceCodeLocation;
    const attrs = Object.fromEntries(
      (node.attrs || []).map((a) => [a.name, a.value]),
    );
    const id = attrs.id,
      key = attrs[keyAttribute];
    if (id) {
      if (ids.has(id))
        issues.push(
          'Duplicate ID "' +
            id +
            '" in ' +
            page +
            ". Rename one occurrence in HTML.",
        );
      ids.add(id);
    }
    if (key !== undefined) {
      if (!key || keys.has(key))
        issues.push(
          (key ? "Duplicate" : "Empty") +
            " object key in " +
            page +
            ". Remove or replace the conflicting data-forma-key in HTML.",
        );
      keys.add(key);
    }
    if (inBody && node.tagName && loc && id) {
      const obj = {
        page,
        id,
        key,
        tag: node.tagName,
        attrs,
        loc,
        parent,
        definition,
        node,
      };
      objects.set(id, obj);
      if (key) byKey.set(key, obj);
      parent = id;
      if (node.tagName === "template") {
        templates.set(id, obj);
        definition = id;
      }
    }
    if (inBody && loc && attrs["data-instance"])
      references.push({
        from: id || parent || page,
        to: attrs["data-instance"],
        kind: "instance",
        file: page,
        at: loc.startOffset,
      });
    for (const child of (node.content || node).childNodes || [])
      visit(child, parent, inBody, definition);
  }
  visit(doc);
  if (!body?.sourceCodeLocation?.endTag)
    issues.push("Add an explicit <body> and </body> to edit the canvas.");
  const index = {
    page,
    root: doc,
    issues,
    objects,
    byKey,
    ids,
    templates,
    references,
    body,
  };
  recent.delete(page);
  if (recent.size >= 12) recent.delete(recent.keys().next().value);
  recent.set(page, { source, index });
  return index;
}

export function projectIds(files) {
  const pages = new Map();
  for (const [path, source] of Object.entries(files)) {
    if (!path.toLowerCase().endsWith(".html")) continue;
    for (const id of indexDocument(path, source).ids) {
      if (!pages.has(id)) pages.set(id, []);
      pages.get(id).push(path);
    }
  }
  return pages;
}

export function requireSinglePage(ix, id, resource) {
  const others = (ix.pagesById.get(id) || []).filter(
    (path) => path !== ix.page,
  );
  if (others.length)
    throw Error(
      "#" +
        id +
        " also exists in " +
        others.join(", ") +
        ". Editing " +
        resource +
        " could affect those pages. Choose a distinct ID or edit the shared file directly.",
    );
}

export const idRefs = new Set(
  "for form list headers aria-labelledby aria-describedby aria-controls aria-owns aria-flowto aria-activedescendant aria-details aria-errormessage data-instance".split(
    " ",
  ),
);
