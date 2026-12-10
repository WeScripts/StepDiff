import { FileCode, FileMinus, FilePlus } from 'lucide-react';
import type { FileDiffPayload } from '../../types';

interface ChangedFilesTreeProps {
  diffs: FileDiffPayload[];
  selectedPath: string | null;
  onSelectPath: (path: string) => void;
}

export function ChangedFilesTree({
  diffs,
  selectedPath,
  onSelectPath,
}: ChangedFilesTreeProps) {
  return (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60">
      <div className="border-b border-slate-200 px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800">
        Changed Files ({diffs.length})
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {diffs.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400">
            No file changes recorded for this selection.
          </div>
        ) : (
          diffs.map((file) => {
            const active = selectedPath === file.path;
            const Icon =
              file.op === 'add' ? FilePlus : file.op === 'unlink' ? FileMinus : FileCode;
            const iconColor =
              file.op === 'add'
                ? 'text-emerald-600 dark:text-emerald-400'
                : file.op === 'unlink'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-amber-600 dark:text-amber-400';

            return (
              <button
                key={file.path}
                type="button"
                onClick={() => onSelectPath(file.path)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${iconColor}`} />
                  <span className="truncate font-mono">{file.path}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px]">
                  <span className="text-emerald-600 dark:text-emerald-400">+{file.additions}</span>{' '}
                  <span className="text-rose-600 dark:text-rose-400">-{file.deletions}</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
