# StepDiff — Step-Linked File Snapshot Replay

[![License: MIT](https://img.shields.io/badge/License-MIT-zinc.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6.svg)](./tsconfig.json)
[![React + Vite](https://img.shields.io/badge/React-19%20%7C%20Vite%206-646CFF.svg)](./vite.config.ts)
[![Tests](https://img.shields.io/badge/Vitest-3%20passing-10B981.svg)](./vitest.config.ts)

A lightweight local file-watcher and step-by-step diff/revert workbench that links workspace file changes to active **[Relay](https://github.com/WeScripts/Relay)** `task_id + step` runs—without touching Git.

## Ecosystem

- **[Relay](https://github.com/WeScripts/Relay)** — Protocol-driven, tool-agnostic AI coding agent monitor, step journal, and velocity dashboard.
- **[Relay-MCP](https://github.com/WeScripts/Relay-MCP)** — Native Model Context Protocol (MCP) stdio bridge for emitting Relay step events.
- **StepDiff** (this repo) — Zero-Git, step-linked file snapshot replay and safe step-level diff/revert workbench.

## Documentation

- [Changelog](./CHANGELOG.md)
- [Contributing Guide](./CONTRIBUTING.md)
- [Security Policy](./SECURITY.md)
- [Code of Conduct](./CODE_OF_CONDUCT.md)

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

Or use the cross-platform launchers:
- Windows: `start.bat`
- macOS / Linux: `./start.sh`

Open **`http://localhost:3049`** in your browser.

## Verification

```bash
npm run lint
npm test
npm run build
```
