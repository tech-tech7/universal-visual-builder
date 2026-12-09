import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { openLibrary } from "../src/library.js";
import { createProject } from "../src/project.js";
const blank = (name) => createProject(name, "Website", "// runtime");
const altered = (p, text) => ({ ...p, files: { ...p.files, "app.js": text } });
test("two tabs initialize the legacy project once and retain independent projects", async () => {
  const factory = new IDBFactory();
  const a = await openLibrary(factory),
    b = await openLibrary(factory);
  let seeds = 0;
  const initial = () => {
    seeds++;
    return blank("Legacy");
  };
  const [first, again] = await Promise.all([
    a.resume(null, initial),
    b.resume(null, initial),
  ]);
  assert.equal(first.id, again.id);
  assert.equal(seeds, 1);
  const second = await a.create(blank("Second"));
  assert.equal((await b.resume(first.id, initial)).id, first.id);
  assert.equal((await b.resume(null, initial)).id, second.id);
  assert.equal((await a.list()).length, 2);
});
test("atomic saves reject a stale writer and preserve the draft and recovery source in separate versions", async () => {
  const lib = await openLibrary(new IDBFactory());
  const base = await lib.create(blank("Project"));
  const draft = {
    ...altered(base.project, "const ="),
    recovery: { "app.js": base.project.files["app.js"] },
  };
  const outcomes = await Promise.allSettled([
    lib.save(base, draft),
    lib.save(base, altered(base.project, "// stale")),
  ]);
  assert.deepEqual(
    outcomes.map((o) => o.status),
    ["fulfilled", "rejected"],
  );
  assert.match(outcomes[1].reason.message, /changed/i);
  assert.deepEqual((await lib.load(base.id)).project, draft);
  assert.deepEqual(await lib.readVersion(base.id, 1), base.project);
});
test("history retains named snapshots past retention, shares unchanged files and removes unreferenced content", async () => {
  const lib = await openLibrary(new IDBFactory());
  let head = await lib.create(blank("History"));
  const initial = head.project;
  await lib.nameVersion(head, "Original");
  for (let i = 0; i < 25; i++)
    head = await lib.save(head, altered(head.project, "// " + i));
  const versions = await lib.versions(head.id);
  assert.equal(versions.length, 21);
  assert.equal(versions.at(-1).label, "Original");
  assert.deepEqual(await lib.readVersion(head.id, 1), initial);
  const restored = await lib.save(head, await lib.readVersion(head.id, 1));
  assert.equal(restored.rev, 27);
  assert.deepEqual(restored.project, initial);
  const counts = await new Promise((resolve, reject) => {
    const req = lib.db.transaction("content").objectStore("content").count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  assert.equal(counts, 3 + 21);
});
test("trashing and restoring invalidate old writers, and a trashed project remains recoverable", async () => {
  const lib = await openLibrary(new IDBFactory());
  const base = await lib.create(blank("Recover"));
  const item = await lib.setTrashed(base.id, base.token, true);
  await assert.rejects(
    lib.save(base, altered(base.project, "changed")),
    /changed/i,
  );
  await lib.setTrashed(item.id, item.token, false);
  await assert.rejects(
    lib.save(base, altered(base.project, "changed")),
    /changed/i,
  );
  assert.deepEqual((await lib.load(base.id)).project, base.project);
});
test("in-flight autosave drains newer edits and retains rejected work for retry", async () => {
  const { Autosave } = await import("../src/autosave.js");
  const p = blank("Queue"),
    one = altered(p, "one"),
    two = altered(p, "two");
  let finish, reject;
  const writes = [];
  const save = new Autosave(
    {
      save: (base, project) => {
        writes.push(project);
        return new Promise((resolve, fail) => {
          finish = () => resolve({ ...base, project, rev: base.rev + 1 });
          reject = fail;
        });
      },
    },
    { id: "p", rev: 1, project: p },
    () => {},
  );
  save.update(one);
  const first = save.flush();
  save.update(two);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  reject(Error("Quota exceeded"));
  await assert.rejects(first, /Quota/);
  assert.equal(save.head.project, one);
  assert.equal(save.latest, two);
  const retry = save.retry();
  finish();
  await retry;
  assert.equal(save.dirty, false);
  assert.deepEqual(writes, [one, two, two]);
});
test("an aborted version write rolls back file records and head together", async () => {
  const lib = await openLibrary(new IDBFactory());
  const base = await lib.create(blank("Atomic"));
  await assert.rejects(
    lib.save(base, { ...altered(base.project, "candidate"), extra: () => {} }),
  );
  assert.deepEqual(await lib.load(base.id), base);
  assert.equal((await lib.versions(base.id)).length, 1);
  const saved = await lib.save(base, altered(base.project, "retry"));
  assert.equal(saved.rev, 2);
});
test("trash, explicit purge and snapshot pruning preserve live projects", async () => {
  const lib = await openLibrary(new IDBFactory());
  let active = await lib.create(blank("Only one"));
  await lib.nameVersion(active, "Keep");
  for (let i = 0; i < 21; i++)
    active = await lib.save(active, altered(active.project, String(i)));
  await lib.unpin(active, 1);
  assert.equal((await lib.versions(active.id)).length, 20);
  await assert.rejects(lib.purge(active.id, active.token), /Trash/);
  const next = await lib.trashActive(active, () => blank("New workspace"));
  assert.notEqual(next.id, active.id);
  const trash = (await lib.list()).find((p) => p.trashed);
  await lib.purge(trash.id, trash.token);
  assert.equal((await lib.versions(active.id)).length, 0);
  assert.deepEqual(await lib.load(next.id), next);
});
