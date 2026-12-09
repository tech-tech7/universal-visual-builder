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
    const endpoints = [];
    for (const prop of n.properties) {
      if (prop.type !== "Property" || prop.computed || prop.kind !== "init")
        throw Error("Edit computed workflow properties in JavaScript.");
      const key = prop.key.name ?? prop.key.value;
      if (Object.hasOwn(flow, key))
        throw Error("Repeated workflow property. Resolve it in app.js.");
      flow[key] = literal(prop.value);
      if (key === "source" || key === "target") endpoints.push(prop.value);
    }
    return { flow, endpoints, start: n.start, end: n.end };
  });
  return { entries, array };
}
