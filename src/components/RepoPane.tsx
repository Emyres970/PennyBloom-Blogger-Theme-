import { useEffect, useState } from 'react';
import { GitBranch, GitCommit as GitCommitIcon, ExternalLink } from 'lucide-react';
import type { RepoSummary } from '../types';

interface RepoPaneProps {
  repo: RepoSummary;
}

export function RepoPane({ repo }: RepoPaneProps) {
  const [diff, setDiff] = useState<{ stat: string; patch: string } | null>(null);

  useEffect(() => {
    fetch('/api/diff')
      .then((res) => res.json())
      .then((data: { stat: string; patch: string }) => setDiff(data))
      .catch(() => setDiff({ stat: '', patch: '' }));
  }, [repo.gitStatus.join('|')]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <section className="rounded-lg border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-neutral-900">{repo.name}</h2>
              <span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-2 py-0.5 font-mono text-xs text-neutral-700">
                <GitBranch className="h-3 w-3" />
                {repo.branch}
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-neutral-500">{repo.remoteUrl}</p>
          </div>
          <a
            href={repo.remoteUrl.replace(/\.git$/, '')}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            View on GitHub
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-neutral-100 pt-4 sm:grid-cols-3">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Local path</div>
            <div className="mt-1 font-mono text-xs text-neutral-900">./moseb/</div>
          </div>
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Commits</div>
            <div className="mt-1 text-xs font-semibold text-neutral-900">{repo.totalCommits}</div>
          </div>
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Working tree</div>
            <div className="mt-1 text-xs font-medium text-neutral-900">
              {repo.gitStatus.length === 0
                ? 'Clean'
                : `${repo.gitStatus.length} modified file${repo.gitStatus.length === 1 ? '' : 's'}`}
            </div>
          </div>
        </div>
      </section>

      {repo.gitStatus.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-white">
          <div className="border-b border-amber-100 bg-amber-50/70 px-5 py-3">
            <h3 className="text-sm font-semibold text-amber-900">Local Changes vs. HEAD</h3>
            <p className="mt-0.5 text-xs text-amber-800/80">
              Running <code className="font-mono">python3 moseb/build.py</code> updated{' '}
              <code className="font-mono">dist/blogger-theme.xml</code> from the stale committed Stage 1 output to match{' '}
              <code className="font-mono">src/</code>.
            </p>
          </div>
          <div className="p-5">
            {diff?.stat && (
              <pre className="mb-3 rounded border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs text-neutral-700">
                {diff.stat}
              </pre>
            )}
            {diff?.patch && (
              <pre className="max-h-72 overflow-auto rounded border border-neutral-200 bg-neutral-900 p-3 font-mono text-[11px] leading-5 text-neutral-200">
                {diff.patch}
              </pre>
            )}
          </div>
        </section>
      )}

      <section className="rounded-lg border border-neutral-200 bg-white">
        <div className="border-b border-neutral-100 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-neutral-900">Commit History</h3>
        </div>
        <ul className="divide-y divide-neutral-100">
          {repo.commits.map((commit) => (
            <li key={commit.hash} className="flex items-start justify-between gap-4 px-5 py-3 text-xs">
              <div className="flex min-w-0 items-start gap-2.5">
                <GitCommitIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" />
                <div className="min-w-0">
                  <div className="font-medium text-neutral-900">{commit.message}</div>
                  <div className="mt-0.5 text-neutral-500">
                    {commit.author} · {commit.date}
                  </div>
                </div>
              </div>
              <code className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-600">
                {commit.hash}
              </code>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
