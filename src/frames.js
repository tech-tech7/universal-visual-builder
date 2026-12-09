import { HTML, CSS, JS } from "./source.js";
const tags = new Set(
  "div section article main header footer nav aside span p h1 h2 h3 h4 h5 h6 ul ol li button label input textarea select option form img video source svg path circle rect polygon line a strong em br hr template figure figcaption table tbody tr td th".split(
    " ",
  ),
);
const attrs = new Set(
  "id class style title alt type placeholder value checked disabled required min max pattern name role width height viewBox d points fill stroke stroke-width x y x1 x2 y1 y2 cx cy r rx ry controls".split(
    " ",
  ),
);
export function paint(frame, ix, files, selected) {
  const doc = frame.contentDocument;
  if (!doc?.body) return;
  doc.body.replaceChildren();
  doc.head.querySelectorAll("style").forEach((s) => s.remove());
  const style = doc.createElement("style");
  style.textContent = files[CSS];
  doc.head.append(style);
  function project(n, into, stack = []) {
    if (n.nodeName === "#text") {
      into.append(doc.createTextNode(n.value));
      return;
    }
    if (!tags.has(n.tagName) || n.tagName === "template") return;
    const el = n.namespaceURI?.endsWith("svg")
      ? doc.createElementNS(n.namespaceURI, n.tagName)
      : doc.createElement(n.tagName);
    for (const a of n.attrs || []) {
      if (
        attrs.has(a.name) ||
        a.name.startsWith("data-") ||
        a.name.startsWith("aria-")
      )
        el.setAttribute(a.name, a.value);
      if (
        a.name === "src" &&
        ["img", "video", "source"].includes(n.tagName) &&
        /^(https:\/\/|data:image\/)/i.test(a.value)
      )
        el.setAttribute("src", a.value);
    }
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
      shadow.append(style.cloneNode(true));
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
  for (const n of ix.body?.childNodes || []) project(n, doc.body);
  const active = doc.getElementById(selected);
  if (active) {
    active.style.outline = "2px solid #7557e4";
    active.style.outlineOffset = "2px";
  }
}
export const designDocument =
  '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; img-src https: data:; media-src https:; form-action &apos;none&apos;; base-uri &apos;none&apos;"></head><body></body></html>';
export function previewDocument(files, page = HTML) {
  const doc = new DOMParser().parseFromString(files[page], "text/html");
  for (const el of doc.querySelectorAll('base,meta[http-equiv="refresh" i]'))
    el.remove();
  const csp = doc.createElement("meta");
  csp.httpEquiv = "Content-Security-Policy";
  csp.content =
    "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src https: data:; media-src https: data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
  doc.head.prepend(csp);
  for (const el of doc.querySelectorAll("link[href],script[src]")) {
    const attr = el.tagName === "LINK" ? "href" : "src",
      path = el.getAttribute(attr).replace(/^\.\//, "");
    if (Object.hasOwn(files, path))
      el.setAttribute(
        attr,
        "data:" +
          (attr === "href" ? "text/css" : "text/javascript") +
          ";charset=utf-8," +
          encodeURIComponent(files[path]),
      );
  }
  return "<!doctype html>\n" + doc.documentElement.outerHTML;
}
