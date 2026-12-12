import { parse } from "acorn";
import { full } from "acorn-walk";

// Only these side effects participate in visual editing. Other bodies stay
// callable through the same parameter contract and editable in JavaScript.
export const stepLabels = {
  text: "Set text",
  count: "Display the number",
  copy: "Display input value",
  background: "Set background",
  color: "Set text color",
  show: "Show",
  hide: "Hide",
  toggle: "Toggle visibility",
  clear: "Clear field",
  focus: "Focus field",
};
export const stepHasValue = (action) =>
  ["text", "background", "color"].includes(action);

export function statement({ object, action, value }) {
  if (!["source", "target"].includes(object))
    throw Error("Choose the source or target.");
  if (stepHasValue(action) && typeof value !== "string")
    throw Error("Add a value to the step.");
  const literal = JSON.stringify(value);
  switch (action) {
    case "text":
      return object + ".textContent = " + literal + ";";
    case "count":
      return object + ".textContent = String(value);";
    case "copy":
      return object + ".textContent = source.value;";
    case "background":
      return object + ".style.backgroundColor = " + literal + ";";
    case "color":
      return object + ".style.color = " + literal + ";";
    case "toggle":
      return object + ".hidden = !" + object + ".hidden;";
    case "show":
      return object + ".hidden = false;";
    case "hide":
      return object + ".hidden = true;";
    case "clear":
      return object + '.value = "";';
    case "focus":
      return object + ".focus();";
    default:
      throw Error("Unsupported action. Edit the function in app.js.");
  }
}
const parameters = ["source", "target", "value", "event"];
export function functionSource(name, steps) {
  if (!/^[a-zA-Z_$][\w$]*$/.test(name))
    throw Error("Use a JavaScript function name, such as updateScore.");
  if (!steps.length) throw Error("Add a step to this function.");
  const code =
    "function " +
    name +
    "(" +
    parameters.join(", ") +
    ") {\n" +
    steps.map((step) => "  " + statement(step)).join("\n") +
    "\n}";
  parse(code, { ecmaVersion: "latest" });
  return code;
}
function member(node) {
  if (node?.type === "Identifier") return node.name;
  if (node?.type === "MemberExpression" && !node.computed && !node.optional) {
    const parent = member(node.object);
    if (parent) return parent + "." + node.property.name;
  }
}
function readStep(node) {
  if (node.type !== "ExpressionStatement") return null;
  const expr = node.expression;
  if (
    expr.type === "CallExpression" &&
    !expr.optional &&
    !expr.arguments.length
  ) {
    for (const object of ["source", "target"])
      if (member(expr.callee) === object + ".focus")
        return { object, action: "focus" };
  }
  if (expr.type !== "AssignmentExpression" || expr.operator !== "=")
    return null;
  const [object, ...parts] = (member(expr.left) || "").split(".");
  if (!["target", "source"].includes(object)) return null;
  const prop = parts.join("."),
    right = expr.right;
  if (right.type === "Literal" && typeof right.value === "string") {
    const action = new Map([
      ["textContent", "text"],
      ["style.backgroundColor", "background"],
      ["style.color", "color"],
    ]).get(prop);
    if (action) return { object, action, value: right.value };
    if (prop === "value" && right.value === "")
      return { object, action: "clear" };
  }
  if (prop === "hidden") {
    if (right.type === "Literal" && typeof right.value === "boolean")
      return { object, action: right.value ? "hide" : "show" };
    if (
      right.type === "UnaryExpression" &&
      right.operator === "!" &&
      member(right.argument) === object + ".hidden"
    )
      return { object, action: "toggle" };
  }
  if (prop === "textContent") {
    if (member(right) === "source.value") return { object, action: "copy" };
    if (
      right.type === "CallExpression" &&
      !right.optional &&
      member(right.callee) === "String" &&
      right.arguments.length === 1 &&
      member(right.arguments[0]) === "value"
    )
      return { object, action: "count" };
  }
  return null;
}
export function actionFunctions(ast) {
  const result = new Map(),
    seen = new Set();
  for (const node of ast.body) {
    if (node.type !== "FunctionDeclaration") continue;
    const name = node.id.name;
    if (seen.has(name)) {
      result.delete(name);
      continue;
    }
    seen.add(name);
    if (
      node.generator ||
      node.params.length !== parameters.length ||
      !node.params.every(
        (p, i) => p.type === "Identifier" && p.name === parameters[i],
      )
    )
      continue;
    const steps = node.body.body.map(readStep);
    const custom =
      node.async ||
      !steps.length ||
      steps.some((s) => !s) ||
      ast.comments?.some((c) => c.start >= node.start && c.end <= node.end);
    result.set(name, {
      name,
      start: node.start,
      end: node.end,
      steps: custom ? null : steps,
    });
  }
  return result;
}

export function checkNewName(ast, name) {
  let taken = [
    "mountComponents",
    "startWorkflows",
    "window",
    "document",
    "String",
    "Object",
    "Number",
    "WeakMap",
    "Map",
    "Array",
    "console",
    "undefined",
    "location",
    "event",
    "name",
  ].includes(name);
  full(ast, (node) => {
    if (node.type === "Identifier" && node.name === name) taken = true;
  });
  if (taken)
    throw Error("This name already exists. Choose a different function name.");
}
