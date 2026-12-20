# Changelog

## Source properties, safe deletion and structural editing

- Added grouped CSS declarations with independent switches, per-occurrence editing, source navigation and persistent disabled values in stylesheets, style tags and inline styles.
- Added dependency review and two deletion modes. Eligible cleanup and subtree removal share one undo record. Shared rules, uncertain scripts and component consumers have explicit safeguards.
- Added a shared color picker for individual literals in compound CSS, HTML and SVG values, with live preview, alpha, HEX, RGB and HSL controls.
- Made body and supported SVG shapes selectable. Added attribute editing, switches and deletion. Separated body projection from artboard sizing.
- Added desktop and touch HTML reordering, destination indicators, reparenting without CSS rewrites, flex/grid order and stacking order.
- Added inline ID editing in Layers, conflict suggestions and broader reviewed HTML, CSS, JavaScript and SVG reference updates.
- Added automated source, ZIP, persistence, desktop and touch regressions and a live release check for Pages.

## Select nested HTML without IDs

- Select and edit supported elements from pasted HTML on the canvas, in Layers or from Code. Use the selection path to reach enclosing cards and containers. No IDs are added on selection.
- Added mobile panel buttons, vertical page scrolling, searchable layer text and on-demand ID assignment. Individual text, class and appearance edits work without an ID.
- Restored design projection of quotations, table headers, disclosures, fieldsets and legends. Added touch, save, undo and export coverage for a nested article page.

## Source-backed JavaScript blocks and precise visual edits

- Added an Acorn tree and reviewed range edits for classic scripts, ES modules and inline JavaScript. Added expression tools, declarations, functions, parameters, collections, branching, loops, events, DOM updates, async requests, error handling and local JSON storage.
- Added single-file HTML import and support for ZIP sites with different stylesheet and script names. Preserved authored links and made linking companion files optional.
- Added numeric and unit controls inside compound CSS, specificity and inheritance hints, scoped responsive inspector edits and per-property keyframe moves. Multiline values retain their line endings when adjusting individual numbers.
- Added direct SVG point and tangent editing plus shared text defaults and resettable instance overrides through named slots. Existing projects keep their original runtime and storage format.
- Retained unrelated canvas nodes during supported leaf edits and refreshed component styles in place. Delayed preview interaction until document readiness and enabled local form handlers while preserving the sandbox.
- Added downloadable quote and task applications, verified real HTTP requests on an independent export and extended browser coverage for invalid input, undo, persistence and source round trips.

## Canvas, style and interaction tools

- Added freehand and Bézier SVG drawing, resize and rotation handles, direct text editing, sibling guides, multi-object dragging and arrangement. Added layer search, collapse, drag reordering, nesting, movement locks and visibility.
- Added row and column auto-layout, grid and flex controls, size constraints and breakpoint status. Added scoped stylesheet editing with class assignments, custom properties, pseudo-states, computed values and matching declaration inspection.
- Added shared component variants and a CSS animation timeline with key editing, timing, scrubbing, replay and pause.
- Added visual event and action connections, bounded conditional loops, division, remainder and runtime traces. Preserved explicit migration for known generated runtimes.
- Added media insertion, more HTML elements, tool and file search and source-linked accessibility checks. Reviewed renames now include local stylesheet dependencies and component selectors.
- Preserved unchanged canvas nodes and layer rows during common edits. Reused validated analysis in the inspector and indexed dependency traversal. Added benchmark fixtures plus browser and standalone regression scenarios.

## Visual functions and synchronized editing

- Added shape-to-button conversion, contextual event and target suggestions, reusable functions with ordered steps, workflow editing and removal, and sandbox testing before saving.
- Added conditional numeric operations, live input mirroring, component, object and page scopes and an opt-in upgrade for the previous generated runtime. Fixed pointer entry handling and interaction state leaking between component instances.
- Connected object selection to HTML, CSS and workflow source. Preserved mixed line endings and restored tracked selection after temporary syntax errors. Code-editor keyboard undo now applies the project transaction.
- Kept design nodes mounted across selection and script-only updates. Added browser coverage and a downloadable example for the shared function and input workflow.

## Nested project files and portable assets

- Added a folder-based file explorer, text file creation, local asset import, binary downloads and a media source picker. Existing flat projects open directly.
- Added reviewed file moves, renames, copies and guarded deletion covering supported HTML, CSS and JavaScript references in a single undoable transaction.
- Added bounded ZIP import with nested paths and binary assets. Preview resolves linked CSS, local images and relative ES modules. Export retains the authored files and asset bytes.
- Extended recoverable source drafts to additional stylesheets and scripts. Added a nested-site browser acceptance project and standalone execution checks.

## Local project library

- Added IndexedDB-backed projects, changed-file autosave, project duplication, recoverable Trash and an explicit permanent deletion action.
- Added persistent version history with 20 recent saves and named snapshots. Restoring a revision preserves subsequent history.
- Migrated compatible legacy saves without changing the original JSON. Concurrent tabs can keep conflicting drafts as separate projects.

## Phase 1 foundations

- Fixed a second page reusing a generated object ID and moving the first page's object through a shared CSS rule.
- Added document-scoped object keys, optional adoption for legacy projects, and source selection tracking across HTML ID edits.
- Guarded shared-ID style and workflow writes. Subtree copies receive fresh identities and retain supported internal HTML references and conditional ID styles.
- Added revision checks for delayed edits and pre/post validation for visual transactions. Invalid source drafts retain per-file recovery checkpoints through reload and ZIP round trips.
- Added reviewed, atomic HTML ID renames for supported HTML, CSS, DOM lookup and workflow references. Guarded subtree deletion when a supported workflow, template consumer or literal script lookup still depends on it.
