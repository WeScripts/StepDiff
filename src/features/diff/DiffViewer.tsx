import { useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { FileDiffPayload } from '../../types';

interface DiffViewerProps {
  diff: FileDiffPayload | null;
  canRevert: boolean;
  onRevertFile: (path: string) => void;
  mode?: 'unified' | 'split';
  onModeChange?: (mode: 'unified' | 'split') => void;
}

export function DiffViewer({
  diff,
  canRevert,
  onRevertFile,
  mode: controlledMode,
  onModeChange,
}: DiffViewerProps) {
  const [internalMode, setInternalMode] = useState<'unified' | 'split'>('unified');
  const [copied, setCopied] = useState(false);
  const mode = controlledMode ?? internalMode;
  const setMode = (next: 'unified' | 'split') => {
    setInternalMode(next);
    onModeChange?.(next);
  };

  if (!diff) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-slate-400">
        Select a file from the left tree to inspect its step diff.
      </div>
    );
  }

  async function copyPatch() {
    if (!diff) return;
    await navigator.clipboard.writeText(diff.patch);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex h-full flex-col bg-white dark:bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            {diff.path}
          </span>
          <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
            +{diff.additions}
          </span>
          <span className="font-mono text-[11px] text-rose-600 dark:text-rose-400">
            -{diff.deletions}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMode('unified')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer ${
                mode === 'unified'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Unified
            </button>
            <button
              type="button"
              onClick={() => setMode('split')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer ${
                mode === 'split'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Split
            </button>
          </div>

          <button
            type="button"
            onClick={copyPatch}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Patch'}
          </button>

          {canRevert && (
            <button
              type="button"
              onClick={() => onRevertFile(diff.path)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Revert File
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto font-mono text-xs">
        {diff.binary ? (
          <div className="p-6 text-slate-500">Binary file changed ({diff.op}).</div>
        ) : diff.hunks.length === 0 ? (
          <div className="p-6 text-slate-500">No textual diff lines.</div>
        ) : (
          diff.hunks.map((hunk, hIdx) => (
            <div key={hIdx} className="border-b border-slate-100 dark:border-slate-900">
              <div className="bg-slate-100/80 px-4 py-1 text-[11px] text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                {hunk.header}
              </div>

              {mode === 'unified' ? (
                <div>
                  {hunk.lines.map((line, lIdx) => {
                    const rowCls =
                      line.type === 'add'
                        ? 'bg-emerald-50/90 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : line.type === 'del'
                          ? 'bg-rose-50/90 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                          : 'text-slate-700 dark:text-slate-300';
                    const prefix = line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ';
                    return (
                      <div key={lIdx} className={`flex ${rowCls}`}>
                        <span className="w-11 shrink-0 select-none border-r border-slate-200/70 px-2 py-0.5 text-right text-[11px] text-slate-400 dark:border-slate-800">
                          {line.oldLine ?? ''}
                        </span>
                        <span className="w-11 shrink-0 select-none border-r border-slate-200/70 px-2 py-0.5 text-right text-[11px] text-slate-400 dark:border-slate-800">
                          {line.newLine ?? ''}
                        </span>
                        <span className="w-5 shrink-0 select-none text-center py-0.5">
                          {prefix}
                        </span>
                        <pre className="flex-1 whitespace-pre-wrap break-all py-0.5 pr-3">
                          {line.content}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-900">
                  {hunk.lines.map((line, lIdx) => (
                    <div key={lIdx} className="grid grid-cols-2">
                      <div
                        className={`flex border-r border-slate-200 dark:border-slate-800 ${
                          line.type === 'del'
                            ? 'bg-rose-50/90 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                            : line.type === 'add'
                              ? 'bg-slate-50/50 dark:bg-slate-900/30'
                              : ''
                        }`}
                      >
                        <span className="w-10 shrink-0 select-none px-2 py-0.5 text-right text-[11px] text-slate-400">
                          {line.type !== 'add' ? (line.oldLine ?? '') : ''}
                        </span>
                        <pre className="flex-1 whitespace-pre-wrap break-all py-0.5 pr-2">
                          {line.type !== 'add' ? line.content : ''}
                        </pre>
                      </div>
                      <div
                        className={`flex ${
                          line.type === 'add'
                            ? 'bg-emerald-50/90 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                            : line.type === 'del'
                              ? 'bg-slate-50/50 dark:bg-slate-900/30'
                              : ''
                        }`}
                      >
                        <span className="w-10 shrink-0 select-none px-2 py-0.5 text-right text-[11px] text-slate-400">
                          {line.type !== 'del' ? (line.newLine ?? '') : ''}
                        </span>
                        <pre className="flex-1 whitespace-pre-wrap break-all py-0.5 pr-2">
                          {line.type !== 'del' ? line.content : ''}
                        </pre>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
