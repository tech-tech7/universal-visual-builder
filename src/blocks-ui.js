import { scriptsOf, inlineEdit, scriptMode } from "./import-site.js";
import {
  javascriptView,
  resolve,
  snippet,
  children,
  isContainer,
  isNode,
  operators,
  listField,
  templates,
  changeBlock,
} from "./js-blocks.js";
import {
  el,
  btn,
  input,
  sourceField,
  sourceValue,
  select,
  choices,
  section,
  row,
} from "./ui.js";

function title(text, n) {
  const part = snippet(text, n).slice(0, 95).split("\n")[0].trim();
  if (n.type === "Program") return "Program";
  if (n.type === "BlockStatement") return "Statements · " + n.body.length;
  return (
    n.type.replace(/(Expression|Declaration|Statement)$/, "") + " · " + part
  );
}

function routeTree(view, state, choose) {
  const box = el("div", null, "block-tree"),
    { ast, text } = view;
  const selected = JSON.stringify(state.route);
  function render(n, path, key, parent) {
    const branch = el("div", null, "block-branch"),
      id = JSON.stringify(path);
    const line = el("div", null, "block-line");
    const list = children(n);
    const toggle = btn("›", () => expand(!toggle.open), "fold");
    toggle.setAttribute("aria-label", "Expand " + title(text, n));
    if (!list.length) toggle.style.visibility = "hidden";
    const button = btn(
      title(text, n),
      () => {
        choose(path);
        if (list.length) expand(true);
      },
      "block-title",
    );
    button.title = "Line " + n.loc.start.line + " · " + n.type;
    button.dataset.route = id;
    button.setAttribute("aria-pressed", String(id === selected));
    line.append(toggle, el("span", key, "port"), button);
    const content = el("div", null, "block-children");
    branch.append(line, content);
    parent.append(branch);
    function expand(open) {
      toggle.open = open;
      toggle.textContent = open ? "⌄" : "›";
      toggle.setAttribute("aria-expanded", String(open));
      content.hidden = !open;
      if (!open) {
        state.expanded.delete(id);
        return;
      }
      state.expanded.add(id);
      if (!content.childElementCount) {
        let i = 0;
        function more() {
          const max = Math.min(i + 100, list.length);
          for (; i < max; i++) {
            const child = list[i];
            render(child.node, [...path, ...child.path], child.key, content);
          }
          if (i < list.length) {
            const next = btn(
              "Show more",
              () => {
                next.remove();
                more();
              },
              "outline",
            );
            content.append(next);
          }
        }
        more();
      }
    }
    if (list.length)
      expand(
        !path.length ||
          state.expanded.has(id) ||
          path.every((x, i) => x === state.route[i]),
      );
  }
  render(ast, [], "File", box);
  return box;
}

function expressionComposer(target) {
  const menu = el("details", null, "expression-tools");
  menu.append(el("summary", "Build expression"));
  const forms = {
    Arithmetic: [
      "Left operand",
      ["+", "-", "*", "/", "%", "**"],
      "Right operand",
    ],
    Compare: [
      "Left operand",
      ["===", "!==", ">", ">=", "<", "<=", "&&", "||", "??"],
      "Right operand",
    ],
    Choice: ["Condition", "If true", "If false"],
    Call: ["Callable", "Arguments"],
    Item: ["Collection", "Key or index"],
    Array: ["Items separated by commas"],
    Object: ["Key and value pairs"],
    Text: ["String value"],
  };
  const fields = el("div");
  const type = select(
    "Expression type",
    choices(Object.keys(forms)),
    "Arithmetic",
    draw,
  );
  let current;
  function draw(name) {
    current = forms[name].map((f, i) =>
      Array.isArray(f)
        ? select("Operation", choices(f), f[0], () => {})
        : input(
            f,
            i === 0 && ["Arithmetic", "Compare"].includes(name)
              ? target.value
              : "",
            () => {},
          ),
    );
    fields.replaceChildren(...current);
  }
  draw("Arithmetic");
  menu.append(
    type,
    fields,
    btn(
      "Use expression",
      () => {
        const [a, b, c] = current.map((f) => f.lastElementChild.value);
        target.value =
          {
            Choice: "(" + a + " ? " + b + " : " + c + ")",
            Call: a + "(" + b + ")",
            Item: a + "[" + b + "]",
            Array: "[" + a + "]",
            Object: "{" + a + "}",
            Text: JSON.stringify(a),
          }[type.lastElementChild.value] ?? "(" + a + " " + b + " " + c + ")";
        target.dispatchEvent(new Event("input", { bubbles: true }));
        menu.open = false;
      },
      "outline",
    ),
  );
  return menu;
}
const expressionFields = new Set([
  "Test",
  "Expression",
  "Initial value",
  "JSON body",
  "Fallback",
  "Collection",
  "New expression",
]);
function controls(key, field, ix) {
  if (Array.isArray(field))
    return select(key, choices(field), field[0], () => {});
  if (key === "Element ID") {
    const ids = [...ix.objects.values()]
      .filter((o) => !o.definition && o.tag !== "template")
      .map((o) => o.id);
    return select(key, choices(ids), ids[0], () => {});
  }
  return input(key, field, () => {});
}

export function blocksUI({
  panel,
  inspector,
  ix,
  files,
  state,
  commit,
  reveal,
  workflows,
  reload,
}) {
  const workspace = el("div", null, "logic-workspace");
  panel.replaceChildren(workspace);
  inspector.replaceChildren();
  const scripts = scriptsOf(ix);
  const inline = scripts.filter((s) => s.key);
  const names = [
    ...Object.keys(files).filter((p) => /\.m?js$/i.test(p)),
    ...inline.map((s) => s.key),
  ];
  if (!names.includes(state.file)) {
    state.file = "app.js";
    state.route = [];
  }
  const file = state.file;
  const embedded = inline.find((s) => s.key === file);
  const draft = embedded
    ? { [file]: files[ix.page].slice(embedded.start, embedded.end) }
    : files;
  const jump = (start, end = start) =>
    embedded
      ? reveal(ix.page, embedded.start + start, embedded.start + end)
      : reveal(file, start, end);
  const header = el("div", null, "logic-title");
  header.append(
    el("h2", "JavaScript blocks"),
    btn("Workflows", workflows, "outline", "logic"),
  );
  workspace.append(
    header,
    select("Script file", choices(names), file, (v) => reload(v)),
  );
  let view;
  try {
    view = javascriptView(draft[file], file, scriptMode(scripts, file));
  } catch (e) {
    workspace.append(
      el("p", e.message, "warn"),
      btn("Repair in Code", () => jump(0), "primary"),
    );
    return;
  }
  if (!embedded && !scripts.some((s) => s.source === file))
    workspace.append(
      el(
        "p",
        "This script is not directly linked from the page. It may be imported by another script.",
        "hint",
      ),
    );
  const { text, ast } = view;
  const resolved = resolve(ast, state.route);
  if (!isNode(resolved)) state.route = [];
  workspace.append(
    el(
      "p",
      ast.sourceType +
        " · Select a node to inspect it. Choose a statements block to append inside it, or a statement to insert before it.",
      "hint",
    ),
  );
  const tree = routeTree(view, state, choose);
  workspace.append(tree);
  function choose(path) {
    state.route = path;
    for (const b of tree.querySelectorAll(".block-title[aria-pressed=true]"))
      b.setAttribute("aria-pressed", "false");
    const current = JSON.stringify(path);
    for (const b of tree.querySelectorAll(".block-title"))
      if (b.dataset.route === current) {
        b.setAttribute("aria-pressed", "true");
        break;
      }
    const node = resolve(ast, path);
    const src = el("pre", snippet(text, node).slice(0, 1800), "block-source");
    const tools = el("div"),
      msg = el("div", null, "inline-error"),
      proposal = el("div");
    msg.setAttribute("role", "status");
    inspector.replaceChildren(
      section(
        node.type + " · line " + node.loc.start.line,
        src,
        btn("Reveal source", () => jump(node.start, node.end), "outline"),
      ),
      tools,
      msg,
      proposal,
    );
    inspector.scrollTop = 0;
    const clear = () => {
      msg.textContent = "";
      proposal.replaceChildren();
    };
    tools.oninput = tools.onchange = clear;
    function review(change) {
      clear();
      try {
        const result = changeBlock(draft, view, path, change);
        const candidate = embedded
          ? inlineEdit(files, ix, embedded, result.files[file])
          : result.files;
        if (result.files[file] === text) throw Error("No change to apply.");
        const diff = section("Review change");
        if (result.old)
          diff.append(el("pre", "− " + result.old, "block-source old"));
        if (result.replacement)
          diff.append(el("pre", "+ " + result.replacement, "block-source new"));
        diff.append(
          btn(
            "Apply block",
            () => {
              try {
                const old = state.route;
                if (change.kind === "remove") state.route = path.slice(0, -2);
                try {
                  commit(candidate);
                } catch (e) {
                  state.route = old;
                  throw e;
                }
              } catch (e) {
                msg.textContent = e.message;
              }
            },
            "primary",
          ),
        );
        proposal.append(diff);
        diff.scrollIntoView({ block: "nearest" });
      } catch (e) {
        msg.textContent = e.message;
        msg.scrollIntoView({ block: "nearest" });
      }
    }
    const asStatement =
      path.at(-2) === "body" && isContainer(resolve(ast, path.slice(0, -2)));
    if (isContainer(node) || asStatement) {
      const fields = el("div");
      let form;
      const menu = select(
        "Block kind",
        choices(Object.keys(templates)),
        "Variable",
        draw,
      );
      function draw(kind) {
        clear();
        fields.replaceChildren();
        form = {};
        for (const [key, field] of Object.entries(templates[kind])) {
          const label = controls(key, field, ix);
          fields.append(label);
          form[key] = label.lastElementChild;
          if (expressionFields.has(key))
            fields.append(expressionComposer(form[key]));
        }
        if (kind === "Request JSON")
          fields.append(
            el(
              "p",
              "Use an async function. Preview blocks network access. Test the exported app against a public endpoint without secrets.",
              "hint",
            ),
          );
        if (kind.includes("state"))
          fields.append(
            el(
              "p",
              "Browser storage is available on an exported site. Preview uses an isolated origin.",
              "hint",
            ),
          );
      }
      draw("Variable");
      tools.append(
        section(
          isContainer(node) ? "Append inside" : "Insert before",
          menu,
          fields,
          btn(
            "Review block",
            () =>
              review({
                kind: "insert",
                block: menu.lastElementChild.value,
                fields: Object.fromEntries(
                  Object.entries(form).map(([k, v]) => [k, v.value]),
                ),
              }),
            "outline",
          ),
        ),
      );
    }
    const ops = operators(node);
    for (const [name, kind, values, initial] of [
      ["Operator", "operator", ops, node.operator],
      [
        "Binding type",
        "binding",
        node.type === "VariableDeclaration" ? ["const", "let", "var"] : [],
        node.kind,
      ],
    ]) {
      if (!values.length) continue;
      const choice = select(name, choices(values), initial, () => {});
      tools.append(
        section(
          name,
          choice,
          btn(
            "Review " + kind,
            () => review({ kind, value: choice.lastElementChild.value }),
            "outline",
          ),
        ),
      );
    }
    if (listField(node)) {
      const field = input("Append item", "", () => {});
      tools.append(
        section(
          "Add to " + listField(node),
          field,
          btn(
            "Review item",
            () =>
              review({ kind: "append", value: field.lastElementChild.value }),
            "outline",
          ),
        ),
      );
    }
    if (
      ["Identifier", "Literal", "TemplateLiteral", "ThisExpression"].includes(
        node.type,
      ) ||
      (node.type.endsWith("Expression") && !node.type.includes("Function"))
    ) {
      const original = snippet(text, node);
      const field = sourceField("New expression", original, true);
      tools.append(
        section(
          "Replace this occurrence",
          field,
          expressionComposer(field.lastElementChild),
          btn(
            "Review expression",
            () =>
              review({
                kind: "replace",
                value: sourceValue(field.lastElementChild, original),
              }),
            "outline",
          ),
        ),
      );
    }
    if (asStatement)
      tools.append(
        section(
          "Statement",
          btn("Review removal", () => review({ kind: "remove" }), "outline"),
        ),
      );
    if (!tools.childElementCount)
      tools.append(
        section(
          "Source",
          el("p", "Edit a child node or use Code for this construct.", "hint"),
        ),
      );
  }
  choose(state.route);
}
