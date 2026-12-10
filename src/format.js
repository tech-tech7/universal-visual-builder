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
  if (/\.(m?js|json|webmanifest)$/i.test(path))
    return format(text, {
      parser: /\.m?js$/i.test(path) ? "babel" : "json",
      plugins: [
        await import("prettier/plugins/babel"),
        await import("prettier/plugins/estree"),
      ],
    });
  throw Error("This file type has no formatter.");
}
