import valueParser from "postcss-value-parser";
import { styleSources } from "./properties.js";
import {
  walkHtml,
  scriptSources,
  directLookup,
  documentAmbiguous,
} from "./references.js";
import { applyRanges } from "./module-source.js";
import { parser as cssGrammar } from "@lezer/css";
import { simple } from "acorn-walk";
import {
  idRefs,
  indexDocument,
  newKeyAttribute,
  requireSinglePage,
} from "./documents.js";
import { HTML, CSS, JS, editable, replaceAttributeValue } from "./source.js";
import { readFlows } from "./workflows.js";

const simpleId = /^[A-Za-z_][\w-]*$/;
function fragmentRanges(value, id, nextId) {
  const edits = [];
  valueParser(value).walk((n) => {
    if (n.type !== "function" || n.value.toLowerCase() !== "url") return;
    const args = n.nodes.filter((x) => !["comment", "space"].includes(x.type));
    if (
      args.length === 1 &&
      ["word", "string"].includes(args[0].type) &&
      args[0].value === "#" + id
    ) {
      const start = args[0].sourceIndex + (args[0].type === "string" ? 2 : 1);
      edits.push({ start, end: start + id.length, text: nextId });
    }
    return false;
  });
  return edits;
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
        const attrName = a.prefix ? a.prefix + ":" + a.name : a.name;
        const range = node.sourceCodeLocation?.attrs?.[attrName];
        if ((a.namespace && attrName !== "xlink:href") || !range) continue;
        let value = a.value;
        const target =
          file === page &&
          node.sourceCodeLocation?.startOffset === obj.loc.startOffset;
        if (a.name === "id" && target) value = nextId;
        else if (
          a.name === "href" &&
          ["a", "area", "use", "textPath"].includes(node.tagName)
        ) {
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
        if (
          file === page &&
          !definition &&
          [
            "style",
            "fill",
            "stroke",
            "filter",
            "mask",
            "clip-path",
            "marker-start",
            "marker-mid",
            "marker-end",
          ].includes(a.name)
        ) {
          value = applyRanges(value, fragmentRanges(value, obj.id, nextId));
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

function scriptChanges(ix, files, oldId, nextId, add, addShared, warnings) {
  const scripts = scriptSources(files, ix, (file, reason) =>
    warnings.push(file + " · " + reason),
  );
  const ambiguousClassic = scripts.some(
    (s) => s.ast.sourceType === "script" && documentAmbiguous(s.ast),
  );
  for (const { file, start, ast, text, embedded } of scripts) {
    const write = embedded ? add : addShared;
    const ambiguous = ambiguousClassic || documentAmbiguous(ast);
    function literal(arg, kind) {
      if (arg.value === nextId)
        throw Error(file + " already refers to " + nextId + ".");
      if (arg.value === oldId)
        write(file, start + arg.start + 1, start + arg.end - 1, nextId, kind);
    }
    simple(ast, {
      CallExpression(n) {
        if (!directLookup(n)) return;
        const arg = n.arguments[0];
        if (arg?.type !== "Literal" || typeof arg.value !== "string") {
          warnings.push(file + " · Dynamic lookup on line " + n.loc.start.line);
          return;
        }
        const lookup = n.callee.property.name === "getElementById";
        if (
          ![oldId, nextId].some((id) =>
            lookup ? arg.value === id : arg.value.includes("#" + id),
          )
        )
          return;
        if (ambiguous)
          throw Error(
            "The document binding in " +
              file +
              " is ambiguous. Review the lookup in source.",
          );
        if (lookup) {
          literal(arg, "DOM lookup");
          return;
        }
        const selector = arg.value;
        if (
          text.slice(arg.start + 1, arg.end - 1) !== selector ||
          /[{}]/.test(selector)
        ) {
          warnings.push(
            file + " · Review escaped selector on line " + n.loc.start.line,
          );
          return;
        }
        cssGrammar.parse(selector + "{}").iterate({
          enter(token) {
            if (token.name !== "IdName") return;
            const id = selector.slice(token.from + 1, token.to);
            if (id === nextId)
              throw Error(file + " already refers to #" + nextId + ".");
            if (id === oldId)
              write(
                file,
                start + arg.start + 2 + token.from,
                start + arg.start + 1 + token.to,
                nextId,
                "DOM selector",
              );
          },
        });
      },
    });
    if (
      file === JS &&
      ast.body.some((n) =>
        n.declarations?.some((d) => d.id.name === "workflows"),
      )
    ) {
      for (const entry of readFlows(ix).entries)
        for (const endpoint of entry.endpoints)
          literal(endpoint, "workflow endpoint");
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
  const changes = [],
    warnings = [];
  const add = (file, start, end, text, kind) =>
    changes.push({ file, start, end, text, kind });
  const addShared = (file, start, end, text, kind) => {
    requireSinglePage(ix, id, file);
    requireSinglePage(ix, nextId, file);
    add(file, start, end, text, kind);
  };
  htmlChanges(files, page, obj, nextId, add);
  const sheets = styleSources(files, ix, (file, reason) => {
    throw Error(file + " · " + reason);
  });
  if (!sheets.some((s) => s.file === CSS))
    sheets.push({ file: CSS, start: 0, text: files[CSS] });
  for (const { file, start, text: css, embedded, root } of sheets) {
    const write = (file, from, to, value, kind) =>
      (embedded ? add : addShared)(file, start + from, start + to, value, kind);
    root?.walkDecls((d) => {
      const raw = d.raws.value?.raw ?? d.value;
      const offset =
        d.source.start.offset + d.prop.length + d.raws.between.length;
      if (css.slice(offset, offset + raw.length) !== raw) return;
      for (const edit of fragmentRanges(raw, id, nextId))
        write(
          file,
          offset + edit.start,
          offset + edit.end,
          nextId,
          "CSS fragment",
        );
    });
    cssGrammar.parse(css).iterate({
      enter(n) {
        if (n.name === "AttributeSelector") {
          const name = n.node.getChild("AttributeName"),
            value = n.node.getChild("StringLiteral"),
            op = n.node.getChild("MatchOp");
          if (
            !name ||
            !value ||
            !op ||
            !(
              css.slice(name.from, name.to) === "id" ||
              (obj.tag === "template" &&
                css.slice(name.from, name.to) === "data-instance")
            ) ||
            css.slice(op.from, op.to) !== "="
          )
            return;
          const reference = css.slice(value.from + 1, value.to - 1);
          if (reference === nextId)
            throw Error(file + " already refers to " + nextId + ".");
          if (reference === id)
            write(
              file,
              value.from + 1,
              value.to - 1,
              nextId,
              "attribute selector",
            );
        }
        if (n.name !== "IdName") return;
        const selector = css.slice(n.from, n.to);
        if (selector === "#" + nextId)
          throw Error(file + " already refers to #" + nextId + ".");
        if (selector === "#" + id)
          write(file, n.from, n.to, "#" + nextId, "CSS selector");
      },
    });
  }
  scriptChanges(ix, files, id, nextId, add, addShared, warnings);
  const result = { ...files };
  for (const file of new Set(changes.map((c) => c.file)))
    result[file] = applyRanges(
      files[file],
      changes.filter((c) => c.file === file),
    );
  return { files: result, changes, warnings };
}
