import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  GitCompareArrows,
  Moon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  FileDiffPayload,
  RevertConflict,
  RunManifest,
  WatcherStatus,
} from './types';
import {
  buildMarkdownDiffReport,
  buildUnifiedPatchBundle,
  triggerDiffDownload,
} from './lib/exportDiff';
import { StepScrubber } from './features/scrubber/StepScrubber';
import { ChangedFilesTree } from './features/tree/ChangedFilesTree';
import { DiffViewer } from './features/diff/DiffViewer';

export default function App() {
  const [dark, setDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  const [status, setStatus] = useState<WatcherStatus | null>(null);
  const [runs, setRuns] = useState<RunManifest[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedStep, setSelectedStep] = useState<number | 'all'>('all');
  const [diffs, setDiffs] = useState<FileDiffPayload[]>([]);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>('unified');
  const [conflicts, setConflicts] = useState<RevertConflict[]>([]);
  const [pendingRevertTarget, setPendingRevertTarget] = useState<{
    step: number;
    path?: string;
  } | null>(null);
  const [banner, setBanner] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadRunsAndStatus = useCallback(async () => {
    try {
      const [statusRes, runsRes] = await Promise.all([fetch('/api/status'), fetch('/api/runs')]);
      if (statusRes.ok) {
        setStatus((await statusRes.json()) as WatcherStatus);
      }
      if (runsRes.ok) {
        const data = (await runsRes.json()) as { runs: RunManifest[] };
        setRuns(data.runs);
        setSelectedTaskId((prev) =>
          prev && data.runs.some((r) => r.task_id === prev) ? prev : data.runs[0]?.task_id ?? null
        );
      }
    } catch {
      // ignore initial offline error
    }
  }, []);

  useEffect(() => {
    void loadRunsAndStatus();
  }, [loadRunsAndStatus]);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/stream');

    es.addEventListener('run:updated', (evt) => {
      try {
        const updated = JSON.parse((evt as MessageEvent).data) as RunManifest;
        setRuns((prev) => {
          const others = prev.filter((r) => r.task_id !== updated.task_id);
          return [updated, ...others].sort(
            (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)
          );
        });
        setSelectedTaskId((prev) => prev ?? updated.task_id);
      } catch {
        // ignore
      }
    });

    es.addEventListener('run:deleted', (evt) => {
      try {
        const { task_id } = JSON.parse((evt as MessageEvent).data) as { task_id: string };
        setRuns((prev) => {
          const next = prev.filter((r) => r.task_id !== task_id);
          setSelectedTaskId((curr) => (curr === task_id ? next[0]?.task_id ?? null : curr));
          return next;
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener('watcher:status', (evt) => {
      try {
        setStatus(JSON.parse((evt as MessageEvent).data) as WatcherStatus);
      } catch {
        // ignore
      }
    });

    return () => es.close();
  }, []);

  const activeRun = useMemo(
    () => runs.find((r) => r.task_id === selectedTaskId) ?? null,
    [runs, selectedTaskId]
  );

  useEffect(() => {
    if (!activeRun) {
      setDiffs([]);
      setSelectedPath(null);
      return;
    }

    const url =
      selectedStep === 'all'
        ? `/api/runs/${encodeURIComponent(activeRun.task_id)}/diff`
        : `/api/runs/${encodeURIComponent(activeRun.task_id)}/steps/${selectedStep}/diff`;

    fetch(url)
      .then((res) => (res.ok ? res.json() : { diffs: [] }))
      .then((data: { diffs?: FileDiffPayload[] }) => {
        const list = data.diffs || [];
        setDiffs(list);
        setSelectedPath((prev) =>
          prev && list.some((d) => d.path === prev) ? prev : list[0]?.path ?? null
        );
      })
      .catch(() => setDiffs([]));
  }, [activeRun, selectedStep]);

  const activeDiff = useMemo(
    () => diffs.find((d) => d.path === selectedPath) ?? null,
    [diffs, selectedPath]
  );

  const activeStepObj = useMemo(
    () =>
      selectedStep === 'all'
        ? null
        : activeRun?.steps.find((s) => s.step === selectedStep) ?? null,
    [activeRun, selectedStep]
  );

  // Keyboard shortcuts: /, [, ], j, k, u, s, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && conflicts.length > 0) {
        setConflicts([]);
        setPendingRevertTarget(null);
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'u') {
        setDiffMode('unified');
      } else if (e.key === 's') {
        setDiffMode('split');
      } else if (e.key === 'j' && diffs.length > 0) {
        const idx = diffs.findIndex((d) => d.path === selectedPath);
        const next = diffs[Math.min(diffs.length - 1, idx + 1)];
        if (next) setSelectedPath(next.path);
      } else if (e.key === 'k' && diffs.length > 0) {
        const idx = diffs.findIndex((d) => d.path === selectedPath);
        const prev = diffs[Math.max(0, idx - 1)];
        if (prev) setSelectedPath(prev.path);
      } else if ((e.key === '[' || e.key === ']') && activeRun && activeRun.steps.length > 0) {
        const stepNums = activeRun.steps.map((s) => s.step);
        if (selectedStep === 'all') {
          setSelectedStep(e.key === ']' ? stepNums[0] : stepNums[stepNums.length - 1]);
        } else {
          const idx = stepNums.indexOf(selectedStep);
          const nextIdx = e.key === ']' ? idx + 1 : idx - 1;
          if (nextIdx >= 0 && nextIdx < stepNums.length) {
            setSelectedStep(stepNums[nextIdx]);
          } else {
            setSelectedStep('all');
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRun, conflicts.length, diffs, selectedPath, selectedStep]);

  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('stepdiff_theme', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      return next;
    });
  };

  async function togglePause() {
    if (!status) return;
    const endpoint = status.paused ? '/api/watcher/resume' : '/api/watcher/pause';
    const res = await fetch(endpoint, { method: 'POST' });
    if (res.ok) setStatus((await res.json()) as WatcherStatus);
  }

  async function deleteRun(taskId: string) {
    if (!window.confirm(`Delete captured run "${taskId}"?`)) return;
    const res = await fetch(`/api/runs/${encodeURIComponent(taskId)}`, { method: 'DELETE' });
    if (res.ok) {
      setBanner(`Deleted run "${taskId}".`);
      void loadRunsAndStatus();
    }
  }

  async function executeRevert(
    step: number,
    targetPath?: string,
    mode: 'safe' | 'force' | 'reverse-patch' = 'safe'
  ) {
    if (!activeRun) return;
    const res = await fetch(
      `/api/runs/${encodeURIComponent(activeRun.task_id)}/steps/${step}/revert`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, mode }),
      }
    );
    const data = (await res.json()) as {
      ok: boolean;
      reverted: string[];
      conflicts: RevertConflict[];
      backupStep?: number;
    };

    if (res.status === 409 && data.conflicts.length > 0) {
      setConflicts(data.conflicts);
      setPendingRevertTarget({ step, path: targetPath });
      return;
    }

    setConflicts([]);
    setPendingRevertTarget(null);
    setBanner(
      `Reverted ${data.reverted.length} file(s) from Step ${step}${
        data.backupStep ? ` (backup saved as Step ${data.backupStep})` : ''
      }.`
    );
    void loadRunsAndStatus();
  }

  const stepLabel = selectedStep === 'all' ? 'whole-run' : `step-${selectedStep}`;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Header */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
            <GitCompareArrows className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-tight">StepDiff</span>

          <span
            className={`hidden items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:inline-flex ${
              status?.relayConnected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Radio className="h-3 w-3" />
            {status?.relayConnected ? 'Relay SSE Connected' : 'Local Watcher'}
          </span>

          {status?.activeTaskId && (
            <span className="hidden rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] text-indigo-700 lg:inline dark:bg-indigo-950/60 dark:text-indigo-300">
              active: {status.activeTaskId}#{status.activeStep ?? 1}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {activeRun && diffs.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  triggerDiffDownload(
                    `stepdiff-${activeRun.task_id}-${stepLabel}.patch`,
                    buildUnifiedPatchBundle(diffs),
                    'text/x-diff;charset=utf-8'
                  )
                }
                className="hidden h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                title="Export unified .patch"
              >
                <Download className="h-3.5 w-3.5" />
                .patch
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDiffDownload(
                    `stepdiff-${activeRun.task_id}-${stepLabel}.md`,
                    buildMarkdownDiffReport(activeRun, stepLabel, diffs),
                    'text/markdown;charset=utf-8'
                  )
                }
                className="hidden h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                title="Export Markdown diff report"
              >
                <FileText className="h-3.5 w-3.5" />
                .md
              </button>
            </>
          )}

          {selectedStep !== 'all' && diffs.length > 0 && (
            <button
              type="button"
              onClick={() => void executeRevert(selectedStep)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Revert Step {selectedStep}
            </button>
          )}

          <button
            type="button"
            onClick={() => void togglePause()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
          >
            {status?.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {status?.paused ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
            aria-label="Toggle theme"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {banner && (
        <div className="flex items-center justify-between border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Runs Sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-slate-900/60">
          <div className="border-b border-slate-200 px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800">
            Captured Runs ({runs.length})
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {runs.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                No runs captured yet. Start Relay or edit files in the watched workspace.
              </div>
            ) : (
              runs.map((run) => {
                const active = run.task_id === selectedTaskId;
                return (
                  <div
                    key={run.task_id}
                    className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTaskId(run.task_id);
                        setSelectedStep('all');
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="truncate font-mono font-semibold">{run.task_id}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {run.agent} · {run.steps.length} step(s)
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteRun(run.task_id)}
                      title={`Delete run ${run.task_id}`}
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:text-rose-600 group-hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Replay Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {activeRun ? (
            <>
              <StepScrubber
                steps={activeRun.steps}
                selectedStep={selectedStep}
                onSelectStep={setSelectedStep}
              />

              {activeStepObj && (
                <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    [{activeStepObj.role}]
                  </span>{' '}
                  {activeStepObj.text}
                </div>
              )}

              <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[260px_1fr]">
                <ChangedFilesTree
                  diffs={diffs}
                  selectedPath={selectedPath}
                  onSelectPath={setSelectedPath}
                  searchInputRef={searchInputRef}
                />
                <DiffViewer
                  diff={activeDiff}
                  canRevert={selectedStep !== 'all'}
                  onRevertFile={(p) => {
                    if (selectedStep !== 'all') {
                      void executeRevert(selectedStep, p);
                    }
                  }}
                  mode={diffMode}
                  onModeChange={setDiffMode}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <GitCompareArrows className="h-10 w-10 text-slate-300 dark:text-slate-700" />
              <h2 className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                Waiting for Step Snapshots
              </h2>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                StepDiff watches your local workspace and links file changes to active{' '}
                <code className="font-mono">task_id + step</code> events from Relay without
                creating Git commits.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Conflict Resolution Modal */}
      {conflicts.length > 0 && pendingRevertTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-sm font-semibold">Revert Conflict Detected</h3>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Later edits touched the same file(s) after Step {pendingRevertTarget.step}. Choose how
              to proceed:
            </p>
            <ul className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-950">
              {conflicts.map((c) => (
                <li key={c.path} className="font-mono text-slate-700 dark:text-slate-300">
                  {c.path}: <span className="text-slate-500">{c.reason}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConflicts([]);
                  setPendingRevertTarget(null);
                }}
                className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-medium dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  void executeRevert(
                    pendingRevertTarget.step,
                    pendingRevertTarget.path,
                    'reverse-patch'
                  )
                }
                className="h-8 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
              >
                Reverse-Patch Apply
              </button>
              <button
                type="button"
                onClick={() =>
                  void executeRevert(pendingRevertTarget.step, pendingRevertTarget.path, 'force')
                }
                className="h-8 rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700 cursor-pointer"
              >
                Force Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
