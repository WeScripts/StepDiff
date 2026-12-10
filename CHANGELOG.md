# Changelog

All notable changes to **StepDiff** are documented in this file.

## [1.0.0] - 2026-12-10

### Added
- Content-addressed gzipped blob store (`src/lib/blobStore.ts`) with in-memory shadow baseline hashing.
- Unified and Split diff engine (`src/lib/diffEngine.ts`) powered by `diff`.
- Conflict-checked step/file revert engine (`src/lib/revertEngine.ts`) with pre-revert backup steps and `safe`, `reverse-patch`, and `force` rollback modes.
- Express 4 + `chokidar` watcher + Relay SSE step-linker (`server.ts`).
- React 19 replay workbench with `StepScrubber`, `ChangedFilesTree`, `DiffViewer`, conflict resolution modal, and Light/Dark theme support.
- CI workflow, community templates, and cross-platform `start.bat` / `start.sh` launchers.
