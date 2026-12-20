import { planDeletion } from "./deletion.js";
import { relocate, dropAt, dropIndicator } from "./ordering.js";
import { propertyDialog } from "./property-panel.js";
import { colorField, colorProperty } from "./colors.js";
import {
  mobile,
  mobilePanels,
  closeDrawers,
  renderPath,
  revealLayer,
} from "./selection-ui.js";
import {
  layerName,
  inlineStyles,
  inlineValue,
  addLayerID,
} from "./selection.js";
import { slotPanel } from "./slot-panel.js";
import { contract } from "./slots.js";
import { readPath, pointEdit, vectorOverlay } from "./vector-points.js";
import { openHTML, linkResource, scriptsOf } from "./import-site.js";
import previewForms from "./preview-forms.js?raw";
import { blocksUI } from "./blocks-ui.js";
import { assetLibrary, showAudit, find } from "./navigator.js";
import { styleDialog, animationPanel, variantControls } from "./style-panel.js";
import "./studio.css";
import {
  handles,
  moveDelta,
  moveGuides,
  vectorTool,
  editOnCanvas,
} from "./canvas-tools.js";
import {
  layerPanel,
  visibility,
  unlockable,
  groupLayers,
  canContain,
} from "./layers.js";
import { boxOf, alignment, addStroke, px } from "./geometry.js";
import { logicPanel, workflowTitle } from "./logic-ui.js";
import { openLibrary, SaveConflict } from "./library.js";
import { libraryDialogs } from "./library-ui.js";
import { Autosave } from "./autosave.js";
import {
  assetMime,
  binaryMime,
  createFile,
  maxArchiveBytes,
  maxExpandedBytes,
  relativePath,
  resolveFile,
} from "./files.js";
import { planFileOperation } from "./file-operations.js";
import { fileExplorer } from "./file-explorer.js";
import { planRename } from "./refactor.js";
import { designSources } from "./drafts.js";
import { breakpointStyle } from "./responsive.js";
import { formatFile } from "./format.js";
import {
  HTML,
  CSS,
  JS,
  analyze,
  adoptKeys,
  changeText,
  setStyles,
  setManyStyles,
  insertHtml,
  nodeSource,
  uniqueId,
  patch,
} from "./source.js";
import {
  createProject,
  blankPage,
  History,
  archive,
  openArchive,
  validate,
} from "./project.js";
import { readFlows, component, instantiate, edges } from "./program.js";
import runtime from "./runtime.js?raw";
import {
  tools,
  attribute,
  addObject,
  duplicate,
  canMakeButton,
  makeButton,
} from "./objects.js";
import {
  paint,
  canvasHit,
  canvasNode,
  invalidateCanvas,
  designDocument,
  previewDocument,
} from "./frames.js";
import { sourceEditor } from "./editor.js";
import {
  $,
  el,
  btn,
  section,
  input,
  sourceField,
  sourceValue,
  select,
  row,
  choices,
  modal,
  download,
  icon,
} from "./ui.js";

const legacyKey = "forma-studio-project-v1";
const tabKey = "forma-studio-active-project";
const blank = () => createProject("Untitled project", "Website", runtime);
let library,
  autosave,
  dialogs,
  busy = false,
  loadError = "";
function legacyProject() {
  const raw = localStorage.getItem(legacyKey);
  if (raw === null) return blank();
  try {
    return validate(JSON.parse(raw));
  } catch {
    loadError =
      "The old save could not be imported. Its original data is still in browser storage.";
    return blank();
  }
}
let history = new History(blank()),
  ix,
  design,
  selected = "",
  multiple = new Set(),
  tool = "Select",
  mode = "Design",
  tab = "Insert",
  file = HTML;
let viewport = mobile.matches ? 390 : 960,
  factor = 1,
  scale = 1,
  grid = true,
  snap = true,
  message = "",
  leftWidth = 216,
  rightWidth = 246,
  drag = null,
  toastTimer,
  previewFrame;
let pagePath = HTML,
  panX = 0,
  panY = 0;
const files = () => history.current.files;
const object = () => ix.objects.get(selected) ?? ix.layers.get(selected);
const liveLayer = (ref) => canvasNode($("canvas"), ref);

function applyGeometry(ref, props) {
  const o = ix.layers.get(ref);
  if (!o?.id || Object.keys(props).some((prop) => inlineValue(o, prop) != null))
    return inlineStyles(files(), ref, props, pagePath);
  return setStyles(files(), ref, props, pagePath);
}
const safe =
  (fn) =>
  (...args) => {
    try {
      return fn(...args);
    } catch (e) {
      notify(e.message);
    }
  };
function notify(text) {
  const n = $("toast");
  n.textContent = text;
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (n.hidden = true), 5000);
}
function storageStatus(text, error) {
  $("saveState").textContent = text;
  if (!error) return;
  if (error instanceof SaveConflict) conflictDialog();
  else
    notify(
      error.name === "QuotaExceededError"
        ? "Browser storage is full. Export a ZIP or free space in the project library, then retry."
        : error.message,
    );
}
function activate(head, initial = false) {
  autosave = new Autosave(library, head, storageStatus);
  try {
    sessionStorage.setItem(tabKey, head.id);
  } catch {
    /* The library also remembers the last open project. */
  }
  history = new History(head.project);
  storageStatus("Saved locally");
  if (!initial) resetView();
}
const closedFolders = new Set();
const layers = { search: "", closed: new Set() };
const overlay = $("selectionOverlay");
const sketch = vectorTool(
  $("boardBox"),
  safe((kind, points) => {
    const result = addStroke(files(), kind, points, pagePath);
    tool = "Select";
    commit(result.files, result.id);
  }),
);
function resetView() {
  closeDrawers();
  blocksState = null;
  responsiveWidth = 0;
  editingPath = null;
  leftCache = null;
  closedFolders.clear();
  layers.closed.clear();
  layers.search = "";
  sketch.reset();
  interruptedSelection = undefined;
  editor.reset();
  selected = "";
  multiple.clear();
  drag = null;
  message = "";
  mode = "Design";
  file = pagePath = HTML;
  tool = "Select";
  tab = "Insert";
  $("modal").close();
  updateIndex();
  render();
}
function runLibrary(fn) {
  return async (...args) => {
    if (busy) return;
    busy = true;
    document.body.inert = true;
    $("modal").inert = true;
    try {
      await fn(...args);
    } catch (error) {
      notify(error.message);
    } finally {
      $("modal").inert = false;
      document.body.inert = false;
      busy = false;
    }
  };
}
async function openNew(project) {
  if (autosave) {
    await autosave.flush();
    activate(await library.create(project));
  } else {
    history.commit(project);
    resetView();
  }
}
async function saveCopy() {
  const project = {
    ...history.current,
    name: history.current.name + " (copy)",
  };
  // On conflict, the local draft is the source for the new independent project.
  if (!autosave.error) await autosave.flush();
  activate(await library.create(project));
}
function conflictDialog() {
  modal(
    "Project changed in another tab",
    el(
      "p",
      "Your edits are still open here. Save a copy to keep them alongside the other tab’s saved project.",
      "hint",
    ),
    btn("Save my copy", runLibrary(saveCopy), "primary"),
    btn(
      "Discard my edits and open saved version",
      runLibrary(async () => {
        activate(await library.load(autosave.head.id));
      }),
      "outline",
    ),
    btn("Export my edits", exportProject, "outline"),
  );
}
const selectionTransitions = new WeakMap();
function commit(next, id = selected, base = history.revision) {
  const previous = history.current;
  history.editFiles(base, next, pagePath);
  if (
    previous !== history.current &&
    previous.files[pagePath] !== next[pagePath]
  )
    selectionTransitions.set(history.current, {
      page: pagePath,
      before: selected,
      after: id,
    });
  if (id !== selected || !multiple.has(id)) multiple = new Set(id ? [id] : []);
  selected = id;
  refresh(false);
}
function updateIndex() {
  ix = history.inspect(pagePath);
  const sources = designSources(history.current, pagePath);
  const index = sources === files() ? ix : analyze(sources, pagePath);
  design = { index, files: sources };
}
function paintCanvas() {
  // Keep malformed markup and stale offsets out of the design surface.
  const index = design.index.issues.length ? { body: null } : design.index;
  try {
    design.warnings =
      paint($("canvas"), index, design.files, selected, pagePath) || [];
  } catch (error) {
    $("canvas").contentDocument?.body?.replaceChildren();
    design.warnings = [error.message];
  }
}
let interruptedSelection;
function refresh(reconcile = true) {
  sketch.reset();
  if (!Object.hasOwn(files(), pagePath)) pagePath = HTML;
  const previous = ix;
  updateIndex();
  if (
    ix.issues.length &&
    !previous.issues.length &&
    previous.page === pagePath
  ) {
    interruptedSelection = previous.objects.get(selected)?.key;
  }
  if (previous.page !== pagePath) interruptedSelection = undefined;
  const resolve = (id) => {
    if (ix.issues.length || previous.page !== pagePath) return "";
    const key = previous.objects.get(id)?.key;
    if (reconcile && key) return ix.byKey.get(key)?.id || "";
    if (reconcile && previous.body !== ix.body) return "";
    return ix.layers.has(id) ? id : "";
  };
  selected = resolve(selected);
  multiple = new Set([...multiple].map(resolve).filter(Boolean));
  if (!ix.issues.length && interruptedSelection) {
    selected = ix.byKey.get(interruptedSelection)?.id || "";
    if (selected) multiple.add(selected);
    interruptedSelection = undefined;
  }
  autosave?.update(history.current);
  render();
}
function runAction(fn) {
  return safe(() => {
    const result = fn();
    if (result?.files) {
      multiple = new Set([result.id]);
      commit(result.files, result.id);
    } else if (result) commit(result);
  });
}
let blocksState;
function openInteraction(at) {
  blocksState = null;
  mode = "Logic";
  render(at);
}
function setMode(m) {
  closeDrawers();
  responsiveWidth = 0;
  if (m !== "Logic") blocksState = null;
  sketch.reset();
  mode = m;
  render();
  if (m === "Code") editor.focus();
}
function setFile(path, offset) {
  closeDrawers();
  responsiveWidth = 0;
  file = path;
  if (path.toLowerCase().endsWith(".html") && path !== pagePath) {
    pagePath = path;
    interruptedSelection = undefined;
    updateIndex();
    selected = "";
    multiple.clear();
  }
  if (!["Code", "Split"].includes(mode)) mode = "Split";
  render();
  if (offset != null) editor.highlight(offset, offset);
}
function pick(id, extend = false, highlight = true) {
  if (!ix.objects.has(id) || !ix.objects.has(selected)) extend = false;
  if (!extend) multiple.clear();
  else if (selected) multiple.add(selected);
  selected = id;
  if (id) multiple.add(id);
  else multiple.clear();
  render();
  if (
    !ix.issues.length &&
    highlight &&
    id &&
    ["Split", "Code"].includes(mode)
  ) {
    const o = object();
    if (!o) return;
    if (file === JS) {
      try {
        const entries = readFlows(ix).entries;
        const related =
          entries.find((e) => e.flow.source === id) ||
          entries.find((e) => e.flow.target === id);
        if (related) {
          editor.highlight(related.start, related.end);
          return;
        }
      } catch {
        /* Fall back to the HTML source. */
      }
    }
    if (file === CSS && ix.styles.has(id)) {
      const r = ix.styles.get(id)[0];
      editor.highlight(r.source.start.offset, r.source.end.offset);
    } else {
      file = pagePath;
      renderCode();
      editor.highlight(o.loc.startTag.startOffset, o.loc.startTag.endOffset);
    }
  }
}
const editor = sourceEditor(
  $("editor"),
  (path, text) => {
    history.editSource(history.revision, path, text);
    refresh();
  },
  (path, at) => {
    if (ix.issues.length) return;
    let match;
    if (path === pagePath)
      for (const o of ix.layers.values())
        if (
          o.loc.startOffset <= at &&
          at < (o.tag === "body" ? o.loc.startTag.endOffset : o.loc.endOffset)
        )
          match = o.ref;
    if (path === CSS)
      for (const [id, rules] of ix.styles)
        if (
          rules.some(
            (r) => r.source.start.offset <= at && at < r.source.end.offset,
          )
        )
          match = id;
    if (path === JS)
      try {
        const { entries, functions } = readFlows(ix);
        const entry = entries.find((e) => e.start <= at && at < e.end);
        if (entry) {
          const target = entry.fields.get("target")?.value;
          match =
            target && target.start <= at && at < target.end
              ? entry.flow.target
              : entry.flow.source;
        } else {
          const fn = [...functions.values()].find(
            (f) => f.start <= at && at < f.end,
          );
          if (fn) {
            const users = entries.filter(
              (e) => e.flow.run === fn.name && ix.objects.has(e.flow.source),
            );
            if (users.length === 1) match = users[0].flow.source;
          }
        }
      } catch {}
    if (match && ix.layers.has(match) && match !== selected)
      pick(match, false, false);
  },
);
function status() {
  $("status").textContent = ix.issues.length
    ? "Source needs attention · " + ix.issues[0]
    : design.warnings?.[0] ||
      message ||
      (selected
        ? "Selected · " + layerName(object())
        : tool === "Select"
          ? "Select an object or choose a drawing tool"
          : tool === "Pen"
            ? "Drag anchors for curves · Enter to finish · Esc to cancel"
            : "Drag on the artboard to draw " + tool.toLowerCase());
}
function renderCode() {
  if (!Object.hasOwn(files(), file)) file = HTML;
  $("fileTabs").replaceChildren(
    ...Object.keys(files()).map((path) =>
      btn(path, () => setFile(path), path === file ? "active" : ""),
    ),
  );
  const binary = files()[file] instanceof Uint8Array;
  $("editor").hidden = binary;
  $("assetDetails").hidden = !binary;
  if (binary) {
    editor.reset();
    $("assetDetails").replaceChildren(
      el("strong", file),
      el("p", binaryMime(file) + " · " + files()[file].byteLength + " bytes"),
      btn(
        "Download asset",
        () => download(file.split("/").pop(), files()[file], binaryMime(file)),
        "outline",
      ),
    );
    return;
  }
  const format = btn(
    "Format",
    async () => {
      const path = file,
        original = files()[path],
        owner = history,
        base = owner.revision;
      try {
        const formatted = await formatFile(path, original);
        if (history !== owner || busy)
          throw Error("The active project changed. Retry formatting.");
        history.editSource(base, path, formatted);
        refresh();
      } catch (e) {
        notify(e.message);
      }
    },
    "format-action",
  );
  $("fileTabs").append(format);
  editor.open(file, files()[file]);
}
function render(editAt) {
  if (
    editingPath !== selected ||
    multiple.size !== 1 ||
    ix.issues.length ||
    !unlockable(ix, selected)
  )
    editingPath = null;
  const visual = mode === "Design" || mode === "Split",
    code = mode === "Code" || mode === "Split";
  $("center").classList.toggle("split", mode === "Split");
  $("stage").hidden = !visual;
  $("toolDock").hidden = !visual;
  $("sourcePanel").hidden = !code;
  $("special").hidden = visual || code;
  $("surfaceTitle").textContent = visual
    ? "Design canvas"
    : mode === "Code"
      ? "Source files"
      : mode === "Logic"
        ? "Workflow editor"
        : "Dependency explorer";
  renderPath(ix, selected, visual, (ref) => {
    closeDrawers();
    pick(ref);
    revealLayer(liveLayer(ref));
    scheduleHandles();
  });
  $("devices").hidden = !visual;
  $("zoom").parentElement.hidden = !visual;
  $("projectName").textContent = history.current.name + " ▾";
  $("undo").disabled = !history.past.length;
  $("redo").disabled = !history.future.length;
  $("modes").replaceChildren(
    ...["Design", "Code", "Split", "Logic", "Graph"].map((m) =>
      btn(
        m,
        () => setMode(m),
        m === mode ? "active" : "",
        m === "Split" ? "container" : m,
      ),
    ),
  );
  if (visual) {
    sizeBoard();
    paintCanvas();
  }
  renderLeft();
  if (mode !== "Logic") renderInspector();
  renderDock();
  if (code) renderCode();
  if (visual) wireCanvas();
  if (loadError) message = loadError;
  if (mode === "Logic") renderLogic(editAt);
  if (mode === "Graph") renderGraph();
  status();
}
function pickTool(k) {
  closeDrawers();
  editingPath = null;
  sketch.reset();
  tool = k;
  message = "";
  if (!["Design", "Split"].includes(mode)) mode = "Design";
  render();
}
function renderDock() {
  $("toolDock").replaceChildren(
    ...[
      "Select",
      "Pan",
      "Rectangle",
      "Ellipse",
      "Text",
      "Container",
      "Freehand",
      "Pen",
    ].map((k) => {
      const b = btn(
        "",
        () => pickTool(k),
        tool === k ? "active" : "",
        k === "Select" ? "pointer" : k === "Pan" ? "move" : k,
      );
      b.title = k;
      b.setAttribute("aria-label", k + " tool");
      return b;
    }),
  );
  if (tool === "Pen")
    $("toolDock").append(btn("Finish", () => sketch.submit(), "finish-path"));
}
let leftCache;
function renderLeft() {
  // Reuse large trees when only CSS, script or selection changed. UI callbacks
  // resolve their operations against the current revision.
  const key =
    tab === "Layers"
      ? !ix.issues.length
        ? ix.objects
        : null
      : tab === "Files"
        ? JSON.stringify([file, ...Object.keys(files())])
        : JSON.stringify([tool, ...ix.templates.keys()]);
  if (key && leftCache?.tab === tab && leftCache.key === key) {
    if (tab === "Layers") leftCache.select(multiple);
    return;
  }
  leftCache = { key, tab };
  $("leftTabs").replaceChildren(
    ...["Insert", "Layers", "Files"].map((t) =>
      btn(
        t,
        () => {
          tab = t;
          renderLeft();
        },
        tab === t ? "active" : "",
      ),
    ),
  );
  const panel = $("leftBody");
  panel.replaceChildren();
  if (tab === "Insert") {
    const search = find("Find tools or components", (q) => {
      for (const group of panel.querySelectorAll(".group")) {
        const buttons = group.querySelectorAll("button");
        for (const b of buttons)
          b.hidden = !b.textContent.toLowerCase().includes(q);
        group.hidden = !!q && ![...buttons].some((b) => !b.hidden);
      }
    });
    panel.append(
      search,
      btn(
        "Media library",
        safe(() => {
          const owner = history,
            base = owner.revision,
            page = pagePath;
          assetLibrary(
            files(),
            page,
            () => newFileDialog(true),
            (next, id) => {
              if (owner !== history || pagePath !== page)
                throw Error("Reopen the current page.");
              const old = mode;
              try {
                if (!["Design", "Split"].includes(mode)) mode = "Design";
                commit(next, id, base);
              } catch (e) {
                mode = old;
                throw e;
              }
            },
          );
        }),
        "list-item",
        "image",
      ),
    );
    for (const [group, kinds] of [
      [
        "Shapes",
        [
          "Rectangle",
          "Ellipse",
          "Line",
          "Polygon",
          "Vector",
          "Freehand",
          "Pen",
        ],
      ],
      [
        "Elements",
        [
          "Text",
          "Button",
          "Image",
          "Input",
          "Video",
          "Form",
          "Container",
          "Link",
          "Heading",
          "Paragraph",
          "Textarea",
          "Checkbox",
          "Audio",
          "Divider",
        ],
      ],
    ]) {
      const palette = el("div", null, "palette");
      for (const k of kinds) {
        const b = btn(k, () => pickTool(k), tool === k ? "active" : "", k);
        b.draggable = Object.hasOwn(tools, k);
        b.ondragstart = (e) => e.dataTransfer.setData("text/x-forma-tool", k);
        palette.append(b);
      }
      panel.append(section(group, palette));
    }
    const lib = el("div", null, "stack");
    for (const name of ix.templates.keys())
      lib.append(
        btn(
          name,
          runAction(() => instantiate(files(), name, pagePath)),
          "",
          "box",
        ),
      );
    panel.append(
      section(
        "Components",
        lib.childElementCount
          ? lib
          : el(
              "p",
              "Convert a selected object into a reusable component.",
              "hint",
            ),
      ),
    );
  } else if (tab === "Files")
    panel.append(
      fileExplorer(files(), file, setFile, closedFolders, {
        create: () => newFileDialog(false),
        upload: () => newFileDialog(true),
        manage: fileDialog,
      }),
    );
  else if (ix.issues.length)
    panel.append(el("p", "Repair source to edit layers.", "warn"));
  else
    panel.append(
      layerPanel(ix, multiple, layers, {
        onReady: (select) => {
          leftCache.select = select;
        },
        pick: (ref, extend) => {
          if (mobile.matches) closeDrawers();
          if (
            !ix.objects.has(ref) &&
            !["Design", "Split", "Code"].includes(mode)
          )
            mode = "Design";
          pick(ref, extend);
          revealLayer(liveLayer(ref));
          scheduleHandles();
        },
        drop: safe(moveLayer),
        check(o, name) {
          if (!/^[A-Za-z_][\w-]*$/.test(name))
            return {
              message:
                "Start with a letter or underscore. Use letters, digits, _ or -.",
            };
          if (name === o.id) return { message: "Choose a different ID." };
          if (ix.ids.has(name) || (!o.id && ix.reservedIds.has(name)))
            return {
              message: "ID is in use. ",
              suggestion: uniqueId(ix, name),
            };
        },
        rename(o, name) {
          if (ix.layers.get(o.ref) !== o)
            throw Error("Select the current layer.");
          if (!o.id) {
            pick(o.ref);
            commit(addLayerID(files(), o.ref, name, pagePath), name);
            return;
          }
          const plan = planRename(files(), pagePath, o.id, name);
          pick(o.ref);
          reviewRename(plan, pagePath, name, history.revision);
        },
        lock: safe((id, locked) =>
          commit(
            attribute(files(), id, "data-locked", String(locked), pagePath),
            id,
          ),
        ),
        visibility: safe((id) => commit(visibility(files(), id, pagePath), id)),
      }),
    );
}
let responsiveWidth = 0;
function cssField(label, prop, fallback = "", options) {
  const inline = inlineValue(object(), prop);
  const local = !object()?.id || (!responsiveWidth && inline != null);
  const base = ix.styles.get(selected)?.at(-1);
  const group = responsiveWidth
    ? ix.sheet.nodes.find(
        (n) =>
          n.type === "atrule" &&
          n.name === "media" &&
          n.params === "(max-width: " + responsiveWidth + "px)",
      )
    : null;
  const rule = responsiveWidth
    ? group?.nodes?.find(
        (n) => n.type === "rule" && n.selector === "#" + selected,
      )
    : base;
  const read = (r) =>
    r?.nodes?.filter((n) => n.type === "decl" && n.prop === prop).at(-1)?.value;
  const value = local
    ? (inline ?? fallback)
    : (read(rule) ?? (responsiveWidth ? "" : fallback));
  const update = safe((v) => {
    if (v.trim() && !globalThis.CSS.supports(prop, v))
      throw Error("Invalid " + prop + " value. Check CSS syntax and units.");
    commit(
      local
        ? inlineStyles(
            files(),
            selected,
            { [prop]: v.trim() || null },
            pagePath,
          )
        : responsiveWidth
          ? breakpointStyle(
              files(),
              selected,
              responsiveWidth,
              prop,
              v.trim() || null,
              pagePath,
            )
          : setStyles(
              files(),
              selected,
              { [prop]: v.trim() || null },
              pagePath,
            ),
    );
  });
  if (options)
    return select(
      label,
      [
        ["", "Default"],
        ...choices([...new Set([...options, ...(value ? [value] : [])])]),
      ],
      value,
      update,
    );
  const field = input(label, value, update);
  if (!local && responsiveWidth)
    field.lastElementChild.placeholder = read(base) ?? fallback;
  return colorProperty(prop)
    ? colorField(
        field,
        prop,
        liveLayer(selected),
        update,
        "Pick color for " + label,
      )
    : field;
}
function layoutPanel() {
  const choose = (label, prop, options) =>
    cssField(label, prop, "", options.split(" "));
  const align = "start center end stretch baseline flex-start flex-end";
  const content =
    "start center end space-between space-around space-evenly stretch flex-start flex-end";
  return section(
    "Layout",
    row(
      choose(
        "Display",
        "display",
        "block flex grid inline-block inline-flex inline-grid none",
      ),
      choose("Position", "position", "static relative absolute fixed sticky"),
    ),
    row(
      choose(
        "Direction",
        "flex-direction",
        "row column row-reverse column-reverse",
      ),
      choose("Wrap", "flex-wrap", "nowrap wrap wrap-reverse"),
    ),
    row(
      choose("Alignment", "align-items", align),
      choose("Distribute", "justify-content", content),
    ),
    row(cssField("Gap", "gap"), cssField("Margin", "margin")),
    cssField("Grid columns", "grid-template-columns"),
    cssField("Grid rows", "grid-template-rows"),
    row(
      choose("Auto flow", "grid-auto-flow", "row column dense"),
      choose("Justify items", "justify-items", align),
    ),
    row(
      cssField("Grid column", "grid-column"),
      cssField("Grid row", "grid-row"),
    ),
    row(
      cssField("Flex basis", "flex-basis"),
      cssField("Grow", "flex-grow"),
      cssField("Shrink", "flex-shrink"),
    ),
    row(
      choose("Align self", "align-self", "auto " + align),
      choose("Align content", "align-content", content),
    ),
    row(cssField("Min width", "min-width"), cssField("Max width", "max-width")),
    row(
      cssField("Min height", "min-height"),
      cssField("Max height", "max-height"),
    ),
    row(
      cssField("Aspect ratio", "aspect-ratio"),
      choose("Overflow", "overflow", "visible hidden clip scroll auto"),
    ),
    row(
      cssField("Layout order", "order"),
      cssField("Stacking order", "z-index"),
    ),
    ...(object().tag !== "body"
      ? [btn("Reorder / Reparent", moveDialog, "outline")]
      : []),
  );
}
let motionSettings, editingPath;
function openProperties(attrs = false, state) {
  const ctx = styleContext();
  propertyDialog({ ...ctx, reopen: openProperties }, attrs, state);
}
function styleContext() {
  const revision = history.revision,
    owner = history,
    o = object();
  return {
    files: files(),
    ix,
    o,
    doc: $("canvas").contentDocument,
    node: liveLayer(selected),
    save: (next) => {
      if (
        owner !== history ||
        pagePath !== o.page ||
        selected !== (o.id || o.ref)
      )
        throw Error("Reopen the current selection.");
      commit(next, o.id || o.ref, revision);
    },
    reveal: showSource,
    reopen: openStyles,
  };
}
function openStyles(settings) {
  if (!["Design", "Split"].includes(mode)) setMode("Split");
  styleDialog(styleContext(), settings);
}
function toggle(label, on, fn) {
  const b = btn((on ? "✓  " : "") + label, fn, on ? "active" : "");
  b.setAttribute("aria-pressed", String(on));
  return b;
}
function renderInspector() {
  const panel = $("inspector");
  panel.replaceChildren();
  if (!ix.issues.length && design.files[file] !== files()[file]) {
    panel.append(
      section(
        "Resolve source conflict",
        el("p", file + " contains an invalid draft.", "warn"),
        btn(
          "Restore last valid " + file,
          () => {
            history.editSource(history.revision, file, design.files[file]);
            refresh();
          },
          "outline",
        ),
      ),
    );
  }
  if (ix.issues.length) {
    panel.append(
      section(
        "Resolve source conflict",
        el("p", ix.issues.join("\n"), "warn"),
        el(
          "p",
          design.index.issues.length
            ? "No valid design is available for this page. Your draft is in the source editor."
            : "The canvas uses the last valid source for files with errors. Your draft is saved separately from that view.",
          "hint",
        ),
        btn("Edit source", () => setMode("Code"), "outline"),
        ...Object.keys(history.current.recovery || {})
          .filter((path) => design.files[path] !== files()[path])
          .map((path) =>
            btn(
              "Restore last valid " + path,
              () => {
                history.editSource(history.revision, path, design.files[path]);
                refresh();
              },
              "outline",
            ),
          ),
        btn("Undo change", undo, "outline"),
      ),
    );
    return;
  }
  const o = object();
  if (!o) {
    const title = el("div", null, "object-title");
    title.innerHTML = icon("file", 22);
    title.append(" Page");
    panel.append(
      section(
        "Selection",
        title,
        el(
          "p",
          "Select an object to inspect its properties and interactions.",
          "hint",
        ),
      ),
      section(
        "Artboard",
        select(
          "Viewport",
          [
            [960, "Desktop"],
            [768, "Tablet"],
            [390, "Mobile"],
          ],
          viewport,
          (v) => setViewport(+v),
        ),
        row(
          input(
            "Width",
            viewport,
            (v) => setViewport(Math.max(240, Math.min(2400, Number(v) || 960))),
            "number",
          ),
          input(
            "Height",
            boardHeight,
            (v) => {
              boardHeight = Math.max(240, Math.min(3000, Number(v) || 640));
              render();
            },
            "number",
          ),
        ),
      ),
      section(
        "Canvas",
        row(
          toggle("Grid", grid, () => {
            grid = !grid;
            render();
          }),
          toggle("Snap · 8px", snap, () => {
            snap = !snap;
            render();
          }),
        ),
      ),
      section(
        "Project",
        el("div", history.current.type, "mono"),
        select(
          "Active page",
          choices(
            Object.keys(files()).filter((k) =>
              k.toLowerCase().endsWith(".html"),
            ),
          ),
          pagePath,
          (v) => {
            pagePath = v;
            selected = "";
            file = v;
            refresh();
          },
        ),
        btn(
          "Select body",
          () => pick(ix.layerRefs.get(ix.body)),
          "list-item",
          "layers",
        ),
        btn("Add page", pageDialog, "list-item", "file"),
        ...(!scriptsOf(ix).some((s) => s.source === JS)
          ? [
              btn(
                "Link app.js",
                runAction(() => linkResource(files(), ix, JS)),
                "list-item",
                "code",
              ),
            ]
          : []),
        ...(design.warnings?.some((w) => w.includes("Link styles.css"))
          ? [
              btn(
                "Link styles.css",
                runAction(() => linkResource(files(), ix, CSS)),
                "list-item",
                "file",
              ),
            ]
          : []),
        btn("Project settings", projectMenu, "list-item", "settings"),
      ),
    );
    return;
  }
  if (o.tag === "body") {
    panel.append(
      section(
        "Document",
        el("div", layerName(o), "object-title"),
        row(
          btn("Artboard settings", () => pick(""), "outline"),
          btn("Add page", pageDialog, "outline"),
        ),
        input(
          "Classes",
          o.attrs.class,
          safe((v) =>
            commit(attribute(files(), selected, "class", v, pagePath)),
          ),
        ),
        row(
          btn("Edit attributes", attributeDialog, "outline"),
          btn(
            "Style editor",
            safe(() => openStyles()),
            "outline",
          ),
        ),
        o.id
          ? btn("Rename ID", renameDialog, "outline")
          : btn("Add ID", () => addIdDialog(o), "outline"),
        btn(
          "HTML",
          () =>
            showSource(
              pagePath,
              o.loc.startTag.startOffset,
              o.loc.startTag.endOffset,
            ),
          "outline",
        ),
      ),
    );
  } else if (!o.id) {
    const ref = o.ref,
      revision = history.revision;
    const name = input("HTML ID", uniqueId(ix, o.tag), () => {});
    panel.append(
      section(
        o.tag.toUpperCase(),
        el("div", layerName(o), "object-title"),
        input(
          "Classes",
          o.attrs.class,
          safe((v) =>
            commit(
              attribute(files(), ref, "class", v.trim(), pagePath),
              ref,
              revision,
            ),
          ),
        ),
        row(
          btn(
            "HTML",
            () => {
              if (mobile.matches) closeDrawers();
              showSource(
                pagePath,
                o.loc.startTag.startOffset,
                o.loc.startTag.endOffset,
              );
            },
            "outline",
          ),
          btn("Edit attributes", attributeDialog, "outline"),
        ),
        el(
          "p",
          "Quick edits apply to this element only. Add an ID for interactions and components.",
          "hint",
        ),
        btn("Delete", confirmDelete, "outline"),
        row(
          name,
          btn(
            "Add ID",
            safe(() => {
              const id = name.lastElementChild.value.trim();
              commit(addLayerID(files(), ref, id, pagePath), id, revision);
            }),
            "outline",
          ),
        ),
      ),
    );
  } else {
    renderIdentifiedTools(panel, o);
    if (o.tag === "template") return;
  }
  panel.append(
    section(
      "Source styles",
      btn(
        "CSS properties",
        safe(() => openProperties()),
        "list-item",
        "settings",
      ),
    ),
  );
  renderProperties(panel, o);
}
function renderIdentifiedTools(panel, o) {
  const toolbar = el("div", null, "chips");
  toolbar.append(
    btn(
      "Duplicate",
      runAction(() => duplicate(files(), selected, pagePath)),
    ),
    btn("Rename ID", renameDialog),
    btn("Delete", confirmDelete),
    btn(
      o.attrs["data-locked"] === "true" ? "Unlock" : "Lock",
      runAction(() =>
        attribute(
          files(),
          selected,
          "data-locked",
          String(o.attrs["data-locked"] !== "true"),
          pagePath,
        ),
      ),
    ),
  );
  panel.append(
    section(o.tag.toUpperCase(), el("div", o.id, "object-title"), toolbar),
  );
  if (o.tag === "template") {
    panel.append(
      section(
        "Definition",
        btn(
          "Add instance",
          runAction(() => instantiate(files(), o.id, pagePath)),
          "outline",
        ),
      ),
    );
    return;
  }
  const shortcuts = el("div", null, "source-links");
  shortcuts.append(
    btn(
      "HTML",
      () =>
        showSource(
          pagePath,
          o.loc.startTag.startOffset,
          o.loc.startTag.endOffset,
        ),
      "outline",
    ),
  );
  const rule = ix.styles.get(o.id)?.at(-1);
  if (rule)
    shortcuts.append(
      btn(
        "CSS",
        () => showSource(CSS, rule.source.start.offset, rule.source.end.offset),
        "outline",
      ),
    );
  let connected = [];
  try {
    connected = readFlows(ix).entries.filter(
      (e) => e.flow.source === o.id || e.flow.target === o.id,
    );
  } catch {
    /* Custom code remains available through the source editor. */
  }
  if (connected.length)
    shortcuts.append(
      btn(
        "JS",
        () => showSource(JS, connected[0].start, connected[0].end),
        "outline",
      ),
    );
  toolbar.after(shortcuts);
  if (mode === "Design" || mode === "Split") {
    const options = [
      ...new Set([
        390,
        600,
        768,
        viewport,
        ...ix.sheet.nodes
          .filter((n) => n.name === "media")
          .map((n) => Number(n.params.match(/^\(max-width: (\d+)px\)$/)?.[1]))
          .filter((n) => n >= 200 && n <= 4000),
      ]),
    ].sort((a, b) => a - b);
    const target = select(
      "Inspector CSS scope",
      [
        ["0", "Base rule"],
        ...options.map((w) => [String(w), "Up to " + w + "px"]),
      ],
      String(responsiveWidth),
      (v) => {
        const width = Number(v);
        if (width) setViewport(width);
        responsiveWidth = width;
        renderInspector();
      },
    );
    shortcuts.after(target);
    if (responsiveWidth)
      target.after(
        el(
          "p",
          "Editing the " +
            responsiveWidth +
            "px override in Transform, Appearance and Layout. Blank fields use the cascade. Drag handles edit the base rule.",
          "hint",
        ),
      );
  }
  shortcuts.append(
    btn(
      "Style editor",
      safe(() => openStyles()),
      "primary",
      "settings",
    ),
  );
  if (mode !== "Logic") {
    const links = el("div", null, "stack");
    if (canMakeButton(o))
      links.append(
        btn(
          "Make button",
          () => {
            const revision = history.revision;
            let label =
              o.node.childNodes.map((n) => n.value).join("") || "Button";
            modal(
              "Convert shape to a button",
              input("Button label", label, (v) => (label = v)),
              el(
                "p",
                "Keep the shape and its ID. Enable keyboard activation with Enter and Space.",
                "hint",
              ),
              btn(
                "Convert to button",
                safe(() => {
                  commit(
                    makeButton(files(), o.id, label, pagePath),
                    o.id,
                    revision,
                  );
                  $("modal").close();
                }),
                "primary",
              ),
            );
          },
          "list-item",
          "button",
        ),
      );
    for (const entry of connected)
      links.append(
        btn(
          workflowTitle(entry.flow),
          () => openInteraction(entry.start),
          "list-item",
          "logic",
        ),
      );
    links.append(
      btn("Add interaction", () => openInteraction(), "list-item", "logic"),
    );
    panel.append(section("Interactions", links));
  }
}
function renderProperties(panel, o) {
  if (multiple.size > 1 && ["Design", "Split"].includes(mode))
    panel.append(arrangePanel());
  const canText =
    o.tag !== "body" &&
    o.loc.endTag &&
    !o.node.childNodes.some((c) => c.nodeName !== "#text");
  const content = [];
  if (o.id && o.attrs["data-instance"]) {
    if (
      ix.templates.has(o.attrs["data-instance"]) &&
      contract(ix, o).legacyText
    )
      content.push(
        input(
          "Instance text override",
          o.attrs["data-text"],
          safe((v) =>
            commit(attribute(files(), selected, "data-text", v, pagePath)),
          ),
        ),
      );
  } else if (canText)
    content.push(
      input(
        "Text",
        o.node.childNodes.map((c) => c.value).join(""),
        safe((v) => commit(changeText(files(), selected, v, pagePath))),
      ),
    );
  if (["img", "video", "audio"].includes(o.tag)) {
    content.push(
      input(
        "Source URL",
        o.attrs.src,
        safe((v) => commit(attribute(files(), selected, "src", v, pagePath))),
      ),
    );
    const kind = o.tag === "img" ? "image/" : o.tag + "/";
    const assets = Object.keys(files())
      .filter((path) => assetMime(path)?.startsWith(kind))
      .sort();
    if (assets.length)
      content.push(
        select(
          "Project asset",
          [["", "Choose a file"], ...choices(assets)],
          resolveFile(pagePath, o.attrs.src || "") || "",
          safe((path) => {
            if (path)
              commit(
                attribute(
                  files(),
                  selected,
                  "src",
                  relativePath(pagePath, path),
                  pagePath,
                ),
              );
          }),
        ),
      );
  }
  if (o.tag === "a")
    content.push(
      input(
        "Destination",
        o.attrs.href,
        safe((v) => commit(attribute(files(), selected, "href", v, pagePath))),
      ),
    );
  if (o.tag === "input")
    content.push(
      input(
        "Placeholder",
        o.attrs.placeholder,
        safe((v) =>
          commit(attribute(files(), selected, "placeholder", v, pagePath)),
        ),
      ),
    );
  if (o.tag === "img")
    content.push(
      input(
        "Alternative text",
        o.attrs.alt,
        safe((v) => commit(attribute(files(), selected, "alt", v, pagePath))),
      ),
    );
  if (["input", "select", "textarea", "button", "a"].includes(o.tag))
    content.push(
      input(
        "Accessible label",
        o.attrs["aria-label"],
        safe((v) =>
          commit(attribute(files(), selected, "aria-label", v, pagePath)),
        ),
      ),
    );
  if (
    o.id &&
    ["svg", "path"].includes(o.tag) &&
    !o.definition &&
    ["Design", "Split"].includes(mode)
  ) {
    content.push(
      btn(
        editingPath ? "Finish points" : "Edit points",
        safe(() => {
          if (!unlockable(ix, o.id)) throw Error("Unlock the vector first.");
          if (!editingPath) readPath(o);
          editingPath = editingPath ? null : o.id;
          multiple = new Set([o.id]);
          tool = "Select";
          render();
        }),
        "outline",
        "pen",
      ),
    );
    if (editingPath)
      content.push(
        el(
          "p",
          "Drag anchors or round curve handles. Arrow keys nudge a point, Shift moves by ten units.",
          "hint",
        ),
      );
    content.push(
      row(
        cssField("SVG stroke", "stroke"),
        cssField("Stroke width", "stroke-width"),
      ),
      cssField("SVG fill", "fill"),
    );
  }
  if (content.length) panel.append(section("Content", ...content));
  if (o.id && o.attrs["data-instance"]) {
    const slots = slotPanel(styleContext());
    if (slots) panel.append(slots);
    panel.append(variantControls(styleContext()));
  }
  if (o.id && ["Design", "Split"].includes(mode)) {
    const key = o.key || pagePath + "#" + o.id;
    panel.append(
      animationPanel(
        styleContext(),
        motionSettings?.key === key ? motionSettings : null,
        (settings) => {
          motionSettings = settings ? { ...settings, key } : null;
        },
      ),
    );
  }
  panel.append(
    section(
      "Transform",
      row(cssField("X", "left"), cssField("Y", "top")),
      row(cssField("Width", "width"), cssField("Height", "height")),
      row(
        cssField("Rotate", "rotate", "0deg"),
        cssField("Opacity", "opacity", "1"),
      ),
    ),
    section(
      "Appearance",
      cssField("Fill / gradient", "background"),
      row(cssField("Text color", "color"), cssField("Radius", "border-radius")),
      cssField("Border", "border"),
      cssField("Shadow", "box-shadow"),
      cssField("Text shadow", "text-shadow"),
      cssField("Transition", "transition"),
      row(cssField("Font size", "font-size"), cssField("Padding", "padding")),
      cssField("Text align", "text-align", "", [
        "start",
        "center",
        "end",
        "left",
        "right",
        "justify",
      ]),
    ),
    layoutPanel(),
  );
  if (!o.id || o.tag === "body") return;
  panel.append(
    section(
      "Responsive",
      btn("Breakpoint override", breakpointDialog, "outline"),
      ...ix.sheet.nodes
        .filter((n) => n.type === "atrule" && n.name === "media")
        .map((n) => {
          const width = Number(n.params.match(/^\(max-width: (\d+)px\)$/)?.[1]);
          const view = $("canvas").contentWindow;
          const match = view?.matchMedia(n.params).matches;
          return btn(
            (!$("stage").hidden ? (match ? "Active · " : "Inactive · ") : "") +
              n.params,
            () =>
              width >= 200 && width <= 4000
                ? setViewport(width)
                : showSource(CSS, n.source.start.offset, n.source.end.offset),
            "list-item",
          );
        }),
      btn("Edit attributes", attributeDialog, "outline"),
    ),
    section(
      "Object",
      btn(
        "Create component",
        runAction(() => component(files(), selected, pagePath)),
        "list-item",
        "box",
      ),
      ...(multiple.size < 2
        ? [
            btn(
              "Group selected",
              () => groupSelection("free"),
              "list-item",
              "layers",
            ),
          ]
        : []),
      btn("Inspect dependencies", () => setMode("Graph"), "list-item", "graph"),
    ),
  );
}
function newFileDialog(upload) {
  const owner = history,
    base = history.revision;
  let path = upload ? "" : "scripts/module.mjs";
  const field = input("Project path", path, (v) => (path = v.trim())),
    picker = el("input");
  picker.type = "file";
  picker.setAttribute("aria-label", "Local file");
  picker.onchange = () => {
    if (!path && picker.files[0]) {
      path = picker.files[0].name;
      field.querySelector("input").value = path;
    }
  };
  modal(
    upload ? "Import project file" : "Create source file",
    ...(upload ? [picker] : []),
    field,
    btn(
      upload ? "Add file" : "Create file",
      runLibrary(async () => {
        let value = path.toLowerCase().endsWith(".html")
          ? blankPage(path, path)
          : "";
        if (upload) {
          const f = picker.files[0];
          if (!f) throw Error("Choose a local file.");
          if (f.size > maxExpandedBytes) throw Error("File exceeds 16 MB.");
          const bytes = new Uint8Array(await f.arrayBuffer());
          value = binaryMime(path)
            ? bytes
            : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
                bytes,
              );
        }
        if (history !== owner) throw Error("The active project changed.");
        history.checkRevision(base);
        const next = createFile(history.current, path, value);
        history.commit(next);
        $("modal").close();
        refresh();
        setFile(path);
      }),
      "primary",
    ),
  );
}
function fileDialog() {
  const from = Object.hasOwn(files(), file) ? file : pagePath,
    base = history.revision,
    owner = history;
  let path = from;
  const review = (action) =>
    safe(() => {
      history.checkRevision(base);
      const plan = planFileOperation(history.current, action, from, path);
      const list = el("div", null, "stack");
      for (const change of plan.changes)
        list.append(
          el("small", change.file + " · " + change.from + " → " + change.to),
        );
      modal(
        "Review file change",
        el(
          "strong",
          action === "delete" ? "Delete " + from : from + " → " + path,
        ),
        list,
        el(
          "p",
          "Review dynamic URLs, srcset, inline scripts and hosting-specific paths in source. Undo restores the complete change.",
          "hint",
        ),
        btn(
          "Apply file change",
          safe(() => {
            if (owner !== history) throw Error("The active project changed.");
            history.checkRevision(base);
            history.commit(validate(plan.project));
            if (action === "move" && pagePath === from) pagePath = path;
            file = action === "delete" ? pagePath : path;
            $("modal").close();
            refresh();
            if (Object.hasOwn(files(), file)) setFile(file);
          }),
          "primary",
        ),
      );
    });
  modal(
    from,
    input("Destination path", from, (v) => (path = v.trim())),
    btn("Move or rename", review("move"), "outline"),
    btn("Duplicate file", review("duplicate"), "outline"),
    btn("Delete file", review("delete"), "outline"),
  );
}
function pageDialog() {
  let path = "page-2.html";
  modal(
    "Add a page",
    input("Filename", path, (v) => (path = v.trim())),
    btn(
      "Create page",
      safe(() => {
        if (!path.toLowerCase().endsWith(".html"))
          throw Error("Use an HTML filename.");
        history.commit(
          createFile(history.current, path, blankPage(path.slice(0, -5), path)),
        );
        pagePath = file = path;
        selected = "";
        mode = "Design";
        $("modal").close();
        refresh();
      }),
      "primary",
    ),
  );
}
function breakpointDialog() {
  let width = 600,
    prop = "width",
    value = "100%";
  modal(
    "Responsive override",
    input(
      "Maximum viewport width",
      width,
      (v) => (width = Number(v)),
      "number",
    ),
    select(
      "CSS property",
      choices([
        "width",
        "height",
        "display",
        "grid-template-columns",
        "flex-direction",
        "font-size",
        "left",
        "top",
      ]),
      prop,
      (v) => (prop = v),
    ),
    input("CSS value", value, (v) => (value = v)),
    btn(
      "Apply override",
      safe(() => {
        commit(
          breakpointStyle(files(), selected, width, prop, value, pagePath),
        );
        $("modal").close();
      }),
      "primary",
    ),
  );
}
function attributeDialog() {
  openProperties(true);
}
function addIdDialog(o) {
  const revision = history.revision;
  const value = input("HTML ID", uniqueId(ix, o.tag), () => {});
  modal(
    "Add ID",
    value,
    btn(
      "Add ID",
      safe(() => {
        const id = value.lastElementChild.value.trim();
        commit(addLayerID(files(), o.ref, id, pagePath), id, revision);
        $("modal").close();
      }),
      "primary",
    ),
  );
}
function moveLayer(ref, target, zone) {
  const moved = relocate(files(), ref, target, zone, pagePath);
  commit(moved.files, moved.id);
}
function moveDialog() {
  const o = ix.layers.get(selected),
    list = el("div", null, "stack"),
    revision = history.revision;
  for (const dest of ix.layers.values()) {
    if (
      dest.definition ||
      (dest.loc.startOffset >= o.loc.startOffset &&
        dest.loc.endOffset <= o.loc.endOffset)
    )
      continue;
    const zones = dest.tag === "body" ? [] : ["before", "after"];
    if (canContain(dest)) zones.push("inside");
    if (!zones.length) continue;
    list.append(
      el("strong", layerName(dest)),
      row(
        ...zones.map((zone) =>
          btn(
            zone[0].toUpperCase() + zone.slice(1),
            safe(() => {
              history.checkRevision(revision);
              moveLayer(o.ref, dest.ref, zone);
              $("modal").close();
            }),
            "outline",
          ),
        ),
      ),
    );
  }
  modal(
    "Reorder or reparent · " + layerName(o),
    el(
      "p",
      "Moves HTML without changing CSS. Use Layout order or Stacking order to change presentation only.",
      "hint",
    ),
    list,
  );
}
function selectionBoxes() {
  const doc = $("canvas").contentDocument;
  const boxes = [...multiple].map((id) => {
    if (!unlockable(ix, id))
      throw Error("Unlock selected layers before arranging them.");
    const node = doc.getElementById(id);
    if (!node?.getClientRects().length)
      throw Error("Choose visible objects on the canvas.");
    const box = boxOf(node);
    if (box.position !== "absolute")
      throw Error(
        "Arrange freeform objects with absolute positioning. Use layout controls for items in flow.",
      );
    return box;
  });
  if (
    !boxes.length ||
    boxes.some((b) => ix.objects.get(b.id).parent !== object()?.parent)
  )
    throw Error("Select sibling objects.");
  return boxes;
}
function groupSelection(layout) {
  safe(() => {
    const result = groupLayers(files(), selectionBoxes(), layout, pagePath);
    commit(result.files, result.id);
  })();
}
function arrangePanel() {
  const grid = el("div", null, "arrange-grid");
  for (const [name, code] of [
    ["Left", "start-x"],
    ["Center X", "center-x"],
    ["Right", "end-x"],
    ["Top", "start-y"],
    ["Center Y", "center-y"],
    ["Bottom", "end-y"],
    ["Space X", "space-x"],
    ["Space Y", "space-y"],
  ]) {
    const control = btn(
      name,
      safe(() =>
        commit(
          setManyStyles(files(), alignment(selectionBoxes(), code), pagePath),
        ),
      ),
      "outline",
    );
    control.disabled = code.startsWith("space") && multiple.size < 3;
    grid.append(control);
  }
  return section(
    "Arrange · " + multiple.size + " selected",
    grid,
    row(
      btn("Row", () => groupSelection("row"), "outline"),
      btn("Column", () => groupSelection("column"), "outline"),
    ),
    btn("Group selected", () => groupSelection("free"), "list-item", "layers"),
  );
}
function renameDialog() {
  const original = selected,
    path = pagePath,
    base = history.revision;
  let name = original;
  modal(
    "Rename HTML ID",
    input("New HTML ID", name, (value) => (name = value.trim())),
    btn(
      "Review changes",
      safe(() => {
        history.checkRevision(base);
        const plan = planRename(files(), path, original, name);
        reviewRename(plan, path, name, base);
      }),
      "primary",
    ),
  );
}
function reviewRename(plan, path, name, base) {
  const list = el("div", null, "stack");
  for (const change of plan.changes) {
    const source = files()[change.file];
    const line = source.slice(0, change.start).split("\n").length;
    list.append(
      el(
        "p",
        change.file +
          " · line " +
          line +
          " · " +
          source.slice(change.start, change.end) +
          " → " +
          change.text,
        "hint",
      ),
    );
  }
  modal(
    "Review ID rename",
    list,
    ...[...new Set(plan.warnings)].map((w) => el("p", w, "warn")),
    el(
      "p",
      "Review external links and dynamic references separately. The listed source ranges will change together.",
      "hint",
    ),
    btn(
      "Apply rename",
      safe(() => {
        if (pagePath !== path)
          throw Error("The active page changed. Review again.");
        commit(plan.files, name, base);
        multiple = new Set([name]);
        $("modal").close();
        renderLeft();
      }),
      "primary",
    ),
  );
}
function confirmDelete() {
  safe(() => {
    const ref = selected,
      base = history.revision,
      path = pagePath;
    const plan = planDeletion(files(), path, ref);
    const block = plan.records.some((r) => r.action === "block");
    const list = el("div", null, "stack dependency-list");
    list.hidden = true;
    for (const { action, file, start, label } of plan.records) {
      list.append(
        btn(
          (action === "clean"
            ? "Remove"
            : action === "block"
              ? "Blocked"
              : "Keep & review") +
            " · " +
            label +
            " · " +
            file +
            " line " +
            files()[file].slice(0, start).split("\n").length,
          () => {
            $("modal").close();
            showSource(file, start);
          },
          "list-item",
        ),
      );
    }
    const review = btn(
      "Review Dependencies",
      () => {
        list.hidden = !list.hidden;
        review.setAttribute("aria-expanded", String(!list.hidden));
      },
      "outline",
    );
    review.setAttribute("aria-expanded", "false");
    if (!plan.records.length)
      list.append(el("p", "No supported references found.", "hint"));
    function remove(cleanup) {
      return safe(() => {
        if (path !== pagePath) throw Error("Review the current page.");
        history.checkRevision(base);
        commit(plan.apply(cleanup), "", base);
        $("modal").close();
      });
    }
    const summary = plan.records.filter((r) => r.action === "clean").length;
    const cleanup = btn("Delete & Safe Cleanup", remove(true), "primary");
    const only = btn("Delete Element Only", remove(false), "outline");
    cleanup.disabled = only.disabled = block;
    modal(
      "Delete " + layerName(ix.layers.get(ref)) + "?",
      el(
        "p",
        block
          ? "Detach component instances first."
          : "Delete the entire subtree. Safe cleanup removes " +
              summary +
              " related rules, references, listeners or workflows. " +
              (plan.records.length - summary) +
              " items need review. Element only leaves all outside references unchanged.",
        block ? "warn" : "hint",
      ),
      review,
      list,
      row(cleanup, only),
    );
    if (block) review.click();
  })();
}
let boardHeight = 640;
function setViewport(v) {
  responsiveWidth = 0;
  viewport = v;
  factor = 1;
  render();
}
function sizeBoard() {
  const stage = $("stage");
  if (stage.hidden) return;
  scale =
    Math.min(1, Math.max(0.12, (stage.clientWidth - 68) / viewport)) * factor;
  const iframe = $("canvas"),
    box = $("boardBox");
  box.style.transform = "translate(" + panX + "px," + panY + "px)";
  box.style.width = viewport * scale + "px";
  box.style.height = boardHeight * scale + "px";
  iframe.style.width = viewport + "px";
  iframe.style.height = boardHeight + "px";
  iframe.style.transform = "scale(" + scale + ")";
  scheduleHandles();
  $("dims").textContent = viewport + " × " + boardHeight;
  $("zoom").textContent = Math.round(scale * 100) + "%";
  stage.style.backgroundImage = grid ? "" : "none";
  $("devices").replaceChildren(
    ...[
      [960, "Desktop", "laptop"],
      [768, "Tablet", "tablet"],
      [390, "Mobile", "phone"],
    ].map(([w, label, ico]) => {
      const b = btn(
        "",
        () => setViewport(w),
        viewport === w ? "active" : "",
        ico,
      );
      b.title = label;
      b.setAttribute("aria-label", label);
      return b;
    }),
  );
}
const quant = (n) => (snap ? Math.round(n / 8) * 8 : Math.round(n));
let paintRequest;
function scheduleHandles() {
  cancelAnimationFrame(paintRequest);
  paintRequest = requestAnimationFrame(() => {
    if ($("stage").hidden) return;
    const doc = $("canvas").contentDocument,
      base = history.revision;
    sketch.resize(scale, viewport, boardHeight, doc?.defaultView);
    if (drag || tool !== "Select") {
      overlay.replaceChildren();
      return;
    }
    function reset() {
      invalidateCanvas($("canvas"));
      paintCanvas();
      scheduleHandles();
    }
    if (
      editingPath &&
      selected === editingPath &&
      doc?.getElementById(selected)
    ) {
      try {
        const id = selected,
          model = readPath(object()),
          page = pagePath,
          owner = history;
        vectorOverlay(
          overlay,
          doc,
          id,
          model,
          scale,
          safe((index, x, y) => {
            try {
              if (page !== pagePath || owner !== history || id !== selected)
                throw Error("The active path changed.");
              history.checkRevision(base);
              commit(
                pointEdit(files(), id, model, index, x, y, page),
                id,
                base,
              );
            } catch (error) {
              reset();
              throw error;
            }
          }),
          reset,
        );
        return;
      } catch (e) {
        editingPath = null;
        notify(e.message);
        renderInspector();
      }
    }
    handles({
      doc,
      overlay,
      scale,
      ix,
      selected,
      ids: multiple,
      resolveNode: liveLayer,
      touch: (grip, node, id) => wireTouchGrip(grip, node, id, base, reset),
      cancel: reset,
      save: safe((id, props) => {
        try {
          history.checkRevision(base);
          commit(applyGeometry(id, props), id, base);
        } finally {
          reset();
        }
      }),
    });
  });
}
// A separate drag handle keeps one-finger scrolling available on the page.
function wireTouchGrip(grip, node, id, base, reset) {
  const doc = node.ownerDocument,
    box = boxOf(node),
    page = pagePath,
    owner = history;
  const free = ["absolute", "fixed"].includes(box.position);
  grip.setAttribute("aria-label", free ? "Move freely" : "Drag to reorder");
  grip.onpointerdown = (e) => {
    if (!e.isPrimary) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const preview = el("div", null, "touch-preview");
    overlay.append(preview);
    const bounds = overlay.getBoundingClientRect();
    let drop, props;
    grip.onpointermove = (m) => {
      const dx = (m.clientX - e.clientX) / scale,
        dy = (m.clientY - e.clientY) / scale;
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      if (free) {
        props = { left: px(quant(box.x + dx)), top: px(quant(box.y + dy)) };
        Object.assign(node.style, props);
      } else {
        drop = dropAt(
          ix,
          id,
          doc,
          (m.clientX - bounds.left) / scale,
          (m.clientY - bounds.top) / scale,
          (el) => canvasHit($("canvas"), el)?.ref,
        );
        dropIndicator(preview, drop, scale);
      }
    };
    grip.onpointercancel = reset;
    grip.onpointerup = safe(() => {
      try {
        if (page !== pagePath || owner !== history || id !== selected)
          throw Error("The selection changed.");
        history.checkRevision(base);
        if (props) commit(applyGeometry(id, props), id, base);
        else if (drop) moveLayer(id, drop.target, drop.zone);
      } finally {
        reset();
      }
    });
  };
}
function wireCanvas() {
  const doc = $("canvas").contentDocument;
  if (!doc?.body) return;

  doc.documentElement.style.cursor =
    tool === "Select" ? "default" : tool === "Pan" ? "grab" : "crosshair";
  doc.documentElement.style.touchAction = tool === "Select" ? "pan-y" : "none";
  doc.onscroll = scheduleHandles;
  doc.onkeydown = (e) => {
    if (tool === "Pen" && e.key === "Enter") sketch.submit();
    if (e.key === "Escape") pickTool("Select");
  };
  doc.onsubmit = (e) => e.preventDefault();
  doc.ondragover = (e) => e.preventDefault();
  doc.ondrop = safe((e) => {
    e.preventDefault();
    const k = e.dataTransfer.getData("text/x-forma-tool");
    if (tools[k]) {
      const r = addObject(
        files(),
        k,
        {
          x: quant(e.clientX + doc.defaultView.scrollX),
          y: quant(e.clientY + doc.defaultView.scrollY),
        },
        undefined,
        pagePath,
      );
      commit(r.files, r.id);
    }
  });
  doc.ondblclick = safe((e) => {
    if (tool !== "Select" || ix.issues.length) return;
    // Pointer capture retargets the click to the document element.
    const hit = canvasHit(
      $("canvas"),
      doc.elementFromPoint(e.clientX, e.clientY),
    );
    if (!hit || hit.node === doc.body || !unlockable(ix, hit.ref)) return;
    const node = hit.node;
    const owner = history,
      base = history.revision,
      page = pagePath,
      id = hit.ref;
    editOnCanvas(
      $("boardBox"),
      node,
      ix.layers.get(id),
      scale,
      safe((value) => {
        if (owner !== history || pagePath !== page)
          throw Error("The project changed during text editing.");
        commit(changeText(files(), id, value, page), id, base);
      }),
    );
  });
  doc.onpointerdown = (e) => {
    if (mobile.matches) closeDrawers();
    const editing = $("boardBox").querySelector(".canvas-text");
    if (editing) {
      editing.blur();
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    const { node: hit, ref: id } = canvasHit($("canvas"), e.target) || {};
    if (tool === "Pan") {
      drag = {
        kind: "pan",
        startX: e.screenX,
        startY: e.screenY,
        x: panX,
        y: panY,
      };
      doc.documentElement.setPointerCapture(e.pointerId);
      return;
    }
    if (ix.issues.length) {
      notify("Resolve the source conflict first.");
      return;
    }
    if (["Freehand", "Pen"].includes(tool)) {
      sketch.start(e, tool, doc);
      return;
    }
    if (tool === "Select") {
      if (!id || hit === doc.body) {
        pick(ix.layerRefs.get(ix.body) || "");
        return;
      }
      const style = doc.defaultView.getComputedStyle(hit);
      let moving;
      if (!e.shiftKey && !e.altKey && multiple.has(id) && multiple.size > 1) {
        try {
          moving = selectionBoxes().map((box) => ({
            ...box,
            node: doc.getElementById(box.id),
          }));
        } catch (error) {
          notify(error.message);
          return;
        }
      }
      drag = {
        moving,
        kind:
          !moving &&
          !e.altKey &&
          !["absolute", "fixed"].includes(style.position)
            ? "reorder"
            : "move",
        id,
        startX: e.clientX,
        startY: e.clientY,
        x: parseFloat(style.left) || 0,
        y: parseFloat(style.top) || 0,
        w: boxOf(hit).w,
        h: boxOf(hit).h,
        guides: moveGuides(hit, doc, moving ? multiple : null),
        resize: e.altKey,
        locked: !unlockable(ix, id) || e.pointerType === "touch",
        hit,
        extend: e.shiftKey,
      };
    } else drag = { kind: "draw", startX: e.clientX, startY: e.clientY, tool };
    drag.revision = history.revision;
    drag.page = pagePath;
    doc.documentElement.setPointerCapture(e.pointerId);
  };
  doc.onpointermove = (e) => {
    if (!drag) return;
    const d = drag,
      dx = e.clientX - d.startX,
      dy = e.clientY - d.startY;
    if (d.kind === "pan") {
      panX = d.x + e.screenX - d.startX;
      panY = d.y + e.screenY - d.startY;
      sizeBoard();
      return;
    }
    if (d.kind === "draw") {
      if (!d.ghost) {
        d.ghost = doc.createElement("div");
        doc.body.append(d.ghost);
      }
      Object.assign(d.ghost.style, {
        pointerEvents: "none",
        position: "absolute",
        left: Math.min(e.clientX, d.startX) + doc.defaultView.scrollX + "px",
        top: Math.min(e.clientY, d.startY) + doc.defaultView.scrollY + "px",
        width: Math.abs(dx) + "px",
        height: Math.abs(dy) + "px",
        border: "1px solid #7354cb",
        background: "#7856cf24",
      });
    } else if (!d.locked) {
      if (!d.preview && Math.abs(dx) + Math.abs(dy) < 4) return;
      d.preview = true;
      if (d.kind === "reorder") {
        d.drop = dropAt(
          ix,
          d.id,
          doc,
          e.clientX,
          e.clientY,
          (el) => canvasHit($("canvas"), el)?.ref,
        );
        dropIndicator(overlay, d.drop, scale);
        return;
      }
      invalidateCanvas($("canvas"));
      if (d.resize) {
        d.hit.style.width = Math.max(8, d.w + dx) + "px";
        d.hit.style.height = Math.max(8, d.h + dy) + "px";
      } else {
        const delta = moveDelta(d, dx, dy, snap && !e.ctrlKey, overlay, scale);
        for (const b of d.moving || [{ ...d, node: d.hit }]) {
          b.node.style.left = px(b.x + delta.x);
          b.node.style.top = px(b.y + delta.y);
        }
      }
    }
  };
  doc.onpointercancel = () => {
    if (drag?.preview) invalidateCanvas($("canvas"));
    drag?.ghost?.remove();
    drag = null;
    scheduleHandles();
    paintCanvas();
  };
  doc.onpointerup = (e) => {
    const d = drag;
    drag = null;
    if (!d || d.kind === "pan") return;
    const dx = e.clientX - d.startX,
      dy = e.clientY - d.startY;
    safe(() => {
      history.checkRevision(d.revision);
      if (d.page !== pagePath)
        throw Error("The active page changed during the gesture.");
      if (d.kind === "draw") {
        const box = {
          x: quant(Math.min(e.clientX, d.startX) + doc.defaultView.scrollX),
          y: quant(Math.min(e.clientY, d.startY) + doc.defaultView.scrollY),
        };
        if (Math.abs(dx) + Math.abs(dy) > 8) {
          box.w = Math.max(4, quant(Math.abs(dx)));
          box.h = Math.max(3, quant(Math.abs(dy)));
        }
        const r = addObject(files(), d.tool, box, undefined, pagePath);
        tool = "Select";
        multiple = new Set([r.id]);
        commit(r.files, r.id);
      } else if (d.locked || Math.abs(dx) + Math.abs(dy) < 4)
        pick(d.id, d.extend);
      else if (d.kind === "reorder") {
        if (d.drop) moveLayer(d.id, d.drop.target, d.drop.zone);
        else pick(d.id);
      } else {
        const delta = moveDelta(d, dx, dy, snap && !e.ctrlKey, overlay, scale);
        if (d.moving) {
          const changes = d.moving.map((b) => [
            b.id,
            { left: px(b.x + delta.x), top: px(b.y + delta.y) },
          ]);
          commit(setManyStyles(files(), changes, pagePath));
          return;
        }
        const style = d.resize
          ? {
              width: Math.max(8, quant(d.w + dx)) + "px",
              height: Math.max(8, quant(d.h + dy)) + "px",
            }
          : { left: px(d.x + delta.x), top: px(d.y + delta.y) };

        multiple = new Set([d.id]);
        commit(applyGeometry(d.id, style), d.id);
      }
    })();
    d.ghost?.remove();
    if (d.hit?.isConnected) paintCanvas();
    scheduleHandles();
  };
}
function showSource(path, start, end = start) {
  setFile(path);
  editor.highlight(start, end);
  editor.focus();
}
function renderLogic(editAt) {
  const owner = history,
    revision = history.revision,
    page = pagePath;
  const openBlocks = (path) => {
    blocksState = { file: path, route: [], expanded: new Set() };
    renderLogic();
  };
  const context = {
    blocks: () => openBlocks(/\.m?js$/i.test(file) ? file : JS),
    panel: $("special"),
    inspector: $("inspector"),
    ix,
    files: files(),
    selected: ix.objects.has(selected) ? selected : "",
    editAt,
    runtime,
    test: (next) => preview(pagePath, next),
    source: (start, end) => showSource(JS, start, end),
    canvas: () => setMode("Design"),
    commit: (next, id = selected) => {
      if (owner !== history || page !== pagePath)
        throw Error("Reopen the interaction on the current page.");
      commit(next, id, revision);
      if (id) multiple = new Set([id]);
    },
  };
  if (blocksState) {
    blocksUI({
      ...context,
      state: blocksState,
      workflows: () => openInteraction(),
      reveal: (...args) => {
        blocksState = null;
        showSource(...args);
      },
      reload: openBlocks,
    });
  } else logicPanel(context);
}
function renderGraph() {
  const p = $("special"),
    all = edges(ix);
  p.replaceChildren(el("h2", "Relationships"));
  const ids = [...ix.objects.keys()];
  p.append(
    select(
      "Explore from",
      [["", "All relationships"], ...choices(ids)],
      ix.objects.has(selected) ? selected : "",
      (id) => pick(id),
    ),
  );
  let visible = all;
  if (ix.objects.has(selected)) {
    const reach = (back) => {
      const graph = new Map();
      for (const r of all) {
        const a = back ? r.to : r.from,
          b = back ? r.from : r.to;
        if (!graph.has(a)) graph.set(a, []);
        graph.get(a).push(b);
      }
      const seen = new Set([selected]),
        queue = [selected];
      while (queue.length) {
        for (const b of graph.get(queue.pop()) || []) {
          if (seen.has(b)) continue;
          seen.add(b);
          queue.push(b);
        }
      }
      return seen;
    };
    const out = reach(false),
      inc = reach(true);
    visible = all.filter((r) => out.has(r.from) || inc.has(r.to));
  }
  const list = el("div");
  for (const r of visible) {
    const line = el("div", null, "connection"),
      jump = (id) => (ix.objects.has(id) ? pick(id) : setFile(r.file, r.at));
    line.append(
      btn(r.from, () => jump(r.from)),
      el("span", "── " + r.kind + " →"),
      btn(r.to, () => jump(r.to)),
      btn("View source", () => setFile(r.file, r.at), "outline"),
    );
    list.append(line);
  }
  p.append(
    section(
      "Static references",
      visible.length
        ? list
        : el(
            "p",
            "Relationships appear as you add objects, CSS rules and workflows.",
            "hint",
          ),
    ),
  );
}
function travel(back) {
  const change = selectionTransitions.get(
    back ? history.current : history.future.at(-1),
  );
  const restore =
    change?.page === pagePath &&
    selected === (back ? change.after : change.before);
  if (back) history.undo();
  else history.redo();
  if (restore) {
    selected = back ? change.before : change.after;
    multiple = new Set(selected ? [selected] : []);
  }
  refresh(!restore);
}
function undo() {
  travel(true);
}
function redo() {
  travel(false);
}
function newDialog() {
  let name = "Untitled project",
    type = "Website";
  modal(
    "New project",
    input("Project name", name, (v) => (name = v.trim() || "Untitled project")),
    select(
      "Target",
      choices(["Website", "Web application", "PWA", "Mobile application"]),
      type,
      (v) => (type = v),
    ),
    btn(
      "Create blank project",
      runLibrary(() => openNew(createProject(name, type, runtime))),
      "primary",
    ),
  );
}
function legacyBackupAction() {
  try {
    if (!(legacyKey in localStorage)) return [];
    return [
      btn(
        "Download pre-upgrade save",
        safe(() => {
          const raw = localStorage.getItem(legacyKey);
          if (raw === null) throw Error("The old save is no longer available.");
          download("forma-legacy-save.json", raw, "application/json");
        }),
        "outline",
      ),
    ];
  } catch {
    return [];
  }
}
function projectMenu() {
  modal(
    "Project settings",
    input("Name", history.current.name, (v) => {
      history.commit({
        ...history.current,
        name: v.trim() || "Untitled project",
      });
      refresh();
    }),
    ...(!ix.issues.length && [...ix.objects.values()].some((o) => !o.key)
      ? [
          btn(
            "Assign stable object keys to this page",
            safe(() => {
              commit(adoptKeys(files(), pagePath));
              $("modal").close();
              notify("Object keys assigned. Undo restores the original HTML.");
            }),
            "outline",
          ),
        ]
      : []),
    ...(autosave
      ? [
          btn("Project library", dialogs.projects, "outline"),
          btn("Version history", dialogs.versions, "outline"),
          btn("Duplicate project", runLibrary(saveCopy), "outline"),
          ...(autosave.error
            ? [
                btn(
                  autosave.error instanceof SaveConflict
                    ? "Resolve save conflict"
                    : "Retry save",
                  autosave.error instanceof SaveConflict
                    ? conflictDialog
                    : runLibrary(async () => {
                        await autosave.retry();
                        $("modal").close();
                      }),
                  "primary",
                ),
              ]
            : []),
        ]
      : []),
    ...legacyBackupAction(),
    btn("New project", newDialog, "outline"),
    btn("Open ZIP", () => $("fileInput").click(), "outline"),
    btn("Export project", exportProject, "primary"),
  );
}
async function exportProject() {
  try {
    const data = await archive(history.current);
    download(
      (history.current.name || "project") + ".zip",
      data,
      "application/zip",
    );
    notify("Project ZIP exported.");
  } catch (e) {
    notify(e.message);
  }
}
$("fileInput").onchange = runLibrary(async (e) => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > maxArchiveBytes) throw Error("Archive exceeds 8 MB.");
    const bytes = await f.arrayBuffer();
    await openNew(
      /\.html?$/i.test(f.name)
        ? openHTML(f.name, bytes)
        : await openArchive(bytes),
    );
    notify("Project opened.");
  } finally {
    e.target.value = "";
  }
});
let previewPage = HTML,
  previewFiles;
function enablePreview(frame) {
  if (frame !== previewFrame) return;
  frame.inert = false;
  frame.setAttribute("aria-busy", "false");
}
function preview(path = pagePath, candidate = files()) {
  const issues = analyze(candidate, path).issues;
  if (issues.length)
    return notify("Repair the source before running this page. " + issues[0]);
  const frame = el("iframe");
  frame.title = "Running application";
  // An iframe can paint its buttons before deferred scripts attach handlers.
  frame.inert = true;
  frame.setAttribute("aria-busy", "true");
  frame.addEventListener("load", () => enablePreview(frame), { once: true });
  frame.setAttribute("sandbox", "allow-scripts");
  const warnings = [];
  const doc = new DOMParser().parseFromString(
    previewDocument(candidate, path, warnings),
    "text/html",
  );
  previewFrame = frame;
  previewFiles = candidate;
  previewPage = path;
  const logger = doc.createElement("script");
  logger.textContent =
    "for(const k of ['log','warn','error']){const f=console[k];console[k]=(...args)=>{parent.postMessage({formaLog:k+' · '+args.map(String).join(' ')},'*');f.apply(console,args)}};window.addEventListener('error',e=>parent.postMessage({formaLog:e.message},'*'));";
  logger.textContent +=
    "globalThis.formaWorkflowTrace=t=>parent.postMessage({formaTrace:[t.instance,t.source,t.event,'→',t.target,t.action,t.iteration+'/'+t.repeat,t.variable?t.scope+' · '+t.variable+' '+t.previous+' → '+t.value:''].filter(Boolean).join(' ')},'*');";
  logger.textContent +=
    "document.addEventListener('DOMContentLoaded',()=>parent.postMessage({formaReady:true},'*'),{once:true});";
  doc.head.querySelector("meta[http-equiv]").after(logger);
  const logs = el("div", null, "console");
  logs.id = "console";
  const trace = el("details", null, "trace");
  const events = el("div", null, "console");
  events.id = "workflowTrace";
  trace.append(el("summary", "Workflow trace"), events);
  for (const warning of warnings) logs.append(el("p", warning));
  const nav = doc.createElement("script");
  nav.textContent =
    "document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(!a)return;const path=a.getAttribute('href');if(path.startsWith('#'))return;e.preventDefault();parent.postMessage({formaPage:path},'*')});";
  if (doc.querySelector("form")) {
    nav.textContent += "\n" + previewForms;
    logs.append(
      el(
        "p",
        "Preview dispatches local submit events for submit buttons. Network submission is disabled.",
      ),
    );
  }
  doc.body.append(nav);
  frame.srcdoc = "<!doctype html>" + doc.documentElement.outerHTML;
  modal(
    candidate === files() ? "Live preview" : "Test workflow · unsaved changes",
    frame,
    logs,
    trace,
  );
}
$("modal").addEventListener("close", () => {
  if ($("modal").open) return;
  previewFiles = undefined;
  previewFrame = undefined;
  $("modalContent").replaceChildren();
});
window.addEventListener("message", (e) => {
  if (e.source !== previewFrame?.contentWindow || !$("modal").open) return;
  if (e.data?.formaReady === true) enablePreview(previewFrame);
  if (typeof e.data?.formaPage === "string") {
    const path = resolveFile(previewPage, e.data.formaPage);
    if (
      path &&
      Object.hasOwn(previewFiles, path) &&
      path.toLowerCase().endsWith(".html")
    ) {
      safe(preview)(path, previewFiles);
    } else
      notify(
        "Preview supports local project pages. External links run in exported apps.",
      );
  }
  if (typeof e.data?.formaTrace === "string") {
    const panel = $("workflowTrace");
    if (panel) {
      if (panel.childElementCount >= 100) panel.firstElementChild.remove();
      panel.append(el("p", e.data.formaTrace.slice(0, 1000)));
      panel.scrollTop = panel.scrollHeight;
    }
  }
  if (typeof e.data?.formaLog === "string") {
    const panel = $("console");
    if (panel && panel.childElementCount < 100)
      panel.append(el("p", e.data.formaLog.slice(0, 1000)));
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && autosave?.dirty)
    autosave.flush().catch(() => {});
});
window.addEventListener("beforeunload", (e) => {
  if (autosave?.dirty || (!autosave && history.revision)) {
    e.preventDefault();
    e.returnValue = "";
  }
});
function setup() {
  $("audit").onclick = safe(() => showAudit(ix, showSource));
  updateIndex();
  $("undo").innerHTML = icon("undo");
  $("redo").innerHTML = icon("redo");
  $("run").innerHTML = icon("play") + " Preview";
  $("export").innerHTML = icon("export") + " Export";
  $("undo").onclick = undo;
  $("redo").onclick = redo;
  $("run").onclick = safe(() => preview());
  $("export").onclick = exportProject;
  $("newProject").onclick = newDialog;
  $("projectName").onclick = projectMenu;
  $("openFile").onclick = () => $("fileInput").click();
  $("minus").onclick = () => {
    factor = Math.max(0.3, factor / 1.2);
    sizeBoard();
  };
  $("plus").onclick = () => {
    factor = Math.min(4, factor * 1.2);
    sizeBoard();
  };
  $("zoom").onclick = () => {
    factor = 1;
    panX = panY = 0;
    sizeBoard();
  };
  $("split").onclick = () => setMode(mode === "Split" ? "Design" : "Split");
  for (const [id, width] of [
    ["left", leftWidth],
    ["right", rightWidth],
  ]) {
    const side = $(id);
    const grip = el("div", null, "panel-grip " + id + "-grip");
    grip.tabIndex = 0;
    grip.setAttribute("role", "separator");
    grip.setAttribute("aria-label", "Resize " + id + " panel");
    grip.setAttribute("aria-orientation", "vertical");
    const resize = (w) => {
      if (!side.classList.contains("collapsed"))
        document
          .querySelector("main")
          .style.setProperty("--" + id, Math.max(125, Math.min(420, w)) + "px");
    };
    grip.onkeydown = (e) => {
      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        resize(
          side.offsetWidth +
            (e.key === "ArrowLeft" ? -8 : 8) * (id === "left" ? 1 : -1),
        );
      }
    };
    grip.onpointerdown = (e) => {
      grip.setPointerCapture(e.pointerId);
      const start = e.clientX,
        initial = side.offsetWidth;
      grip.onpointermove = (m) =>
        resize(initial + (m.clientX - start) * (id === "left" ? 1 : -1));
    };
    grip.onlostpointercapture = () => {
      grip.onpointermove = null;
    };
    side.append(grip);
    $(id + "Hide").onclick = () => {
      if (mobile.matches && side.classList.contains("drawer-open")) {
        closeDrawers();
        return;
      }
      const collapsed = side.classList.toggle("collapsed");
      document
        .querySelector("main")
        .style.setProperty("--" + id, (collapsed ? 28 : width) + "px");
      $(id + "Hide").setAttribute(
        "aria-label",
        (collapsed ? "Expand " : "Collapse ") + id + " panel",
      );
      sizeBoard();
    };
  }
  mobilePanels((t) => {
    tab = t;
    renderLeft();
  });
  $("canvas").onload = () => {
    paintCanvas();
    wireCanvas();
  };
  $("canvas").srcdoc = designDocument;
  new ResizeObserver(() => {
    if (["Design", "Split"].includes(mode)) sizeBoard();
  }).observe($("stage"));
  // A local CodeMirror undo must never split an HTML/CSS/JS transaction.
  $("editor").addEventListener(
    "keydown",
    (e) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        !["z", "y"].includes(e.key.toLowerCase())
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey || e.key.toLowerCase() === "y") redo();
      else undo();
    },
    true,
  );
  window.addEventListener("keydown", (e) => {
    if (
      document.querySelector("dialog[open]") ||
      e.target.closest("input,textarea,select,[contenteditable]")
    )
      return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "d" &&
      ix.objects.has(selected) &&
      object().tag !== "body"
    ) {
      e.preventDefault();
      runAction(() => duplicate(files(), selected, pagePath))();
    }
    if (e.key === "F2" && !e.defaultPrevented && selected && tab === "Layers") {
      e.preventDefault();
      document.querySelector(".layer-tree")?.renameSelected();
    }
    if (
      e.key === "Delete" &&
      ix.layers.has(selected) &&
      object().tag !== "body"
    )
      confirmDelete();
    if (e.key === "Escape") pickTool("Select");
    if (e.key === "Enter" && tool === "Pen") sketch.submit();
  });
  render();
  if (loadError) notify(loadError);
}
async function start() {
  try {
    library = await openLibrary();
    let preferred;
    try {
      preferred = sessionStorage.getItem(tabKey);
    } catch {}
    activate(
      await library.resume(preferred, (first) =>
        first ? legacyProject() : blank(),
      ),
      true,
    );
    dialogs = libraryDialogs({
      library,
      current: () => autosave,
      run: runLibrary,
      activate,
      blank,
      restore(project) {
        history.commit(project);
        refresh();
      },
      notify,
    });
  } catch (error) {
    try {
      history = new History(legacyProject());
    } catch {}
    loadError =
      "Local project storage could not be opened. Export edits as a ZIP. " +
      error.message;
    storageStatus("Unsaved · export ZIP");
  }
  setup();
}
start();
