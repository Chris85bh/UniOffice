import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  Plus,
  FolderOpen,
  Save,
  Download,
  X,
  Home,
  FileText,
  Table2,
  FileSpreadsheet,
  FileCode2,
  Presentation,
  Network,
  Image as ImageIcon,
  Loader2,
  Settings,
} from 'lucide-react';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  DOC_KIND_LIST,
  DocKind,
  DocTab,
  EditorHandle,
} from '../types/document';
import {
  getInitialCliFiles,
  isNativeRuntime,
  syncNativeDirtyState,
  writeNativeFile,
} from '../bridge/native';
import { WelcomeView } from './WelcomeView';
import { SettingsModal } from './SettingsModal';

// Lazy-loaded 7 document editors for fast cold start
const MarkdownEditor = lazy(() => import('../editors/markdown/MarkdownEditor'));
const WordEditor = lazy(() => import('../editors/word/WordEditor'));
const ExcelEditor = lazy(() => import('../editors/excel/ExcelEditor'));
const PdfEditor = lazy(() => import('../editors/pdf/PdfEditor'));
const PptEditor = lazy(() => import('../editors/ppt/PptEditor'));
const MindMapEditor = lazy(() => import('../editors/mindmap/MindMapEditor'));
const ImageEditor = lazy(() => import('../editors/image/ImageEditor'));

const TAB_ICONS: Record<DocKind, React.FC<{ className?: string }>> = {
  word: FileText,
  excel: Table2,
  pdf: FileSpreadsheet,
  markdown: FileCode2,
  ppt: Presentation,
  mindmap: Network,
  image: ImageIcon,
};

const EditorFallback: React.FC = () => (
  <div className="flex h-full w-full items-center justify-center bg-[#fafafa] text-sm text-zinc-400">
    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
    正在加载编辑器模块...
  </div>
);

export const Workbench: React.FC = () => {
  const {
    tabs,
    activeTabId,
    toast,
    createNewDoc,
    openFileFromPath,
    openFileFromBrowser,
    triggerOpenDialog,
    setActiveTab,
    closeTab,
    setTabDirty,
    saveActiveTab,
    showToast,
  } = useWorkspaceStore();

  const {
    settings,
    modalOpen: settingsModalOpen,
    loadSettings,
    openModal: openSettings,
  } = useSettingsStore();

  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const handlesRef = useRef<Map<string, EditorHandle>>(new Map());
  const menuRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  // Load persisted settings on startup
  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Sync dirty tabs to native host (for window close confirmation) and guard browser unload
  useEffect(() => {
    const dirtyTitles = tabs.filter((t) => t.dirty).map((t) => t.title);
    syncNativeDirtyState(dirtyTitles);

    let cancelled = false;
    let attached = false;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    if (dirtyTitles.length > 0 && settings.confirmCloseDirty) {
      isNativeRuntime().then((native) => {
        if (!cancelled && !native) {
          window.addEventListener('beforeunload', onBeforeUnload);
          attached = true;
        }
      });
    }

    return () => {
      cancelled = true;
      if (attached) {
        window.removeEventListener('beforeunload', onBeforeUnload);
      }
    };
  }, [tabs, settings.confirmCloseDirty]);

  // Listen to native wry CLI initial files & drag-drop events
  useEffect(() => {
    getInitialCliFiles().then((files) => {
      files.forEach((f) => openFileFromPath(f, { fromInit: true }));
    });

    const onNativeOpen = (e: Event) => {
      const detail = (e as CustomEvent<string[]>).detail;
      if (Array.isArray(detail)) {
        detail.forEach((p) => openFileFromPath(p));
      }
    };
    window.addEventListener('unioffice:open-files', onNativeOpen);
    return () =>
      window.removeEventListener('unioffice:open-files', onNativeOpen);
  }, [openFileFromPath]);

  // Periodic auto-save for dirty tabs that already have a native disk path
  useEffect(() => {
    if (!settings.autoSave) return;
    const intervalMs = Math.max(10, settings.autoSaveIntervalSec) * 1000;
    const timer = window.setInterval(async () => {
      if (!(await isNativeRuntime())) return;
      const currentTabs = useWorkspaceStore.getState().tabs;
      for (const tab of currentTabs) {
        if (!tab.dirty || !tab.path) continue;
        const handle = handlesRef.current.get(tab.id);
        if (!handle) continue;
        try {
          const bytes = await handle.exportBytes();
          await writeNativeFile(tab.path, bytes);
          handle.markSaved?.();
          setTabDirty(tab.id, false);
        } catch {
          // Ignore transient auto-save errors; user can still manually save
        }
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [settings.autoSave, settings.autoSaveIntervalSec, setTabDirty]);

  // Close "+ New" dropdown on outside click
  useEffect(() => {
    if (!newMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [newMenuOpen]);

  const handleSave = async (saveAs = false) => {
    if (!activeTab) return;
    const handle = handlesRef.current.get(activeTab.id);
    if (!handle) {
      showToast('当前文档暂未准备好保存', 'error');
      return;
    }
    try {
      setSaving(true);
      const bytes = await handle.exportBytes();
      const ok = await saveActiveTab(bytes, handle.defaultExt, saveAs);
      if (ok) {
        handle.markSaved?.();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Global keyboard shortcuts (capture phase prevents browser/editor double-handling)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsModalOpen) return;
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        handleSave(e.shiftKey);
        return;
      }
      if (key === 'o') {
        e.preventDefault();
        triggerOpenDialog();
        return;
      }
      if (key === 'w') {
        if (activeTabId) {
          e.preventDefault();
          closeTab(activeTabId);
        }
        return;
      }
      if (e.key === ',') {
        e.preventDefault();
        openSettings();
        return;
      }

      if (!activeTabId) return;
      const handle = handlesRef.current.get(activeTabId);
      if (!handle) return;

      const activeEl = document.activeElement as HTMLElement | null;
      const isNativeUndoTarget = activeEl?.dataset?.nativeUndo === 'true';

      // Undo: Ctrl+Z
      if (key === 'z' && !e.shiftKey && handle.undo && !isNativeUndoTarget) {
        e.preventDefault();
        e.stopPropagation();
        handle.undo();
        return;
      }

      // Redo: Ctrl+Y or Ctrl+Shift+Z
      if (
        ((key === 'y' && !e.shiftKey) || (key === 'z' && e.shiftKey)) &&
        handle.redo &&
        !isNativeUndoTarget
      ) {
        e.preventDefault();
        e.stopPropagation();
        handle.redo();
        return;
      }

      // Zoom In: Ctrl+= / Ctrl++ / Ctrl+NumpadAdd
      if (
        (e.key === '=' ||
          e.key === '+' ||
          e.code === 'Equal' ||
          e.code === 'NumpadAdd') &&
        handle.zoomIn
      ) {
        e.preventDefault();
        e.stopPropagation();
        handle.zoomIn();
        return;
      }

      // Zoom Out: Ctrl+- / Ctrl+_ / Ctrl+NumpadSubtract
      if (
        (e.key === '-' ||
          e.key === '_' ||
          e.code === 'Minus' ||
          e.code === 'NumpadSubtract') &&
        handle.zoomOut
      ) {
        e.preventDefault();
        e.stopPropagation();
        handle.zoomOut();
        return;
      }

      // Reset Zoom: Ctrl+0 / Ctrl+Numpad0
      if (
        (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') &&
        handle.resetZoom
      ) {
        e.preventDefault();
        e.stopPropagation();
        handle.resetZoom();
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (settingsModalOpen || !activeTabId) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const handle = handlesRef.current.get(activeTabId);
      if (!handle?.zoomIn || !handle?.zoomOut) return;
      e.preventDefault();
      if (e.deltaY < 0) {
        handle.zoomIn();
      } else if (e.deltaY > 0) {
        handle.zoomOut();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('wheel', onWheel);
    };
  });

  // Browser drag-and-drop fallback
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    for (const f of files) {
      await openFileFromBrowser(f);
    }
  };

  const renderEditor = (tab: DocTab, isActive: boolean) => {
    const commonProps = {
      tab,
      isActive,
      onDirtyChange: (dirty: boolean) => setTabDirty(tab.id, dirty),
      registerHandle: (handle: EditorHandle | null) => {
        if (handle) {
          handlesRef.current.set(tab.id, handle);
        } else {
          handlesRef.current.delete(tab.id);
        }
      },
    };

    switch (tab.kind) {
      case 'markdown':
        return <MarkdownEditor {...commonProps} />;
      case 'word':
        return <WordEditor {...commonProps} />;
      case 'excel':
        return <ExcelEditor {...commonProps} />;
      case 'pdf':
        return <PdfEditor {...commonProps} />;
      case 'ppt':
        return <PptEditor {...commonProps} />;
      case 'mindmap':
        return <MindMapEditor {...commonProps} />;
      case 'image':
        return <ImageEditor {...commonProps} />;
    }
  };

  return (
    <div
      className="relative flex h-full w-full flex-col bg-[#fafafa] text-zinc-900"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={onDrop}
    >
      {/* Top Minimalist Tab & Action Bar */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white px-2.5 select-none">
        {/* Left: Home + Tabs + New */}
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab(null)}
            title="主页"
            className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition ${
              activeTabId === null
                ? 'bg-zinc-100 text-zinc-900'
                : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
            }`}
          >
            <Home className="h-4 w-4" />
          </button>

          <div className="mx-1 h-4 w-px shrink-0 bg-zinc-200" />

          {/* Open Tabs */}
          {tabs.map((tab) => {
            const Icon = TAB_ICONS[tab.kind];
            const isActive = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`group flex h-7 max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs transition ${
                  isActive
                    ? 'bg-zinc-100 font-medium text-zinc-900'
                    : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="truncate">{tab.title}</span>
                {tab.dirty && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"
                    title="未保存"
                  />
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  className="ml-0.5 rounded p-0.5 opacity-0 transition hover:bg-zinc-200 group-hover:opacity-100"
                  title="关闭"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          {/* + New Document Dropdown */}
          <div className="relative shrink-0" ref={menuRef}>
            <button
              onClick={() => setNewMenuOpen((v) => !v)}
              title="新建文档"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
            >
              <Plus className="h-4 w-4" />
            </button>
            {newMenuOpen && (
              <div className="fixed left-auto z-50 mt-1.5 w-48 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg">
                <div className="px-2 py-1 text-[11px] font-medium text-zinc-400">
                  新建文档
                </div>
                {DOC_KIND_LIST.map((item) => {
                  const Icon = TAB_ICONS[item.kind];
                  return (
                    <button
                      key={item.kind}
                      onClick={() => {
                        createNewDoc(item.kind);
                        setNewMenuOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-900"
                    >
                      <Icon className={`h-3.5 w-3.5 ${item.accent}`} />
                      <span className="flex-1">{item.label}</span>
                      <span className="text-[10px] text-zinc-400">
                        .{item.defaultExt}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Settings + Global File Actions */}
        <div className="ml-2 flex shrink-0 items-center gap-1">
          <button
            onClick={() => openSettings()}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
            title="设置 (Ctrl+,)"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">设置</span>
          </button>

          <button
            onClick={() => triggerOpenDialog()}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
            title="打开文件 (Ctrl+O)"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">打开</span>
          </button>

          {activeTab && (
            <>
              <button
                onClick={() => handleSave(false)}
                disabled={saving}
                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-zinc-900 px-2.5 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
                title="保存 (Ctrl+S)"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? '保存中...' : '保存'}</span>
              </button>
              <button
                onClick={() => handleSave(true)}
                disabled={saving}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
                title="另存为 / 导出 (Ctrl+Shift+S)"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">另存为</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Content Area (keep open tabs mounted to preserve state) */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {activeTabId === null && <WelcomeView />}

        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              className={isActive ? 'h-full w-full' : 'hidden'}
            >
              <Suspense fallback={<EditorFallback />}>
                {renderEditor(tab, isActive)}
              </Suspense>
            </div>
          );
        })}
      </main>

      {/* Drag & Drop Overlay */}
      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-white/80 backdrop-blur-xs">
          <div className="rounded-2xl border-2 border-dashed border-zinc-400 bg-white px-10 py-8 text-center shadow-sm">
            <div className="text-base font-medium text-zinc-900">
              松开即可在 UniOffice 中打开
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              支持 Word / Excel / PDF / Markdown / PPT / 思维导图 / 图片
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      <SettingsModal />

      {/* Minimal Toast */}
      {toast && (
        <div className="pointer-events-none fixed right-4 bottom-4 z-50">
          <div
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium shadow-md ${
              toast.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : toast.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-zinc-200 bg-white text-zinc-800'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  );
};
