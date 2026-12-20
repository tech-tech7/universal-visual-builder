import { ancestor, fullAncestor } from "acorn-walk";
import { editable, replaceAttributeValue, JS } from "./source.js";
import { applyRanges, parseProgram } from "./module-source.js";
import { indexDocument, idRefs } from "./documents.js";
import { readFlows, removeFlow } from "./program.js";
import { styleSources } from "./properties.js";
import {
  walkHtml,
  scriptSources,
  lookups,
  directLookup,
  documentAmbiguous,
} from "./references.js";
import { resolveFile } from "./files.js";

function listener(call) {
  if (
    call?.type !== "CallExpression" ||
    call.callee.computed ||
    call.callee.property?.name !== "addEventListener"
  )
    return false;
  const [type, fn, options] = call.arguments;
  return (
    call.arguments.length <= 3 &&
    typeof type?.value === "string" &&
    ["FunctionExpression", "ArrowFunctionExpression", "Identifier"].includes(
      fn?.type,
    ) &&
    (!options || typeof options.value === "boolean")
  );
}
function directId(call) {
  if (!directLookup(call) || call.arguments.length !== 1) return;
  const arg = call.arguments[0];
  if (typeof arg.value !== "string") return;
  if (call.callee.property.name === "getElementById") return arg.value;
  if (
    call.callee.property.name === "querySelector" &&
    /^#[a-z_][\w-]*$/i.test(arg.value)
  )
    return arg.value.slice(1);
}
function statement(chain, expression) {
  const index = chain.indexOf(expression);
  const stmt = chain[index - 1],
    scope = chain[index - 2];
  if (
    stmt?.type === "ExpressionStatement" &&
    ["Program", "BlockStatement"].includes(scope?.type)
  )
    return stmt;
}

// Only a direct standalone registration with inert arguments, or a local
// constant used exclusively by such registrations, is eligible for removal.
function scriptImpact(source, ids, classes, exclusive, report, uncertain) {
  const { file, start, ast } = source;
  const calls = [],
    uses = new Map();
  let dynamic = false;
  fullAncestor(ast, (n, state, chain) => {
    if (n.type === "Identifier") {
      if (!uses.has(n.name)) uses.set(n.name, []);
      uses.get(n.name).push([...chain]);
    }
    if (n.type === "CallExpression") {
      if (lookups.has(n.callee.property?.name)) calls.push([...chain]);
      if (["eval", "Function"].includes(n.callee.name)) dynamic = true;
    }
  });
  const intact = (n) =>
    !ast.comments.some((c) => c.start >= n.start && c.end <= n.end);
  for (const chain of calls) {
    const call = chain.at(-1),
      arg = call.arguments[0],
      id = directId(call);
    const literal = typeof arg?.value === "string" ? arg.value : null;
    const mention =
      literal &&
      ([...ids].some((key) => literal === key || literal.includes("#" + key)) ||
        [...classes].some((key) => literal.includes("." + key)));
    if (!mention) {
      if (!literal)
        report("review", file, start + call.start, "Dynamic DOM lookup");
      continue;
    }
    const keep = () =>
      report("review", file, start + call.start, "DOM lookup · " + literal);
    if (!id || !exclusive(id) || uncertain || dynamic) {
      keep();
      continue;
    }
    const parent = chain.at(-2),
      outer = chain.at(-3);
    let edits = [];
    if (
      parent.type === "MemberExpression" &&
      parent.object === call &&
      outer.callee === parent &&
      listener(outer)
    ) {
      edits = [statement(chain, outer)];
    } else if (
      parent.type === "VariableDeclarator" &&
      parent.init === call &&
      parent.id.type === "Identifier" &&
      outer.kind === "const" &&
      outer.declarations.length === 1
    ) {
      const scope = chain.at(-4);
      // A classic global binding can be consumed by another script or HTML.
      if (
        scope.type !== "BlockStatement" &&
        !(scope.type === "Program" && ast.sourceType === "module")
      ) {
        keep();
        continue;
      }
      edits = [outer];
      for (const use of uses.get(parent.id.name) || []) {
        if (use.at(-1) === parent.id) continue;
        const member = use.at(-2),
          registration = use.at(-3);
        if (
          !use.includes(scope) ||
          member.object !== use.at(-1) ||
          !listener(registration) ||
          registration.callee !== member
        ) {
          edits = [];
          break;
        }
        edits.push(statement(use, registration));
      }
    }
    if (!edits.length || edits.some((n) => !n || !intact(n))) {
      keep();
      continue;
    }
    for (const n of edits)
      report(
        "clean",
        file,
        start + n.start,
        (n.type === "VariableDeclaration" ? "Local lookup" : "Event listener") +
          " · #" +
          id,
        start + n.end,
        ";",
      );
  }
}

export function planDeletion(files, page, ref) {
  const ix = editable(files, page),
    o = ix.layers.get(ref);
  if (!o || o.tag === "body" || o.definition)
    throw Error("Select an element outside template content.");
  const { startOffset: from, endOffset: to } = o.loc;
  const ids = new Set(),
    classes = new Set(),
    templates = new Set(),
    records = [],
    edits = new Map(),
    workflows = [];
  function inside(file, pos) {
    return file === page && pos >= from && pos < to;
  }
  walkHtml(o.node, (n) => {
    const attrs = Object.fromEntries(n.attrs.map((a) => [a.name, a.value]));
    if (attrs.id) ids.add(attrs.id);
    if (attrs.id && n.tagName === "template") templates.add(attrs.id);
    for (const c of attrs.class?.split(/\s+/) || []) if (c) classes.add(c);
  });
  function report(action, file, start, label, end, text = "") {
    if (inside(file, start)) return;
    records.push({ action, file, start, label });
    if (end !== undefined) {
      if (!edits.has(file)) edits.set(file, []);
      edits.get(file).push({ start, end, text });
    }
  }
  const onError = (file, message) => report("review", file, 0, message);
  let dynamicIds = false;
  const scripts = scriptSources(files, ix, (file, reason) => {
    dynamicIds = true;
    onError(file, reason);
  });
  const uncertain = scripts.some((s) => documentAmbiguous(s.ast));
  for (const s of scripts) {
    ancestor(s.ast, {
      AssignmentExpression(n) {
        if (["id", "innerHTML", "outerHTML"].includes(n.left.property?.name)) {
          dynamicIds = true;
          report(
            "review",
            s.file,
            s.start + n.start,
            "Runtime markup or ID assignment",
          );
        }
      },
      CallExpression(n) {
        if (
          n.callee.property?.name === "insertAdjacentHTML" ||
          (n.callee.property?.name === "setAttribute" &&
            (!n.arguments[0]?.value || n.arguments[0].value === "id"))
        ) {
          dynamicIds = true;
          report(
            "review",
            s.file,
            s.start + n.start,
            "Runtime markup or ID assignment",
          );
        }
      },
    });
  }
  // An exact authored ID in this subtree is positive evidence. Never infer
  // ownership from the absence of a match in a projected DOM.
  const exclusive = (id) =>
    !dynamicIds && ids.has(id) && ix.pagesById.get(id)?.length === 1;
  for (const [file, source] of Object.entries(files)) {
    if (!/\.html$/i.test(file)) continue;
    const doc = indexDocument(file, source);
    let base = false;
    walkHtml(doc.root, (n) => {
      if (n.tagName === "base") base = true;
    });
    walkHtml(doc.root, (n, definition) => {
      if (inside(file, n.sourceCodeLocation?.startOffset)) return;
      for (const a of n.attrs) {
        const loc = n.sourceCodeLocation?.attrs?.[a.name];
        if (!loc) continue;
        const { startOffset: start, endOffset: end } = loc;
        if (
          file === page &&
          a.name === "data-instance" &&
          templates.has(a.value)
        ) {
          report("block", file, start, "Component instance · " + a.value);
          continue;
        }
        if (file === page && idRefs.has(a.name) && a.name !== "data-instance") {
          const tokens = a.value.split(/\s+/);
          if (!tokens.some((id) => ids.has(id))) continue;
          const value = a.value.replace(/\S+/g, (id) =>
            ids.has(id) ? "" : id,
          );
          if (!definition && !dynamicIds)
            report(
              "clean",
              file,
              start,
              a.name + " · " + a.value,
              end,
              value.trim() ? replaceAttributeValue(source, loc, value) : "",
            );
          else report("review", file, start, a.name + " · " + a.value);
        } else if (
          a.name === "href" &&
          a.value.includes("#") &&
          ids.has(a.value.split("#")[1])
        ) {
          const path = a.value.split("#")[0];
          if ((path ? resolveFile(file, path) : file) !== page) continue;
          if (!base && !path && !dynamicIds && !definition && n.tagName === "a")
            report("clean", file, start, "Fragment · " + a.value, end);
          else report("review", file, start, "Fragment · " + a.value);
        } else if (
          (a.name.startsWith("on") || a.value.includes("url(")) &&
          [...ids].some((id) => a.value.includes(id))
        ) {
          report("review", file, start, "Embedded reference · " + a.name);
        }
      }
    });
  }
  for (const sheet of styleSources(files, ix, onError)) {
    if (inside(sheet.file, sheet.start)) continue;
    sheet.root.walkRules((rule) => {
      const selector = rule.selector;
      const id = /^#([a-z_][\w-]*)$/i.exec(selector)?.[1];
      const at = sheet.start + rule.source.start.offset;
      const end = sheet.start + rule.source.end.offset;
      if (
        id &&
        exclusive(id) &&
        ["root", "atrule"].includes(rule.parent.type) &&
        !rule.nodes.some((n) => n.type !== "decl") &&
        !files[sheet.file].slice(at, end).includes("/*")
      ) {
        report("clean", sheet.file, at, "ID rule · " + selector, end);
      } else if (
        [...ids].some((i) => selector.includes("#" + i)) ||
        [...classes].some((c) => selector.includes("." + c))
      ) {
        report("review", sheet.file, at, "Keep rule · " + selector);
      }
    });
    sheet.root.walkDecls((d) => {
      if (
        d.value.includes("url(") &&
        [...ids].some((id) => d.value.includes("#" + id))
      )
        report(
          "review",
          sheet.file,
          sheet.start + d.source.start.offset,
          "CSS URL · " + d.prop,
        );
    });
  }
  for (const script of scripts)
    if (!inside(script.file, script.start))
      scriptImpact(script, ids, classes, exclusive, report, uncertain);
  if (
    ix.ast.body.some((n) =>
      n.declarations?.some((d) => d.id.name === "workflows"),
    )
  ) {
    try {
      for (const entry of readFlows(ix).entries) {
        const endpoints = [entry.flow.source, entry.flow.target];
        if (!endpoints.some((id) => ids.has(id))) continue;
        const clean =
          !dynamicIds &&
          endpoints.some(exclusive) &&
          endpoints.every((id) => ix.pagesById.get(id)?.length === 1) &&
          !ix.ast.comments.some(
            (c) => c.start >= entry.start && c.end <= entry.end,
          );
        if (clean) workflows.push(entry);
        report(
          clean ? "clean" : "review",
          JS,
          entry.start,
          "workflow · " + endpoints.join(" → "),
        );
      }
    } catch (e) {
      onError(JS, e.message);
    }
  }
  function apply(cleanup) {
    if (records.some((r) => r.action === "block"))
      throw Error(
        "Detach component instances before deleting their definition.",
      );
    const next = { ...files };
    const changes = cleanup ? new Map(edits) : new Map();
    changes.set(page, [
      ...(changes.get(page) || []),
      { start: from, end: to, text: "" },
    ]);
    for (const [file, ranges] of changes)
      next[file] = applyRanges(files[file], ranges);
    if (cleanup)
      for (const s of scripts) {
        if (inside(s.file, s.start)) continue;
        const ranges = changes.get(s.file);
        if (!ranges) continue;
        const edits = ranges
          .filter((r) => r.start >= s.start && r.end <= s.end)
          .map((r) => ({
            ...r,
            start: r.start - s.start,
            end: r.end - s.start,
          }));
        if (edits.length)
          parseProgram(applyRanges(s.text, edits), s.ast.sourceType);
      }
    let result = next;
    if (cleanup && workflows.length) {
      const before = readFlows(ix).entries;
      const after = readFlows(editable(next, page)).entries;
      for (const entry of [...workflows].reverse())
        result = removeFlow(
          result,
          after[before.findIndex((e) => e.start === entry.start)],
          page,
        );
    }
    editable(result, page);
    return result;
  }
  return { records, ids, apply };
}
