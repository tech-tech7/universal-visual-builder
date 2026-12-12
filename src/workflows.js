import { actionFunctions } from "./action-functions.js";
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
  const declarations = ix.ast?.body
    .flatMap((n) => n.declarations || [])
    .filter((d) => d.id?.name === "workflows");
  const decl = declarations?.length === 1 ? declarations[0] : null;
  if (decl?.init?.type !== "ArrayExpression")
    throw Error("Visual workflows need a literal workflows array in app.js.");
  const array = decl.init;
  const entries = array.elements.map((n) => {
    if (n?.type !== "ObjectExpression")
      throw Error("Edit dynamic workflows in JavaScript.");
    const flow = Object.create(null);
    const endpoints = [],
      fields = new Map();
    for (const prop of n.properties) {
      if (prop.type !== "Property" || prop.computed || prop.kind !== "init")
        throw Error("Edit computed workflow properties in JavaScript.");
      const key = prop.key.name ?? prop.key.value;
      if (Object.hasOwn(flow, key))
        throw Error("Repeated workflow property. Resolve it in app.js.");
      fields.set(key, prop);
      if (key === "run" && prop.value.type === "Identifier" && !prop.shorthand)
        flow.run = prop.value.name;
      else flow[key] = literal(prop.value);
      if (key === "source" || key === "target") endpoints.push(prop.value);
    }
    if (
      flow.action === "call" &&
      fields.get("run")?.value.type !== "Identifier"
    )
      throw Error("Use a named function reference in the run field of app.js.");
    return { flow, endpoints, fields, start: n.start, end: n.end };
  });
  return { entries, array, functions: actionFunctions(ix.ast) };
}
