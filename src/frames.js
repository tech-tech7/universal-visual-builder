import { htmlInput, designTags as tags } from "./documents.js";
import { assetMime } from "./files.js";
import { HTML, CSS } from "./source.js";
import { resources, isExternal, textURL } from "./resources.js";
const attrs = new Set(
  "lang dir bgcolor text link vlink alink color align open colspan rowspan scope span start reversed selected multiple readonly slot id class style title alt type placeholder value checked disabled required min max pattern name role hidden width height viewBox preserveAspectRatio d points fill fill-opacity stroke stroke-opacity stroke-width stop-color stop-opacity offset flood-color lighting-color opacity transform x y x1 x2 y1 y2 cx cy r rx ry controls".split(
    " ",
  ),
);
// A design document only depends on the active markup, styles and media.
// Selecting an object or editing app.js does not require recreating its DOM.
const paintings = new WeakMap();
// Map projection nodes to source addresses without changing their attributes.
export function canvasHit(frame, element) {
  const refs = paintings.get(frame)?.links.refs;
  for (let node = element; node; node = node.parentElement) {
    const ref = refs?.get(node);
    if (ref) return { node, ref };
  }
}
export function canvasNode(frame, ref) {
  return paintings.get(frame)?.links.nodes.get(ref);
}
export function invalidateCanvas(frame) {
  paintings.delete(frame);
}
// Accept exactly one text-only element change with byte-identical surroundings.
// Comments, attributes, templates, scripts and mixed content take the full path.
function patchLeaf(painting, ix, files, page, sources) {
  if (
    !ix.body ||
    !painting.body ||
    painting.body === ix.body ||
    painting.warnings.length ||
    sources.length !== painting.sources.size ||
    sources.some(
      ([path, value]) => path !== page && painting.sources.get(path) !== value,
    )
  )
    return false;
  const before = painting.sources.get(page),
    after = files[page];
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  for (const o of ix.objects.values()) {
    if (
      o.definition ||
      o.attrs["data-instance"] ||
      ![
        "p",
        "span",
        "a",
        "button",
        "label",
        "div",
        "strong",
        "em",
        "li",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
      ].includes(o.tag)
    )
      continue;
    const prev = painting.objects?.get(o.id);
    if (!prev?.loc.endTag || !o.loc.endTag) continue;
    const from = o.loc.startTag.endOffset;
    if (
      from > start ||
      from !== prev.loc.startTag.endOffset ||
      start > o.loc.endTag.startOffset
    )
      continue;
    if (
      [o, prev].some((item) =>
        item.node.childNodes.some((c) => c.nodeName !== "#text"),
      )
    )
      continue;
    if (
      before.slice(prev.loc.endTag.startOffset) !==
      after.slice(o.loc.endTag.startOffset)
    )
      continue;
    const node = painting.doc.getElementById(o.id);
    if (!node || node.children.length || node.shadowRoot) continue;
    node.textContent = o.node.childNodes.map((c) => c.value).join("");
    painting.body = ix.body;
    painting.objects = ix.objects;
    painting.sources.set(page, after);
    return true;
  }
  return false;
}
export function paint(frame, ix, files, selected, page = HTML) {
  const doc = frame.contentDocument;
  if (!doc?.body) return;
  const sources = Object.entries(files).filter(
    ([path]) => path === page || /\.(css|svg)$/i.test(path) || assetMime(path),
  );
  let painting = paintings.get(frame);
  if (painting?.doc === doc && painting.page === page)
    patchLeaf(painting, ix, files, page, sources);
  if (
    !painting ||
    painting.doc !== doc ||
    painting.page !== page ||
    painting.body !== ix.body ||
    sources.length !== painting.sources.size ||
    sources.some(([path, source]) => painting.sources.get(path) !== source)
  ) {
    paintings.delete(frame);
    // A style-only update can keep the live body, selection and DOM pointers.
    // Update the cloned style nodes of mounted shadow roots in the same pass.
    const reuseBody =
      painting?.doc === doc &&
      painting.page === page &&
      painting.body === ix.body &&
      !painting.warnings.length &&
      sources.length === painting.sources.size &&
      sources.every(
        ([path, source]) =>
          painting.sources.has(path) &&
          (path.toLowerCase().endsWith(".css") ||
            painting.sources.get(path) === source),
      );
    const shadows = reuseBody ? painting.shadows : [];
    const links = reuseBody
      ? painting.links
      : { refs: new WeakMap(), nodes: new Map() };
    const warnings = projectCanvas(
      frame,
      ix,
      files,
      page,
      reuseBody,
      shadows,
      links,
    );
    const outline = doc.createElement("style");
    doc.head.append(outline);
    painting = {
      warnings,
      outline,
      doc,
      page,
      body: ix.body,
      objects: ix.objects,
      shadows,
      links,
      sources: new Map(sources),
    };
    paintings.set(frame, painting);
  }
  const selector = ix.objects?.has(selected)
    ? "#" + globalThis.CSS.escape(selected)
    : "";
  painting.outline.textContent = selector
    ? selector +
      " { outline: 2px solid #7557e4 !important; outline-offset: 2px !important; }"
    : "";
  return painting.warnings;
}
function projectCanvas(frame, ix, files, page, reuseBody, shadows, links) {
  const doc = frame.contentDocument;
  if (!doc?.body) return;
  if (!reuseBody) doc.body.replaceChildren();
  doc.head.querySelectorAll("style").forEach((s) => s.remove());
  const res = resources(files),
    styles = [];
  function collectStyles(n) {
    if (n.tagName === "template") return;
    const attrs = Object.fromEntries(
      (n.attrs || []).map((a) => [a.name, a.value]),
    );
    let source,
      sourceFile = page;
    if (n.tagName === "style" && (!attrs.type || attrs.type === "text/css"))
      source = res.css(
        page,
        (n.childNodes || []).map((c) => c.value || "").join(""),
      );
    if (
      n.tagName === "link" &&
      attrs.rel?.toLowerCase().split(/\s+/).includes("stylesheet") &&
      attrs.href &&
      !isExternal(attrs.href)
    ) {
      const path = res.local(page, attrs.href, (p) =>
        p.toLowerCase().endsWith(".css"),
      );
      if (path) {
        sourceFile = path;
        source = res.stylesheet(path);
      }
    }
    if (source !== undefined && !Object.hasOwn(attrs, "disabled")) {
      const style = doc.createElement("style");
      style.dataset.sourceFile = sourceFile;
      style.textContent = source;
      if (attrs.media) style.media = attrs.media;
      doc.head.append(style);
      styles.push(style);
    }
    for (const child of n.childNodes || []) collectStyles(child);
  }
  if (ix.root) {
    collectStyles(ix.root);
    if (!res.stylesheets.has(CSS))
      res.warnings.add(
        page +
          " · Link styles.css to display styles generated by the visual inspector.",
      );
  }
  if (reuseBody) {
    for (const shadow of shadows) {
      for (const node of [...shadow.children])
        if (node.tagName === "STYLE" && node.dataset.sourceFile) node.remove();
      shadow.prepend(...styles.map((s) => s.cloneNode(true)));
    }
  }
  function projectAttributes(n, el, stack) {
    for (const a of n.attrs || []) {
      if (
        attrs.has(a.name) ||
        a.name.startsWith("data-") ||
        a.name.startsWith("aria-")
      )
        el.setAttribute(
          a.name,
          a.name === "style" ? res.cssValue(page, a.value) : a.value,
        );
      if (
        (a.name === "src" &&
          ["img", "video", "source", "audio"].includes(n.tagName)) ||
        (a.name === "poster" && n.tagName === "video")
      ) {
        const url = res.asset(page, a.value);
        if (/^(https:\/\/|data:)/i.test(url)) el.setAttribute(a.name, url);
      }
    }
    const ref = ix.layerRefs?.get(n);
    if (ref && !stack.length) {
      links.refs.set(el, ref);
      links.nodes.set(ref, el);
    }
  }
  if (!reuseBody) {
    for (const attr of [...doc.body.attributes])
      doc.body.removeAttribute(attr.name);
    if (ix.body) projectAttributes(ix.body, doc.body, []);
  }
  function project(n, into, stack = []) {
    if (n.nodeName === "#text") {
      into.append(doc.createTextNode(n.value));
      return;
    }
    if (
      n.tagName === "body" ||
      !tags.has(n.tagName) ||
      n.tagName === "template"
    )
      return;
    const el = n.namespaceURI?.endsWith("svg")
      ? doc.createElementNS(n.namespaceURI, n.tagName)
      : doc.createElement(n.tagName);
    projectAttributes(n, el, stack);
    into.append(el);
    for (const c of n.childNodes || []) project(c, el, stack);
    const name = el.dataset.instance,
      definition = ix.templates.get(name);
    if (
      definition &&
      !stack.includes(name) &&
      [
        "div",
        "section",
        "article",
        "span",
        "main",
        "aside",
        "header",
        "footer",
        "nav",
        "p",
      ].includes(n.tagName)
    ) {
      const shadow = el.attachShadow({ mode: "open" });
      shadows.push(shadow);
      for (const style of styles) shadow.append(style.cloneNode(true));
      for (const c of definition.node.content.childNodes)
        project(c, shadow, [...stack, name]);
      const child = shadow.querySelector(":not(style)");
      if (child) {
        Object.assign(child.style, {
          position: "relative",
          left: "auto",
          top: "auto",
          width: "100%",
          height: "100%",
        });
        if (el.hasAttribute("data-text") && !child.children.length)
          child.textContent = el.dataset.text;
      }
    }
  }
  if (!reuseBody)
    for (const n of ix.body?.childNodes || []) project(n, doc.body);
  return [...res.warnings];
}
export const designDocument =
  '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; img-src https: data:; media-src https:; form-action &apos;none&apos;; base-uri &apos;none&apos;"></head><body></body></html>';
export function previewDocument(files, page = HTML, warnings = []) {
  const doc = new DOMParser().parseFromString(
    htmlInput(files[page]),
    "text/html",
  );
  for (const el of doc.querySelectorAll('base,meta[http-equiv="refresh" i]'))
    el.remove();
  const csp = doc.createElement("meta");
  csp.httpEquiv = "Content-Security-Policy";
  csp.content =
    "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src https: data:; media-src https: data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
  doc.head.prepend(csp);
  const res = resources(files);
  function project(root) {
    for (const el of root.querySelectorAll("*")) {
      if (el.tagName === "TEMPLATE") project(el.content);
      if (el.tagName === "STYLE") {
        // The transformed CSS will be serialized as an HTML raw-text element.
        el.textContent = res
          .css(page, el.textContent)
          .replace(/<\/style/gi, "<\\/style");
      }
      if (el.hasAttribute("style"))
        el.setAttribute("style", res.cssValue(page, el.getAttribute("style")));
      if (el.tagName === "LINK" && el.relList.contains("stylesheet")) {
        const href = el.getAttribute("href");
        if (!href || isExternal(href)) continue;
        const path = res.local(page, href, (p) =>
          p.toLowerCase().endsWith(".css"),
        );
        const url = textURL("text/css", path ? res.stylesheet(path) : "");
        res.account(url.length);
        el.setAttribute("href", url);
      } else if (el.tagName === "SCRIPT") {
        const src = el.getAttribute("src"),
          module = el.type.trim().toLowerCase() === "module";
        if (src && !isExternal(src)) {
          const path = res.local(page, src, (p) => /\.m?js$/i.test(p));
          const url =
            path && module
              ? res.moduleURL(path, src.match(/[?#].*$/)?.[0] || "")
              : textURL("text/javascript", path ? files[path] : "");
          res.account(url.length);
          el.setAttribute("src", url);
        } else if (module && !src)
          el.textContent = res.moduleSource(page, el.textContent);
      } else if (["IMG", "VIDEO", "AUDIO", "SOURCE"].includes(el.tagName)) {
        for (const attr of ["src", "poster"])
          if (el.hasAttribute(attr))
            el.setAttribute(attr, res.asset(page, el.getAttribute(attr)));
      }
    }
  }
  project(doc);
  if (Object.keys(res.imports).length) {
    const map = doc.createElement("script");
    map.type = "importmap";
    map.textContent = JSON.stringify({ imports: res.imports }).replaceAll(
      "<",
      "\\u003c",
    );
    csp.after(map);
  }
  warnings.push(...res.warnings);
  return "<!doctype html>\n" + doc.documentElement.outerHTML;
}
