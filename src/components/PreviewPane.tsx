import { Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import type { PreviewView, ViewportMode } from '../types';

interface PreviewPaneProps {
  view: PreviewView;
  viewport: ViewportMode;
  revision: number;
  onViewChange: (view: PreviewView) => void;
  onViewportChange: (viewport: ViewportMode) => void;
  onRefresh: () => void;
}

const VIEWS: Array<{ id: PreviewView; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'post', label: 'Single Post' },
  { id: 'page', label: 'Static Page' },
  { id: 'search', label: 'Search' },
  { id: 'label', label: 'Label' },
  { id: 'blog', label: 'Blog Index' },
  { id: 'archive', label: 'Archive' },
  { id: 'error', label: '404 Error' },
];

const VIEWPORTS: Array<{ id: ViewportMode; label: string; widthClass: string; Icon: typeof Monitor }> = [
  { id: 'desktop', label: 'Desktop', widthClass: 'w-full', Icon: Monitor },
  { id: 'tablet', label: '768px', widthClass: 'w-[768px]', Icon: Tablet },
  { id: 'mobile', label: '390px', widthClass: 'w-[390px]', Icon: Smartphone },
];

export function PreviewPane({
  view,
  viewport,
  revision,
  onViewChange,
  onViewportChange,
  onRefresh,
}: PreviewPaneProps) {
  const activeViewport = VIEWPORTS.find((v) => v.id === viewport) ?? VIEWPORTS[0];
  const src = `/api/preview?view=${encodeURIComponent(view)}&rev=${revision}`;

  return (
    <div className="flex h-full flex-col bg-[#f4f2f3]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {VIEWS.map((item) => {
            const active = item.id === view;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onViewChange(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border border-neutral-200 bg-neutral-50 p-0.5">
            {VIEWPORTS.map(({ id, label, Icon }) => {
              const active = id === viewport;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onViewportChange(id)}
                  title={label}
                  className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition ${
                    active ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload
          </button>
        </div>
      </div>

      <div className="flex flex-1 justify-center overflow-auto p-4 sm:p-6">
        <div
          className={`${activeViewport.widthClass} max-w-full overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm transition-all duration-200`}
          style={{ minHeight: '100%' }}
        >
          <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50 px-3 py-1.5 text-[11px] text-neutral-500">
            <span className="truncate font-mono">moseb/src/template.xml + styles.css + scripts.js</span>
            <span className="shrink-0 pl-2">Preview data</span>
          </div>
          <iframe
            key={src}
            src={src}
            title="PennyBloom live Blogger theme preview"
            className="h-[calc(100vh-190px)] min-h-[640px] w-full border-0 bg-white"
          />
        </div>
      </div>
    </div>
  );
}
