import { validate } from "./project.js";

const stores = ["projects", "versions", "content", "settings"];
const retainedVersions = 20;
const request = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export class SaveConflict extends Error {
  constructor() {
    super(
      "This project changed in another tab. Keep a separate copy or open the saved version.",
    );
  }
}

export async function openLibrary(factory = indexedDB) {
  const opening = factory.open("forma-studio-library", 1);
  opening.onupgradeneeded = () => {
    const db = opening.result;
    db.createObjectStore("projects", { keyPath: "id" });
    db.createObjectStore("versions", { keyPath: ["id", "rev"] }).createIndex(
      "project",
      "id",
    );
    db.createObjectStore("content");
    db.createObjectStore("settings");
  };
  const db = await request(opening);
  db.onversionchange = () => db.close();
  return new ProjectLibrary(db);
}

async function transaction(db, names, mode, run) {
  const tx = db.transaction(names, mode);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () =>
      reject(tx.error || Error("Project storage transaction was interrupted."));
  });
  // A request and the enclosing transaction may both reject.
  done.catch(() => {});
  try {
    const result = await run(
      Object.fromEntries(names.map((name) => [name, tx.objectStore(name)])),
    );
    await done;
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* Already aborted or committed. */
    }
    await done.catch(() => {});
    throw error;
  }
}

function check(head, token) {
  if (!head || head.token !== token) throw new SaveConflict();
}
function session(head, project) {
  return { id: head.id, rev: head.rev, token: head.token, project };
}
async function readProject(s, id, rev) {
  const record = await request(s.versions.get([id, rev]));
  if (!record) throw Error("This saved version is no longer available.");
  const files = Object.create(null),
    recovery = Object.create(null);
  await Promise.all(
    Object.entries(record.paths).map(async ([path, fileRev]) => {
      const value = await request(s.content.get([id, fileRev, path]));
      if (!value) throw Error("Missing saved file: " + path);
      files[path] = value.text;
      if (value.recovery !== undefined) recovery[path] = value.recovery;
    }),
  );
  const project = { ...record.metadata, files: { ...files } };
  if (Object.keys(recovery).length) project.recovery = { ...recovery };
  return validate(project);
}

async function trimHistory(s, id) {
  const versions = await request(s.versions.index("project").getAll(id));
  const expired = versions.slice(0, -retainedVersions).filter((v) => !v.label);
  if (!expired.length) return;
  const drop = new Set(expired.map((v) => v.rev));
  const needed = new Map();
  for (const version of versions) {
    if (drop.has(version.rev)) continue;
    for (const [path, rev] of Object.entries(version.paths)) {
      if (!needed.has(path)) needed.set(path, new Set());
      needed.get(path).add(rev);
    }
  }
  for (const version of expired) {
    s.versions.delete([id, version.rev]);
    for (const [path, rev] of Object.entries(version.paths)) {
      if (!needed.get(path)?.has(rev)) s.content.delete([id, rev, path]);
    }
  }
}

async function writeVersion(s, head, project, previous) {
  const { files, recovery, ...metadata } = validate(project);
  const rev = head.rev + 1;
  const prior = previous
    ? await request(s.versions.get([head.id, head.rev]))
    : null;
  const paths = Object.create(null);
  for (const [path, text] of Object.entries(files)) {
    const checkpoint =
      recovery && Object.hasOwn(recovery, path) ? recovery[path] : undefined;
    const priorCheckpoint =
      previous?.recovery && Object.hasOwn(previous.recovery, path)
        ? previous.recovery[path]
        : undefined;
    if (
      prior &&
      Object.hasOwn(prior.paths, path) &&
      previous.files[path] === text &&
      priorCheckpoint === checkpoint
    ) {
      paths[path] = prior.paths[path];
    } else {
      paths[path] = rev;
      s.content.add({ text, recovery: checkpoint }, [head.id, rev, path]);
    }
  }
  const time = Date.now();
  const updated = {
    ...head,
    rev,
    token: head.token + 1,
    time,
    name: project.name,
    type: project.type,
  };
  s.versions.add({ id: head.id, rev, time, metadata, paths });
  s.projects.put(updated);
  if (rev > retainedVersions) await trimHistory(s, head.id);
  return session(updated, project);
}

async function create(s, project) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const result = await writeVersion(
    s,
    { id, rev: 0, token: 0, trashed: false },
    project,
  );
  s.settings.put(id, "active");
  return result;
}

class ProjectLibrary {
  constructor(db) {
    this.db = db;
  }

  resume(preferred, seed) {
    return transaction(this.db, stores, "readwrite", async (s) => {
      const active = await request(s.settings.get("active"));
      for (const id of new Set([preferred, active])) {
        if (!id) continue;
        const head = await request(s.projects.get(id));
        if (head && !head.trashed)
          return session(head, await readProject(s, id, head.rev));
      }
      const other = (await request(s.projects.getAll()))
        .filter((p) => !p.trashed)
        .sort((a, b) => b.time - a.time)[0];
      if (other) {
        s.settings.put(other.id, "active");
        return session(other, await readProject(s, other.id, other.rev));
      }
      return create(s, seed(active === undefined));
    });
  }
  create(project) {
    return transaction(this.db, stores, "readwrite", (s) => create(s, project));
  }
  list() {
    return transaction(this.db, ["projects"], "readonly", async (s) =>
      (await request(s.projects.getAll())).sort(
        (a, b) => b.time - a.time || a.name.localeCompare(b.name),
      ),
    );
  }
  load(id) {
    return transaction(this.db, stores, "readwrite", async (s) => {
      const head = await request(s.projects.get(id));
      if (!head || head.trashed)
        throw Error("This project is no longer in the library.");
      const project = await readProject(s, id, head.rev);
      s.settings.put(id, "active");
      return session(head, project);
    });
  }
  save(base, project) {
    return transaction(
      this.db,
      ["projects", "versions", "content"],
      "readwrite",
      async (s) => {
        const head = await request(s.projects.get(base.id));
        check(head, base.token);
        if (head.trashed) throw new SaveConflict();
        return writeVersion(s, head, project, base.project);
      },
    );
  }
  versions(id) {
    return transaction(this.db, ["versions"], "readonly", async (s) =>
      (await request(s.versions.index("project").getAll(id)))
        .reverse()
        .map(({ rev, label, time }) => ({ rev, label, time })),
    );
  }
  readVersion(id, rev) {
    return transaction(this.db, ["versions", "content"], "readonly", (s) =>
      readProject(s, id, rev),
    );
  }
  nameVersion(base, label) {
    return transaction(
      this.db,
      ["projects", "versions"],
      "readwrite",
      async (s) => {
        check(await request(s.projects.get(base.id)), base.token);
        const version = await request(s.versions.get([base.id, base.rev]));
        if (version.label && version.label !== label.trim())
          throw Error(
            "This revision already has a named snapshot. Remove its name first.",
          );
        version.label = label.trim();
        if (!version.label) throw Error("Enter a snapshot name.");
        s.versions.put(version);
      },
    );
  }
  unpin(base, rev) {
    return transaction(
      this.db,
      ["projects", "versions", "content"],
      "readwrite",
      async (s) => {
        check(await request(s.projects.get(base.id)), base.token);
        const version = await request(s.versions.get([base.id, rev]));
        if (!version?.label) throw Error("This snapshot no longer exists.");
        delete version.label;
        s.versions.put(version);
        await trimHistory(s, base.id);
      },
    );
  }
  trashActive(base, blank) {
    return transaction(this.db, stores, "readwrite", async (s) => {
      const head = await request(s.projects.get(base.id));
      check(head, base.token);
      s.projects.put({ ...head, trashed: true, token: head.token + 1 });
      const next = (await request(s.projects.getAll()))
        .filter((p) => !p.trashed)
        .sort((a, b) => b.time - a.time)[0];
      if (!next) return create(s, blank());
      const project = await readProject(s, next.id, next.rev);
      s.settings.put(next.id, "active");
      return session(next, project);
    });
  }
  purge(id, token) {
    return transaction(
      this.db,
      ["projects", "versions", "content"],
      "readwrite",
      async (s) => {
        const head = await request(s.projects.get(id));
        check(head, token);
        if (!head.trashed) throw Error("Move the project to Trash first.");
        for (const v of await request(s.versions.index("project").getAll(id))) {
          for (const [path, rev] of Object.entries(v.paths))
            s.content.delete([id, rev, path]);
          s.versions.delete([id, v.rev]);
        }
        s.projects.delete(id);
      },
    );
  }
  setTrashed(id, token, trashed) {
    return transaction(this.db, ["projects"], "readwrite", async (s) => {
      const head = await request(s.projects.get(id));
      check(head, token);
      const updated = { ...head, trashed, token: token + 1 };
      s.projects.put(updated);
      return updated;
    });
  }
}
