import { parse } from "parse5";

// The design projection and layer index share the same safe element set.
export const designTags = new Set(
  "body slot div section article main header footer nav aside span p h1 h2 h3 h4 h5 h6 ul ol li button label input textarea select option optgroup form img audio video source svg g defs linearGradient radialGradient stop ellipse polyline text tspan path circle rect polygon line a strong em br hr template figure figcaption table caption colgroup col thead tbody tfoot tr td th blockquote details summary fieldset legend pre code b i u small time mark sub sup s q kbd abbr cite address dl dt dd picture".split(
    " ",
  ),
);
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
    layers = new Map(),
    layerRefs = new WeakMap(),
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
  function visit(
    node,
    parent = null,
    inBody = false,
    definition = null,
    layerParent = null,
    insideTemplate = false,
  ) {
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
    // A null character cannot occur in an HTML ID parsed from source. These
    // addresses are only valid within this document revision. Never serialize
    // them or treat them as DOM IDs, CSS selectors or workflow endpoints.
    const selectable =
      inBody &&
      loc?.startTag &&
      designTags.has(node.tagName) &&
      !insideTemplate &&
      ![
        "template",
        "slot",
        "source",
        "br",
        "col",
        "option",
        "optgroup",
      ].includes(node.tagName) &&
      (node.namespaceURI?.endsWith("xhtml") ||
        node.namespaceURI?.endsWith("svg"));
    if (inBody && node.tagName && loc && (id || selectable)) {
      const ref = id || (node === body ? "\0body" : "\0" + layers.size);
      layers.set(ref, {
        page,
        id,
        ref,
        tag: node.tagName,
        attrs,
        loc,
        parent: layerParent,
        definition,
        node,
      });
      layerRefs.set(node, ref);
      layerParent = ref;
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
      visit(
        child,
        parent,
        inBody,
        definition,
        layerParent,
        insideTemplate || node.tagName === "template",
      );
  }
  visit(doc);
  if (!body?.sourceCodeLocation?.endTag)
    issues.push("Add an explicit <body> and </body> to edit the canvas.");
  const index = {
    page,
    root: doc,
    issues,
    objects,
    layers,
    layerRefs,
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
  "for form list headers itemref popovertarget commandfor aria-labelledby aria-describedby aria-controls aria-owns aria-flowto aria-activedescendant aria-details aria-errormessage data-instance".split(
    " ",
  ),
);
