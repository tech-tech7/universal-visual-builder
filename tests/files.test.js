import test from "node:test";
import assert from "node:assert/strict";
import {
  createProject,
  archive,
  openArchive,
  History,
  validate,
} from "../src/project.js";
import { resolveFile, relativePath, createFile } from "../src/files.js";
import { openLibrary } from "../src/library.js";
import { IDBFactory } from "fake-indexeddb";

test("references resolve relative to the referring file and stay inside the project", () => {
  assert.equal(
    resolveFile("pages/about.html", "../images/my%20icon.svg?v=1#part"),
    "images/my icon.svg",
  );
  assert.equal(
    relativePath("pages/about.html", "assets/css/site.css"),
    "../assets/css/site.css",
  );
  assert.equal(resolveFile("pages/about.html", "/images/icon.png"), null);
  for (const ref of [
    "../../outside.js",
    "https://example.org/logo",
    "#local",
    "//example.org/a",
    "%2e%2e/%2e%2e/file",
    "..%2foutside",
    "bad\\path",
  ])
    assert.equal(resolveFile("pages/a.html", ref), null);
});
test("nested source and binary assets survive history, storage and ZIP round trips", async () => {
  let p = createProject("Files", "Website", "");
  const png = new Uint8Array([137, 80, 78, 71, 0, 255]);
  p = createFile(p, "images/icon.png", png);
  p = createFile(p, "pages/overview.html", p.files["index.html"]);
  p = createFile(p, "js/data.mjs", "\uFEFFexport const label='About';\n");
  const h = new History(p);
  assert.throws(() => h.editSource(0, "images/icon.png", "broken"), /text/i);
  const zip = await archive(p),
    restored = await openArchive(zip);
  assert.deepEqual({ ...restored.files }, p.files);
  const lib = await openLibrary(new IDBFactory());
  const { id } = await lib.create(restored);
  assert.deepEqual((await lib.load(id)).project.files, p.files);
});
test("file operations reject traversal, reserved paths, duplicate names and file/folder conflicts", () => {
  const p = createProject("Files", "Website", "");
  for (const path of [
    "/abs/x.js",
    "a/../x.js",
    "a//x.js",
    "C:/x.js",
    "project.json",
    "__proto__/x.js",
    "index.html/x.js",
    "index.html",
  ])
    assert.throws(() => createFile(p, path, "x"));
  const next = createFile(p, "docs/text.md", "text");
  assert.throws(() => createFile(next, "docs", "x"));
  assert.throws(() =>
    validate({
      ...p,
      files: { ...p.files, "assets/o.js": new Uint8Array([1]) },
    }),
  );
});

test("older archives open unchanged and import limits and invalid UTF-8 fail explicitly", async () => {
  const { ZipWriter, Uint8ArrayWriter, Uint8ArrayReader } =
    await import("@zip.js/zip.js");
  const { readFile } = await import("node:fs/promises");
  const p = await openArchive(
    await readFile(new URL("../examples/two-pages.zip", import.meta.url)),
  );
  assert.equal(typeof p.files["page-2.html"], "string");
  assert.deepEqual((await openArchive(await archive(p))).files, p.files);
  await assert.rejects(openArchive(new Uint8Array(8_000_001)), /8 MB/);
  async function fixture(files) {
    const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
    for (const [path, bytes] of files)
      await zip.add(path, new Uint8ArrayReader(bytes));
    return zip.close();
  }
  await assert.rejects(
    openArchive(await fixture([["large.dat.txt", new Uint8Array(16_000_001)]])),
    /16 MB/,
  );
  await assert.rejects(
    openArchive(await fixture([["notes.txt", new Uint8Array([255, 255])]])),
    /utf-?8/i,
  );
  await assert.rejects(
    openArchive(
      await fixture([
        ["files.txt", new Uint8Array()],
        ["files.txt/child.txt", new Uint8Array()],
      ]),
    ),
    /file also names/i,
  );
  await assert.rejects(
    openArchive(await fixture([["program.exe", new Uint8Array()]])),
    /unsupported/i,
  );
});

test("secondary stylesheet and module drafts preserve their checkpoints in ZIP and repair independently", async () => {
  const h = new History(createProject("Drafts", "Website", ""));
  h.commit(createFile(h.current, "modules/init.mjs", "export const x=1;"));
  h.commit(createFile(h.current, "css/theme.css", "p{color:teal}"));
  h.editSource(h.revision, "modules/init.mjs", "export {");
  h.editSource(h.revision, "css/theme.css", "p{");
  const restored = await openArchive(await archive(h.current));
  assert.equal(restored.files["modules/init.mjs"], "export {");
  assert.equal(restored.recovery["modules/init.mjs"], "export const x=1;");
  assert.equal(restored.recovery["css/theme.css"], "p{color:teal}");
  h.editSource(h.revision, "css/theme.css", "p{color:red}");
  assert.deepEqual(h.current.recovery, {
    "modules/init.mjs": "export const x=1;",
  });
});
