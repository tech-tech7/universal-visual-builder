import { tokenizer } from "acorn";
import { checkNewName, functionSource } from "./action-functions.js";
import { readFlows } from "./workflows.js";
import { requireSinglePage } from "./documents.js";
import { applyRanges } from "./module-source.js";
import { editable, HTML, JS } from "./source.js";

export const acceptsInput = (o) =>
  ["input", "textarea", "select"].includes(o?.tag);
export const acceptsText = (o) =>
  !!o?.loc.endTag &&
  !o.attrs["data-instance"] &&
  ![
    "template",
    "textarea",
    "video",
    "audio",
    "svg",
    "script",
    "style",
  ].includes(o.tag) &&
  o.node.childNodes.every((c) => c.nodeName === "#text");
function checkStep(source, target, action) {
  if (
    ["text", "count", "counter", "copy"].includes(action) &&
    !acceptsText(target)
  )
    throw Error(
      "Choose a text or leaf target. This action would replace nested content.",
    );
  if (action === "copy" && !acceptsInput(source))
    throw Error("Choose an input as the source to copy its value.");
  if (["clear", "focus"].includes(action) && !acceptsInput(target))
    throw Error("Choose an input as the destination of this step.");
}
function validate(ix, flow, steps) {
  const source = ix.objects.get(flow.source),
    target = ix.objects.get(flow.target);
  if (!source || !target || [source, target].some((o) => o.tag === "template"))
    throw Error("Select an event source and target.");
  for (const id of [flow.source, flow.target]) requireSinglePage(ix, id, JS);
  if (!flow.event || !flow.action)
    throw Error("Choose an event and an action.");
  if (target.definition && target.definition !== source.definition)
    throw Error("Choose a target inside the same component or on the page.");
  for (const key of ["initial", "delta"])
    if (flow[key] !== undefined && !Number.isFinite(flow[key]))
      throw Error("Enter a finite number for " + key + ".");
  if (
    flow.repeat !== undefined &&
    (!Number.isInteger(flow.repeat) || flow.repeat < 1 || flow.repeat > 100)
  )
    throw Error("Repeat must be a whole number from 1 to 100.");
  if (["divide", "remainder"].includes(flow.operation) && !flow.delta)
    throw Error("Use a nonzero divisor.");
  if (["input", "change"].includes(flow.event) && !acceptsInput(source))
    throw Error("Choose a field for this event.");
  if (["empty", "filled"].includes(flow.condition) && !acceptsInput(source))
    throw Error("This condition requires an input source.");
  checkStep(source, target, flow.action);
  if (flow.action === "call") {
    if (!flow.run || steps === undefined)
      throw Error("Choose a function with the four workflow parameters.");
    for (const step of steps || [])
      checkStep(
        source,
        step.object === "source" ? source : target,
        step.action,
      );
  }
}
function currentEntry(entries, expected) {
  const entry = entries.find((e) => e.start === expected.start);
  if (
    !entry ||
    entry.end !== expected.end ||
    JSON.stringify(entry.flow) !== JSON.stringify(expected.flow)
  )
    throw Error("The workflow changed. Reopen it and retry.");
  return entry;
}
function fieldValue(key, value) {
  if (key !== "run") return JSON.stringify(value);
  if (!/^[a-zA-Z_$][\w$]*$/.test(value))
    throw Error("Select a named function.");
  return value;
}
function fieldsCode(fields) {
  return fields
    .map(([key, value]) => JSON.stringify(key) + ":" + fieldValue(key, value))
    .join(",");
}
// A comma may be separated from the node by comments or be a trailing comma.
function deletion(source, nodes, index, limit) {
  const node = nodes[index];
  const edits = [{ start: node.start, end: node.end, text: "" }];
  const start = nodes[index - 1]?.end ?? node.start;
  const end = nodes[index + 1]?.start ?? limit;
  function comma(from, to) {
    const token = tokenizer(source.slice(from, to), {
      ecmaVersion: "latest",
    }).getToken();
    if (token.type.label === ",")
      return { start: from + token.start, end: from + token.end, text: "" };
  }
  const separator = comma(node.end, end) || comma(start, node.start);
  if (separator) edits.push(separator);
  return edits;
}

export function removeFlow(files, expected, page = HTML) {
  const ix = editable(files, page),
    { entries, array } = readFlows(ix);
  const entry = currentEntry(entries, expected);
  for (const id of [entry.flow.source, entry.flow.target])
    requireSinglePage(ix, id, JS);
  const next = {
    ...files,
    [JS]: applyRanges(
      files[JS],
      deletion(files[JS], entries, entries.indexOf(entry), array.end - 1),
    ),
  };
  readFlows(editable(next, page));
  return next;
}
function editFields(source, entry, flow) {
  const edits = [],
    append = [];
  for (const [key, value] of Object.entries(flow)) {
    if (key === "run" && flow.action !== "call") continue;
    const field = entry.fields.get(key);
    if (!field) append.push([key, value]);
    else if (value !== entry.flow[key]) {
      const { start, end } = field.value;
      edits.push({ start, end, text: fieldValue(key, value) });
    }
  }
  const fields = [...entry.fields.values()];
  if (
    entry.fields.has("run") &&
    flow.action !== "call" &&
    entry.flow.action === "call"
  ) {
    const index = fields.indexOf(entry.fields.get("run"));
    edits.push(...deletion(source, fields, index, entry.end - 1));
    fields.splice(index, 1);
  }
  if (append.length) {
    const at = fields.at(-1)?.end ?? entry.start + 1;
    edits.push({
      start: at,
      end: at,
      text: (fields.length ? "," : "") + fieldsCode(append),
    });
  }
  return edits;
}
export function saveInteraction(
  files,
  flow,
  definition,
  expected,
  page = HTML,
) {
  const ix = editable(files, page);
  const { entries, array, functions } = readFlows(ix);
  const entry = expected ? currentEntry(entries, expected) : null;
  const edits = [];
  if (entry)
    for (const id of [entry.flow.source, entry.flow.target])
      requireSinglePage(ix, id, JS);
  if (definition) {
    const { name, steps, original } = definition;
    if (name !== flow.run || flow.action !== "call")
      throw Error("Select the function being edited.");
    const text = functionSource(name, steps);
    if (original) {
      const before = functions.get(name);
      if (
        !before?.steps ||
        before.start !== original.start ||
        before.end !== original.end ||
        JSON.stringify(original.steps) !== JSON.stringify(before.steps)
      )
        throw Error(
          "The function changed or contains custom code. Reopen it in JavaScript.",
        );
      if (JSON.stringify(steps) !== JSON.stringify(before.steps)) {
        // Check each existing caller in the document that owns its source.
        for (const other of entries) {
          if (
            other === entry ||
            other.flow.action !== "call" ||
            other.flow.run !== name
          )
            continue;
          const owners = ix.pagesById.get(other.flow.source);
          if (owners?.length !== 1)
            throw Error(
              "Resolve the other callers of " +
                name +
                " before changing its steps.",
            );
          const owner = owners[0] === page ? ix : editable(files, owners[0]);
          validate(owner, other.flow, steps);
        }
        edits.push({ start: before.start, end: before.end, text });
      }
    } else {
      checkNewName(ix.ast, name);
      const at = files[JS].length;
      edits.push({ start: at, end: at, text: "\n\n" + text + "\n" });
    }
  }
  validate(ix, flow, definition?.steps ?? functions.get(flow.run)?.steps);
  if (entry) edits.push(...editFields(files[JS], entry, flow));
  else {
    const last = entries.at(-1),
      at = last?.end ?? array.start + 1;
    edits.push({
      start: at,
      end: at,
      text:
        (last ? "," : "") + "\n  {" + fieldsCode(Object.entries(flow)) + "}",
    });
  }
  if (!edits.length) return files;
  const next = { ...files, [JS]: applyRanges(files[JS], edits) };
  readFlows(editable(next, page));
  return next;
}
export function addFlow(files, flow, page = HTML) {
  return saveInteraction(files, flow, null, null, page);
}
export function updateFlow(files, entry, flow, page = HTML) {
  return saveInteraction(files, flow, null, entry, page);
}
