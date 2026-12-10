import type { FileDiffPayload, RunManifest } from '../types';

export function buildUnifiedPatchBundle(diffs: FileDiffPayload[]): string {
  return diffs.map((d) => d.patch).join('\n');
}

export function buildMarkdownDiffReport(
  run: RunManifest,
  stepLabel: string,
  diffs: FileDiffPayload[]
): string {
  const totalAdd = diffs.reduce((s, d) => s + d.additions, 0);
  const totalDel = diffs.reduce((s, d) => s + d.deletions, 0);

  const lines: string[] = [
    `# StepDiff Report — ${run.task_id} (${stepLabel})`,
    '',
    `- **Agent:** ${run.agent}`,
    `- **Files Changed:** ${diffs.length} (+${totalAdd} / -${totalDel})`,
    `- **Generated:** ${new Date().toISOString()}`,
    '',
  ];

  for (const d of diffs) {
    lines.push(`## \`${d.path}\` (${d.op}, +${d.additions}/-${d.deletions})`, '');
    lines.push('```diff', d.patch.trimEnd(), '```', '');
  }

  return lines.join('\n');
}

export function triggerDiffDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
