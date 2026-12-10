import { Flag, Layers } from 'lucide-react';
import type { StepSnapshot } from '../../types';

interface StepScrubberProps {
  steps: StepSnapshot[];
  selectedStep: number | 'all';
  onSelectStep: (step: number | 'all') => void;
}

export function StepScrubber({ steps, selectedStep, onSelectStep }: StepScrubberProps) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
      <button
        type="button"
        onClick={() => onSelectStep('all')}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
          selectedStep === 'all'
            ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/70 dark:text-indigo-300'
            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
        }`}
      >
        <Layers className="h-3.5 w-3.5" />
        Whole Run
      </button>

      <div className="h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />

      {steps.map((s) => {
        const active = selectedStep === s.step;
        const dotColor =
          s.status === 'error'
            ? 'bg-rose-500'
            : s.status === 'working'
              ? 'bg-sky-500 animate-pulse'
              : 'bg-emerald-500';
        return (
          <button
            key={s.step}
            type="button"
            onClick={() => onSelectStep(s.step)}
            title={s.text}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
              active
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white' : dotColor}`} />
            <span className="font-mono font-semibold">Step {s.step}</span>
            <span className={`text-[11px] ${active ? 'text-indigo-100' : 'text-slate-400'}`}>
              ({s.files.length})
            </span>
            {s.milestone && <Flag className="h-3 w-3 text-amber-400" />}
          </button>
        );
      })}
    </div>
  );
}
