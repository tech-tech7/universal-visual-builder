# Universal Visual Application Builder

## Source and transactions

The editable document is a set of UTF-8 files. HTML, CSS and JavaScript are authoritative, including comments and formatting. A parser index holds HTML element ranges and parentage from parse5, stylesheet rules from PostCSS and JavaScript syntax from Acorn. The index is derived after each edit. A visual command reads the current index and patches a bounded source range. Undo stores the complete transaction across affected files. Source drafts, including invalid drafts, can be saved. Visual tools suspend on parse conflicts until the user repairs the source or undoes the change.

Stable HTML IDs join selection, styles, interactions and dependencies. Duplicate IDs create an actionable conflict. Unidentified and implied nodes are preserved. Visual text replacement is limited to leaf elements. Style controls edit a supported, unique ID rule. Custom rules and code remain independently editable. Components use native HTML templates and a small exported hydration function. Workflows use editable JavaScript configuration plus a readable event dispatcher. Only literal workflow data is reconstructed into visual controls. Dynamic logic stays in the code editor.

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
