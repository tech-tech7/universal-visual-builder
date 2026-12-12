// Check the authored document. Use separate maps for inert templates so a
// page label cannot accidentally satisfy an input in a shadow root.
export function auditPage(ix) {
  const findings = [];
  function issue(node, message) {
    const loc = node.sourceCodeLocation?.startTag || node.sourceCodeLocation;
    findings.push({
      message,
      line: loc?.startLine || 1,
      start: loc?.startOffset || 0,
      end: loc?.endOffset || 0,
    });
  }
  function scope(root, page) {
    const elements = [],
      names = new Map(),
      labels = new Set();
    let heading = 0,
      title = false;
    function visit(n) {
      if (n.tagName === "template") {
        scope(n.content, false);
        return;
      }
      if (n.tagName) {
        const a = Object.fromEntries(
          n.attrs.map(({ name, value }) => [name, value]),
        );
        if (a.id) names.set(a.id, n);
        elements.push([n, a]);
        if (n.tagName === "label" && a.for && text(n)) labels.add(a.for);
      }
      for (const child of n.childNodes || []) visit(child);
    }
    function text(n) {
      if (!n) return "";
      if (n.nodeName === "#text") return n.value.trim();
      if (n.tagName === "img")
        return n.attrs.find((a) => a.name === "alt")?.value.trim() || "";
      return (n.childNodes || []).map(text).join("").trim();
    }
    visit(root);
    for (const [n, a] of elements) {
      const tag = n.tagName;
      if (tag === "html" && !a.lang?.trim())
        issue(n, "Set the document language.");
      if (tag === "title" && n.parentNode.tagName === "head" && text(n))
        title = true;
      if (tag === "img" && a.alt === undefined)
        issue(n, "Add alt text or use empty alt for decoration.");
      if (tag === "img" && a.alt === "Image")
        issue(n, "Replace the placeholder image description.");
      if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]);
        if (level > heading + 1)
          issue(n, "Check heading order at " + tag + ".");
        if (!text(n)) issue(n, "Add heading text.");
        heading = level;
      }
      const refs =
        a["aria-labelledby"]?.trim().split(/\s+/).filter(Boolean) || [];
      if (refs.some((id) => !names.has(id)))
        issue(n, "Repair the missing aria-labelledby reference.");
      if (
        a["aria-label"]?.trim() ||
        refs.some((id) => text(names.get(id))) ||
        a.title?.trim()
      )
        continue;
      if (tag === "button" || (tag === "a" && a.href !== undefined)) {
        if (!text(n))
          issue(
            n,
            "Give this " +
              (tag === "a" ? "link" : "button") +
              " an accessible name.",
          );
      }
      if (
        !["input", "textarea", "select"].includes(tag) ||
        (tag === "input" && ["hidden", "submit", "reset"].includes(a.type))
      )
        continue;
      if (
        tag === "input" &&
        ((a.type === "button" && a.value?.trim()) ||
          (a.type === "image" && a.alt?.trim()))
      )
        continue;
      if (labels.has(a.id)) continue;
      let parent = n.parentNode;
      while (parent && parent.tagName !== "label") parent = parent.parentNode;
      if (!text(parent)) issue(n, "Add a label to this " + tag + ".");
    }
    if (page && !title) issue(root, "Add a nonempty page title.");
  }
  scope(ix.root, true);
  return findings.sort((a, b) => a.start - b.start);
}
