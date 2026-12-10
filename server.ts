import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Response } from 'express';
import dotenv from 'dotenv';
import chokidar from 'chokidar';
import type {
  FileChangeRecord,
  FileDiffPayload,
  FileOp,
  RunManifest,
  StepSnapshot,
  WatcherStatus,
} from './src/types.js';
import { BlobStore, isBinaryBuffer } from './src/lib/blobStore.js';
import { computeFileDiff } from './src/lib/diffEngine.js';
import { revertStepFiles, type RevertMode } from './src/lib/revertEngine.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface StepDiffConfig {
  port: number;
  host: string;
  relayUrl: string;
  watchRoot: string;
  storageDir: string;
  maxFileBytes: number;
  ignore: string[];
}

export function loadConfig(): StepDiffConfig {
  const configPath = path.resolve(__dirname, 'stepdiff.config.json');
  let fileCfg: Partial<StepDiffConfig> = {};
  if (fs.existsSync(configPath)) {
    try {
      fileCfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {
      fileCfg = {};
    }
  }

  return {
    port: Number(process.env.PORT || fileCfg.port || 3049),
    host: process.env.HOST || fileCfg.host || '0.0.0.0',
    relayUrl: process.env.RELAY_URL || fileCfg.relayUrl || 'http://localhost:3045',
    watchRoot: path.resolve(__dirname, process.env.STEPDIFF_WATCH_ROOT || fileCfg.watchRoot || '.'),
    storageDir: path.resolve(
      __dirname,
      process.env.STEPDIFF_STORAGE_DIR || fileCfg.storageDir || '.stepdiff'
    ),
    maxFileBytes: Number(fileCfg.maxFileBytes || 1048576),
    ignore: fileCfg.ignore || [
      '**/.git/**',
      '**/.stepdiff/**',
      '**/node_modules/**',
      '**/dist/**',
    ],
  };
}

export interface StepDiffAppOptions {
  watchRoot?: string;
  storageDir?: string;
  relayUrl?: string;
  maxFileBytes?: number;
}

export function createStepDiffApp(options: StepDiffAppOptions = {}) {
  const cfg = loadConfig();
  const watchRoot = options.watchRoot ?? cfg.watchRoot;
  const storageDir = options.storageDir ?? cfg.storageDir;
  const relayUrl = options.relayUrl ?? cfg.relayUrl;
  const maxFileBytes = options.maxFileBytes ?? cfg.maxFileBytes;

  const store = new BlobStore(storageDir);
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const sseClients = new Set<Response>();
  let paused = false;
  let relayConnected = false;
  let activeTaskId: string | null = null;
  let activeStep: number | null = null;

  function broadcast(event: string, data: unknown) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function getStatus(): WatcherStatus {
    return {
      watchRoot,
      storageDir,
      relayUrl,
      relayConnected,
      paused,
      activeTaskId,
      activeStep,
      trackedFiles: store.getShadowCount(),
      runCount: store.listRuns().length,
    };
  }

  function ensureRun(
    taskId: string,
    meta: { channel?: string; agent?: string } = {}
  ): RunManifest {
    const existing = store.loadRun(taskId);
    if (existing) return existing;
    const now = new Date().toISOString();
    const created: RunManifest = {
      task_id: taskId,
      channel: meta.channel || taskId,
      agent: meta.agent || 'AI Agent',
      created_at: now,
      updated_at: now,
      steps: [],
    };
    store.saveRun(created);
    return created;
  }

  function ensureStep(
    run: RunManifest,
    stepNum: number,
    meta: {
      role?: string;
      agent?: string;
      status?: string;
      text?: string;
      milestone?: boolean;
      finished_at?: string | null;
    } = {}
  ): StepSnapshot {
    let found = run.steps.find((s) => s.step === stepNum);
    if (!found) {
      found = {
        step: stepNum,
        role: meta.role || 'coder',
        agent: meta.agent || run.agent,
        status: meta.status || 'working',
        text: meta.text || `Step ${stepNum}`,
        milestone: Boolean(meta.milestone),
        started_at: new Date().toISOString(),
        finished_at: meta.finished_at ?? null,
        files: [],
      };
      run.steps.push(found);
      run.steps.sort((a, b) => a.step - b.step);
    } else {
      if (meta.role) found.role = meta.role;
      if (meta.agent) found.agent = meta.agent;
      if (meta.status) found.status = meta.status;
      if (meta.text) found.text = meta.text;
      if (typeof meta.milestone === 'boolean') found.milestone = meta.milestone;
      if (meta.finished_at !== undefined) found.finished_at = meta.finished_at;
    }
    return found;
  }

  function recordFileEvent(
    relPathRaw: string,
    op: FileOp,
    target?: { taskId: string; step: number; agent?: string; role?: string; text?: string }
  ) {
    if (paused && !target) return;
    const relPath = relPathRaw.replace(/\\/g, '/');
    const taskId = target?.taskId ?? activeTaskId ?? 'manual-session';
    const stepNum = target?.step ?? activeStep ?? 1;

    const absPath = path.resolve(watchRoot, relPath);
    const beforeHash = store.getShadowHash(relPath);
    let afterHash: string | null = null;
    let binary = false;
    let additions = 0;
    let deletions = 0;

    if (op !== 'unlink' && fs.existsSync(absPath)) {
      const stat = fs.statSync(absPath);
      if (stat.size > maxFileBytes) return;
      const buf = fs.readFileSync(absPath);
      binary = isBinaryBuffer(buf);
      afterHash = store.putBuffer(buf);
      if (beforeHash === afterHash) return;
    } else if (op === 'unlink' && beforeHash === null) {
      return;
    }

    if (!binary) {
      const beforeText = beforeHash ? (store.getText(beforeHash) ?? '') : '';
      const afterText = afterHash ? (store.getText(afterHash) ?? '') : '';
      const diffPayload = computeFileDiff({
        path: relPath,
        op,
        beforeText,
        afterText,
        binary: false,
      });
      additions = diffPayload.additions;
      deletions = diffPayload.deletions;
    }

    store.setShadowHash(relPath, afterHash);

    const run = ensureRun(taskId, { agent: target?.agent });
    const step = ensureStep(run, stepNum, {
      agent: target?.agent,
      role: target?.role,
      text: target?.text,
    });

    const existingIdx = step.files.findIndex((f) => f.path === relPath);
    const initialBefore = existingIdx >= 0 ? step.files[existingIdx].before_hash : beforeHash;
    const effectiveOp: FileOp =
      initialBefore === null && afterHash !== null
        ? 'add'
        : afterHash === null
          ? 'unlink'
          : 'change';

    let finalAdditions = additions;
    let finalDeletions = deletions;
    if (!binary && existingIdx >= 0) {
      const origText = initialBefore ? (store.getText(initialBefore) ?? '') : '';
      const currText = afterHash ? (store.getText(afterHash) ?? '') : '';
      const combined = computeFileDiff({
        path: relPath,
        op: effectiveOp,
        beforeText: origText,
        afterText: currText,
        binary: false,
      });
      finalAdditions = combined.additions;
      finalDeletions = combined.deletions;
    }

    const record: FileChangeRecord = {
      path: relPath,
      op: effectiveOp,
      before_hash: initialBefore,
      after_hash: afterHash,
      additions: finalAdditions,
      deletions: finalDeletions,
      binary,
      updated_at: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      step.files[existingIdx] = record;
    } else {
      step.files.push(record);
    }

    run.updated_at = new Date().toISOString();
    store.saveRun(run);
    broadcast('run:updated', run);
  }

  function indexShadowBaseline(dir: string) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (
        entry.name === '.git' ||
        entry.name === '.stepdiff' ||
        entry.name === 'node_modules' ||
        entry.name === 'dist'
      ) {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        indexShadowBaseline(full);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(full);
          if (stat.size <= maxFileBytes) {
            const buf = fs.readFileSync(full);
            if (!isBinaryBuffer(buf)) {
              const rel = path.relative(watchRoot, full).replace(/\\/g, '/');
              const hash = store.putBuffer(buf);
              store.setShadowHash(rel, hash);
            }
          }
        } catch {
          // ignore unreadable files
        }
      }
    }
  }

  function handleRelayPostEvent(post: {
    task_id?: string;
    channel?: string;
    agent?: string;
    role?: string;
    step?: number;
    phase?: string;
    status?: string;
    milestone?: boolean;
    text?: string;
  }) {
    const taskId = post.task_id || post.channel || 'default-run';
    const stepNum = Number(post.step) || 1;
    activeTaskId = taskId;
    activeStep = stepNum;

    const run = ensureRun(taskId, { channel: post.channel, agent: post.agent });
    ensureStep(run, stepNum, {
      role: post.role,
      agent: post.agent,
      status: post.status,
      text: post.text,
      milestone: post.milestone,
      finished_at: post.phase === 'finish' ? new Date().toISOString() : undefined,
    });
    run.updated_at = new Date().toISOString();
    store.saveRun(run);
    broadcast('run:updated', run);
    broadcast('watcher:status', getStatus());
  }

  // REST Endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'stepdiff', ...getStatus() });
  });

  app.get('/api/status', (_req, res) => {
    res.json(getStatus());
  });

  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    sseClients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  app.get('/api/runs', (_req, res) => {
    res.json({ runs: store.listRuns() });
  });

  app.get('/api/runs/:taskId', (req, res) => {
    const run = store.loadRun(req.params.taskId);
    if (!run) return res.status(404).json({ error: 'Run not found.' });
    res.json({ run });
  });

  app.get('/api/runs/:taskId/steps/:step/diff', (req, res) => {
    const run = store.loadRun(req.params.taskId);
    if (!run) return res.status(404).json({ error: 'Run not found.' });
    const stepNum = Number(req.params.step);
    const step = run.steps.find((s) => s.step === stepNum);
    if (!step) return res.status(404).json({ error: 'Step not found.' });

    const diffs: FileDiffPayload[] = step.files.map((f) =>
      computeFileDiff({
        path: f.path,
        op: f.op,
        beforeText: f.before_hash ? (store.getText(f.before_hash) ?? '') : '',
        afterText: f.after_hash ? (store.getText(f.after_hash) ?? '') : '',
        binary: f.binary,
      })
    );

    res.json({ step, diffs });
  });

  app.get('/api/runs/:taskId/diff', (req, res) => {
    const run = store.loadRun(req.params.taskId);
    if (!run) return res.status(404).json({ error: 'Run not found.' });

    const byPath = new Map<
      string,
      { firstBefore: string | null; lastAfter: string | null; binary: boolean }
    >();

    for (const s of run.steps) {
      for (const f of s.files) {
        const entry = byPath.get(f.path);
        if (!entry) {
          byPath.set(f.path, {
            firstBefore: f.before_hash,
            lastAfter: f.after_hash,
            binary: f.binary,
          });
        } else {
          entry.lastAfter = f.after_hash;
          entry.binary = f.binary;
        }
      }
    }

    const diffs: FileDiffPayload[] = [];
    for (const [filePath, span] of byPath.entries()) {
      if (span.firstBefore === span.lastAfter) continue;
      const op: FileOp =
        span.firstBefore === null ? 'add' : span.lastAfter === null ? 'unlink' : 'change';
      diffs.push(
        computeFileDiff({
          path: filePath,
          op,
          beforeText: span.firstBefore ? (store.getText(span.firstBefore) ?? '') : '',
          afterText: span.lastAfter ? (store.getText(span.lastAfter) ?? '') : '',
          binary: span.binary,
        })
      );
    }

    res.json({ task_id: run.task_id, diffs });
  });

  app.post('/api/runs/:taskId/steps/:step/capture', (req, res) => {
    const { taskId } = req.params;
    const stepNum = Math.max(1, Math.floor(Number(req.params.step) || 1));
    const body = req.body as {
      path?: string;
      op?: FileOp;
      agent?: string;
      role?: string;
      text?: string;
    };

    if (!body?.path) {
      return res.status(400).json({ error: '`path` is required.' });
    }

    const abs = path.resolve(watchRoot, body.path);
    const op: FileOp = body.op || (fs.existsSync(abs) ? 'change' : 'unlink');

    recordFileEvent(body.path, op, {
      taskId,
      step: stepNum,
      agent: body.agent,
      role: body.role,
      text: body.text,
    });

    const run = store.loadRun(taskId);
    res.status(201).json({ run });
  });

  app.post('/api/runs/:taskId/steps/:step/revert', (req, res) => {
    const run = store.loadRun(req.params.taskId);
    if (!run) return res.status(404).json({ error: 'Run not found.' });
    const stepNum = Number(req.params.step);
    const body = (req.body || {}) as { path?: string; mode?: RevertMode };

    const result = revertStepFiles({
      watchRoot,
      store,
      run,
      stepNumber: stepNum,
      targetPath: body.path,
      mode: body.mode || 'safe',
    });

    if (result.reverted.length > 0) {
      broadcast('run:updated', store.loadRun(req.params.taskId));
      if (process.env.VITEST !== 'true') {
        void fetch(`${relayUrl.replace(/\/$/, '')}/api/posts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            schema: 1,
            task_id: run.task_id,
            agent: 'StepDiff',
            channel: run.channel || run.task_id,
            role: 'ops',
            step: stepNum,
            phase: 'meta',
            status: 'note',
            text: `[Ops] Reverted ${result.reverted.join(', ')} from step ${stepNum}`,
            created_at: new Date().toISOString(),
            idempotency_key: `${run.task_id}:${stepNum}:meta:revert-${Date.now()}`,
          }),
        }).catch(() => {});
      }
    }

    res.status(result.ok ? 200 : 409).json(result);
  });

  app.delete('/api/runs/:taskId', (req, res) => {
    const deleted = store.deleteRun(req.params.taskId);
    if (!deleted) return res.status(404).json({ error: 'Run not found.' });
    broadcast('run:deleted', { task_id: req.params.taskId });
    broadcast('watcher:status', getStatus());
    res.json({ ok: true, task_id: req.params.taskId });
  });

  app.post('/api/watcher/pause', (_req, res) => {
    paused = true;
    broadcast('watcher:status', getStatus());
    res.json(getStatus());
  });

  app.post('/api/watcher/resume', (_req, res) => {
    paused = false;
    broadcast('watcher:status', getStatus());
    res.json(getStatus());
  });

  return {
    app,
    store,
    indexShadowBaseline: () => indexShadowBaseline(watchRoot),
    recordFileEvent,
    handleRelayPostEvent,
    setRelayConnected: (val: boolean) => {
      relayConnected = val;
      broadcast('watcher:status', getStatus());
    },
  };
}

async function connectRelaySse(
  relayUrl: string,
  onPost: (post: Record<string, unknown>) => void,
  onStatus: (connected: boolean) => void
) {
  const streamUrl = `${relayUrl.replace(/\/$/, '')}/api/stream`;
  try {
    const res = await fetch(streamUrl);
    if (!res.ok || !res.body) {
      onStatus(false);
      setTimeout(() => void connectRelaySse(relayUrl, onPost, onStatus), 5000);
      return;
    }
    onStatus(true);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:') && currentEvent === 'post:created') {
          try {
            const parsed = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
            onPost(parsed);
          } catch {
            // ignore malformed JSON
          }
        }
      }
    }
  } catch {
    onStatus(false);
  }
  onStatus(false);
  setTimeout(() => void connectRelaySse(relayUrl, onPost, onStatus), 5000);
}

async function startServer() {
  const cfg = loadConfig();
  const runtime = createStepDiffApp();
  runtime.indexShadowBaseline();

  const watcher = chokidar.watch(cfg.watchRoot, {
    ignored: cfg.ignore,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
  });

  watcher.on('add', (p) => runtime.recordFileEvent(path.relative(cfg.watchRoot, p), 'add'));
  watcher.on('change', (p) => runtime.recordFileEvent(path.relative(cfg.watchRoot, p), 'change'));
  watcher.on('unlink', (p) => runtime.recordFileEvent(path.relative(cfg.watchRoot, p), 'unlink'));

  void connectRelaySse(cfg.relayUrl, runtime.handleRelayPostEvent, runtime.setRelayConnected);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      runtime.app.use(express.static(distDir));
      runtime.app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    runtime.app.use(vite.middlewares);
  }

  runtime.app.listen(cfg.port, cfg.host, () => {
    console.log(`StepDiff listening on http://localhost:${cfg.port}`);
  });
}

if (process.env.VITEST !== 'true' && process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch((err) => {
    console.error('Failed to start StepDiff server:', err);
    process.exit(1);
  });
}
