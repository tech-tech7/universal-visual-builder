import {
  binaryMime,
  checkPath,
  maxEntries,
  maxArchiveBytes,
  maxExpandedBytes,
  supportedFile,
} from "./files.js";
const options = { useWebWorkers: false };
const encoder = new TextEncoder(),
  decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export async function packFiles(project) {
  const { ZipWriter, Uint8ArrayWriter, Uint8ArrayReader } =
    await import("@zip.js/zip.js");
  const zip = new ZipWriter(new Uint8ArrayWriter(), options);
  const metadata = JSON.stringify(
    {
      version: 1,
      name: project.name,
      type: project.type,
      recovery: project.recovery,
    },
    null,
    2,
  );
  for (const [path, value] of [
    ...Object.entries(project.files),
    ["project.json", metadata],
  ]) {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    await zip.add(path, new Uint8ArrayReader(bytes));
  }
  return zip.close();
}
export async function unpackFiles(input) {
  if (
    !(input instanceof ArrayBuffer || input instanceof Uint8Array) ||
    input.byteLength > maxArchiveBytes
  )
    throw Error("Import a ZIP up to 8 MB.");
  const { ZipReader, Uint8ArrayReader } = await import("@zip.js/zip.js");
  const zip = new ZipReader(
    new Uint8ArrayReader(
      input instanceof Uint8Array ? input : new Uint8Array(input),
    ),
    {
      ...options,
      checkAmbiguity: true,
      checkLocalDirectory: true,
      checkSignature: true,
      checkOverlappingEntry: true,
    },
  );
  const files = Object.create(null),
    names = new Set(),
    directories = new Set(),
    entries = [];
  let meta = { version: 1, name: "Imported project", type: "Website" },
    total = 0;
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (names.size >= maxEntries) throw Error("ZIP has too many entries.");
      const path = entry.directory
        ? entry.filename.replace(/\/$/, "")
        : entry.filename;
      if (path !== "project.json" || entry.directory) checkPath(path);
      if (names.has(path)) throw Error("Duplicate ZIP path: " + path);
      names.add(path);
      if (entry.symlink || entry.encrypted)
        throw Error("Import regular unencrypted project files.");
      if (entry.directory) {
        directories.add(path);
        continue;
      }
      if (!supportedFile(path)) throw Error("Unsupported file: " + path);
      total += entry.uncompressedSize;
      if (!Number.isSafeInteger(total) || total > maxExpandedBytes)
        throw Error("Expanded files exceed 16 MB.");
      entries.push(entry);
    }
    for (const path of names) {
      const parts = path.split("/");
      while (parts.length > 1) {
        parts.pop();
        const parent = parts.join("/");
        if (names.has(parent) && !directories.has(parent))
          throw Error("A file also names a folder: " + parent);
      }
    }
    for (const entry of entries) {
      const path = entry.filename;
      const bytes = new Uint8Array(entry.uncompressedSize);
      let at = 0;
      await entry.getData(
        new WritableStream({
          write(chunk) {
            if (at + chunk.length > bytes.length)
              throw Error("ZIP content exceeds its declared size.");
            bytes.set(chunk, at);
            at += chunk.length;
          },
        }),
      );
      if (at !== bytes.length) throw Error("Incomplete ZIP entry: " + path);
      if (path === "project.json")
        meta = JSON.parse(decoder.decode(bytes).replace(/^\uFEFF/, ""));
      else files[path] = binaryMime(path) ? bytes : decoder.decode(bytes);
    }
    return { ...meta, files };
  } finally {
    await zip.close();
  }
}
