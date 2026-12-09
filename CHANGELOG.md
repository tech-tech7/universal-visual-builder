# Changelog

## Phase 1 foundations

- Fixed a second page reusing a generated object ID and moving the first page's object through a shared CSS rule.
- Added document-scoped object keys, optional adoption for legacy projects, and source selection tracking across HTML ID edits.
- Guarded shared-ID style and workflow writes. Subtree copies receive fresh identities and retain supported internal HTML references and conditional ID styles.
- Added revision checks for delayed edits and pre/post validation for visual transactions. Invalid source drafts retain per-file recovery checkpoints through reload and ZIP round trips.
- Added reviewed, atomic HTML ID renames for supported HTML, CSS, DOM lookup and workflow references. Guarded subtree deletion when a supported workflow, template consumer or literal script lookup still depends on it.
