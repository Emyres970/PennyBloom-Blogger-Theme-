import { useCallback, useEffect, useState } from 'react';
import { Code2, Download, Eye, GitBranch, Hammer, ShieldCheck } from 'lucide-react';
import { AuditPane } from './components/AuditPane';
import { CodePane } from './components/CodePane';
import { PreviewPane } from './components/PreviewPane';
import { RepoPane } from './components/RepoPane';
import type { BuildResult, PreviewView, RepoSummary, ViewportMode } from './types';

type TabId = 'preview' | 'code' | 'audit' | 'repo';

const TABS: Array<{ id: TabId; label: string; Icon: typeof Eye }> = [
  { id: 'preview', label: 'Preview', Icon: Eye },
  { id: 'code', label: 'Code', Icon: Code2 },
  { id: 'audit', label: 'Build & Audit', Icon: ShieldCheck },
  { id: 'repo', label: 'Repository', Icon: GitBranch },
];

export default function App() {
  const [tab, setTab] = useState<TabId>('preview');
  const [repo, setRepo] = useState<RepoSummary | null>(null);
  const [selectedFile, setSelectedFile] = useState('src/template.xml');
  const [previewView, setPreviewView] = useState<PreviewView>('home');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [previewRevision, setPreviewRevision] = useState(1);
  const [lastBuild, setLastBuild] = useState<BuildResult | null>(null);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRepo = useCallback(async () => {
    try {
      const res = await fetch('/api/repo');
      if (!res.ok) throw new Error('Failed to load repository summary');
      const data = (await res.json()) as RepoSummary;
      setRepo(data);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach dev server');
    }
  }, []);

  useEffect(() => {
    void loadRepo();
  }, [loadRepo]);

  const handleBuild = useCallback(async () => {
    setBuilding(true);
    try {
      const res = await fetch('/api/build', { method: 'POST' });
      const data = (await res.json()) as BuildResult;
      setLastBuild(data);
      setPreviewRevision((r) => r + 1);
      await loadRepo();
    } finally {
      setBuilding(false);
    }
  }, [loadRepo]);

  const handleSaved = useCallback(
    async (didBuild: boolean) => {
      setPreviewRevision((r) => r + 1);
      if (didBuild) {
        const res = await fetch('/api/repo');
        if (res.ok) {
          setRepo((await res.json()) as RepoSummary);
        }
      } else {
        await loadRepo();
      }
    },
    [loadRepo]
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#f8f7f7] text-neutral-900">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-neutral-200 bg-white px-4">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#1B4332]" />
            <span className="text-sm font-bold tracking-tight text-neutral-900">PennyBloom</span>
            <span className="hidden rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-600 sm:inline">
              {repo?.branch ?? 'main'}
            </span>
          </div>

          <nav className="flex items-center gap-0.5" aria-label="Workspace navigation">
            {TABS.map(({ id, label, Icon }) => {
              const active = id === tab;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[#e8f0ec] text-[#1B4332]'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleBuild}
            disabled={building}
            className="flex items-center gap-1.5 rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            <Hammer className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{building ? 'Building...' : 'Rebuild XML'}</span>
          </button>
          <a
            href="/api/download/blogger-theme.xml"
            className="flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
            title="Download dist/blogger-theme.xml"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Download XML</span>
          </a>
        </div>
      </header>

      <main className="flex-1">
        {error && (
          <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        {tab === 'preview' && (
          <PreviewPane
            view={previewView}
            viewport={viewport}
            revision={previewRevision}
            onViewChange={setPreviewView}
            onViewportChange={setViewport}
            onRefresh={() => setPreviewRevision((r) => r + 1)}
          />
        )}

        {tab === 'code' && (
          <CodePane
            files={repo?.files ?? []}
            selectedPath={selectedFile}
            onSelectPath={setSelectedFile}
            onSaved={handleSaved}
          />
        )}

        {tab === 'audit' && (
          <AuditPane
            widgets={repo?.widgets ?? []}
            hooks={repo?.hooks ?? []}
            findings={repo?.findings ?? []}
            lastBuild={lastBuild}
            building={building}
            onBuild={handleBuild}
            onOpenFile={(filePath) => {
              setSelectedFile(filePath);
              setTab('code');
            }}
          />
        )}

        {tab === 'repo' && repo && <RepoPane repo={repo} />}
      </main>
    </div>
  );
}
