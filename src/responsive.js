import { requireSinglePage } from "./documents.js";
import postcss from "postcss";
import { editable, CSS, HTML } from "./source.js";
export function breakpointStyle(files, id, width, prop, value, page = HTML) {
  const ix = editable(files, page);
  if (!ix.objects.has(id) || !/^[-_a-zA-Z][\w-]*$/.test(id))
    throw Error("Choose an object with a simple CSS ID.");
  requireSinglePage(ix, id, CSS);
  if (!Number.isSafeInteger(width) || width < 200 || width > 4000)
    throw Error("Use a breakpoint between 200 and 4000 pixels.");
  const params = "(max-width: " + width + "px)";
  const groups = ix.sheet.nodes.filter(
    (n) => n.type === "atrule" && n.name === "media" && n.params === params,
  );
  if (groups.length > 1)
    throw Error("Several matching media queries exist. Edit CSS to resolve.");
  let media = groups[0];
  if (!media) {
    media = postcss.atRule({ name: "media", params });
    ix.sheet.append(media);
  }
  const rules = (media.nodes || []).filter(
    (n) => n.type === "rule" && n.selector === "#" + id,
  );
  if (rules.length > 1)
    throw Error("Several matching rules exist. Edit CSS to resolve.");
  const rule = rules[0] || postcss.rule({ selector: "#" + id });
  if (!rules.length) media.append(rule);
  const decls = (rule.nodes || []).filter(
    (n) => n.type === "decl" && n.prop === prop,
  );
  if (decls.length > 1)
    throw Error("Several matching declarations exist. Edit CSS to resolve.");
  if (decls.length) decls[0].value = value;
  else rule.append({ prop, value });
  return { ...files, [CSS]: ix.sheet.toString() };
}
