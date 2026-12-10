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
