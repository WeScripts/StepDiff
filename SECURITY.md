# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **StepDiff** (such as path traversal in file capture/revert or unsafe blob handling), please report it privately to the maintainers rather than opening a public issue.

## Scope & Safeguards

- StepDiff is designed for local developer workstations.
- Binary files and files larger than `maxFileBytes` (default 1 MB) are skipped from text diffing.
- Revert operations always capture a pre-revert backup snapshot before modifying disk files.
