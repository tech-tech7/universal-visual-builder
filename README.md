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
5. Choose Export. Unzip the project and open index.html or serve the directory with a static server. **ZIP / HTML** reopens a compatible project.

## Build a reusable function visually

1. Draw a rectangle and a text object. Select the rectangle and choose **Make button**. Enter its label. The new button keeps its ID, key and style rule and supports keyboard activation.
2. Select **Add interaction** and choose **Run a function** under **Action**. Choose the text as the target, name the function `countAndPaint`, set **Change by** to 2 and keep **Display the number** as the first step.
3. Choose **Add step**, set **Apply to** to **Event source**, and select **Set background**. Enter a color such as `#123456`. Use the arrows to reorder steps. Expand **Generated JavaScript** to inspect the function.
4. Use **Test workflow** to run the proposed changes in an isolated preview. Close it to continue editing. Choose **Add workflow** to commit the function and connection together. Unsaved form choices are temporary. The main **Preview** and **Export** use committed source.
5. Draw a second button and choose **Run a function** again. Select `countAndPaint` under **Function**. Reusing the variable and scope shares the number. Choose **This object** for separate counts, **Component or page** for a value local to a component instance or the current document, or **Whole page** to share across instances. Numbers reset when the page reloads.

The inspector links selected objects to HTML, CSS and connected JavaScript. **Logic** lists workflows and supports **Edit**, **Source** and **Remove**. Removing a connection keeps the function available. Editing a shared function changes its callers. On an input, Forma recommends a live text mirror when a text target exists. Conditions run before numeric changes. Choose **Add** with a negative amount to subtract, **Set to** to reset, or **Multiply by** to scale.

Older generated projects offer **Update workflow runtime** in **Logic**. This undoable upgrade enables the new actions and isolates component counters. A customized runtime needs manual integration. Supported functions have the signature `function example(source, target, value, event)`. Logic reads the supported sequence of assignments and focus calls from `app.js`. Comments inside a function, branches and other custom expressions keep its body editable in Code. Review custom function callers in source.

## Edit JavaScript as blocks

Open **Logic → JavaScript blocks** and pick a **Script file**. You can work with ordinary JavaScript files, modules and inline scripts on the current page. A script can have no workflows at all. The left tree follows the syntax of the source. Click a node to inspect the exact code or **Reveal source** to edit in Code.

1. Select **Program**, choose **Function** and enter a name such as `total` and parameters such as `items, rate`. Click **Review block** and **Apply block**.
2. Expand the function and click **Statements** inside it. Add a **Variable** named `sum` with initial value `0`. Add **For each** over `items`, select the loop's **Statements** and add **Set value** with destination `sum`, operator `+=` and expression `item * rate`. Select the function's **Statements** again and add **Return** with expression `sum`.
3. Add a text element to the page. Back at **Program**, choose **Display**, select the text ID and enter `total([2, 3], 10)`. Apply and run Preview to see 50. The linked script must run after the element exists. New projects defer their scripts.
4. To insert before a statement, select that statement. Use **Build expression** for arithmetic, comparisons, choices, calls, indexed access, arrays, objects and text. Select an existing array, object, call or function to append one item, argument or parameter. Replacing an identifier edits only that occurrence. Use Code for wider refactoring.

**Event** connects a DOM event to a handler. Use **If / else**, **While**, **Try / catch**, **Throw**, **Break**, **Continue** and **Await** in valid contexts. **Request JSON** creates an awaited fetch with a check for unsuccessful HTTP responses. Place it inside an async function and use the result in subsequent blocks. Handle failures explicitly. **Read saved state** and **Save state** use JSON and localStorage. Test requests and durable storage on the exported site. Preview has an isolated origin and blocks fetch. For local form tests Preview checks submit-button validation and dispatches a submit event without sending data. Test native submission on your host.

Blocks are ordinary JavaScript and can contain expressions you enter directly. Check the proposed edit before applying. Edits that erase comments or regroup surrounding expressions are rejected. A syntax check cannot verify names, return types, endpoint behavior or loop termination. Avoid running untrusted or unbounded code. Use **Workflows** for the bounded event editor and traces.

## Select nested elements in pasted HTML

Paste a complete HTML document with an explicit body in Code, then return to **Design → Select**. Tap a heading to select it. Tap **article.card** or **div.card-grid** in the path above the canvas to move up to a containing element. Scroll the path sideways to reach more distant containers. Use **Layers** to search for a class, tag, ID or text and select elements that are covered by another layer. Selecting the contents of a closed details element reveals them on the design canvas.

On a phone, slide vertically on the page to scroll. Tap **Inspector** after selecting an element. Tap the panel button again to close it. **Text**, **Classes**, **Font size**, **Text align**, size and layout controls work on ordinary elements without IDs. Edits to their appearance use the element's inline style so other cards using the same class keep their appearance. Selection alone leaves the exported HTML unchanged.

Choose **Add ID** on a selected element to enable ID-based tools such as interactions, ID rules and components. The suggested ID is editable. Existing inline values can still be adjusted from the quick controls. Rewriting the HTML or undoing a structural change can clear a selection that has no stable key.

## Edit properties and HTML attributes

Select an element and open **CSS properties**. The list includes authored inline styles and matching rules from style tags, linked stylesheets and local imports. Each row names its source, selector and enclosing conditions. Filter by property, value or selector. Fold groups such as Layout, Dimensions, Spacing, Typography, Appearance, Border, Effects and Animation. **All properties** flattens the selection. **All stylesheet rules** also shows rules that currently have no match, including other states and keyframes. Shared selectors change every consumer.

The **On / Off** switch disables just that occurrence, including its priority. Open the card to edit its value, reveal the source or **Delete** it. Closing the card leaves the declaration active. Disabled values travel in encoded CSS comments. Keep these comments if you run a minifier outside Forma. **Add inline declaration** targets this element. **Style editor** writes a scoped stylesheet rule.

Open **Edit attributes** to add, update, disable, restore or delete an HTML or SVG attribute. Disabled attributes travel in reserved `data-forma-off-*` attributes. Manage IDs through **Add ID** and **Rename ID**. The object key stays protected.

Click the color swatch to choose a literal in a solid color, gradient, border, SVG paint or shadow. Choose HEX, RGB or HSL output, enter a color directly, or adjust hue, saturation, lightness, RGB channels and alpha. The preview is temporary until **Apply color**. When working in a draft such as Style editor, apply the draft too. Variables, currentColor, URLs and advanced color functions stay intact. Use the value field for those expressions.

Select **body** in Layers, click the page background or use **Select body** in the page inspector. The body inspector edits the document, including its real attributes and inline style. Use **Style editor** for a shared body rule. Choose **Artboard settings** or **Artboard** in Layers to change the editor viewport, grid or snapping. These settings never write a body height into the page.

## Drawing and arranging a page

- Find a tool or component in **Insert**. Draw with **Freehand**, or choose **Pen**, then click for straight anchors and drag to pull Bézier handles. Select **Finish** or press Enter to commit a path. Escape cancels. The path is editable SVG in HTML. Choose **Edit points** on a path to drag an anchor or curve handle. Nudge a focused point with arrow keys or hold Shift for a larger step. **Finish points** exits. This supports single paths with absolute M, L, Q, C and Z commands. Other commands stay editable in HTML.
- Select a layer to see four corner handles and a rotation grip. Hold Shift to preserve proportions during resizing or rotate in 15° steps. With Snap enabled, movement follows nearby sibling edges and centers first, then the 8px grid. Hold Ctrl while moving to bypass snapping. Double-click a simple text element to edit it on the canvas. Enter applies and Escape cancels.
- In **Layers**, search by ID, tag or class. Expand and collapse containers, toggle visibility or lock movement. Drop near an edge to reorder. Drop in the middle of a container to nest, or on Artboard to return to page level. Moving between parents keeps the authored CSS. Check the new containing block if an absolute child changes its visual position.
- Drag elements in normal flow on the canvas to reorder HTML. **Before** and **After** insert beside the target. **Inside** moves into a container. On a touch device select first and drag the move handle. **Reorder / Reparent** in Layout offers the same choices without dragging. Absolute and fixed objects move with their offsets. **Layout order** changes flex/grid `order`, and **Stacking order** edits `z-index`. Neither changes DOM order or keyboard navigation order.
- Shift-click unlocked, absolutely positioned siblings. Drag any selected member to move them together, align the selection, distribute three or more items, or use **Group selected** to preserve freeform positions. **Row** and **Column** deliberately reflow the selection into a wrapping flex container. Adjust the result under **Layout**. Layout exposes grid tracks, child placement, alignment, wrapping, gap, flexible sizing, min/max bounds, aspect ratio and overflow.
- **Media library** filters local images, audio and video. Click a file to insert an element with a relative URL. Use **Files** for folders, fonts and other resources. **Accessibility** opens a source-linked scan of names, field labels, headings, image descriptions, title and document language. Check keyboard navigation, contrast, dynamic content and assistive technology separately.

## Styles, variants and motion

Select an object and open **Style editor**. **Update classes** applies a space-separated list. Choose an attached class to edit a shared style or an ID for a specific rule. Select **:root** and enter a name such as `--brand` with a value such as `#2855cc`. Use `var(--brand)` as a value on an element, class or variant. Pick a linked CSS file, optional pseudo-state and maximum viewport width. Apply, remove a declaration, or open the authored rule. The quick inspector edits existing inline declarations in the base view. Other properties on identified elements target exact ID rules in `styles.css`. Choose **Inspector CSS scope** to edit transform, layout and appearance at a maximum width. Test it by switching viewport sizes. Changing viewport returns the inspector to Base. Canvas handles edit base geometry.

To adjust a compound value, enter a **CSS value** such as `clamp(1rem, 3vw, 4rem) 2em`. Edit a numbered part or its unit and check the recomposed value before **Apply CSS**. Up to 24 numeric parts are shown, including numbers inside functions. URLs and comments are left alone.

The browser determines the computed result. A stronger ID rule can mask a class. Inspect matching declarations, ancestors and media conditions, then remove or adjust the competing declaration explicitly. For supported matches the list uses importance, inline styles, selector specificity and source order to identify the leading author declaration. It shows ancestor candidates for inherited properties. Check the computed value separately, especially for cascade layers, shorthands, animation and shadow trees. Imported rules are shown under their containing stylesheet. Test interaction states in Preview. Use Desktop, Tablet, Mobile or the generated maximum-width buttons under **Responsive** to check breakpoints.

Choose **Create component** on a button. Set **Variant name** to `accent`, **Variant property** to `background` and **Variant value** to `var(--brand)`. Choose **Save shared variant**, then insert another instance from **Insert**. Use **Use variant** to assign the same name. The CSS affects matching component roots while each host keeps its own text override. An empty name selects the default. Definitions must have an identified root. Sizing and positioning of instance roots are controlled by the host.

For a component with multiple text fields, select an instance, open **Text properties**, select a **Text layer**, enter a unique **Public name** and choose **Expose text**. Repeat for another leaf. Edit its shared default, supply an override per instance or use **Reset** to resume following the default. These fields use native named slots in the exported component. Existing root text overrides continue to work. Resolve conflicting overrides or workflow targets before exposing a field. Edit custom slotted markup in HTML.

For transitions, set **Transition** to a value such as `background 150ms ease` and edit the hover state. Under **Animation timeline**, enter opacity 0.2 at 0% and 1 at 100%, pressing **Set key** after each. Use the property rows to select a key. **Move key to (%)** moves only that property's value. Occupied destinations for that property are protected. Scrub, replay, pause or remove one property from a key. Duration uses milliseconds. The timeline supports one managed CSS animation per object, integer percentages and one or infinite iterations. Edit complex, shared and custom animations directly in CSS.

## Connecting and debugging logic

In **Logic**, expand **Connect object nodes**. Select an object and choose **Connect event** or **Connect action**, or drag it to the corresponding block. Set a condition, operation and target. For example, start at 32, divide by 2 and repeat three times. **Test workflow** shows 4 after one click. Expand **Workflow trace** for the executed steps and numeric values. Conditions are tested before each pass. Repeats are limited to 1–100. Existing generated projects can opt into the updated runtime. Back up and integrate customized runtimes in source.

The node controls edit the same event, optional guard, numeric operation and action as the compact controls. Mirror input binds text to input events. Named functions compose ordered actions. Arbitrary graph cycles, automatic dependency tracking for general expressions and unrestricted JavaScript reconstruction are outside the supported visual subset.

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

The visual model selects supported HTML elements with authored source ranges. Implied browser nodes, scripts and anonymous template internals do not receive separate layer controls. Supported SVG shapes and gradient stops are selectable in Layers. Elements created by JavaScript only exist at runtime. Visual text changes require leaf content. Complex selectors, computed JavaScript, arbitrary event handlers and imported third-party components remain source-editable. Workflow controls support clicks, double-clicks, input, change, pointer entry and exit, numeric conditions, input checks, text, background, visibility and named action functions. Additional logic can be written in JavaScript. The dependency view covers containment, simple ID selectors, component instances, literal ID lookups and supported workflows. Dynamic dependencies require runtime inspection.

### Working with multiple pages

Draw on either page and switch pages in the inspector. Forma assigns stable object keys and chooses new HTML IDs across the project. Local edits such as text changes stay on the active page. When two pages intentionally share an HTML ID, use source for edits to their shared CSS or JavaScript. The inspector identifies the conflicting page. A direct HTML ID edit keeps a tracked object selected if its key stays in place. For a coordinated rename, select the element, choose **Rename ID**, enter a new name and review the proposed source changes. Apply them together or close the dialog. Undo restores all affected files. The rename review includes inline and linked styles, local CSS imports, labels, ARIA, local fragment links, supported SVG references, workflows and literal DOM lookups in inline scripts, linked scripts and static modules. In Layers, double-click the name, press F2 or open its context menu. Touch users can tap the pencil. Resolve a duplicate with the suggested name and review the proposed edits. Check custom bindings, disabled attributes and dynamically loaded resources separately.

### Delete a subtree

Choose **Delete** and **Review Dependencies**. Each item links to source. **Delete Element Only** leaves references outside the subtree untouched and can leave broken links or scripts. **Delete & Safe Cleanup** also removes eligible exact-ID rules, local ID references, workflows and directly owned event registrations. Undo and redo apply to the whole operation. Shared selectors, functions, uncertain lookups and computed references stay in source. Detach instances before deleting a template definition. Test custom behavior in Preview and in the exported app.

Existing projects open as before. In Project settings, **Assign stable object keys to this page** upgrades identified objects in one undoable edit. The option appears on pages containing untracked objects.

Object duplication copies markup and exact-ID style rules, including breakpoint rules. It retargets internal label, ARIA, fragment and component-instance references within the copy. Review external references and behavior after duplicating or deleting an object.

## Files, assets and portable sites

Use **Files → New file** to create a source file at a path such as `pages/about.html`. Forma creates the folders in the explorer and links a new page to the shared stylesheet and scripts. Use **Import file** to add an image or another local file. On an image, audio or video element, **Project asset** writes the relative URL into its HTML. Selecting a binary file shows its size, media type and download action.

Select a file and choose **File actions** to move, rename, duplicate or delete it. Review the affected references before applying a move. Undo restores the file and its references together. A referenced file must be disconnected before deletion. A document with a custom `<base href>` needs manual review. Computed paths, `srcset`, SVG internals, manifest entries, inline classic JavaScript and application-specific strings also need review.

**ZIP / HTML** opens a single UTF-8 HTML file as `index.html` or a ZIP containing a root `index.html` with nested assets. Include referenced files in a ZIP to bring them along. Missing `styles.css` and `app.js` are added as empty, unlinked companion files. Use **Link styles.css** or **Link app.js** on the page to opt in. Keep existing links when using your own files. Select an embedded script under **Script file** to edit it in place. A plain imported site needs its own component runtime to mount templates. Inspect complex or unsupported markup in Code and test the export on its own host. ZIPs may contain up to 1,024 entries, 8 MB compressed and 16 MB expanded. UTF-8 sources retain their contents. PNG, JPEG, GIF, WebP, AVIF, ICO, common web fonts, MP3, WAV, Ogg, MP4 and WebM retain their bytes. Folders appear when they contain files. Existing flat Forma ZIPs and browser saves open directly.

The canvas follows linked and inline CSS, relative imports with optional media conditions, and local image URLs. The Style editor can also write to other project CSS files. Link a stylesheet from HTML or import it before expecting its styles to appear. Preview additionally runs relative JavaScript module imports, re-exports and literal dynamic imports in module scripts. Serve the exported directory over HTTP to run modules. Font loading, local video playback on the design canvas, package aliases, dynamic URL construction, root-relative hosting paths and CSS imports qualified by `layer` or `supports` require standalone testing. Update PWA cache lists and mobile asset preparation when adding nested files to those targets.

## Roadmap and validation

The architecture and staged verification plan are in [ARCHITECTURE.md](ARCHITECTURE.md). Advanced graph programming, general JavaScript reverse compilation, backend authentication and database connectors, provider-hosted AI, GitHub OAuth inside the builder, device packaging, relative SVG point editing and full cascade debugging are future milestones. The current static site can be hosted independently and exported projects can be versioned in any Git service.

Run `npm test` for source, program, component, responsive and archive checks. Run `npm run build && npm run test:browser` with Chromium installed. Set `CHROMIUM_PATH` to its executable when needed. The browser test exercises the real editor, preview, autosave, import and independent exported application. It also times a selection and style change with 1,000 layers. Run `node tests/benchmark.mjs` to measure source indexing and style transactions on 100, 1,000 and 2,500 objects locally.

The Phase 1 regression suite includes a two-page project and a counter whose event source is renamed across HTML, CSS and JavaScript. The production browser check covers the complete ZIP and independent execution cycle. Run `npm run check` to check source and test file formatting. After a push to main, CI compares the published HTML and assets with the committed Pages build. The current milestone and remaining storage, file-system and runtime work are recorded in [the architecture notes](ARCHITECTURE.md#phase-1-release-coverage-and-remaining-work).

Open a ZIP with **ZIP / HTML**, or unzip it and serve the files directly. The browser suite exercises these projects through the editor and runs their exports on a separate static route.

- [Studio quote](examples/studio-quote.zip) calculates a project total from hours, rates, expenses and tax with live input validation.
- [Local tasks](examples/local-tasks.zip) adds, edits, completes, filters and deletes tasks. Serve it over HTTP for persistence across reloads. Preview keeps changes in memory.
- [Interactive counter](examples/counter.zip) contains a renamed event source, a text target and two component instances.
- [Two-page responsive project](examples/two-pages.zip) uses the same authored button ID on independent pages and a shared mobile-width rule.
- [Nested site](examples/nested-site.zip) links two pages, imports a stylesheet and modules from subdirectories, and uses a local PNG. Its browser scenario moves the asset, repairs a CSS draft, switches the image through the inspector, reloads and exports.
- [Reusable action and live input](examples/interactions.zip) connects two buttons to one function, mirrors an input and changes a background on pointer entry.
