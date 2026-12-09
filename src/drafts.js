import { CSS, JS, isDesignSourceValid } from "./source.js";

// The raw draft always lives in files. A checkpoint exists only while a
// supported source file is invalid and we know a previous valid revision.
export function editSource(project, path, text) {
  if (!Object.hasOwn(project.files, path) || typeof text !== "string")
    throw Error("Choose an existing text file.");
  const previous = project.files[path];
  if (text === previous) return project;
  const next = { ...project, files: { ...project.files, [path]: text } };
  const recovery = { ...project.recovery };
  if (isDesignSourceValid(path, text)) delete recovery[path];
  else if (
    !Object.hasOwn(recovery, path) &&
    isDesignSourceValid(path, previous)
  )
    recovery[path] = previous;
  if (Object.keys(recovery).length) next.recovery = recovery;
  else delete next.recovery;
  return next;
}

export function designSources(project, page) {
  const paths = [page, CSS, JS].filter(
    (path) =>
      Object.hasOwn(project.recovery || {}, path) &&
      !isDesignSourceValid(path, project.files[path]),
  );
  if (!paths.length) return project.files;
  const files = { ...project.files };
  for (const path of paths) files[path] = project.recovery[path];
  return files;
}
