# Changelog

## Phase 1 foundations

- Fixed a second page reusing a generated object ID and moving the first page's object through a shared CSS rule.
- Added document-scoped object keys, optional adoption for legacy projects, and source selection tracking across HTML ID edits.
- Guarded shared-ID style and workflow writes. Subtree copies receive fresh identities and retain supported internal HTML references and conditional ID styles.
