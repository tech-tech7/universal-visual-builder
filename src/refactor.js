import { linkedStyles } from "./css-urls.js";
import { parser as cssGrammar } from "@lezer/css";
import { simple } from "acorn-walk";
import {
  idRefs,
  indexDocument,
  newKeyAttribute,
  requireSinglePage,
} from "./documents.js";
import {
  HTML,
  CSS,
  JS,
  editable,
  replaceAttributeValue,
  patch,
} from "./source.js";
import { readFlows } from "./workflows.js";

const simpleId = /^[A-Za-z_][\w-]*$/;
function walkHtml(node, visit, definition = null) {
  if (node.tagName) visit(node, definition);
  if (node.tagName === "template")
    definition = node.attrs.find((a) => a.name === "id")?.value || true;
  for (const child of (node.content || node).childNodes || [])
    walkHtml(child, visit, definition);
}

function htmlChanges(files, page, obj, nextId, add) {
  for (const [file, text] of Object.entries(files)) {
    if (!file.toLowerCase().endsWith(".html")) continue;
    const doc = indexDocument(file, text);
    const root = new URL(file, "https://forma.invalid/");
    let base = root;
    walkHtml(doc.root, (node, definition) => {
      if (base !== root || definition || node.tagName !== "base") return;
      const href = node.attrs.find((a) => a.name === "href")?.value;
      if (href !== undefined) {
        try {
          base = new URL(href, root);
        } catch {
          /* Invalid base falls back to document URL. */
        }
      }
    });
    walkHtml(doc.root, (node, definition) => {
      for (const a of node.attrs) {
        const range = node.sourceCodeLocation?.attrs?.[a.name];
        if (a.namespace || !range) continue;
        let value = a.value;
        const target =
          file === page &&
          node.sourceCodeLocation?.startOffset === obj.loc.startOffset;
        if (a.name === "id" && target) value = nextId;
        else if (a.name === "href" && ["a", "area"].includes(node.tagName)) {
          if (
            !value.includes("#") ||
            /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)
          )
            continue;
          let link;
          try {
            link = new URL(value, base);
          } catch {
            continue;
          }
          if (
            link.origin === root.origin &&
            link.pathname ===
              new URL(page, "https://forma.invalid/").pathname &&
            link.hash === "#" + obj.id
          )
            value = value.slice(0, value.lastIndexOf("#") + 1) + nextId;
        } else if (
          file === page &&
          idRefs.has(a.name) &&
          (a.name === "data-instance" ? obj.tag === "template" : !definition)
        ) {
          value = value.replace(/[^\t\n\f\r ]+/g, (id) =>
            id === obj.id ? nextId : id,
          );
        }
        if (value === a.value) continue;
        if (doc.issues.length)
          throw Error("Repair " + file + " before updating its references.");
        let updated = replaceAttributeValue(text, range, value);
        if (target && a.name === "id" && !obj.key)
          updated += " " + newKeyAttribute();
        add(
          file,
          range.startOffset,
          range.endOffset,
          updated,
          a.name === "id" ? "HTML ID" : a.name,
        );
      }
    });
  }
}

function bindsDocument(pattern) {
  if (!pattern) return false;
  switch (pattern.type) {
    case "Identifier":
      return pattern.name === "document";
    case "ArrayPattern":
      return pattern.elements.some(bindsDocument);
    case "ObjectPattern":
      return pattern.properties.some((p) =>
        bindsDocument(p.value ?? p.argument),
      );
    case "RestElement":
      return bindsDocument(pattern.argument);
    case "AssignmentPattern":
      return bindsDocument(pattern.left);
    default:
      return false;
  }
}

function scriptChanges(ix, files, oldId, nextId, addShared) {
  const domCalls = [];
  let uncertain = false;
  const binding = (n) => {
    if (bindsDocument(n)) uncertain = true;
  };
  const fn = (n) => {
    binding(n.id);
    n.params.forEach(binding);
  };
  simple(ix.ast, {
    FunctionDeclaration: fn,
    FunctionExpression: fn,
    ArrowFunctionExpression: fn,
    ClassDeclaration: (n) => binding(n.id),
    ClassExpression: (n) => binding(n.id),
    AssignmentExpression: (n) => binding(n.left),
    VariableDeclarator: (n) => binding(n.id),
    CatchClause: (n) => binding(n.param),
    WithStatement: () => {
      uncertain = true;
    },
    CallExpression(n) {
      const {
        callee,
        arguments: [arg],
      } = n;
      if (
        callee.type !== "MemberExpression" ||
        callee.computed ||
        callee.object.name !== "document" ||
        arg?.type !== "Literal"
      )
        return;
      const method = callee.property.name;
      if (
        !["getElementById", "querySelector", "querySelectorAll"].includes(
          method,
        )
      )
        return;
      const prefix = method === "getElementById" ? "" : "#";
      if (arg.value === prefix + oldId || arg.value === prefix + nextId)
        domCalls.push({ arg, prefix });
    },
  });
  function literal(node, prefix, kind) {
    if (node.value === prefix + nextId)
      throw Error("app.js already refers to " + nextId + ".");
    const quote = files[JS][node.start];
    addShared(JS, node.start, node.end, quote + prefix + nextId + quote, kind);
  }
  for (const { arg, prefix } of domCalls) {
    if (uncertain)
      throw Error(
        "The document binding in app.js is ambiguous. Review the lookup in source.",
      );
    literal(arg, prefix, "DOM lookup");
  }
  if (
    ix.ast.body.some((n) =>
      n.declarations?.some((d) => d.id.name === "workflows"),
    )
  ) {
    for (const entry of readFlows(ix).entries) {
      for (const endpoint of entry.endpoints)
        if ([oldId, nextId].includes(endpoint.value))
          literal(endpoint, "", "workflow endpoint");
    }
  }
}

export function planRename(files, page = HTML, id, nextId) {
  const ix = editable(files, page),
    obj = ix.objects.get(id);
  if (!obj || !simpleId.test(id) || !simpleId.test(nextId) || id === nextId)
    throw Error("Choose a different simple HTML ID, such as submit-order.");
  if (obj.definition)
    throw Error(
      "Rename elements inside template definitions in source and review their instance-scoped references.",
    );
  if (ix.ids.has(nextId))
    throw Error("The page already contains #" + nextId + ".");
  const changes = [];
  const add = (file, start, end, text, kind) =>
    changes.push({ file, start, end, text, kind });
  const addShared = (file, start, end, text, kind) => {
    requireSinglePage(ix, id, file);
    requireSinglePage(ix, nextId, file);
    add(file, start, end, text, kind);
  };
  htmlChanges(files, page, obj, nextId, add);
  const paths = linkedStyles(files, ix);
  paths.add(CSS);
  for (const file of paths) {
    const css = files[file];
    cssGrammar.parse(css).iterate({
      enter(n) {
        if (n.name === "AttributeSelector" && obj.tag === "template") {
          const name = n.node.getChild("AttributeName"),
            value = n.node.getChild("StringLiteral"),
            op = n.node.getChild("MatchOp");
          if (
            !name ||
            !value ||
            !op ||
            css.slice(name.from, name.to) !== "data-instance" ||
            css.slice(op.from, op.to) !== "="
          )
            return;
          const reference = css.slice(value.from + 1, value.to - 1);
          if (reference === nextId)
            throw Error(file + " already refers to component " + nextId + ".");
          if (reference === id)
            addShared(
              file,
              value.from + 1,
              value.to - 1,
              nextId,
              "component selector",
            );
        }
        if (n.name !== "IdName") return;
        const selector = css.slice(n.from, n.to);
        if (selector === "#" + nextId)
          throw Error(file + " already refers to #" + nextId + ".");
        if (selector === "#" + id)
          addShared(file, n.from, n.to, "#" + nextId, "CSS selector");
      },
    });
  }
  scriptChanges(ix, files, id, nextId, addShared);
  const result = { ...files };
  for (const c of [...changes].sort((a, b) => b.start - a.start))
    result[c.file] = patch(result[c.file], c.start, c.end, c.text);
  return { files: result, changes };
}
