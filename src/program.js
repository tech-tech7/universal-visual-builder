import {
  editable,
  HTML,
  JS,
  patch,
  uniqueId,
  escapeAttr,
  insertHtml,
  setStyles,
} from "./source.js";

export function programSource() {
  return "// Edit workflows here or in the Logic panel.\nconst workflows = [];\n\nmountComponents();\nstartWorkflows(workflows);\n";
}
function literal(n) {
  if (
    n?.type === "Literal" &&
    ["string", "number", "boolean"].includes(typeof n.value)
  )
    return n.value;
  if (
    n?.type === "UnaryExpression" &&
    n.operator === "-" &&
    n.argument.type === "Literal" &&
    typeof n.argument.value === "number"
  )
    return -n.argument.value;
  throw Error(
    "This workflow uses a computed expression. Edit it in JavaScript.",
  );
}
export function readFlows(ix) {
  const decl = ix.ast?.body
    .flatMap((n) => n.declarations || [])
    .find((d) => d.id?.name === "workflows");
  if (decl?.init?.type !== "ArrayExpression")
    throw Error("Visual workflows need a literal workflows array in app.js.");
  const array = decl.init;
  const entries = array.elements.map((n) => {
    if (n?.type !== "ObjectExpression")
      throw Error("Edit dynamic workflows in JavaScript.");
    const flow = Object.create(null);
    for (const prop of n.properties) {
      if (prop.type !== "Property" || prop.computed || prop.kind !== "init")
        throw Error("Edit computed workflow properties in JavaScript.");
      flow[prop.key.name ?? prop.key.value] = literal(prop.value);
    }
    return { flow, start: n.start, end: n.end };
  });
  return { entries, array };
}
export function addFlow(files, flow) {
  const ix = editable(files),
    { entries, array } = readFlows(ix);
  if (!ix.objects.has(flow.source) || !ix.objects.has(flow.target))
    throw Error("Select an event source and target.");
  const last = entries.at(-1),
    at = last?.end ?? array.start + 1;
  const text = (last ? "," : "") + "\n  " + JSON.stringify(flow);
  return { ...files, [JS]: patch(files[JS], at, at, text) };
}
export function component(files, id) {
  const ix = editable(files),
    o = ix.objects.get(id);
  if (!o || o.definition || o.tag === "template")
    throw Error("Choose a canvas object or group.");
  const name = uniqueId(ix, "component"),
    host = uniqueId(ix, "instance");
  const fragment = files[HTML].slice(o.loc.startOffset, o.loc.endOffset);
  const next = {
    ...files,
    [HTML]: patch(
      files[HTML],
      o.loc.startOffset,
      o.loc.endOffset,
      '<template id="' +
        name +
        '">' +
        fragment +
        '</template>\n<div id="' +
        host +
        '" data-instance="' +
        name +
        '"></div>',
    ),
  };
  const styles = Object.fromEntries(
    (ix.styles.get(id)?.at(-1)?.nodes || [])
      .filter((n) => n.type === "decl")
      .map((n) => [n.prop, n.value]),
  );
  return { files: setStyles(next, host, styles), id: host };
}
export function instantiate(files, name) {
  const ix = editable(files);
  if (!ix.templates.has(name)) throw Error("Unknown component");
  const id = uniqueId(ix, "instance");
  const next = insertHtml(
    files,
    '<div id="' + id + '" data-instance="' + escapeAttr(name) + '"></div>',
  );
  return {
    id,
    files: setStyles(next, id, {
      position: "absolute",
      left: "40px",
      top: "40px",
      width: "180px",
      height: "84px",
    }),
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
        file: HTML,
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
