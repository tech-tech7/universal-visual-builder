# Universal Visual Application Builder

## Source and transactions

A project contains UTF-8 source files and binary assets keyed by canonical, project-relative paths. HTML, CSS and JavaScript are authoritative, including comments and formatting. A parser index holds HTML element ranges and parentage from parse5, stylesheet rules from PostCSS and JavaScript syntax from Acorn. The index is derived after each edit. A visual command reads the current index and patches a bounded source range. Undo stores the complete transaction across affected files. Source drafts, including invalid drafts, can be saved. Visual tools suspend on parse conflicts until the user repairs the source or undoes the change.

HTML IDs join authored styles, interactions and dependencies. Duplicate IDs within one source document create a conflict. Unidentified and implied nodes are preserved. Visual text replacement is limited to leaf elements. Style controls edit a supported, unique ID rule. Custom rules and code remain independently editable. Components use native HTML templates and a small exported hydration function. Workflows use editable JavaScript configuration plus a readable event dispatcher. Visual controls read literal workflow properties, named function references and a bounded set of action statements. Dynamic logic stays in the code editor.

## Execution boundaries

The canvas uses a script-disabled design document. It projects a restricted HTML tree and stylesheet into a sandboxed iframe. An independent preview runs user scripts with an opaque origin and a content security policy. Only the preview can execute project code. The export contains ordinary files with relative links. Production deployment publishes the builder itself as static assets. Third-party credentials, authentication, database access and AI provider calls require a separate server-side adapter. Future adapters should expose authenticated operations, validate inputs and load secrets from the server environment.

## Subsystems and verification milestones

1. Source indexing and editing. Test object creation, range edits, nested containers, duplicate IDs, unsupported mixed content, source selection, CSS overrides and preservation of custom code.
2. Program and component model. Test literal workflow parsing, readable runtime behavior, component instantiation and dependency edges. Hard problems include opaque JavaScript, dynamic selectors and identity across cloned subtrees.
3. Project lifecycle. Verify atomic undo, redo, autosave, reopening and ZIP export/import. Sandboxed preview and standalone export should agree for supported projects.
4. Editor. Connect drawing, the inspector, layers, code, relationships and workflow controls to those same transactions. Validate an end-to-end browser editing cycle and run an exported app separately.
5. Deployment. Build with relative asset paths, publish the static editor and check the release. Subsequent milestones extend the supported syntax, multi-file resolution, advanced component contracts, backend connectors, AI proposals and native packaging.

## Evolution

Adapters for additional languages must define parsing, supported mutations, diagnostics, dependencies and emission tests. A future service layer can handle GitHub OAuth, encrypted secrets and deploy jobs. AI proposals should enter through the same reviewable multi-file transactions. Native targets need platform-specific build and device tests. Each extension must preserve opaque code through round trips.

## Document identity and source scope

The primary key for a tracked object is its HTML file path plus its `data-forma-key`. The editable HTML ID remains the address used by CSS and the exported runtime. A template definition and each instance host have separate keys. Instances render the definition in their own shadow root. This release indexes source nodes, including nodes inside templates. It does not assign a separate editable source location to every runtime shadow clone.

Each visual command takes the actual page path and a snapshot of the real file map. parse5 indexes are cached against the exact source text and document path. The active document supplies local ranges and a project-wide index supplies the pages containing each HTML ID. Generated IDs skip occupied IDs across pages and simple selectors in the shared stylesheet. Independently authored pages can still reuse an ID. The single-object style, breakpoint and workflow commands reject shared-ID edits with the conflicting filenames. This is conservative for imported documents using a different stylesheet or script. Explicit source edits retain normal web semantics.

New objects, duplicates, templates and instance hosts receive keys. A source rename that preserves the key retains selection. Replacing a tracked node with a differently keyed node clears selection. Assigning keys to legacy objects is a reversible range edit in Project settings. Reading a saved project or ZIP leaves its HTML untouched. A duplicate or empty key within one page is a source conflict.

## Drafts and atomic edits

Visual operations validate the active page, stylesheet and application script before committing their candidate file set to History. A failed operation changes neither the project nor undo history. Source edits use a separate entry point on the same History object so authors can keep invalid text. Each commit, undo and redo advances a session revision. Asynchronous formatting and pointer gestures check the revision captured when work began.

The authoritative draft is always in `files[path]`. The optional `recovery[path]` field stores the previous parseable source when an edit first makes that file invalid. Repeated invalid edits retain this checkpoint. Repairing the draft clears it. The design projection can substitute checkpoints for the active HTML and CSS or JavaScript files with recoverable drafts while source editing continues. A page without a usable checkpoint has an empty design view and an actionable diagnostic. Preview validates the active document and primary stylesheet and script. Other linked resources report parsing or loading diagnostics. Parseability does not guarantee runtime behavior.

Local saves and project ZIP metadata carry these optional checkpoints. ZIP application files contain the author's current draft verbatim. Older version-one projects open without conversion. A checkpoint restores one file in a new, undoable transaction. Source files, checkpoints, undo history, selection and runtime state have distinct lifetimes. Undo history is still session-local.

## Supported reference refactoring

Rename ID produces a reviewable plan against one history revision. Each change records the real file and source offsets. parse5 resolves local ID-reference attributes and anchor fragments, including relative links from other pages. The CSS grammar already used by CodeMirror locates ID-selector tokens inside the primary stylesheet. Acorn locates literal workflow endpoints and direct document lookups in app.js. The planner rejects ambiguous shared-resource edits and matching DOM lookups when it detects a local binding of document. Applying the plan validates each changed HTML document and commits all files together.

This command supports simple, unescaped ID names on document elements, templates and instance hosts. CSS attribute selectors, CSS asset URLs, inline scripts or styles, additional scripts or stylesheets, external links, computed JavaScript and IDs inside template content need manual review. Source edits remain literal author edits. The delete command checks both workflow endpoints across the selected subtree, literal lookups in app.js and external consumers of a template. Opaque workflow arrays require source review. CSS rules are retained after deletion.

## Project library and durable revisions

IndexedDB schema 1 uses four object stores. A project record contains its identity, current revision, concurrency token and Trash state. A version record carries project metadata and a manifest mapping paths to immutable file revisions. A content record holds one file and its optional recovery source. The settings store remembers the last project opened. A sessionStorage hint lets each tab resume its own project. Runtime state and the editor's undo stack remain session-local.

Autosave batches edits in a 120 ms window and drains newer edits that arrive during a write. A single read/write transaction compares the project token, stores changed files, writes the version manifest and advances the project head. Aborting rolls back the complete operation. Unchanged files are shared. Retention keeps the newest 20 saves plus named revisions, and removes file records only after their last retained reference is gone. A restore makes a new head. Moving a project to Trash also invalidates stale writers.

First-time library initialization and legacy adoption run in one transaction, including when two tabs start together. The old localStorage entry is preserved. When IndexedDB cannot open, the editor supports in-memory editing and ZIP export. Quota and conflict failures keep the dirty draft accessible. An abrupt process exit can lose edits made after the last successful database commit. Storage remains device- and browser-specific.

## Phase 1 release coverage and remaining work

The verified browser scenarios start with blank projects. One builds and renames an interactive counter, creates component instances, saves and reloads, imports its ZIP and runs the exported files in a fresh browser context. Another draws buttons on two pages, reuses an authored ID, checks shared CSS protection, undoes and redoes a multi-file change, and repairs a persistent invalid draft. Unit tests cover legacy key adoption, bounded source edits, template references, shared resources, source-preserving rename round trips and stale revision rejection.

The nested-site browser scenario imports a two-page project, renders linked CSS and an image, repairs a secondary stylesheet, moves a binary through the explorer, checks multi-file undo and redo, imports another asset and edits HTML through its inspector. After durable save and reload it follows relative links and executes static imports, re-exports and a literal dynamic import in the opaque preview and in the independently hosted ZIP.

Remaining Phase 1 work includes a persistent dependency index for larger projects, broader reference coverage (including manifests and SVG) and browser coverage beyond Chromium. Instance counters are now isolated in the current runtime. Persistent cross-page state, dynamic component registration and full component contracts remain open. Full accessibility, device, component-state stress and large-project latency suites, plus the four larger acceptance applications, remain open.

Storage regressions cover one-time concurrent initialization, independent projects, stale writer rejection, draft recovery, transaction rollback, retry, snapshot pruning and removal of trashed projects. The browser suite exercises migration, conflict-copy recovery, switching, duplicate projects, Trash, restoring revisions and reopening a draft. A disk-backed Chromium profile with an enforced storage quota verifies that a rejected write leaves the draft exportable and that retry persists it after the quota is restored.

## File identity, projections and refactoring

The IndexedDB schema remains at version 1. Each content record stores either a source string or a structured-cloned Uint8Array under the existing content field. Old manifests already identify files by path. Opening a legacy project leaves its stored revisions intact. Directories are inferred from paths. New or changed files enter the same History and durable revision system as other edits. Binary files have a download view.

The path resolver validates project-relative names and resolves URLs from the referring file. The root editor entry points stay fixed. The archive reader checks names, duplicate and conflicting entries, sizes and entry counts before materializing files. It rejects encrypted entries, symlinks and ambiguous archives, checks CRCs and enforces output bounds while decompressing. Text decoding is fatal on invalid UTF-8 and retains a byte-order mark. ZIPs contain independently usable application bytes and an optional root project.json carrying editor metadata. Recovery exports can exceed the importer’s size limits.

A file-operation plan parses HTML, CSS values and module specifiers against one revision. Moving a file updates both incoming static references and outgoing relative paths. Copying a source rebases its links and retargets explicit references to itself. Confirmed consumers and affected recovery checkpoints protect deletion. Applying the reviewed plan checks the revision before committing. Dynamically constructed paths and other unsupported references stay in the authored source. Empty directories and whole-folder moves are outside this file contract.

Design and preview build transient projections. Linked CSS and plain or media-qualified CSS imports resolve relative to their source paths. Binary images become data URLs in the isolated document. Preview maps module paths to generated data URLs through a native import map. Shared modules and cycles retain their identity within a preview run. Depth and expanded-output budgets cap resource projection. The editor never writes projected URLs to project files. Existing sandbox and CSP policies continue to govern resource loading. Preview URLs are synthetic, so import.meta.url, location-dependent logic and service workers need verification on a static host. Script execution still has no hard time limit within its isolated frame.

## Workflow transactions and runtime scope

Acorn supplies the literal workflows array, its property and endpoint ranges, top-level function declarations and comment ranges. A named action is an ordinary JavaScript function reference in the run property. The function editor recognizes direct assignments on source or target for text, input values, colors and visibility, plus focus calls. A function with the expected parameters and an opaque body remains callable. A computed workflow array stays source-only. A proposal edits individual changed fields, adds missing properties and splices separators with token offsets. A changed visual function regenerates its supported body after checking the other connected workflows in their owning documents. Comments inside the function disable regeneration. Arbitrary callers outside the array require manual review.

The same source transaction powers **Test workflow** and the committed action. Testing passes the candidate files directly to the isolated preview and keeps that snapshot for local navigation. Only the save action writes History. Generated project files include the dispatcher, so exported apps execute independently. Updating a legacy runtime requires explicit selection and an exact SHA-256 match with the previous stock file. Unknown runtimes retain their code. New projects include a rule for the HTML hidden attribute.

The dispatcher registers handlers in the document and each mounted shadow root. It checks event origin before lookup and resolves targets locally first. Non-bubbling pointer entry and exit use capture. A WeakMap associates numeric state with a document, component root or individual source. Conditions use the previous number, then arithmetic updates it, then the action receives the result. Loading the document resets this state. Mounting new shadow roots after dispatch setup needs explicit integration.

CodeMirror offsets account for CRLF pairs. Incremental source edits preserve line breaks outside the changed ranges. Keyboard undo and redo in Code use the project transaction stack. The script-disabled canvas reuses its projection while markup, styles and media stay identical. Selection uses a separate outline rule. Changes to projected files still rebuild the design DOM. The editor recovers a tracked selection by key after a temporary parse failure.

Chromium acceptance checks cover keyboard-activating a converted shape, testing uncommitted changes, binding two controls to one function, editing it in source and visually, live input, pointer entry, workflow removal, undo and redo, and running the saved export. A second scenario upgrades and undoes a legacy runtime, then exercises two independent instances in preview and standalone export.
