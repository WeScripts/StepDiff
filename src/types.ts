export type FileOp = 'add' | 'change' | 'unlink';

export interface FileChangeRecord {
  path: string;
  op: FileOp;
  before_hash: string | null;
  after_hash: string | null;
  additions: number;
  deletions: number;
  binary: boolean;
  updated_at: string;
}

export interface StepSnapshot {
  step: number;
  role: string;
  agent: string;
  status: string;
  text: string;
  milestone: boolean;
  started_at: string;
  finished_at: string | null;
  files: FileChangeRecord[];
}

export interface RunManifest {
  task_id: string;
  channel: string;
  agent: string;
  created_at: string;
  updated_at: string;
  steps: StepSnapshot[];
}

export interface DiffLine {
  type: 'context' | 'add' | 'del';
  oldLine: number | null;
  newLine: number | null;
  content: string;
}

export interface DiffHunk {
  header: string;
  lines: DiffLine[];
}

export interface FileDiffPayload {
  path: string;
  op: FileOp;
  binary: boolean;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
  patch: string;
  beforeContent?: string;
  afterContent?: string;
}

export interface RevertConflict {
  path: string;
  reason: string;
  diskHash: string | null;
  expectedAfterHash: string | null;
}

export interface RevertResult {
  ok: boolean;
  reverted: string[];
  conflicts: RevertConflict[];
  backupStep?: number;
}

export interface WatcherStatus {
  watchRoot: string;
  storageDir: string;
  relayUrl: string;
  relayConnected: boolean;
  paused: boolean;
  activeTaskId: string | null;
  activeStep: number | null;
  trackedFiles: number;
  runCount: number;
}
