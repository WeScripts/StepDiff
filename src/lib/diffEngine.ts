import { createTwoFilesPatch, structuredPatch } from 'diff';
import type { DiffHunk, DiffLine, FileDiffPayload, FileOp } from '../types.js';

export function computeFileDiff(params: {
  path: string;
  op: FileOp;
  beforeText: string;
  afterText: string;
  binary: boolean;
}): FileDiffPayload {
  const { path, op, beforeText, afterText, binary } = params;

  if (binary) {
    return {
      path,
      op,
      binary: true,
      additions: 0,
      deletions: 0,
      hunks: [],
      patch: `Binary file ${path} (${op})`,
    };
  }

  const parsed = structuredPatch(
    `a/${path}`,
    `b/${path}`,
    beforeText,
    afterText,
    '',
    '',
    { context: 3 }
  );

  let additions = 0;
  let deletions = 0;

  const hunks: DiffHunk[] = parsed.hunks.map((hunk) => {
    let oldLine = hunk.oldStart;
    let newLine = hunk.newStart;
    const lines: DiffLine[] = [];

    for (const raw of hunk.lines) {
      if (raw.startsWith('+')) {
        additions += 1;
        lines.push({
          type: 'add',
          oldLine: null,
          newLine: newLine++,
          content: raw.slice(1),
        });
      } else if (raw.startsWith('-')) {
        deletions += 1;
        lines.push({
          type: 'del',
          oldLine: oldLine++,
          newLine: null,
          content: raw.slice(1),
        });
      } else if (raw.startsWith('\\')) {
        lines.push({
          type: 'context',
          oldLine: null,
          newLine: null,
          content: raw,
        });
      } else {
        lines.push({
          type: 'context',
          oldLine: oldLine++,
          newLine: newLine++,
          content: raw.startsWith(' ') ? raw.slice(1) : raw,
        });
      }
    }

    return {
      header: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
      lines,
    };
  });

  const patch = createTwoFilesPatch(`a/${path}`, `b/${path}`, beforeText, afterText, '', '');

  return {
    path,
    op,
    binary: false,
    additions,
    deletions,
    hunks,
    patch,
    beforeContent: beforeText,
    afterContent: afterText,
  };
}
