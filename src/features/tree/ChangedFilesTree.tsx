import { useMemo, useState, type RefObject } from 'react';
import { FileCode, FileMinus, FilePlus, Search } from 'lucide-react';
import type { FileDiffPayload, FileOp } from '../../types';

interface ChangedFilesTreeProps {
  diffs: FileDiffPayload[];
  selectedPath: string | null;
  onSelectPath: (path: string) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

export function ChangedFilesTree({
  diffs,
  selectedPath,
  onSelectPath,
  searchInputRef,
}: ChangedFilesTreeProps) {
  const [query, setQuery] = useState('');
  const [opFilter, setOpFilter] = useState<FileOp | 'all'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return diffs.filter((d) => {
      if (opFilter !== 'all' && d.op !== opFilter) return false;
      if (q && !d.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [diffs, opFilter, query]);

  const totalAdd = diffs.reduce((s, d) => s + d.additions, 0);
  const totalDel = diffs.reduce((s, d) => s + d.deletions, 0);

  return (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60">
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Files ({filtered.length}/{diffs.length})
        </span>
        <span className="font-mono text-[11px]">
          <span className="text-emerald-600 dark:text-emerald-400">+{totalAdd}</span>{' '}
          <span className="text-rose-600 dark:text-rose-400">-{totalDel}</span>
        </span>
      </div>

      <div className="space-y-2 border-b border-slate-200 p-2 dark:border-slate-800">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter files (/)..."
            className="h-7.5 w-full rounded-lg border border-slate-200 bg-slate-50 pr-2.5 pl-7.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1">
          {(
            [
              ['all', 'All'],
              ['add', '+ Add'],
              ['change', '~ Mod'],
              ['unlink', '- Del'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setOpFilter(val)}
              className={`flex-1 rounded-md py-1 text-[11px] font-medium cursor-pointer ${
                opFilter === val
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filtered.length === 0 ? (
          <div className="p-4 text-center text-xs text-slate-400">
            No matching file changes.
          </div>
        ) : (
          filtered.map((file) => {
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
