import { parseProgram, applyRanges } from "./module-source.js";
import { tokenizer } from "acorn";

export const isNode = (value) =>
  typeof value?.type === "string" && Number.isInteger(value.start);
export const isContainer = (n) =>
  n.type === "Program" || n.type === "BlockStatement";
export function children(n) {
  const result = [];
  for (const [key, value] of Object.entries(n)) {
    if (key === "comments") continue;
    if (isNode(value)) result.push({ key, path: [key], node: value });
    if (Array.isArray(value))
      value.forEach((node, i) => {
        if (isNode(node)) result.push({ key, path: [key, i], node });
      });
  }
  return result.sort((a, b) => a.node.start - b.node.start);
}
export const resolve = (root, path) =>
  path.reduce((node, key) => node?.[key], root);
export const snippet = (text, n) => text.slice(n.start, n.end);
const ops = [
  "+",
  "-",
  "*",
  "/",
  "%",
  "**",
  "<",
  "<=",
  ">",
  ">=",
  "===",
  "!==",
  "==",
  "!=",
  "&&",
  "||",
  "??",
  "&",
  "|",
  "^",
  "in",
  "instanceof",
  "<<",
  ">>",
  ">>>",
];
export function operators(n) {
  if (n.type === "LogicalExpression" || n.type === "BinaryExpression")
    return ops;
  if (n.type === "AssignmentExpression")
    return [
      "=",
      "+=",
      "-=",
      "*=",
      "/=",
      "%=",
      "&&=",
      "||=",
      "??=",
      "**=",
      "&=",
      "|=",
      "^=",
      "<<=",
      ">>=",
      ">>>=",
    ];
  return [];
}
const options = (...pairs) => Object.fromEntries(pairs);
export const templates = {
  Variable: options(
    ["Binding", ["let", "const"]],
    ["Name", "total"],
    ["Initial value", "0"],
  ),
  Function: options(
    ["Function kind", ["function", "async function"]],
    ["Name", "calculate"],
    ["Parameters", "items, rate"],
  ),
  Return: options(["Expression", "total"]),
  "Set value": options(
    ["Destination", "total"],
    ["Operator", ["=", "+=", "-=", "*=", "/=", "%=", "??="]],
    ["Expression", "1"],
  ),
  "If / else": options(["Test", "total > 0"]),
  "For each": options(["Item", "item"], ["Collection", "items"]),
  While: options(["Test", "false"]),
  Call: options(["Function or method", "render"], ["Arguments", ""]),
  Await: options(["Result", "data"], ["Expression", "load()"]),
  "Try / catch": options(["Error name", "error"]),
  "Request JSON": options(
    ["Result", "data"],
    ["Endpoint", "/api/items"],
    ["HTTP method", ["GET", "POST", "PUT", "PATCH", "DELETE"]],
    ["JSON body", "{}"],
  ),
  Event: options(
    ["Element ID", ""],
    [
      "Event type",
      ["click", "input", "change", "submit", "keydown", "pointerdown"],
    ],
    ["Handler", "handleEvent"],
  ),
  Display: options(
    ["Element ID", ""],
    ["Property", ["textContent", "value", "hidden", "disabled", "checked"]],
    ["Expression", "total"],
  ),
  "Read saved state": options(
    ["Name", "items"],
    ["Storage key", "items"],
    ["Fallback", "[]"],
  ),
  "Save state": options(["Storage key", "items"], ["Expression", "items"]),
  Break: {},
  Continue: {},
  Throw: options(["Expression", 'new Error("Failed")']),
};

function identifier(value) {
  const ast = parseProgram("let " + value + ";", "module");
  const d = ast.body[0]?.declarations?.[0];
  if (
    !d ||
    d.id.type !== "Identifier" ||
    d.id.name !== value ||
    d.init ||
    ast.body.length !== 1
  )
    throw Error("Enter one valid JavaScript name.");
  return value;
}
function expression(value) {
  if (/^[\t ]*[\r\n\u2028\u2029]/.test(value))
    throw Error("Remove the leading line break.");
  const code = "async function check(){return (\n" + value + "\n);}";
  const ast = parseProgram(code, "script");
  const body = ast.body[0].body.body;
  if (
    ast.body.length !== 1 ||
    body.length !== 1 ||
    !body[0].argument ||
    body[0].argument.type === "SequenceExpression" ||
    ast.comments.length
  )
    throw Error("Enter one expression. Keep comments in the source editor.");
  return value;
}
function element(id) {
  if (!id) throw Error("Select an element.");
  return "document.getElementById(" + JSON.stringify(id) + ")";
}
export function makeStatement(kind, input) {
  const template = templates[kind];
  if (!template) throw Error("Unknown block.");
  const values = {};
  for (const [key, field] of Object.entries(template)) {
    const v = input[key] ?? (Array.isArray(field) ? field[0] : field);
    if (Array.isArray(field) && !field.includes(v))
      throw Error("Check " + key + ".");
    values[key] = v;
  }
  const v = values,
    x = () => expression(v.Expression),
    name = () => identifier(v.Name);
  switch (kind) {
    case "Variable":
      return (
        v.Binding + " " + name() + " = " + expression(v["Initial value"]) + ";"
      );
    case "Function": {
      const fn =
        v["Function kind"] + " " + name() + "(" + v.Parameters + ") {\n}";
      const parsed = parseProgram(fn);
      if (parsed.body.length !== 1 || parsed.body[0].body.body.length)
        throw Error("Enter a comma-separated parameter list.");
      return fn;
    }
    case "Return":
      return "return " + x() + ";";
    case "Set value":
      return expression(v.Destination) + " " + v.Operator + " " + x() + ";";
    case "If / else":
      return "if (" + expression(v.Test) + ") {\n} else {\n}";
    case "For each":
      return (
        "for (const " +
        identifier(v.Item) +
        " of " +
        expression(v.Collection) +
        ") {\n}"
      );
    case "While":
      return "while (" + expression(v.Test) + ") {\n}";
    case "Call": {
      const callable = expression(v["Function or method"]);
      const statement = callable + "(" + v.Arguments + ");";
      const probe = parseProgram(
        "async function test(){" + statement + "}",
        "script",
      );
      const calls = probe.body[0].body.body;
      const call = calls[0]?.expression;
      if (
        calls.length !== 1 ||
        call?.type !== "CallExpression" ||
        call.end !== "async function test(){".length + statement.length - 1 ||
        call.callee.end > "async function test(){".length + callable.length
      )
        throw Error(
          "Wrap the callable in parentheses and enter only arguments.",
        );
      return statement;
    }
    case "Await":
      return "const " + identifier(v.Result) + " = await (" + x() + ");";
    case "Try / catch":
      return "try {\n} catch (" + identifier(v["Error name"]) + ") {\n}";
    case "Request JSON": {
      const method = v["HTTP method"],
        url = v.Endpoint.trim();
      if (
        !url ||
        /[\\\x00-\x1f\x7f]/.test(url) ||
        (/^[a-z][\w+.-]*:/i.test(url) && !/^https:\/\//i.test(url)) ||
        url.startsWith("//")
      )
        throw Error("Use HTTPS or a relative endpoint.");
      const parsed = new URL(url, "https://example.org");
      if (parsed.username || parsed.password)
        throw Error("Keep credentials on the server.");
      const result = identifier(v.Result);
      const init =
        method === "GET"
          ? ""
          : ', { method: "' +
            method +
            '", headers: {"Content-Type": "application/json"}, body: JSON.stringify(' +
            expression(v["JSON body"]) +
            ") }";
      return (
        "const " +
        result +
        " = await fetch(" +
        JSON.stringify(url) +
        init +
        ').then(async response => {\n  if (!response.ok) throw new Error("HTTP " + response.status);\n  return response.json();\n});'
      );
    }
    case "Event":
      return (
        element(v["Element ID"]) +
        ".addEventListener(" +
        JSON.stringify(v["Event type"]) +
        ", " +
        expression(v.Handler) +
        ");"
      );
    case "Display":
      return element(v["Element ID"]) + "." + v.Property + " = " + x() + ";";
    case "Read saved state":
      return (
        "let " +
        name() +
        " = JSON.parse(localStorage.getItem(" +
        JSON.stringify(v["Storage key"]) +
        ")) ?? (" +
        expression(v.Fallback) +
        ");"
      );
    case "Save state":
      return (
        "localStorage.setItem(" +
        JSON.stringify(v["Storage key"]) +
        ", JSON.stringify(" +
        x() +
        "));"
      );
    case "Break":
      return "break;";
    case "Continue":
      return "continue;";
    case "Throw":
      return "throw " + x() + ";";
  }
}

// Verify that no siblings, enclosing expressions or control flow changed.
// A malformed expression that escapes its field can still be valid JS.
function shape(node, skip) {
  return JSON.stringify(node, (key, v) => {
    if (skip && v === skip) return "@edited";
    if (["start", "end", "loc", "comments"].includes(key)) return;
    return typeof v === "bigint" ? String(v) : v;
  });
}
export function javascriptView(text, path, mode) {
  if (!/\.m?js$/i.test(path)) throw Error("Choose a JavaScript file.");
  return {
    text,
    path,
    ast: parseProgram(
      text,
      mode ?? (/\.mjs$/i.test(path) ? "module" : undefined),
    ),
  };
}
function operatorRange(text, n) {
  const raw = text.slice(n.left.end, n.right.start);
  for (const t of tokenizer(raw, { ecmaVersion: "latest" })) {
    if (raw.slice(t.start, t.end) === n.operator)
      return { start: n.left.end + t.start, end: n.left.end + t.end };
  }
  throw Error("Edit this operator in source.");
}
export function listField(n) {
  return {
    ArrayExpression: "elements",
    ObjectExpression: "properties",
    FunctionDeclaration: "params",
    FunctionExpression: "params",
    ArrowFunctionExpression: "params",
    CallExpression: "arguments",
  }[n.type];
}
function appendItem(files, view, path, node, value) {
  const key = listField(node);
  if (!key || !value.trim())
    throw Error("Choose a collection, call or function and enter one item.");
  const list = node[key],
    last = list.at(-1);
  if (list.length && !last) throw Error("Use Code for sparse arrays.");
  let at = last?.end;
  if (!last) {
    if (key === "arguments") at = node.end - 1;
    else if (key === "params") {
      const raw = view.text.slice(node.start, node.body.start);
      const open = [...tokenizer(raw, { ecmaVersion: "latest" })].find(
        (t) => t.type.label === "(",
      );
      if (!open) throw Error("Use a parenthesized parameter list.");
      at = node.start + open.end;
    } else at = node.start + 1;
  }
  const replacement = (last ? ", " : "") + value;
  const output = applyRanges(view.text, [
    { start: at, end: at, text: replacement },
  ]);
  const parsed = parseProgram(output, view.ast.sourceType),
    next = resolve(parsed, path);
  if (
    next?.type !== node.type ||
    next[key].length !== list.length + 1 ||
    shape(view.ast, node) !== shape(parsed, next) ||
    shape({ ...next, [key]: next[key].slice(0, -1) }) !== shape(node)
  )
    throw Error("Add one item. Arrow parameters must be parenthesized.");
  return {
    files: { ...files, [view.path]: output },
    start: at,
    end: at + replacement.length,
    old: "",
    replacement,
  };
}
export function changeBlock(files, view, path, change) {
  const { text, ast } = view;
  if (files[view.path] !== text) throw Error("Stale source. Reopen the block.");
  const node = resolve(ast, path);
  if (!isNode(node)) throw Error("Select a block.");
  if (change.kind === "append")
    return appendItem(files, view, path, node, change.value);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const indent = (n) =>
    text
      .slice(text.lastIndexOf("\n", n.start - 1) + 1, n.start)
      .match(/^[\t ]*/)[0];
  const insertion = change.kind === "insert",
    removal = change.kind === "remove";
  let range = node,
    replacement = change.value ?? "",
    parentPath = path,
    index;
  if (insertion || removal) {
    const inside = insertion && isContainer(node);
    if (!inside) parentPath = path.slice(0, -2);
    const container = resolve(ast, parentPath);
    if (!isContainer(container) || (!inside && path.at(-2) !== "body"))
      throw Error("Select a statement or an enclosing block.");
    index = inside ? container.body.length : path.at(-1);
    if (insertion) {
      const at = inside
        ? container.end - (container === ast ? 0 : 1)
        : node.start;
      const pad = inside
        ? indent(container) + (container === ast ? "" : "  ")
        : indent(node);
      const line = makeStatement(change.block, change.fields);
      const lines = line.split("\n").join(eol + pad);
      replacement = inside
        ? eol + pad + lines + eol + indent(container)
        : lines + eol + pad;
      range = { start: at, end: at };
    } else replacement = "";
  } else if (change.kind === "operator") {
    if (!operators(node).includes(replacement))
      throw Error("Unsupported operator.");
    range = operatorRange(text, node);
  } else if (change.kind === "binding") {
    if (
      node.type !== "VariableDeclaration" ||
      !["let", "const", "var"].includes(replacement)
    )
      throw Error("Choose a binding.");
    range = { start: node.start, end: node.start + node.kind.length };
  } else if (change.kind === "replace") {
    if (node.type === "Program" || isContainer(node) || !replacement.trim())
      throw Error("Select one value or expression.");
    if (change.wrap) replacement = "(" + replacement + ")";
  } else throw Error("Unknown edit.");
  if (ast.comments.some((c) => c.start < range.end && range.start < c.end))
    throw Error(
      "This edit would remove comments. Select a child value or use Code.",
    );
  const output = applyRanges(text, [
    { start: range.start, end: range.end, text: replacement },
  ]);
  const parsed = parseProgram(output, ast.sourceType);
  if (insertion || removal) {
    const old = resolve(ast, parentPath),
      next = resolve(parsed, parentPath);
    if (!next || next.type !== old.type)
      throw Error("This would change the surrounding block.");
    const copy = next.body.slice();
    if (insertion) copy.splice(index, 1);
    else copy.splice(index, 0, node);
    if (
      shape(copy) !== shape(old.body) ||
      shape(ast, old) !== shape(parsed, next)
    )
      throw Error(
        "Expected one statement. Check nearby semicolons and fields.",
      );
  } else {
    const next = resolve(parsed, path);
    if (!isNode(next) || shape(ast, node) !== shape(parsed, next))
      throw Error(
        "This changes surrounding syntax. Use parentheses or edit in Code.",
      );
    if (
      change.kind === "replace" &&
      (next.start < range.start || next.end > range.start + replacement.length)
    )
      throw Error("Select a complete expression.");
    if (
      change.kind === "operator" &&
      (next.operator !== replacement ||
        shape(node.left) !== shape(next.left) ||
        shape(node.right) !== shape(next.right))
    )
      throw Error("This operator changes precedence. Add parentheses in Code.");
  }
  return {
    files: { ...files, [view.path]: output },
    start: range.start,
    end: range.start + replacement.length,
    old: snippet(text, range),
    replacement,
  };
}
