export interface RepoFile {
  path: string;
  size: number;
  lines: number | null;
  editable: boolean;
  kind: 'xml' | 'css' | 'js' | 'python' | 'markdown' | 'yaml' | 'image' | 'other';
}

export interface GitCommit {
  hash: string;
  date: string;
  author: string;
  message: string;
}

export interface BloggerWidgetInfo {
  id: string;
  type: string;
  title: string;
  version: string;
  locked: string;
  section: string;
}

export interface HookCheck {
  hook: string;
  present: boolean;
}

export interface AuditFinding {
  id: string;
  severity: 'warning' | 'info' | 'ok';
  file: string;
  title: string;
  detail: string;
}

export interface BuildResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  outputSize: number;
  outputLines: number;
  builtAt: string;
  widgets: BloggerWidgetInfo[];
  hooks: HookCheck[];
  findings: AuditFinding[];
}

export interface RepoSummary {
  name: string;
  remoteUrl: string;
  branch: string;
  totalCommits: number;
  commits: GitCommit[];
  gitStatus: string[];
  files: RepoFile[];
  widgets: BloggerWidgetInfo[];
  hooks: HookCheck[];
  findings: AuditFinding[];
  distStale: boolean;
}

export type PreviewView = 'home' | 'post' | 'page' | 'search' | 'label' | 'blog' | 'archive' | 'error';
export type ViewportMode = 'desktop' | 'tablet' | 'mobile';
