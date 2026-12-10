// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createStepDiffApp } from './server';

const tempDirs: string[] = [];

function makeTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stepdiff-ws-'));
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'stepdiff-store-'));
  tempDirs.push(root, storage);
  return { root, storage };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('StepDiff server & revert engine', () => {
  it('captures step diffs, computes aggregate run diff, and performs clean revert', async () => {
    const { root, storage } = makeTempWorkspace();
    const filePath = path.join(root, 'hello.ts');
    fs.writeFileSync(filePath, 'export const a = 1;\n', 'utf8');

    const runtime = createStepDiffApp({ watchRoot: root, storageDir: storage });
    runtime.indexShadowBaseline();

    fs.writeFileSync(filePath, 'export const a = 2;\nexport const b = 3;\n', 'utf8');
    const capRes = await request(runtime.app)
      .post('/api/runs/demo-task/steps/1/capture')
      .send({ path: 'hello.ts', agent: 'Claude Code', role: 'coder', text: 'Update hello.ts' });

    expect(capRes.status).toBe(201);

    const diffRes = await request(runtime.app).get('/api/runs/demo-task/steps/1/diff');
    expect(diffRes.status).toBe(200);
    expect(diffRes.body.diffs).toHaveLength(1);
    expect(diffRes.body.diffs[0].additions).toBe(2);
    expect(diffRes.body.diffs[0].deletions).toBe(1);

    const runDiff = await request(runtime.app).get('/api/runs/demo-task/diff');
    expect(runDiff.status).toBe(200);
    expect(runDiff.body.diffs).toHaveLength(1);

    const revertRes = await request(runtime.app)
      .post('/api/runs/demo-task/steps/1/revert')
      .send({ path: 'hello.ts', mode: 'safe' });

    expect(revertRes.status).toBe(200);
    expect(revertRes.body.ok).toBe(true);
    expect(revertRes.body.reverted).toEqual(['hello.ts']);
    expect(revertRes.body.backupStep).toBe(2);
    expect(fs.readFileSync(filePath, 'utf8')).toBe('export const a = 1;\n');
  });

  it('detects conflicts when a later step modifies the same file', async () => {
    const { root, storage } = makeTempWorkspace();
    const filePath = path.join(root, 'app.ts');
    const initial = Array.from({ length: 12 }, (_, i) => `line${i + 1}`).join('\n') + '\n';
    fs.writeFileSync(filePath, initial, 'utf8');

    const runtime = createStepDiffApp({ watchRoot: root, storageDir: storage });
    runtime.indexShadowBaseline();

    // Step 1 edits line 1
    const step1Content = initial.replace('line1\n', 'line1-step1\n');
    fs.writeFileSync(filePath, step1Content, 'utf8');
    await request(runtime.app)
      .post('/api/runs/conflict-run/steps/1/capture')
      .send({ path: 'app.ts', text: 'Step 1 edit' });

    // Step 2 edits line 12 (separate hunk)
    const step2Content = step1Content.replace('line12\n', 'line12-step2\n');
    fs.writeFileSync(filePath, step2Content, 'utf8');
    await request(runtime.app)
      .post('/api/runs/conflict-run/steps/2/capture')
      .send({ path: 'app.ts', text: 'Step 2 edit' });

    // Safe revert of Step 1 should return 409 conflict
    const safeRevert = await request(runtime.app)
      .post('/api/runs/conflict-run/steps/1/revert')
      .send({ path: 'app.ts', mode: 'safe' });
    expect(safeRevert.status).toBe(409);
    expect(safeRevert.body.conflicts).toHaveLength(1);

    // Reverse-patch revert of Step 1 should cleanly preserve Step 2's edit
    const patchRevert = await request(runtime.app)
      .post('/api/runs/conflict-run/steps/1/revert')
      .send({ path: 'app.ts', mode: 'reverse-patch' });
    expect(patchRevert.status).toBe(200);
    expect(fs.readFileSync(filePath, 'utf8')).toBe(initial.replace('line12\n', 'line12-step2\n'));

    // Delete run
    const delRes = await request(runtime.app).delete('/api/runs/conflict-run');
    expect(delRes.status).toBe(200);
    expect(delRes.body.ok).toBe(true);

    const afterDel = await request(runtime.app).get('/api/runs/conflict-run');
    expect(afterDel.status).toBe(404);
  });
});
