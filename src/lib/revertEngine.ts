import fs from 'node:fs';
import path from 'node:path';
import { applyPatch, createTwoFilesPatch } from 'diff';
import type { FileChangeRecord, RevertConflict, RevertResult, RunManifest } from '../types.js';
import { BlobStore, isBinaryBuffer, sha256Buffer } from './blobStore.js';

export type RevertMode = 'safe' | 'force' | 'reverse-patch';

export function revertStepFiles(params: {
  watchRoot: string;
  store: BlobStore;
  run: RunManifest;
  stepNumber: number;
  targetPath?: string;
  mode?: RevertMode;
}): RevertResult {
  const { watchRoot, store, run, stepNumber, targetPath, mode = 'safe' } = params;
  const step = run.steps.find((s) => s.step === stepNumber);
  if (!step) {
    return { ok: false, reverted: [], conflicts: [] };
  }

  const candidates = targetPath
    ? step.files.filter((f) => f.path === targetPath)
    : step.files;

  const conflicts: RevertConflict[] = [];
  const toApply: FileChangeRecord[] = [];

  for (const record of candidates) {
    const absPath = path.resolve(watchRoot, record.path);
    const existsOnDisk = fs.existsSync(absPath);
    const diskHash = existsOnDisk ? sha256Buffer(fs.readFileSync(absPath)) : null;

    const isClean = diskHash === record.after_hash;
    if (!isClean && mode === 'safe') {
      conflicts.push({
        path: record.path,
        reason:
          diskHash === null
            ? 'File was deleted after this step.'
            : 'File was modified by a later step or external edit.',
        diskHash,
        expectedAfterHash: record.after_hash,
      });
      continue;
    }

    toApply.push(record);
  }

  if (conflicts.length > 0 && mode === 'safe' && toApply.length === 0) {
    return { ok: false, reverted: [], conflicts };
  }

  // Auto-backup current disk state before applying revert
  const backupFiles: FileChangeRecord[] = [];
  const reverted: string[] = [];

  for (const record of toApply) {
    const absPath = path.resolve(watchRoot, record.path);
    const currentBuf = fs.existsSync(absPath) ? fs.readFileSync(absPath) : null;
    const currentHash = currentBuf ? store.putBuffer(currentBuf) : null;

    if (record.op === 'add' || record.before_hash === null) {
      if (fs.existsSync(absPath)) {
        fs.unlinkSync(absPath);
      }
      store.setShadowHash(record.path, null);
      reverted.push(record.path);
      backupFiles.push({
        path: record.path,
        op: 'unlink',
        before_hash: currentHash,
        after_hash: null,
        additions: 0,
        deletions: 0,
        binary: currentBuf ? isBinaryBuffer(currentBuf) : false,
        updated_at: new Date().toISOString(),
      });
      continue;
    }

    const beforeBuf = store.getBuffer(record.before_hash);
    if (!beforeBuf) {
      conflicts.push({
        path: record.path,
        reason: 'Missing before_hash blob in store.',
        diskHash: currentHash,
        expectedAfterHash: record.after_hash,
      });
      continue;
    }

    let nextBuf = beforeBuf;
    if (
      mode === 'reverse-patch' &&
      !record.binary &&
      currentBuf &&
      record.after_hash &&
      currentHash !== record.after_hash
    ) {
      const afterText = store.getText(record.after_hash) ?? '';
      const beforeText = beforeBuf.toString('utf8');
      const reversePatch = createTwoFilesPatch(
        record.path,
        record.path,
        afterText,
        beforeText,
        '',
        ''
      );
      const patched = applyPatch(currentBuf.toString('utf8'), reversePatch);
      if (patched === false) {
        conflicts.push({
          path: record.path,
          reason: 'Reverse patch conflicted with later edits.',
          diskHash: currentHash,
          expectedAfterHash: record.after_hash,
        });
        continue;
      }
      nextBuf = Buffer.from(patched, 'utf8');
    }

    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, nextBuf);
    const nextHash = store.putBuffer(nextBuf);
    store.setShadowHash(record.path, nextHash);
    reverted.push(record.path);

    backupFiles.push({
      path: record.path,
      op: currentHash ? 'change' : 'add',
      before_hash: currentHash,
      after_hash: nextHash,
      additions: 0,
      deletions: 0,
      binary: isBinaryBuffer(nextBuf),
      updated_at: new Date().toISOString(),
    });
  }

  let backupStep: number | undefined;
  if (backupFiles.length > 0) {
    const maxStep = run.steps.reduce((m, s) => Math.max(m, s.step), 0);
    backupStep = maxStep + 1;
    const now = new Date().toISOString();
    run.steps.push({
      step: backupStep,
      role: 'ops',
      agent: 'StepDiff',
      status: 'done',
      text: `[Ops] Reverted ${reverted.length} file(s) from step ${stepNumber}`,
      milestone: false,
      started_at: now,
      finished_at: now,
      files: backupFiles,
    });
    run.updated_at = now;
    store.saveRun(run);
  }

  return {
    ok: conflicts.length === 0,
    reverted,
    conflicts,
    backupStep,
  };
}
