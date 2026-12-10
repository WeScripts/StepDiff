import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { RunManifest } from '../types.js';

export function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function isBinaryBuffer(buf: Buffer): boolean {
  const len = Math.min(buf.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

export class BlobStore {
  readonly blobsDir: string;
  readonly runsDir: string;
  private shadowHashes = new Map<string, string>();

  constructor(readonly storageDir: string) {
    this.blobsDir = path.join(storageDir, 'blobs');
    this.runsDir = path.join(storageDir, 'runs');
    fs.mkdirSync(this.blobsDir, { recursive: true });
    fs.mkdirSync(this.runsDir, { recursive: true });
  }

  private blobPath(hash: string): string {
    return path.join(this.blobsDir, `${hash}.gz`);
  }

  putBuffer(buf: Buffer): string {
    const hash = sha256Buffer(buf);
    const target = this.blobPath(hash);
    if (!fs.existsSync(target)) {
      fs.writeFileSync(target, zlib.gzipSync(buf));
    }
    return hash;
  }

  getBuffer(hash: string): Buffer | null {
    const target = this.blobPath(hash);
    if (!fs.existsSync(target)) return null;
    return zlib.gunzipSync(fs.readFileSync(target));
  }

  getText(hash: string): string | null {
    const buf = this.getBuffer(hash);
    if (!buf) return null;
    return buf.toString('utf8');
  }

  getShadowHash(relPath: string): string | null {
    return this.shadowHashes.get(relPath) ?? null;
  }

  setShadowHash(relPath: string, hash: string | null) {
    if (hash === null) {
      this.shadowHashes.delete(relPath);
    } else {
      this.shadowHashes.set(relPath, hash);
    }
  }

  getShadowCount(): number {
    return this.shadowHashes.size;
  }

  saveRun(run: RunManifest) {
    const safeId = run.task_id.replace(/[^a-zA-Z0-9._-]+/g, '_');
    const file = path.join(this.runsDir, `${safeId}.json`);
    fs.writeFileSync(file, JSON.stringify(run, null, 2), 'utf8');
  }

  loadRun(taskId: string): RunManifest | null {
    const safeId = taskId.replace(/[^a-zA-Z0-9._-]+/g, '_');
    const file = path.join(this.runsDir, `${safeId}.json`);
    if (!fs.existsSync(file)) return null;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as RunManifest;
    } catch {
      return null;
    }
  }

  listRuns(): RunManifest[] {
    if (!fs.existsSync(this.runsDir)) return [];
    const files = fs.readdirSync(this.runsDir).filter((f) => f.endsWith('.json'));
    const runs: RunManifest[] = [];
    for (const f of files) {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(this.runsDir, f), 'utf8')) as RunManifest;
        runs.push(parsed);
      } catch {
        // skip corrupt manifest
      }
    }
    return runs.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  }

  deleteRun(taskId: string): boolean {
    const safeId = taskId.replace(/[^a-zA-Z0-9._-]+/g, '_');
    const file = path.join(this.runsDir, `${safeId}.json`);
    if (!fs.existsSync(file)) return false;
    fs.unlinkSync(file);
    return true;
  }
}
