import { importSite } from "./import-site.js";
import { relativePath, validateFiles } from "./files.js";
import { packFiles, unpackFiles } from "./zip.js";
import { HTML, CSS, JS, escapeText, editable, analyze } from "./source.js";
import { editSource } from "./drafts.js";
import { programSource } from "./program.js";

export function blankPage(name, path = HTML) {
  return (
    '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>' +
    escapeText(name) +
    '</title>\n  <link rel="stylesheet" href="' +
    relativePath(path, CSS) +
    '">\n</head>\n<body>\n  <script defer src="' +
    relativePath(path, "runtime.js") +
    '"></script>\n  <script defer src="' +
    relativePath(path, JS) +
    '"></script>\n</body>\n</html>\n'
  );
}
export function createProject(name, type, runtime) {
  const files = {
    [HTML]: blankPage(name),
    [CSS]:
      "* { box-sizing: border-box; }\n[hidden] { display: none !important; }\nbody { margin: 0; min-height: 100vh; position: relative; font-family: system-ui, sans-serif; color: #272640; }\n",
    [JS]: programSource(),
    "runtime.js": runtime,
  };
  if (type === "PWA") {
    files[HTML] = files[HTML].replace(
      "</head>",
      '  <link rel="manifest" href="manifest.webmanifest">\n</head>',
    );
    files["icon.svg"] =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="32" fill="#5846ce"/><path d="M36 40h28l32 88 32-88h28l-48 116H84z" fill="white"/></svg>';
    files["manifest.webmanifest"] = JSON.stringify(
      {
        name,
        short_name: name.slice(0, 12),
        start_url: "./",
        display: "standalone",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      null,
      2,
    );
    files["sw.js"] =
      "const cacheName = 'visual-app-' + self.registration.scope;\nself.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(c => c.addAll(['./','./index.html','./styles.css','./runtime.js','./app.js','./manifest.webmanifest','./icon.svg']))));\nself.addEventListener('fetch', event => { if(event.request.method === 'GET') event.respondWith(fetch(event.request).catch(() => caches.match(event.request))); });";
    files[JS] +=
      "\nif ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(console.warn);\n";
  }
  if (type === "Mobile application") {
    files["capacitor.config.json"] = JSON.stringify(
      { appId: "com.example.visualapp", appName: name, webDir: "www" },
      null,
      2,
    );
    files["package.json"] = JSON.stringify(
      {
        name: "visual-mobile-app",
        private: true,
        scripts: { prepare: "node prepare-mobile.mjs" },
        dependencies: {
          "@capacitor/core": "^7.0.0",
          "@capacitor/android": "^7.0.0",
          "@capacitor/ios": "^7.0.0",
        },
        devDependencies: { "@capacitor/cli": "^7.0.0" },
      },
      null,
      2,
    );
    files["prepare-mobile.mjs"] =
      "import {mkdir,readdir,copyFile} from 'node:fs/promises';\nawait mkdir('www',{recursive:true});\nfor (const name of await readdir('.')) if (/\\.(html|css|js|svg|webmanifest)$/.test(name)) await copyFile(name,'www/'+name);\n";
    files["MOBILE.md"] =
      "Install Node 22+, Android Studio for Android or Xcode for iOS. Set a unique appId in capacitor.config.json. Run npm install, then npx cap add android or npx cap add ios. After web edits run npm run prepare, npx cap sync and npx cap open android or ios.";
  }
  return { version: 1, name, type, files };
}
export class History {
  constructor(project) {
    this.current = project;
    this.revision = 0;
    this.past = [];
    this.future = [];
  }
  commit(next) {
    if (next === this.current) return;
    this.revision++;
    this.past.push(this.current);
    if (this.past.length > 100) this.past.shift();
    this.current = next;
    this.future = [];
  }
  checkRevision(base) {
    if (base !== this.revision)
      throw Error(
        "The project changed since this edit started. Retry on the current version.",
      );
  }
  editSource(base, path, text) {
    this.checkRevision(base);
    this.commit(editSource(this.current, path, text));
  }
  // A single read-only view shared by validation and the inspector. Mutating
  // commands always call editable() to obtain their own PostCSS tree.
  #view;
  inspect(page = HTML) {
    const files = this.current.files,
      cached = this.#view;
    if (
      cached?.page === page &&
      cached.files === files &&
      cached.entries.length === Object.keys(files).length &&
      cached.entries.every(([path, value]) => files[path] === value)
    )
      return cached.index;
    const index = analyze(files, page);
    this.#remember(files, page, index);
    return index;
  }
  #remember(files, page, index) {
    Object.freeze(index.issues);
    this.#view = { files, page, index, entries: Object.entries(files) };
  }
  editFiles(base, files, page) {
    this.checkRevision(base);
    if (files === this.current.files) return;
    const issues = this.inspect(page).issues;
    if (issues.length) throw Error(issues.join("\n"));
    const next = validate({ ...this.current, files });
    const index = editable(next.files, page);
    for (const path of Object.keys(files)) {
      if (
        path === page ||
        !path.toLowerCase().endsWith(".html") ||
        files[path] === this.current.files[path]
      )
        continue;
      editable(this.current.files, path);
      editable(files, path);
    }
    this.commit(next);
    this.#remember(files, page, index);
  }
  undo() {
    if (this.past.length) {
      this.revision++;
      this.future.push(this.current);
      this.current = this.past.pop();
    }
  }
  redo() {
    if (this.future.length) {
      this.revision++;
      this.past.push(this.current);
      this.current = this.future.pop();
    }
  }
}
export function validate(p) {
  if (
    p?.version !== 1 ||
    typeof p.name !== "string" ||
    !p.files ||
    ![HTML, CSS, JS].every((k) => typeof p.files[k] === "string")
  )
    throw Error("A project needs index.html, styles.css and app.js.");
  validateFiles(p.files);
  if (
    p.recovery !== undefined &&
    (!p.recovery ||
      typeof p.recovery !== "object" ||
      Array.isArray(p.recovery) ||
      Object.entries(p.recovery).some(
        ([path, text]) =>
          !Object.hasOwn(p.files, path) ||
          !/\.(html|css|m?js)$/i.test(path) ||
          typeof text !== "string",
      ))
  )
    throw Error("Invalid source recovery checkpoint.");
  return p;
}
export async function archive(project) {
  validate(project);
  return packFiles(project);
}
export async function openArchive(bytes) {
  return validate(importSite(await unpackFiles(bytes)));
}
