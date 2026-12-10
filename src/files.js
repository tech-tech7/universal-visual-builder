const binaryTypes = new Map(
  Object.entries({
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    avif: "image/avif",
    ico: "image/x-icon",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
    otf: "font/otf",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    mp4: "video/mp4",
    webm: "video/webm",
  }),
);
export const maxArchiveBytes = 8_000_000,
  maxExpandedBytes = 16_000_000,
  maxEntries = 1024;
const textTypes = new Set(
  "html css js mjs json svg md txt webmanifest xml csv".split(" "),
);
const extension = (path) => /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();
export const binaryMime = (path) => binaryTypes.get(extension(path));
export const assetMime = (path) =>
  binaryMime(path) || (extension(path) === "svg" ? "image/svg+xml" : null);
export const supportedFile = (path) =>
  textTypes.has(extension(path)) || !!binaryMime(path);

export function checkPath(path) {
  const parts = path.split("/");
  if (
    !path ||
    parts.length > 32 ||
    path.length > 1024 ||
    parts.some(
      (part) =>
        !/^[\p{L}\p{N}\p{M}_ .@()-]+$/u.test(part) ||
        part === "." ||
        part === ".." ||
        part === "__proto__" ||
        part !== part.trim(),
    )
  )
    throw Error(
      "Use a relative project path with valid folder and file names.",
    );
  if (parts[0] === "project.json")
    throw Error("project.json is reserved for ZIP metadata.");
}
export function validateFiles(files) {
  for (const [path, value] of Object.entries(files)) {
    checkPath(path);
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) {
      if (Object.hasOwn(files, parts.slice(0, i).join("/")))
        throw Error("A file also names a folder: " + path);
    }
    if (
      typeof value !== "string" &&
      !(value instanceof Uint8Array && binaryMime(path))
    )
      throw Error("Unsupported contents for " + path);
  }
}
export function createFile(project, path, value) {
  checkPath(path);
  if (!supportedFile(path)) throw Error("Unsupported file extension: " + path);
  if (Object.hasOwn(project.files, path))
    throw Error("A file already exists at " + path);
  if (Object.keys(project.files).length >= maxEntries - 1)
    throw Error("Too many project files.");
  if (binaryMime(path) && !(value instanceof Uint8Array))
    throw Error("Choose a binary asset to add.");
  const files = { ...project.files, [path]: value };
  validateFiles(files);
  return { ...project, files };
}

// Absolute URLs and paths belong to the hosting environment. Only document-
// relative paths can be resolved identically under an arbitrary export prefix.
export function resolveFile(from, reference) {
  const raw = reference.trim().split(/[?#]/, 1)[0];
  if (
    !raw ||
    raw.startsWith("/") ||
    /^[a-z][a-z\d+.-]*:/i.test(raw) ||
    /[\\\u0000-\u001f]/.test(raw)
  )
    return null;
  const parts = from.split("/").slice(0, -1);
  let directory = false;
  for (const segment of raw.split("/")) {
    let name;
    try {
      name = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (/[\/\\]/.test(name)) return null;
    directory = name === "" || name === "." || name === "..";
    if (name === "." || !name) continue;
    if (name === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(name);
  }
  if (directory) parts.push("index.html");
  const path = parts.join("/");
  try {
    checkPath(path);
    return path;
  } catch {
    return null;
  }
}
export function relativePath(from, to) {
  const source = from.split("/").slice(0, -1),
    target = to.split("/");
  while (source.length && target.length > 1 && source[0] === target[0]) {
    source.shift();
    target.shift();
  }
  return "../".repeat(source.length) + target.map(encodeURIComponent).join("/");
}
