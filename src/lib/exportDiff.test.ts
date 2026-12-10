import { describe, expect, it } from 'vitest';
import { buildMarkdownDiffReport, buildUnifiedPatchBundle } from './exportDiff';
import type { FileDiffPayload, RunManifest } from '../types';

const sampleRun: RunManifest = {
  task_id: 'auth-fix',
  channel: 'auth-fix',
  agent: 'Claude Code',
  created_at: '2026-12-10T15:00:00.000Z',
  updated_at: '2026-12-10T15:05:00.000Z',
  steps: [],
};

const sampleDiffs: FileDiffPayload[] = [
  {
    path: 'src/auth.ts',
    op: 'change',
    binary: false,
    additions: 2,
    deletions: 1,
    hunks: [],
    patch: '--- a/src/auth.ts\n+++ b/src/auth.ts\n@@ -1 +1,2 @@\n-old\n+new\n+more\n',
  },
];

describe('exportDiff', () => {
  it('builds unified patch bundle and markdown report', () => {
    const patch = buildUnifiedPatchBundle(sampleDiffs);
    expect(patch).toContain('--- a/src/auth.ts');
    expect(patch).toContain('+more');

    const md = buildMarkdownDiffReport(sampleRun, 'step-1', sampleDiffs);
    expect(md).toContain('# StepDiff Report — auth-fix (step-1)');
    expect(md).toContain('`src/auth.ts` (change, +2/-1)');
    expect(md).toContain('```diff');
  });
});
