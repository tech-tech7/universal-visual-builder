# Universal Visual Application Builder

**Open the live website:** <https://tech-tech7.github.io/universal-visual-builder/>

Forma Studio is the first web release of the Universal Visual Application Builder. Start with a blank artboard, draw an interface, attach a workflow and export the resulting app as ordinary source files.

## Run locally

Use Node.js 22.12 or newer. Run `npm ci` and `npm run dev`. Run `npm run build` for a static distribution in `dist/`. To publish on GitHub Pages, run `npm run build:pages`, commit the updated `docs/` directory and configure Pages to serve that directory from main.

## Build your first interaction

1. Choose Button in Insert and drag a rectangle on the artboard. Click the Text tool and draw a text object beside it.
2. Select the button and choose **Add interaction**. Set **Event** to **Click**, **Target object** to the text and **Action** to **Update a counter**. Enter 1 in **Change by**. Use **Test workflow** to try the draft, then **Add workflow** to save it.
3. Open Preview and click the button. The text displays the updated count.
4. Open Split, select an object and edit its HTML, stylesheet or workflow source. Invalid syntax and duplicate IDs produce diagnostics. The canvas shows the most recent parseable source for a file with an error. Correct the draft in source or choose **Restore last valid** in the inspector. Both the draft and its checkpoint survive reload and ZIP import. A project imported with invalid source may have no checkpoint.
5. Choose Export. Unzip the project and open index.html or serve the directory with a static server. Import ZIP reopens a compatible project.

## Build a reusable function visually

1. Draw a rectangle and a text object. Select the rectangle and choose **Make button**. Enter its label. The new button keeps its ID, key and style rule and supports keyboard activation.
2. Select **Add interaction** and choose **Run a function** under **Action**. Choose the text as the target, name the function `countAndPaint`, set **Change by** to 2 and keep **Display the number** as the first step.
3. Choose **Add step**, set **Apply to** to **Event source**, and select **Set background**. Enter a color such as `#123456`. Use the arrows to reorder steps. Expand **Generated JavaScript** to inspect the function.
4. Use **Test workflow** to run the proposed changes in an isolated preview. Close it to continue editing. Choose **Add workflow** to commit the function and connection together. Unsaved form choices are temporary. The main **Preview** and **Export** use committed source.
5. Draw a second button and choose **Run a function** again. Select `countAndPaint` under **Function**. Reusing the variable and scope shares the number. Choose **This object** for separate counts, **Component or page** for a value local to a component instance or the current document, or **Whole page** to share across instances. Numbers reset when the page reloads.

The inspector links selected objects to HTML, CSS and connected JavaScript. **Logic** lists workflows and supports **Edit**, **Source** and **Remove**. Removing a connection keeps the function available. Editing a shared function changes its callers. On an input, Forma recommends a live text mirror when a text target exists. Conditions run before numeric changes. Choose **Add** with a negative amount to subtract, **Set to** to reset, or **Multiply by** to scale.

Older generated projects offer **Update workflow runtime** in **Logic**. This undoable upgrade enables the new actions and isolates component counters. A customized runtime needs manual integration. Supported functions have the signature `function example(source, target, value, event)`. Logic reads the supported sequence of assignments and focus calls from `app.js`. Comments inside a function, branches and other custom expressions keep its body editable in Code. Review custom function callers in source.

## Editing

- Click a palette tool and then click or drag on the artboard. Shift-click in Layers to select a group. Drag selected objects to move them. Alt-drag to resize or enter precise dimensions, rotation and spacing in Inspector.
- Use Pan and zoom to move around the artboard. Fit restores its position and scale. Desktop, tablet and mobile controls change its width. Grid and snapping are available with the page selected.
- Move objects into a container and use flex or grid. Add a breakpoint override to change a property below a chosen viewport width. Direct CSS edits allow arbitrary media queries.
- Convert an object or container into a component. Insert another instance from Components. Edit the definition through Layers or HTML. An instance can override leaf text through the inspector.
- Inspect static edges in Graph and jump to their source. Edit custom scripts in CodeMirror, with syntax highlighting, completion, search and replace. Format is an explicit source transaction.
- Add pages from the page inspector and connect them with Link elements. The Files view opens project files. Preview supports navigation between local HTML pages.
- Click the project name to open the project library, duplicate the current project or browse its version history. Undo and redo retain up to 100 editing transactions while a project is open.

## Saving and reopening projects

New projects and ZIP imports appear as separate entries in **Project library**. Open a project by name. Moving a project to Trash preserves its files and versions until you confirm permanent deletion. Reloading a tab reopens its project.

**Saved locally** means the browser committed the edit to IndexedDB. **Version history** retains the last 20 saves and any older named snapshots. Enter a snapshot name to keep the current revision. Selecting an older revision restores it as a new save. Source drafts and their recovery checkpoints travel together. A ZIP carries the current project and checkpoints. The history stays in this browser.

On the first upgrade, Forma copies a compatible legacy localStorage project into the library. **Download pre-upgrade save** in the project menu retrieves the original JSON when available. If two tabs edit the same project, the first successful save wins. **Save my copy** keeps the other tab's edits as an independent project.

If autosave fails, the editor retains the current draft in memory. Export a ZIP before closing the tab. For a storage quota error, free space and select **Retry save**. Clearing browser site data also clears its project library.

## Targets and boundaries

Website and web application projects use standalone HTML, CSS and JavaScript. PWA adds a web manifest, icon and offline service worker for the initial shell. Serve it over HTTPS or localhost and update the cache list for additional pages. Mobile exports include a Capacitor configuration, npm dependencies and a script to prepare the web directory. Native builds require the platform SDK and device testing.

The design view projects supported elements, text and CSS into a script-disabled document. Full application code runs in a separate sandboxed preview. Network requests, external navigation and origin-bound storage are restricted inside preview. Exported applications run under the hosting site's normal browser policies. Keep credentials on a backend.

The visual model edits uniquely identified elements with explicit source ranges. Unidentified elements render where supported and can be given IDs in HTML. Visual text changes require leaf content. Complex selectors, computed JavaScript, arbitrary event handlers and imported third-party components remain source-editable. Workflow controls support clicks, double-clicks, input, change, pointer entry and exit, numeric conditions, input checks, text, background, visibility and named action functions. Additional logic can be written in JavaScript. The dependency view covers containment, simple ID selectors, component instances, literal ID lookups and supported workflows. Dynamic dependencies require runtime inspection.

### Working with multiple pages

Draw on either page and switch pages in the inspector. Forma assigns stable object keys and chooses new HTML IDs across the project. Local edits such as text changes stay on the active page. When two pages intentionally share an HTML ID, use source for edits to their shared CSS or JavaScript. The inspector identifies the conflicting page. A direct HTML ID edit keeps a tracked object selected if its key stays in place. For a coordinated rename, select the element, choose **Rename ID**, enter a new name and review the proposed source changes. Apply them together or close the dialog. Undo restores all affected files. Review custom scripts, inline styles and additional stylesheets separately. Deleting a referenced subtree identifies supported workflows and component instances that need to be disconnected first.

Existing projects open as before. In Project settings, **Assign stable object keys to this page** upgrades identified objects in one undoable edit. The option appears on pages containing untracked objects.

Object duplication copies markup and exact-ID style rules, including breakpoint rules. It retargets internal label, ARIA, fragment and component-instance references within the copy. Review external references and behavior after duplicating or deleting an object.

## Files, assets and portable sites

Use **Files → New file** to create a source file at a path such as `pages/about.html`. Forma creates the folders in the explorer and links a new page to the shared stylesheet and scripts. Use **Import file** to add an image or another local file. On an image, audio or video element, **Project asset** writes the relative URL into its HTML. Selecting a binary file shows its size, media type and download action.

Select a file and choose **File actions** to move, rename, duplicate or delete it. Review the affected references before applying a move. Undo restores the file and its references together. A referenced file must be disconnected before deletion. A document with a custom `<base href>` needs manual review. Computed paths, `srcset`, SVG internals, manifest entries, inline classic JavaScript and application-specific strings also need review.

ZIP import accepts nested files under the project root, with `index.html`, `styles.css` and `app.js` at the top. ZIPs may contain up to 1,024 entries, 8 MB compressed and 16 MB expanded. UTF-8 sources retain their contents. PNG, JPEG, GIF, WebP, AVIF, ICO, common web fonts, MP3, WAV, Ogg, MP4 and WebM retain their bytes. Folders appear when they contain files. Existing flat Forma ZIPs and browser saves open directly.

The canvas follows linked and inline CSS, relative imports with optional media conditions, and local image URLs. Visual style controls still write to `styles.css`. Preview additionally runs relative JavaScript module imports, re-exports and literal dynamic imports in module scripts. Serve the exported directory over HTTP to run modules. Font loading, local video playback on the design canvas, package aliases, dynamic URL construction, root-relative hosting paths and CSS imports qualified by `layer` or `supports` require standalone testing. Update PWA cache lists and mobile asset preparation when adding nested files to those targets.

## Roadmap and validation

The architecture and staged verification plan are in [ARCHITECTURE.md](ARCHITECTURE.md). Advanced graph programming, general JavaScript reverse compilation, backend authentication and database connectors, provider-hosted AI, GitHub OAuth inside the builder, device packaging, vector pen editing and a breakpoint debugger are future milestones. The current static site can be hosted independently and exported projects can be versioned in any Git service.

Run `npm test` for source, program, component, responsive and archive checks. Run `npm run build && npm run test:browser` with Chromium installed. Set `CHROMIUM_PATH` to its executable when needed. The browser test exercises the real editor, preview, autosave, import and independent exported application.

The Phase 1 regression suite includes a two-page project and a counter whose event source is renamed across HTML, CSS and JavaScript. The production browser check covers the complete ZIP and independent execution cycle. Run `npm run check` to check source and test file formatting. The current milestone and remaining storage, file-system and runtime work are recorded in [the architecture notes](ARCHITECTURE.md#phase-1-release-coverage-and-remaining-work).

Open a ZIP with **Import ZIP**, or unzip it and serve the files directly. The browser suite exercises these projects through the editor and runs their exports on a separate static route.

- [Interactive counter](examples/counter.zip) contains a renamed event source, a text target and two component instances.
- [Two-page responsive project](examples/two-pages.zip) uses the same authored button ID on independent pages and a shared mobile-width rule.
- [Nested site](examples/nested-site.zip) links two pages, imports a stylesheet and modules from subdirectories, and uses a local PNG. Its browser scenario moves the asset, repairs a CSS draft, switches the image through the inspector, reloads and exports.
- [Reusable action and live input](examples/interactions.zip) connects two buttons to one function, mirrors an input and changes a background on pointer entry.
