import postcss from "postcss";
import { resolveFile } from "./files.js";
import valueParser from "postcss-value-parser";

// Only a single literal token is a statically identifiable URL.
function urlToken(node) {
  if (node?.type !== "function" || node.value.toLowerCase() !== "url")
    return null;
  const tokens = node.nodes.filter(
    (token) => token.type !== "space" && token.type !== "comment",
  );
  return tokens.length === 1 && ["string", "word"].includes(tokens[0].type)
    ? tokens[0]
    : null;
}
export function importReference(params) {
  const node = valueParser(params).nodes.find(
    (n) => n.type !== "space" && n.type !== "comment",
  );
  const token = node?.type === "string" ? node : urlToken(node);
  return token
    ? { ref: token.value, condition: params.slice(node.sourceEndIndex).trim() }
    : null;
}
export function rewriteCssUrls(source, resolve, isImport = false) {
  const parsed = valueParser(source);
  function replace(token) {
    const next = resolve(token.value);
    if (next === token.value) return;
    token.type = "string";
    token.quote = '"';
    token.value = next.replaceAll('"', "%22");
  }
  parsed.walk((node) => {
    const token = urlToken(node);
    if (token) {
      replace(token);
      return false;
    }
  });
  if (isImport) {
    const first = parsed.nodes.find(
      (n) => n.type !== "space" && n.type !== "comment",
    );
    if (first?.type === "string") replace(first);
  }
  return parsed.toString();
}

// Static reachability only. A selector in a disconnected page's stylesheet
// must never be rewritten just because its spelling matches the current ID.
export function linkedStyles(files, ix) {
  const paths = new Set();
  function add(from, ref) {
    const path = resolveFile(from, ref);
    if (path && /\.css$/i.test(path) && Object.hasOwn(files, path))
      paths.add(path);
  }
  function imports(from, source) {
    for (const rule of postcss.parse(source, { from: undefined }).nodes) {
      if (rule.type !== "atrule" || rule.name.toLowerCase() !== "import")
        continue;
      const ref = importReference(rule.params)?.ref;
      if (ref) add(from, ref);
    }
  }
  function visit(n) {
    if (n.tagName === "template") return;
    if (n.tagName === "link") {
      const a = Object.fromEntries(
        n.attrs.map(({ name, value }) => [name, value]),
      );
      if (a.href && a.rel?.toLowerCase().split(/\s+/).includes("stylesheet"))
        add(ix.page, a.href);
    }
    if (n.tagName === "style")
      imports(ix.page, n.childNodes.map((n) => n.value).join(""));
    for (const child of n.childNodes || []) visit(child);
  }
  visit(ix.root);
  // Set iteration visits newly discovered paths once, including import cycles.
  for (const path of paths) imports(path, files[path]);
  return paths;
}
