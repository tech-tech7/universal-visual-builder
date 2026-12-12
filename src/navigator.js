import { el, btn, $, modal, select, choices, row } from "./ui.js";
import { auditPage } from "./audit.js";
import { assetMime, relativePath } from "./files.js";
import { addObject, attribute } from "./objects.js";
import { resources } from "./resources.js";

export function showAudit(ix, reveal) {
  const list = el("div", null, "audit-list");
  if (ix.issues.length) list.append(el("p", ix.issues[0], "warn"));
  else {
    const issues = auditPage(ix);
    for (const { message, line, start, end } of issues) {
      list.append(
        btn(
          "Line " + line + " · " + message,
          () => {
            $("modal").close();
            reveal(ix.page, start, end);
          },
          "list-item",
          "file",
        ),
      );
    }
    if (!issues.length)
      list.append(el("strong", "No findings from these checks."));
  }
  modal(
    "Accessibility · " + ix.page,
    el(
      "p",
      "Checks authored labels, names, headings, alternative text, language and page title. Review contrast, keyboard behavior and dynamic content separately.",
      "hint",
    ),
    list,
  );
}
export function find(label, update) {
  const field = el("input", null, "filter");
  field.type = "search";
  field.placeholder = label;
  field.setAttribute("aria-label", label);
  field.oninput = () => update(field.value.trim().toLowerCase());
  return field;
}

export function assetLibrary(files, page, upload, insert) {
  const all = Object.keys(files)
    .filter((p) => /^(image|audio|video)\//.test(assetMime(p)))
    .sort();
  const list = el("div", null, "asset-list");
  const res = resources(files);
  const search = find("Search project media", draw);
  const error = el("p", null, "inline-error");
  const filter = select(
    "Media type",
    [["", "All"], ...choices(["image", "audio", "video"])],
    "",
    draw,
  );
  const urls = new Map();
  function draw() {
    const q = search.value.trim().toLowerCase();
    list.replaceChildren();
    for (const path of all) {
      const kind = assetMime(path).split("/")[0];
      if (
        !path.toLowerCase().includes(q) ||
        (filter.lastChild.value && kind !== filter.lastChild.value)
      )
        continue;
      const type = { image: "Image", video: "Video", audio: "Audio" }[kind];
      const b = btn(
        path,
        () => {
          try {
            const next = addObject(files, type, {}, null, page);
            insert(
              attribute(
                next.files,
                next.id,
                "src",
                relativePath(page, path),
                page,
              ),
              next.id,
            );
            $("modal").close();
          } catch (e) {
            error.textContent = e.message;
          }
        },
        "asset-card",
        kind === "image" ? null : kind,
      );
      b.title = "Insert " + path;
      if (kind === "image") {
        const img = el("img");
        img.alt = "";
        img.loading = "lazy";
        if (!urls.has(path))
          urls.set(path, res.asset(page, relativePath(page, path)));
        img.src = urls.get(path);
        b.prepend(img);
      }
      list.append(b);
    }
    if (!list.childElementCount)
      list.append(
        el(
          "p",
          all.length
            ? "No matching media."
            : "Import an image, video or audio file to use it on the canvas.",
          "hint",
        ),
      );
  }
  draw();
  modal(
    "Media library",
    el("p", "Select project media to insert it on this page.", "hint"),
    row(search, filter, btn("Import media", upload, "outline")),
    error,
    list,
  );
}
