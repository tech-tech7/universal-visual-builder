import { simple } from "acorn-walk";
import { scriptsOf, scriptMode } from "./import-site.js";
import { parseProgram } from "./module-source.js";
import { JS } from "./source.js";
import { resolveFile } from "./files.js";

export function walkHtml(node, visit, definition = null) {
  if (node.tagName) visit(node, definition);
  if (node.tagName === "template")
    definition = node.attrs.find((a) => a.name === "id")?.value || true;
  for (const child of (node.content || node).childNodes || [])
    walkHtml(child, visit, definition);
}
export function scriptSources(files, ix, onError) {
  const scripts = scriptsOf(ix),
    sources = [],
    seen = new Set();
  function add(file, start, end, mode, embedded = false) {
    const key = JSON.stringify([file, start]);
    if (seen.has(key) || typeof files[file] !== "string") return;
    seen.add(key);
    const text = files[file].slice(start, end);
    let ast;
    try {
      ast = file === JS && !mode ? ix.ast : parseProgram(text, mode);
    } catch (e) {
      onError(file, e.message);
      return;
    }
    sources.push({ file, text, start, end, ast, embedded });
    if (ast.sourceType === "module") {
      const follow = (n) => {
        const url = n.source?.value;
        if (typeof url !== "string" || !/^\.{1,2}\//.test(url)) return;
        const path = resolveFile(file, url);
        if (path && /\.m?js$/i.test(path))
          add(path, 0, files[path]?.length, "module");
      };
      simple(ast, {
        ImportDeclaration: follow,
        ExportNamedDeclaration: follow,
        ExportAllDeclaration: follow,
      });
    }
  }
  for (const script of scripts) {
    if (script.source) {
      const path = script.source;
      if (!/\.m?js$/i.test(path)) continue;
      try {
        add(path, 0, files[path]?.length, scriptMode(scripts, path));
      } catch (e) {
        onError(path, e.message);
      }
    } else
      add(
        ix.page,
        script.start,
        script.end,
        script.type === "module" ? "module" : "script",
        true,
      );
  }
  add(JS, 0, files[JS].length);
  return sources;
}
export function documentAmbiguous(ast) {
  let unsafe = false;
  function binding(n) {
    if (!n) return;
    if (n.type === "Identifier" && n.name === "document") unsafe = true;
    if (n.type === "ArrayPattern") n.elements.forEach(binding);
    if (n.type === "ObjectPattern")
      n.properties.forEach((p) => binding(p.value ?? p.argument));
    if (n.type === "RestElement") binding(n.argument);
    if (n.type === "AssignmentPattern") binding(n.left);
  }
  const fn = (n) => {
    binding(n.id);
    n.params.forEach(binding);
  };
  simple(ast, {
    FunctionDeclaration: fn,
    FunctionExpression: fn,
    ArrowFunctionExpression: fn,
    ImportDeclaration: (n) => n.specifiers.forEach((s) => binding(s.local)),
    ClassDeclaration: (n) => binding(n.id),
    ClassExpression: (n) => binding(n.id),
    VariableDeclarator: (n) => binding(n.id),
    CatchClause: (n) => binding(n.param),
    AssignmentExpression: (n) => binding(n.left),
    WithStatement: () => (unsafe = true),
  });
  return unsafe;
}
export const lookups = new Set([
  "getElementById",
  "querySelector",
  "querySelectorAll",
]);
export function directLookup(n) {
  const c = n.callee;
  return (
    c.type === "MemberExpression" &&
    !c.computed &&
    c.object.name === "document" &&
    lookups.has(c.property.name)
  );
}
