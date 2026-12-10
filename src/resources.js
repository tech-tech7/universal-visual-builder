import postcss from "postcss";
import { rewriteCssUrls, importReference } from "./css-urls.js";
import { rewriteModule } from "./module-source.js";
import { assetMime, resolveFile } from "./files.js";

export const isExternal = (ref) =>
  /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(ref.trim());
export const textURL = (mime, text) =>
  "data:" + mime + ";charset=utf-8," + encodeURIComponent(text);
function binaryURL(mime, bytes) {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return "data:" + mime + ";base64," + btoa(raw);
}
// This projection is ephemeral and confined to the sandbox. The file map
// remains authoritative. Budgets also bound repeated imports and asset use.
export function resources(files) {
  const imports = Object.create(null),
    visiting = new Set(),
    assets = new Map(),
    warnings = new Set();
  const stylesheets = new Set();
  let remaining = 48_000_000,
    importsLeft = 512;
  function account(size) {
    remaining -= size;
    if (remaining < 0)
      throw Error(
        "The resource preview exceeds its size limit. Run the exported project to view it in full.",
      );
  }
  function local(from, ref, accept) {
    const path = resolveFile(from, ref);
    if (path && Object.hasOwn(files, path) && accept(path)) return path;
    warnings.add(from + " · Unresolved project resource: " + ref);
    return null;
  }
  function asset(from, ref) {
    if (!ref || ref.startsWith("#") || isExternal(ref)) return ref;
    const path = local(from, ref, (p) => !!assetMime(p));
    if (!path) return "data:,";
    if (!assets.has(path)) {
      const value = files[path];
      assets.set(
        path,
        typeof value === "string"
          ? textURL(assetMime(path), value)
          : binaryURL(assetMime(path), value),
      );
    }
    const url = assets.get(path),
      hash = ref.indexOf("#");
    account(url.length);
    return url + (hash < 0 ? "" : ref.slice(hash));
  }
  function cssValue(from, value) {
    return rewriteCssUrls(value, (ref) => asset(from, ref));
  }
  function css(from, source, stack = []) {
    if (/\.css$/i.test(from)) stylesheets.add(from);
    account(source.length);
    let root;
    try {
      root = postcss.parse(source, { from: undefined });
    } catch (e) {
      warnings.add(from + " · " + e.reason);
      return "";
    }
    root.walkDecls((decl) => {
      decl.value = cssValue(from, decl.value);
    });
    const imports = root.nodes.filter(
      (n) => n.type === "atrule" && n.name.toLowerCase() === "import",
    );
    for (const rule of imports) {
      const reference = importReference(rule.params);
      if (!reference || isExternal(reference.ref)) continue;
      const { ref, condition: tail } = reference;
      const path = local(from, ref, (p) => p.toLowerCase().endsWith(".css"));
      if (!path || stack.includes(path) || path === from) {
        rule.remove();
        continue;
      }
      if (stack.length >= 32 || --importsLeft < 0)
        throw Error("The CSS import graph exceeds the preview limit.");
      if (/^(layer\b|supports\s*\()/i.test(tail)) {
        warnings.add(
          from +
            " · Layered and supports-qualified imports require standalone execution.",
        );
        rule.remove();
        continue;
      }
      const nested = postcss.parse(css(path, files[path], [...stack, from]), {
        from: undefined,
      });
      nested.walkAtRules("charset", (at) => at.remove());
      if (tail) {
        const media = postcss.atRule({ name: "media", params: tail });
        media.append(nested.nodes.slice());
        rule.replaceWith(media);
      } else rule.replaceWith(...nested.nodes.slice());
    }
    return root.toString();
  }
  function moduleSource(path, source) {
    try {
      return rewriteModule(source, (ref) => {
        const target = local(path, ref, (p) => /\.m?js$/i.test(p));
        if (!target) return ref;
        const suffix = ref.match(/[?#].*$/)?.[0] || "";
        moduleURL(target, suffix);
        return "forma-file:" + target + suffix;
      });
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      warnings.add(path + " · " + e.message);
      return source;
    }
  }
  function moduleURL(path, suffix = "") {
    const key = "forma-file:" + path + suffix;
    if (!Object.hasOwn(imports, key) && !visiting.has(key)) {
      if (visiting.size >= 64)
        throw Error("The module graph exceeds the preview depth limit.");
      visiting.add(key);
      const projected = moduleSource(path, files[path]);
      const url =
        textURL("text/javascript", projected) + "#" + encodeURIComponent(key);
      account(url.length);
      imports[key] = url;
      visiting.delete(key);
    }
    return imports[key];
  }
  return {
    imports,
    warnings,
    stylesheets,
    local,
    asset,
    cssValue,
    css,
    stylesheet: (path) => css(path, files[path]),
    moduleURL,
    moduleSource,
    account,
  };
}
