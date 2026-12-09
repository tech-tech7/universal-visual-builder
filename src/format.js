export async function formatFile(path, text) {
  const { format } = await import("prettier/standalone");
  if (path.endsWith(".html"))
    return format(text, {
      parser: "html",
      plugins: [await import("prettier/plugins/html")],
    });
  if (path.endsWith(".css"))
    return format(text, {
      parser: "css",
      plugins: [await import("prettier/plugins/postcss")],
    });
  if (/\.(js|json|webmanifest)$/.test(path))
    return format(text, {
      parser: path.endsWith(".js") ? "babel" : "json",
      plugins: [
        await import("prettier/plugins/babel"),
        await import("prettier/plugins/estree"),
      ],
    });
  throw Error("This file type has no formatter.");
}
