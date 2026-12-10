import { btn, el, section } from "./ui.js";

export function fileExplorer(files, active, open, closed, actions) {
  const tree = el("div", null, "file-tree");
  const folders = new Map([["", tree]]);
  for (const path of Object.keys(files).sort()) {
    const parts = path.split("/");
    let folder = "";
    for (const part of parts.slice(0, -1)) {
      const parent = folders.get(folder);
      folder = folder ? folder + "/" + part : part;
      if (folders.has(folder)) continue;
      const details = el("details"),
        here = folder;
      details.open = !closed.has(here);
      details.append(el("summary", part));
      details.ontoggle = () => {
        if (details.isConnected) {
          if (details.open) closed.delete(here);
          else closed.add(here);
        }
      };
      parent.append(details);
      folders.set(folder, details);
    }
    const b = btn(
      parts.at(-1),
      () => open(path),
      "list-item" + (active === path ? " active" : " "),
      "file",
    );
    b.title = path;
    b.setAttribute("aria-label", path);
    folders.get(folder).append(b);
  }
  return section(
    "Project files",
    btn("New file", actions.create, "outline"),
    btn("Import file", actions.upload, "outline"),
    tree,
    btn("File actions", actions.manage, "outline"),
  );
}
