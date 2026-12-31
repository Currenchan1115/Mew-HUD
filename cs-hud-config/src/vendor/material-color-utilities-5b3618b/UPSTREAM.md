# Material Color Utilities snapshot

This directory is vendored from Google's Material Color Utilities repository.

- Upstream: https://github.com/material-foundation/material-color-utilities
- Commit: `5b3618b16fdc3825e21d5679bafd144662088ea1`
- Commit date: 2026-08-21
- License: Apache-2.0, retained in `LICENSE`
- Scope: TypeScript sources excluding upstream test files

The snapshot is pinned because ColorSpec 2026, `Variant.CMF`, and `SchemeCmf`
were not available in the latest npm release when this application adopted
them. Do not replace it with an unpinned branch or npm range.
