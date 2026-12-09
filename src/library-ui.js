import { btn, el, input, modal, row } from "./ui.js";

export function libraryDialogs({
  library,
  current,
  run,
  activate,
  blank,
  restore,
  notify,
}) {
  async function projects() {
    const items = await library.list();
    const list = el("div", null, "stack");
    const names = new Set(),
      repeated = new Set();
    for (const item of items) {
      if (names.has(item.name)) repeated.add(item.name);
      names.add(item.name);
    }
    for (const item of items.filter((i) => !i.trashed)) {
      const active = item.id === current().head.id;
      const open = btn(
        item.name,
        run(async () => {
          await current().flush();
          activate(await library.load(item.id));
        }),
        "outline",
      );
      open.disabled = active;
      if (active) open.setAttribute("aria-current", "true");
      const remove = btn(
        "Move to Trash",
        run(async () => {
          if (active) {
            await current().flush();
            activate(await library.trashActive(current().head, blank));
          } else await library.setTrashed(item.id, item.token, true);
          await projects();
        }),
      );
      remove.setAttribute("aria-label", "Move " + item.name + " to Trash");
      list.append(row(open, remove));
      if (repeated.has(item.name))
        list.append(
          el(
            "small",
            new Date(item.time).toLocaleString() + " · " + item.id.slice(0, 8),
          ),
        );
    }
    for (const item of items.filter((i) => i.trashed)) {
      const recover = btn(
        "Restore project",
        run(async () => {
          await library.setTrashed(item.id, item.token, false);
          await projects();
        }),
      );
      const purge = btn("Delete permanently", () =>
        modal(
          "Permanently delete " + item.name + "?",
          el(
            "p",
            "All saved versions and snapshots of this project will be removed from this browser.",
            "hint",
          ),
          btn("Keep project", run(projects), "outline"),
          btn(
            "Delete project and versions",
            run(async () => {
              await library.purge(item.id, item.token);
              await projects();
            }),
            "primary",
          ),
        ),
      );
      list.append(el("strong", item.name + " · Trash"), row(recover, purge));
    }
    modal("Project library", list);
  }
  async function versions() {
    await current().flush();
    const head = current().head;
    const list = el("div", null, "stack");
    for (const version of await library.versions(head.id)) {
      const title =
        (version.label ? version.label + " · " : "") +
        "Revision " +
        version.rev;
      const action = btn(
        title,
        run(async () => {
          const p = await library.readVersion(head.id, version.rev);
          restore(p);
          await current().flush();
          await versions();
        }),
        "outline",
      );
      action.disabled = version.rev === head.rev;
      action.title = "Restore " + title;
      list.append(action, el("small", new Date(version.time).toLocaleString()));
      if (version.label)
        list.append(
          btn("Remove snapshot name", () =>
            modal(
              "Remove snapshot " + version.label + "?",
              el(
                "p",
                "A revision older than the last 20 saves will be removed with its snapshot name.",
                "hint",
              ),
              btn("Keep snapshot", run(versions), "outline"),
              btn(
                "Remove name",
                run(async () => {
                  await library.unpin(current().head, version.rev);
                  await versions();
                }),
                "primary",
              ),
            ),
          ),
        );
    }
    let label = "";
    modal(
      "Version history",
      input("Snapshot name", "", (v) => (label = v)),
      btn(
        "Save named snapshot",
        run(async () => {
          await current().flush();
          await library.nameVersion(current().head, label);
          await versions();
          notify("Snapshot saved.");
        }),
        "primary",
      ),
      el(
        "p",
        "Select an earlier revision to restore it as a new edit. Recent saves and named snapshots are kept here.",
        "hint",
      ),
      list,
    );
  }
  return { projects: run(projects), versions: run(versions) };
}
