import { useEffect, useState } from 'react';
import { FileCode2, Hammer, Image as ImageIcon, Lock, Save } from 'lucide-react';
import type { RepoFile } from '../types';

interface CodePaneProps {
  files: RepoFile[];
  selectedPath: string;
  onSelectPath: (path: string) => void;
  onSaved: (didBuild: boolean) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function CodePane({ files, selectedPath, onSelectPath, onSaved }: CodePaneProps) {
  const [content, setContent] = useState('');
  const [original, setOriginal] = useState('');
  const [editable, setEditable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const selectedFile = files.find((f) => f.path === selectedPath) ?? null;
  const isImage = selectedFile?.kind === 'image';
  const isDirty = editable && content !== original;

  useEffect(() => {
    if (!selectedPath || isImage) {
      setContent('');
      setOriginal('');
      setEditable(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotice(null);

    fetch(`/api/file?path=${encodeURIComponent(selectedPath)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load file');
        return (await res.json()) as { content: string; editable: boolean };
      })
      .then((data) => {
        if (cancelled) return;
        setContent(data.content);
        setOriginal(data.content);
        setEditable(data.editable);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Unable to load file',
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPath, isImage]);

  async function saveFile(andBuild: boolean) {
    if (!editable || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: selectedPath, content, build: andBuild }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        buildResult?: { ok: boolean; stdout: string; stderr: string } | null;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to save file');
      }
      setOriginal(content);
      if (andBuild && data.buildResult) {
        setNotice({
          kind: data.buildResult.ok ? 'ok' : 'err',
          text: data.buildResult.ok
            ? 'Saved and rebuilt dist/blogger-theme.xml'
            : data.buildResult.stderr || 'Saved, but build failed',
        });
      } else {
        setNotice({ kind: 'ok', text: `Saved ${selectedPath}` });
      }
      await onSaved(andBuild);
    } catch (err: unknown) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save file',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid h-[calc(100vh-57px)] grid-cols-1 md:grid-cols-[260px_1fr]">
      <aside className="overflow-y-auto border-b border-neutral-200 bg-white md:border-r md:border-b-0">
        <div className="border-b border-neutral-100 px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            Workspace Files
          </div>
          <div className="mt-0.5 font-mono text-xs text-neutral-400">moseb/</div>
        </div>
        <div className="p-2">
          {files.map((file) => {
            const active = file.path === selectedPath;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => onSelectPath(file.path)}
                className={`flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition ${
                  active ? 'bg-[#fdf1f4] text-neutral-900' : 'text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                {file.kind === 'image' ? (
                  <ImageIcon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-[#d96180]' : 'text-neutral-400'}`} />
                ) : (
                  <FileCode2 className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-[#d96180]' : 'text-neutral-400'}`} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-xs font-medium">{file.path}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-neutral-400">
                    <span>{formatBytes(file.size)}</span>
                    {file.lines !== null && <span>{file.lines} lines</span>}
                    {!file.editable && <Lock className="h-3 w-3" />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col bg-[#fbfbfb]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono text-xs font-semibold text-neutral-900">
              moseb/{selectedPath}
            </span>
            {isDirty && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                Unsaved
              </span>
            )}
            {!editable && !isImage && (
              <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-500">
                Read-only
              </span>
            )}
          </div>

          {!isImage && editable && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isDirty || saving}
                onClick={() => saveFile(false)}
                className="flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveFile(true)}
                className="flex items-center gap-1.5 rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                <Hammer className="h-3.5 w-3.5" />
                Save &amp; Build
              </button>
            </div>
          )}
        </div>

        {notice && (
          <div
            className={`border-b px-4 py-2 text-xs ${
              notice.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="flex-1 overflow-auto">
          {isImage ? (
            <div className="flex h-full flex-col items-center justify-center p-8">
              <div className="rounded-lg border border-neutral-200 bg-white p-6 shadow-xs">
                <img
                  src={`/moseb-assets/${selectedPath.replace(/^assets\//, '')}`}
                  alt={selectedPath}
                  className="max-h-72 w-auto rounded"
                />
              </div>
              <div className="mt-4 font-mono text-xs text-neutral-500">
                {selectedPath} · {selectedFile ? formatBytes(selectedFile.size) : ''}
              </div>
            </div>
          ) : loading ? (
            <div className="p-6 text-sm text-neutral-500">Loading file...</div>
          ) : (
            <textarea
              value={content}
              readOnly={!editable}
              onChange={(e) => setContent(e.target.value)}
              spellCheck={false}
              className="h-full min-h-[520px] w-full resize-none border-0 bg-[#fbfbfb] p-4 font-mono text-[13px] leading-6 text-neutral-800 outline-none"
            />
          )}
        </div>
      </div>
    </div>
  );
}
