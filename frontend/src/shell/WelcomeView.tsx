import React, { useState } from 'react';
import {
  FileText,
  Table2,
  FileSpreadsheet,
  FileCode2,
  Presentation,
  Network,
  Image as ImageIcon,
  FolderOpen,
  Upload,
  Clock,
  Trash2,
  X,
  RefreshCw,
} from 'lucide-react';
import { DOC_KIND_LIST, DocKind, getMetaByKind } from '../types/document';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { getRandomQuote } from '../data/quotes';

const ICONS: Record<DocKind, React.FC<{ className?: string }>> = {
  word: FileText,
  excel: Table2,
  pdf: FileSpreadsheet,
  markdown: FileCode2,
  ppt: Presentation,
  mindmap: Network,
  image: ImageIcon,
};

function getDirname(filePath?: string): string {
  if (!filePath) return '';
  const idx = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'));
  if (idx <= 0) return filePath;
  return filePath.slice(0, idx);
}

function getFileExt(title: string, fallback: string): string {
  const idx = title.lastIndexOf('.');
  if (idx > 0 && idx < title.length - 1) {
    return `.${title.slice(idx + 1).toLowerCase()}`;
  }
  return `.${fallback}`;
}

function formatOpenedTime(ts: number): string {
  const now = Date.now();
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;

  const date = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${pad(date.getHours())}:${pad(date.getMinutes())}`;

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return `昨天 ${timeStr}`;
  }

  const isSameYear = date.getFullYear() === new Date().getFullYear();
  if (isSameYear) {
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${timeStr}`;
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const WelcomeView: React.FC = () => {
  const {
    recent,
    createNewDoc,
    triggerOpenDialog,
    openFileFromPath,
    removeRecentItem,
    clearRecent,
  } = useWorkspaceStore();
  const { settings } = useSettingsStore();

  const [quoteState, setQuoteState] = useState(() => getRandomQuote());

  const handleNextQuote = () => {
    setQuoteState((prev) => getRandomQuote(prev.index));
  };

  return (
    <div className="flex h-full w-full flex-col items-center overflow-y-auto bg-[#fafafa] px-6 py-10">
      <div className="my-auto w-full max-w-4xl">
        {/* Daily Random Quote Header */}
        <div className="mb-9 flex flex-col items-center text-center">
          <blockquote className="max-w-2xl text-xl leading-relaxed font-medium tracking-tight text-zinc-800 sm:text-[22px]">
            {quoteState.quote.text}
          </blockquote>
          {quoteState.quote.en && (
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-zinc-400 italic sm:text-[13px]">
              {quoteState.quote.en}
            </p>
          )}
          <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-zinc-500">
            <span>—— {quoteState.quote.source}</span>
            <button
              type="button"
              onClick={handleNextQuote}
              title="换一句"
              aria-label="换一句名言"
              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-700"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Action Row */}
        <div className="mb-8 flex items-center justify-center gap-3">
          <button
            onClick={() => triggerOpenDialog()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-zinc-800"
          >
            <FolderOpen className="h-4 w-4" />
            打开本地文件
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-zinc-300 bg-white px-3.5 py-2 text-xs text-zinc-500">
            <Upload className="h-3.5 w-3.5" />
            或直接将任意文档拖拽到窗口中
          </span>
        </div>

        {/* 7 Format Cards */}
        <div className="mb-3 text-xs font-medium uppercase tracking-wider text-zinc-400">
          新建文档
        </div>
        <div className="grid grid-cols-7 gap-2.5">
          {DOC_KIND_LIST.map((item) => {
            const Icon = ICONS[item.kind];
            return (
              <button
                key={item.kind}
                onClick={() => createNewDoc(item.kind)}
                className="group flex min-w-0 cursor-pointer flex-col items-start rounded-xl border border-zinc-200/80 bg-white p-3 text-left transition hover:border-zinc-300 hover:shadow-sm"
              >
                <div className="mb-2.5 flex w-full items-center justify-between gap-1">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${item.badgeBg}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="truncate rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">
                    .{item.defaultExt}
                  </span>
                </div>
                <div className="w-full truncate text-[13px] font-medium text-zinc-900 group-hover:text-zinc-950">
                  {item.label}
                </div>
              </button>
            );
          })}
        </div>

        {/* Recently Opened Documents List */}
        <div className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-zinc-400">
              <Clock className="h-3.5 w-3.5" />
              <span>最近打开文档</span>
              {recent.length > 0 && (
                <span className="ml-0.5 text-[11px] font-normal text-zinc-400">
                  ({recent.length})
                </span>
              )}
            </div>
            {recent.length > 0 && (
              <button
                type="button"
                onClick={() => clearRecent()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-700"
              >
                <Trash2 className="h-3 w-3" />
                <span>清空记录</span>
              </button>
            )}
          </div>

          {recent.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 bg-white/70 px-4 py-6 text-center text-xs text-zinc-400">
              {settings.rememberRecent
                ? '暂无最近打开的文档，打开或保存本地文件后会显示在这里'
                : '已在设置中关闭「记住最近打开的文件」'}
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200/80 bg-white">
              {recent.map((item) => {
                const meta = getMetaByKind(item.kind);
                const Icon = ICONS[item.kind];
                const dir = getDirname(item.path);
                const ext = getFileExt(item.title, meta.defaultExt);
                return (
                  <div
                    key={item.path ?? `${item.title}-${item.openedAt}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (item.path) openFileFromPath(item.path);
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && item.path) {
                        e.preventDefault();
                        openFileFromPath(item.path);
                      }
                    }}
                    className="group flex cursor-pointer items-center gap-3 px-4 py-2.5 transition hover:bg-zinc-50"
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${meta.badgeBg}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-zinc-800 group-hover:text-zinc-950">
                        {item.title}
                      </div>
                      {dir && (
                        <div
                          className="truncate text-xs text-zinc-400"
                          title={item.path}
                        >
                          {dir}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="hidden rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 sm:inline">
                        {ext}
                      </span>
                      <span className="text-xs text-zinc-400 tabular-nums">
                        {formatOpenedTime(item.openedAt)}
                      </span>
                      {item.path && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeRecentItem(item.path!);
                          }}
                          title="从列表移除"
                          aria-label={`从最近打开移除 ${item.title}`}
                          className="rounded p-1 text-zinc-400 opacity-0 transition hover:bg-zinc-200/70 hover:text-zinc-700 group-hover:opacity-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Minimal Footer Shortcut Hint */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-zinc-400">
          <span>
            <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] text-zinc-500">
              Ctrl + O
            </kbd>{' '}
            打开文件
          </span>
          <span>
            <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] text-zinc-500">
              Ctrl + S
            </kbd>{' '}
            保存当前文档
          </span>
          <span>
            <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] text-zinc-500">
              Ctrl + W
            </kbd>{' '}
            关闭标签页
          </span>
          <span>
            <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] text-zinc-500">
              Ctrl + Z / Y
            </kbd>{' '}
            撤销 / 重做
          </span>
          <span>
            <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] text-zinc-500">
              Ctrl + +/-/0
            </kbd>{' '}
            缩放画布
          </span>
        </div>
      </div>
    </div>
  );
};
