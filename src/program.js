import { readFlows } from "./workflows.js";
export { readFlows } from "./workflows.js";
import { newKeyAttribute, requireSinglePage } from "./documents.js";
import {
  editable,
  HTML,
  JS,
  patch,
  uniqueId,
  escapeAttr,
  insertHtml,
  setStyles,
  remove,
} from "./source.js";

export function programSource() {
  return "// Edit workflows here or in the Logic panel.\nconst workflows = [];\n\nmountComponents();\nstartWorkflows(workflows);\n";
}
export function addFlow(files, flow, page = HTML) {
  const ix = editable(files, page),
    { entries, array } = readFlows(ix);
  if (!ix.objects.has(flow.source) || !ix.objects.has(flow.target))
    throw Error("Select an event source and target.");
  for (const id of [flow.source, flow.target]) requireSinglePage(ix, id, JS);
  const last = entries.at(-1),
    at = last?.end ?? array.start + 1;
  const text = (last ? "," : "") + "\n  " + JSON.stringify(flow);
  return { ...files, [JS]: patch(files[JS], at, at, text) };
}
export function component(files, id, page = HTML) {
  const ix = editable(files, page),
    o = ix.objects.get(id);
  if (!o || o.definition || o.tag === "template")
    throw Error("Choose a canvas object or group.");
  const name = uniqueId(ix, "component"),
    host = uniqueId(ix, "instance");
  const fragment = files[page].slice(o.loc.startOffset, o.loc.endOffset);
  const next = {
    ...files,
    [page]: patch(
      files[page],
      o.loc.startOffset,
      o.loc.endOffset,
      '<template id="' +
        name +
        '" ' +
        newKeyAttribute() +
        ">" +
        fragment +
        '</template>\n<div id="' +
        host +
        '" ' +
        newKeyAttribute() +
        ' data-instance="' +
        name +
        '"></div>',
    ),
  };
  const styles = Object.fromEntries(
    (ix.styles.get(id)?.at(-1)?.nodes || [])
      .filter((n) => n.type === "decl")
      .map((n) => [n.prop, n.value]),
  );
  return { files: setStyles(next, host, styles, page), id: host };
}
export function instantiate(files, name, page = HTML) {
  const ix = editable(files, page);
  if (!ix.templates.has(name)) throw Error("Unknown component");
  const id = uniqueId(ix, "instance");
  const next = insertHtml(
    files,
    '<div id="' +
      id +
      '" ' +
      newKeyAttribute() +
      ' data-instance="' +
      escapeAttr(name) +
      '"></div>',
    undefined,
    page,
  );
  return {
    id,
    files: setStyles(
      next,
      id,
      {
        position: "absolute",
        left: "40px",
        top: "40px",
        width: "180px",
        height: "84px",
      },
      page,
    ),
  };
}
export function edges(ix) {
  const refs = ix.references.slice();
  for (const o of ix.objects.values())
    if (o.parent)
      refs.push({
        from: o.parent,
        to: o.id,
        kind: "contains",
        file: ix.page,
        at: o.loc.startOffset,
      });
  try {
    for (const { flow, start } of readFlows(ix).entries) {
      refs.push({
        from: flow.source,
        to: flow.target,
        kind: flow.event + " → " + flow.action,
        file: JS,
        at: start,
      });
    }
  } catch {
    /* Custom logic stays editable in source. */
  }
  return refs;
}

// Only the deletion command applies these guards. Moving an intact subtree
// removes and reinserts its source inside one transaction and keeps its IDs.
export function deletionImpact(ix, id) {
  const obj = ix.objects.get(id);
  if (!obj) throw Error("Select an object.");
  const ids = new Set(
    [...ix.objects.values()]
      .filter(
        (o) =>
          o.loc.startOffset >= obj.loc.startOffset &&
          o.loc.endOffset <= obj.loc.endOffset,
      )
      .map((o) => o.id),
  );
  const uses = ix.references.filter(
    (r) =>
      ids.has(r.to) &&
      (r.kind === "literal lookup" ||
        (r.kind === "instance" &&
          (r.at < obj.loc.startOffset || r.at >= obj.loc.endOffset))),
  );
  if (
    ix.ast?.body.some((n) =>
      n.declarations?.some((d) => d.id.name === "workflows"),
    )
  ) {
    try {
      for (const entry of readFlows(ix).entries) {
        if (ids.has(entry.flow.source) || ids.has(entry.flow.target))
          uses.push({ kind: "workflow", file: JS, at: entry.start });
      }
    } catch {
      uses.push({ kind: "unresolved workflow", file: JS, at: 0 });
    }
  }
  return uses;
}
export function deleteObject(files, id, page = HTML) {
  const uses = deletionImpact(editable(files, page), id);
  if (uses.length)
    throw Error(
      "Disconnect the " +
        uses[0].kind +
        " in " +
        uses[0].file +
        " before deleting this object.",
    );
  return remove(files, id, page);
}
