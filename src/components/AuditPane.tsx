import { AlertTriangle, CheckCircle2, Download, Hammer, Info } from 'lucide-react';
import type { AuditFinding, BloggerWidgetInfo, BuildResult, HookCheck } from '../types';

interface AuditPaneProps {
  widgets: BloggerWidgetInfo[];
  hooks: HookCheck[];
  findings: AuditFinding[];
  lastBuild: BuildResult | null;
  building: boolean;
  onBuild: () => void;
  onOpenFile: (path: string) => void;
}

export function AuditPane({
  widgets,
  hooks,
  findings,
  lastBuild,
  building,
  onBuild,
  onOpenFile,
}: AuditPaneProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <section className="rounded-lg border border-neutral-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">Python XML Build &amp; Validation</h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              Runs <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono">python3 moseb/build.py</code> to assemble{' '}
              <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono">dist/blogger-theme.xml</code>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBuild}
              disabled={building}
              className="flex items-center gap-1.5 rounded-md bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              <Hammer className="h-3.5 w-3.5" />
              {building ? 'Building...' : 'Run build.py'}
            </button>
            <a
              href="/api/download/blogger-theme.xml"
              className="flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download XML
            </a>
          </div>
        </div>

        <div className="p-5">
          {lastBuild ? (
            <div
              className={`rounded-md border p-4 font-mono text-xs leading-relaxed ${
                lastBuild.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <div className="mb-1 flex items-center justify-between font-sans text-xs font-semibold">
                <span>{lastBuild.ok ? 'Build succeeded' : 'Build failed'}</span>
                <span className="font-mono font-normal opacity-80">
                  {(lastBuild.outputSize / 1024).toFixed(1)} KB · {lastBuild.outputLines} lines
                </span>
              </div>
              {lastBuild.stdout && <pre className="whitespace-pre-wrap">{lastBuild.stdout}</pre>}
              {lastBuild.stderr && <pre className="mt-2 whitespace-pre-wrap">{lastBuild.stderr}</pre>}
            </div>
          ) : (
            <div className="rounded-md border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-600">
              Click <strong>Run build.py</strong> to execute the Blogger XML assembler and view validation output.
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-neutral-200 bg-white">
          <div className="border-b border-neutral-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-neutral-900">Blogger Widgets ({widgets.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-100 text-neutral-500">
                  <th className="px-5 py-2.5 font-medium">ID</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="px-3 py-2.5 font-medium">Section</th>
                  <th className="px-5 py-2.5 font-medium">Locked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {widgets.map((w) => (
                  <tr key={w.id}>
                    <td className="px-5 py-2.5 font-mono font-medium text-neutral-900">{w.id}</td>
                    <td className="px-3 py-2.5 text-neutral-700">{w.type}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-500">{w.section}</td>
                    <td className="px-5 py-2.5 text-neutral-500">{w.locked}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-neutral-200 bg-white">
          <div className="border-b border-neutral-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-neutral-900">Required Data Hooks</h2>
          </div>
          <ul className="divide-y divide-neutral-100">
            {hooks.map((h) => (
              <li key={h.hook} className="flex items-center justify-between px-5 py-2.5 text-xs">
                <code className="font-mono text-neutral-800">{h.hook}</code>
                {h.present ? (
                  <span className="flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Present
                  </span>
                ) : (
                  <span className="flex items-center gap-1 font-medium text-red-600">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Missing
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="rounded-lg border border-neutral-200 bg-white">
        <div className="border-b border-neutral-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-neutral-900">Repository Audit Findings</h2>
        </div>
        <ul className="divide-y divide-neutral-100">
          {findings.map((finding) => {
            const Icon =
              finding.severity === 'warning'
                ? AlertTriangle
                : finding.severity === 'ok'
                  ? CheckCircle2
                  : Info;
            const iconColor =
              finding.severity === 'warning'
                ? 'text-amber-600'
                : finding.severity === 'ok'
                  ? 'text-emerald-600'
                  : 'text-sky-600';

            return (
              <li key={finding.id} className="flex gap-3 px-5 py-4">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-neutral-900">{finding.title}</h3>
                    <button
                      type="button"
                      onClick={() => onOpenFile(finding.file)}
                      className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] text-neutral-700 hover:bg-neutral-200"
                    >
                      {finding.file}
                    </button>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-600">{finding.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
