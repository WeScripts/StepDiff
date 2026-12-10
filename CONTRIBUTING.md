# Contributing to StepDiff

Thank you for contributing to **StepDiff**!

## Development Setup

```bash
npm install
npm run dev
```

## Verification Before Opening a PR

Ensure all checks pass locally:

```bash
npm run lint
npm test
npm run build
```

## Guidelines

- Keep TypeScript strict (`noUnusedLocals`, `noUnusedParameters`).
- Add unit tests for any new server endpoint, blob store invariant, or revert mode.
- Never commit `.stepdiff/`, `.env`, or local workspace snapshots.
