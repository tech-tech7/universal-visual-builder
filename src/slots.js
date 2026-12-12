import { editable, escapeText, escapeAttr, patch, HTML } from "./source.js";
import { readFlows } from "./workflows.js";

const valueOf = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const textOnly = (n) =>
  n.sourceCodeLocation?.endTag &&
  n.childNodes.every((c) => c.nodeName === "#text");
const text = (n) => n.childNodes.map((c) => c.value).join("");
const allowed = new Set(
  "h1 h2 h3 h4 h5 h6 p span button label div li a strong em".split(" "),
);

export function contract(ix, host) {
  const component = host?.attrs["data-instance"];
  const definition = ix.templates.get(component);
  if (!definition) throw Error("Repair the component reference in HTML.");
  const root = definition.node.content.childNodes.find((n) => n.tagName);
  const fields = new Map(),
    candidates = [];
  function collect(n) {
    if (n.tagName === "template") return;
    if (n.tagName === "slot") {
      const name = valueOf(n, "name");
      if (name) {
        const connected = host.node.childNodes.filter(
          (child) => valueOf(child, "slot") === name,
        );
        const assigned = connected[0];
        const custom =
          fields.has(name) ||
          !textOnly(n) ||
          connected.length > 1 ||
          (!!assigned &&
            (!textOnly(assigned) ||
              assigned.tagName !== "span" ||
              assigned.attrs.some((a) => a.name !== "slot")));
        fields.set(name, {
          name,
          node: n,
          assigned,
          custom,
          initial: textOnly(n) ? text(n) : null,
          override: assigned && textOnly(assigned) ? text(assigned) : undefined,
        });
      }
      return;
    }
    if (valueOf(n, "data-instance")) return;
    const id = valueOf(n, "id");
    if (id && allowed.has(n.tagName) && textOnly(n)) candidates.push(id);
    for (const child of n.childNodes || []) collect(child);
  }
  if (root) collect(root);
  return {
    component,
    root,
    legacyText: !!root && textOnly(root),
    fields,
    candidates,
  };
}
function replaceInside(files, page, node, content) {
  const { startTag, endTag } = node.sourceCodeLocation;
  return {
    ...files,
    [page]: patch(files[page], startTag.endOffset, endTag.startOffset, content),
  };
}
export function exposeText(files, id, target, name, page = HTML) {
  const ix = editable(files, page),
    host = ix.objects.get(id);
  const { component, root, fields, candidates } = contract(ix, host);
  if (
    !candidates.includes(target) ||
    !/^[a-zA-Z][\w-]*$/.test(name) ||
    fields.has(name)
  )
    throw Error(
      "Select an available text layer and a unique simple property name.",
    );
  const o = ix.objects.get(target);
  for (const obj of ix.objects.values()) {
    if (obj.attrs["data-instance"] !== component) continue;
    if (o.node === root && Object.hasOwn(obj.attrs, "data-text"))
      throw Error(
        "Existing root text overrides would be masked. Keep them or migrate them in HTML.",
      );
    if (obj.node.childNodes.some((child) => valueOf(child, "slot") === name))
      throw Error("An instance already supplies this slot. Review HTML first.");
  }
  if (
    ix.ast.body.some((s) =>
      s.declarations?.some((d) => d.id.name === "workflows"),
    )
  ) {
    if (
      readFlows(ix).entries.some(
        ({ flow }) =>
          flow.target === target ||
          (flow.source === target && flow.action === "call"),
      )
    )
      throw Error("Review the workflows using this text before exposing it.");
  }
  const { startTag, endTag } = o.loc;
  const raw = files[page].slice(startTag.endOffset, endTag.startOffset);
  return replaceInside(
    files,
    page,
    o.node,
    '<slot name="' + escapeAttr(name) + '">' + raw + "</slot>",
  );
}
export function setSlot(files, id, name, action, value, page = HTML) {
  const ix = editable(files, page),
    host = ix.objects.get(id);
  const field = contract(ix, host).fields.get(name);
  if (!host.loc.endTag || !field || field.custom)
    throw Error("Edit this custom slot in HTML.");
  if (action === "default")
    return replaceInside(files, page, field.node, escapeText(value));
  if (action === "reset") {
    if (!field.assigned) return files;
    const loc = field.assigned.sourceCodeLocation;
    return {
      ...files,
      [page]: patch(files[page], loc.startOffset, loc.endOffset, ""),
    };
  }
  if (action !== "override") throw Error("Select a slot action.");
  if (field.assigned)
    return replaceInside(files, page, field.assigned, escapeText(value));
  const at = host.loc.endTag.startOffset;
  return {
    ...files,
    [page]: patch(
      files[page],
      at,
      at,
      '<span slot="' + escapeAttr(name) + '">' + escapeText(value) + "</span>",
    ),
  };
}
