# StepDiff — Step-Linked File Snapshot Replay

A lightweight local file-watcher and step-by-step diff/revert workbench that links workspace file changes to active **Relay** `task_id + step` runs—without touching Git.

## Features

- **Zero-Git Step Snapshots**: Uses a shadow baseline index and gzipped content-addressed blobs (`.stepdiff/blobs/<sha256>.gz`) to capture exact `before_hash` → `after_hash` changes per step.
- **Relay SSE Step-Linking**: Subscribes to Relay (`http://localhost:3045/api/stream`) so `phase: "start"` and `phase: "finish"` events automatically group file edits into `task_id + step` manifests.
- **Step Scrubber & Unified/Split Diff Viewer**: Scrub through any run step-by-step or inspect the aggregate **Whole Run** diff.
- **Conflict-Checked Step Revert**: Safely roll back a single file or an entire step with automatic pre-revert backup snapshots and `reverse-patch` / `force` conflict resolution.

## Quick Start

```bash
npm install
npm run dev
```

Open **`http://localhost:3049`** in your browser.

## Verification

```bash
npm run lint
npm test
npm run build
```
