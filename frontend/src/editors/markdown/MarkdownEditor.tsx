import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Code,
  Table,
  Link,
  Columns2,
  Eye,
  PenLine,
  FileDown,
} from 'lucide-react';
import { EditorProps } from '../../types/document';
import { downloadBlobInBrowser } from '../../bridge/native';
import { useHistory } from '../../hooks/useHistory';
import { UndoRedoButtons } from '../../components/UndoRedoButtons';
import { ZoomControls } from '../../components/ZoomControls';

const DEFAULT_MD = `# 欢迎使用 UniOffice Markdown

极简、轻量、专注写作。

## 特性一览

- **实时分屏预览**：支持编辑、分屏、阅读三种视图
- **完整 GFM 语法**：支持表格、代码块、任务列表、引用
- **快速导出**：支持直接保存为 \`.md\` 或导出 HTML

| 模块 | 支持格式 | 状态 |
| :--- | :--- | :--- |
| 文档 | \`.docx\`, \`.md\` | 就绪 |
| 表格 | \`.xlsx\`, \`.csv\` | 就绪 |
| 演示与导图 | \`.pptx\`, \`.unimind\` | 就绪 |

> 提示：使用 \`Ctrl + S\` 可随时保存当前文档。
`;

type ViewMode = 'split' | 'edit' | 'preview';

export const MarkdownEditor: React.FC<EditorProps> = ({
  tab,
  onDirtyChange,
  registerHandle,
}) => {
  const initialText = useMemo(() => {
    if (tab.bytes.length === 0) return tab.isNew ? DEFAULT_MD : '';
    return new TextDecoder('utf-8').decode(tab.bytes);
  }, [tab.bytes, tab.isNew]);

  const {
    state: content,
    stateRef: contentRef,
    canUndo,
    canRedo,
    set: setContent,
    undo: undoHistory,
    redo: redoHistory,
    markSaved,
  } = useHistory<string>(() => initialText, { maxHistory: 100 });

  const [mode, setMode] = useState<ViewMode>('split');
  const [zoom, setZoom] = useState(1);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const scrollLockRef = useRef<'editor' | 'preview' | null>(null);
  const scrollUnlockTimerRef = useRef<number | null>(null);
  const prevModeRef = useRef<ViewMode>(mode);

  const claimScrollSource = useCallback((source: 'editor' | 'preview') => {
    if (scrollLockRef.current && scrollLockRef.current !== source) {
      scrollLockRef.current = null;
      if (scrollUnlockTimerRef.current !== null) {
        window.clearTimeout(scrollUnlockTimerRef.current);
        scrollUnlockTimerRef.current = null;
      }
    }
  }, []);

  const syncScrollPosition = useCallback(
    (source: 'editor' | 'preview') => {
      if (mode !== 'split') return;
      const editor = textareaRef.current;
      const preview = previewRef.current;
      if (!editor || !preview) return;

      if (scrollLockRef.current && scrollLockRef.current !== source) {
        return;
      }

      scrollLockRef.current = source;
      if (scrollUnlockTimerRef.current !== null) {
        window.clearTimeout(scrollUnlockTimerRef.current);
      }
      scrollUnlockTimerRef.current = window.setTimeout(() => {
        scrollLockRef.current = null;
        scrollUnlockTimerRef.current = null;
      }, 80);

      const from = source === 'editor' ? editor : preview;
      const to = source === 'editor' ? preview : editor;

      const maxFrom = from.scrollHeight - from.clientHeight;
      const maxTo = to.scrollHeight - to.clientHeight;
      if (maxFrom <= 0 || maxTo <= 0) {
        if (maxTo > 0 && from.scrollTop === 0) {
          to.scrollTop = 0;
        }
        return;
      }

      const ratio = Math.min(1, Math.max(0, from.scrollTop / maxFrom));
      to.scrollTop = ratio * maxTo;
    },
    [mode]
  );

  useEffect(() => {
    return () => {
      if (scrollUnlockTimerRef.current !== null) {
        window.clearTimeout(scrollUnlockTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const prevMode = prevModeRef.current;
    prevModeRef.current = mode;
    if (mode === 'split' && prevMode !== 'split') {
      const source: 'editor' | 'preview' =
        prevMode === 'preview' ? 'preview' : 'editor';
      const rafId = requestAnimationFrame(() => {
        syncScrollPosition(source);
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [mode, syncScrollPosition]);

  const handleUndo = useCallback(() => {
    const res = undoHistory();
    if (res) {
      onDirtyChange(res.isDirty);
    }
  }, [undoHistory, onDirtyChange]);

  const handleRedo = useCallback(() => {
    const res = redoHistory();
    if (res) {
      onDirtyChange(res.isDirty);
    }
  }, [redoHistory, onDirtyChange]);

  const zoomIn = useCallback(
    () => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2))),
    []
  );
  const zoomOut = useCallback(
    () => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2))),
    []
  );
  const resetZoom = useCallback(() => setZoom(1), []);

  const defaultExt = tab.title.toLowerCase().endsWith('.txt') ? 'txt' : 'md';

  useEffect(() => {
    registerHandle({
      defaultExt,
      exportBytes: async () => new TextEncoder().encode(contentRef.current),
      undo: handleUndo,
      redo: handleRedo,
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved,
    });
    return () => registerHandle(null);
  }, [registerHandle, contentRef, defaultExt, handleUndo, handleRedo, zoomIn, zoomOut, resetZoom, markSaved]);

  const renderedHtml = useMemo(() => {
    const raw = marked.parse(content, { gfm: true, breaks: true }) as string;
    return DOMPurify.sanitize(raw);
  }, [content]);

  const handleChange = (val: string, coalesce = true) => {
    setContent(
      val,
      coalesce ? { coalesceMs: 400, coalesceKey: 'typing' } : undefined
    );
    onDirtyChange(true);
  };

  const insertSnippet = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next =
      content.slice(0, start) + before + selected + after + content.slice(end);
    handleChange(next, false);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + before.length + selected.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const exportHtml = () => {
    const htmlDoc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${tab.title}</title><style>body{max-width:780px;margin:48px auto;padding:0 24px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;line-height:1.75;color:#18181b}pre{background:#f4f4f5;padding:12px 16px;border-radius:8px;overflow:auto}code{background:#f4f4f5;padding:2px 5px;border-radius:4px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #e4e4e7;padding:8px 12px;text-align:left}blockquote{border-left:3px solid #d4d4d8;padding-left:14px;color:#52525b}</style></head><body>${renderedHtml}</body></html>`;
    const name = tab.title.replace(/\.[^.]+$/, '') + '.html';
    downloadBlobInBrowser(new TextEncoder().encode(htmlDoc), name);
  };

  const wordCount = content.replace(/\s+/g, '').length;
  const lineCount = content.split('\n').length;

  return (
    <div className="flex h-full w-full flex-col bg-[#fafafa]">
      {/* Minimalist Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white px-3">
        <div className="flex items-center gap-0.5">
          <UndoRedoButtons
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
          <Divider />
          <ToolBtn
            title="一级标题"
            onClick={() => insertSnippet('# ', '', '标题')}
          >
            <Heading1 className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn
            title="二级标题"
            onClick={() => insertSnippet('## ', '', '小标题')}
          >
            <Heading2 className="h-3.5 w-3.5" />
          </ToolBtn>
          <Divider />
          <ToolBtn
            title="加粗"
            onClick={() => insertSnippet('**', '**', '加粗文本')}
          >
            <Bold className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn
            title="斜体"
            onClick={() => insertSnippet('*', '*', '斜体文本')}
          >
            <Italic className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn
            title="行内代码"
            onClick={() => insertSnippet('`', '`', 'code')}
          >
            <Code className="h-3.5 w-3.5" />
          </ToolBtn>
          <Divider />
          <ToolBtn
            title="无序列表"
            onClick={() => insertSnippet('- ', '', '列表项')}
          >
            <List className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn
            title="有序列表"
            onClick={() => insertSnippet('1. ', '', '列表项')}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn
            title="引用"
            onClick={() => insertSnippet('> ', '', '引用内容')}
          >
            <Quote className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn
            title="插入表格"
            onClick={() =>
              insertSnippet(
                '\n| 列 1 | 列 2 | 列 3 |\n| :--- | :--- | :--- |\n| 内容 | 内容 | 内容 |\n'
              )
            }
          >
            <Table className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn
            title="插入链接"
            onClick={() => insertSnippet('[', '](https://)', '链接文字')}
          >
            <Link className="h-3.5 w-3.5" />
          </ToolBtn>
        </div>

        <div className="flex items-center gap-2">
          <ZoomControls
            zoom={zoom}
            min={0.6}
            max={2}
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onReset={resetZoom}
          />
          <div className="flex items-center rounded-md border border-zinc-200 bg-zinc-50 p-0.5 text-xs">
            <ModeBtn
              active={mode === 'edit'}
              onClick={() => setMode('edit')}
              title="仅编辑"
            >
              <PenLine className="h-3.5 w-3.5" />
            </ModeBtn>
            <ModeBtn
              active={mode === 'split'}
              onClick={() => setMode('split')}
              title="分屏预览"
            >
              <Columns2 className="h-3.5 w-3.5" />
            </ModeBtn>
            <ModeBtn
              active={mode === 'preview'}
              onClick={() => setMode('preview')}
              title="仅预览"
            >
              <Eye className="h-3.5 w-3.5" />
            </ModeBtn>
          </div>
          <button
            onClick={exportHtml}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
            title="导出为 HTML"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>HTML</span>
          </button>
        </div>
      </div>

      {/* Editor & Preview Panes */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {(mode === 'edit' || mode === 'split') && (
          <div
            className={`flex h-full flex-col bg-white ${
              mode === 'split' ? 'w-1/2 border-r border-zinc-200/80' : 'w-full'
            }`}
          >
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => handleChange(e.target.value)}
              onScroll={() => syncScrollPosition('editor')}
              onWheel={() => claimScrollSource('editor')}
              onPointerDown={() => claimScrollSource('editor')}
              onTouchStart={() => claimScrollSource('editor')}
              spellCheck={false}
              placeholder="开始使用 Markdown 写作..."
              style={{ fontSize: `${Math.round(14 * zoom)}px` }}
              className="h-full w-full resize-none bg-transparent px-8 py-6 font-mono leading-7 text-zinc-800 focus:outline-none"
            />
          </div>
        )}

        {(mode === 'preview' || mode === 'split') && (
          <div
            ref={previewRef}
            onScroll={() => syncScrollPosition('preview')}
            onWheel={() => claimScrollSource('preview')}
            onPointerDown={() => claimScrollSource('preview')}
            onTouchStart={() => claimScrollSource('preview')}
            className={`h-full overflow-y-auto bg-[#fafafa] px-8 py-6 ${
              mode === 'split' ? 'w-1/2' : 'w-full'
            }`}
          >
            <article
              style={{ zoom }}
              className="uni-prose mx-auto max-w-3xl rounded-xl border border-zinc-200/60 bg-white px-9 py-8 shadow-2xs"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>
        )}
      </div>

      {/* Subtle Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-zinc-200/80 bg-white px-4 text-[11px] text-zinc-400">
        <span>Markdown · UTF-8</span>
        <span>
          {lineCount} 行 · {wordCount} 字符
        </span>
      </div>
    </div>
  );
};

const ToolBtn: React.FC<{
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ title, onClick, children }) => (
  <button
    onClick={onClick}
    title={title}
    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
  >
    {children}
  </button>
);

const ModeBtn: React.FC<{
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ active, onClick, title, children }) => (
  <button
    onClick={onClick}
    title={title}
    className={`flex h-6 w-7 cursor-pointer items-center justify-center rounded transition ${
      active
        ? 'bg-white text-zinc-900 shadow-2xs'
        : 'text-zinc-500 hover:text-zinc-800'
    }`}
  >
    {children}
  </button>
);

const Divider = () => <div className="mx-1 h-4 w-px bg-zinc-200" />;

export default MarkdownEditor;
