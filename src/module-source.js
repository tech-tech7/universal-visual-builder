import { parse } from "acorn";
import { simple } from "acorn-walk";

export function parseModule(source, allowClassic = false) {
  try {
    return parse(source, { ecmaVersion: "latest", sourceType: "module" });
  } catch (moduleError) {
    if (!allowClassic) throw moduleError;
    try {
      return parse(source, { ecmaVersion: "latest", sourceType: "script" });
    } catch {
      throw moduleError;
    }
  }
}
export function rewriteModule(source, rewrite, allowClassic = false) {
  const ast = parseModule(source, allowClassic);
  const edits = [];
  function reference(node) {
    if (typeof node?.value !== "string" || !/^\.\.?\//.test(node.value)) return;
    const value = rewrite(node.value);
    if (value !== node.value)
      edits.push({
        start: node.start,
        end: node.end,
        text: JSON.stringify(value).replaceAll("<", "\\u003c"),
      });
  }
  simple(ast, {
    ImportDeclaration: (n) => reference(n.source),
    ExportNamedDeclaration: (n) => reference(n.source),
    ExportAllDeclaration: (n) => reference(n.source),
    ImportExpression: (n) => reference(n.source),
  });
  return applyRanges(source, edits);
}
export function applyRanges(source, edits) {
  let end = 0;
  const pieces = [];
  for (const e of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (e.start < end || e.end > source.length)
      throw Error("Source ranges overlap. Review the file in Code.");
    pieces.push(source.slice(end, e.start), e.text);
    end = e.end;
  }
  pieces.push(source.slice(end));
  return pieces.join("");
}
