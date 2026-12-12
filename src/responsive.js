import { requireSinglePage } from "./documents.js";
import postcss from "postcss";
import {
  editable,
  CSS,
  HTML,
  styleRule,
  declarations,
  writeSheet,
} from "./source.js";
export function breakpointStyle(files, id, width, prop, value, page = HTML) {
  const ix = editable(files, page);
  if (!ix.objects.has(id) || !/^[-_a-zA-Z][\w-]*$/.test(id))
    throw Error("Choose an object with a simple CSS ID.");
  requireSinglePage(ix, id, CSS);
  const media = breakpointGroup(ix.sheet, width);
  const rule = styleRule(media, "#" + id);
  declarations(rule, { [prop]: value });
  if (!rule.nodes.length) rule.remove();
  if (!media.nodes.length) media.remove();
  return writeSheet(files, ix.sheet);
}
export function breakpointGroup(sheet, width) {
  if (!Number.isSafeInteger(width) || width < 200 || width > 4000)
    throw Error("Use a breakpoint between 200 and 4000 pixels.");
  const params = "(max-width: " + width + "px)";
  const groups = sheet.nodes.filter(
    (n) => n.type === "atrule" && n.name === "media" && n.params === params,
  );
  if (groups.length > 1)
    throw Error("Several matching media queries exist. Edit CSS to resolve.");
  let media = groups[0];
  if (!media) {
    media = postcss.atRule({ name: "media", params });
    sheet.append(media);
  }
  return media;
}
