import { parser } from "@lezer/css";
import valueParser from "postcss-value-parser";
import { applyRanges } from "./module-source.js";

export function numericParts(value) {
  const parts = [];
  function visit(nodes, context) {
    for (const node of nodes) {
      if (
        node.type === "function" &&
        !node.unclosed &&
        node.value.toLowerCase() !== "url"
      ) {
        visit(node.nodes, [...context, node.value]);
        continue;
      }
      if (node.type !== "word") continue;
      const token = valueParser.unit(node.value);
      if (
        !token ||
        !Number.isFinite(Number(token.number)) ||
        !/^(%|[a-zA-Z]*)$/.test(token.unit)
      )
        continue;
      parts.push({
        ...token,
        start: node.sourceIndex,
        end: node.sourceEndIndex,
        context: context.join(" › "),
      });
    }
  }
  visit(valueParser(value).nodes, []);
  return parts;
}
export function compoundValue(value, parts) {
  return applyRanges(
    value,
    parts.map(({ start, end, number, unit }) => {
      if (
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(number) ||
        !Number.isFinite(Number(number)) ||
        !/^(%|[a-zA-Z]*)$/.test(unit)
      )
        throw Error("Enter a number and unit.");
      return { start, end, text: number + unit };
    }),
  );
}
export function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
function children(node) {
  const list = [];
  for (let c = node.firstChild; c; c = c.nextSibling) list.push(c);
  return list;
}
const sum = (a, b) => a.map((v, i) => v + b[i]);
function weight(node, selector) {
  if (node.type.isError || node.name === "NestingSelector")
    throw Error("Unsupported selector");
  if (node.name === "TagName") return [0, 0, 1];
  if (node.name === "IdName") return [1, 0, 0];
  if (node.name === "ClassName") return [0, 1, 0];
  let total = [0, 0, 0];
  if (node.name === "AttributeSelector") total[1]++;
  if (node.name === "PseudoClassSelector") {
    const name = node.getChild("PseudoClassName");
    if (!name) throw Error("Unknown pseudo-class");
    const pseudo = selector.slice(name.from, name.to).toLowerCase();
    const args = node.getChild("ArgList");
    if (["is", "has", "not", "where"].includes(pseudo)) {
      if (!args) throw Error("Missing arguments");
      if (pseudo !== "where")
        total =
          children(args)
            .map((c) => weight(c, selector))
            .sort(compare)
            .at(-1) || total;
    } else if (
      node.getChild("::") ||
      ["before", "after", "first-line", "first-letter"].includes(pseudo)
    )
      total[2]++;
    else {
      if (
        args &&
        ["host", "host-context", "nth-child", "nth-last-child"].includes(pseudo)
      )
        throw Error("Conditional specificity");
      total[1]++;
    }
  }
  for (const c of children(node))
    if (c.name !== "ArgList") total = sum(total, weight(c, selector));
  return total;
}
export function selectorWeight(selector, matches = () => true) {
  try {
    const root = parser.parse(selector + " {}").topNode;
    const set = root.getChild("RuleSet");
    if (!set || root.toString().includes("⚠") || selector.includes("&"))
      return null;
    const weights = [];
    for (const node of children(set)) {
      if (node.name === "Block") break;
      if (node.name === "," || node.name === "Comment") continue;
      if (matches(selector.slice(node.from, node.to)))
        weights.push(weight(node, selector));
    }
    return weights.sort(compare).at(-1) || null;
  } catch {
    return null;
  }
}
export function rankCandidates(entries) {
  const active = entries.filter((e) => !e.inactive);
  if (active.some((e) => !e.weight || e.uncertain)) return null;
  return active.reduce((best, e) => {
    if (!best) return e;
    const score = (c) => [Number(c.important), Number(c.inline), ...c.weight];
    return compare(score(e), score(best)) >= 0 ? e : best;
  }, undefined);
}
export const inheritedProperty = (prop) =>
  prop.startsWith("--") ||
  /^(color|font(-.*)?|line-height|text-(align|indent|transform|shadow)|letter-spacing|word-spacing|white-space|visibility|cursor|direction|list-style(-.*)?|fill|stroke|writing-mode|word-break|overflow-wrap)$/.test(
    prop,
  );
