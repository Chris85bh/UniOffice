import { create } from 'zustand';
import {
  DocKind,
  DocTab,
  detectKindFromFilename,
  getBasename,
  getMetaByKind,
} from '../types/document';
import {
  downloadBlobInBrowser,
  isNativeRuntime,
  openFileInNewWindow,
  openNativeFileDialog,
  pickFilesInBrowser,
  readNativeFile,
  saveNativeFileDialog,
  writeNativeFile,
} from '../bridge/native';
import { useSettingsStore } from './useSettingsStore';

export interface RecentItem {
  title: string;
  kind: DocKind;
  path?: string;
  openedAt: number;
}

interface WorkspaceState {
  tabs: DocTab[];
  activeTabId: string | null;
  recent: RecentItem[];
  toast: { message: string; type: 'info' | 'success' | 'error' } | null;

  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
  clearRecent: () => void;
  removeRecentItem: (path: string) => void;
  createNewDoc: (kind: DocKind) => void;
  openFileFromPath: (
    filePath: string,
    options?: { fromInit?: boolean }
  ) => Promise<void>;
  openFileFromBrowser: (file: File) => Promise<void>;
  triggerOpenDialog: () => Promise<void>;
  setActiveTab: (id: string | null) => void;
  closeTab: (id: string) => void;
  setTabDirty: (id: string, dirty: boolean) => void;
  saveActiveTab: (
    bytes: Uint8Array,
    defaultExt: string,
    saveAs?: boolean
  ) => Promise<boolean>;
}

const RECENT_KEY = 'unioffice_recent_v1';
const MAX_RECENT_ITEMS = 12;

function loadRecent(): RecentItem[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_ITEMS) : [];
  } catch {
    return [];
  }
}

function persistRecent(items: RecentItem[]) {
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(items.slice(0, MAX_RECENT_ITEMS))
    );
  } catch {
    // ignore storage errors
  }
}

function addRecentEntry(
  current: RecentItem[],
  item: Omit<RecentItem, 'openedAt'>
): RecentItem[] {
  const next = [
    { ...item, openedAt: Date.now() },
    ...current.filter((r) => (item.path ? r.path !== item.path : r.title !== item.title)),
  ].slice(0, MAX_RECENT_ITEMS);
  persistRecent(next);
  return next;
}

function uid() {
  return `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

let toastTimer: number | undefined;

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  tabs: [],
  activeTabId: null,
  recent: loadRecent(),
  toast: null,

  showToast: (message, type = 'info') => {
    window.clearTimeout(toastTimer);
    set({ toast: { message, type } });
    toastTimer = window.setTimeout(() => {
      set({ toast: null });
    }, 2800);
  },

  clearRecent: () => {
    persistRecent([]);
    set({ recent: [] });
  },

  removeRecentItem: (path) => {
    const next = get().recent.filter((r) => r.path !== path);
    persistRecent(next);
    set({ recent: next });
  },

  createNewDoc: (kind) => {
    const meta = getMetaByKind(kind);
    const count = get().tabs.filter((t) => t.kind === kind).length + 1;
    const title = `未命名${meta.label.replace(/\s+/g, '')}${count > 1 ? count : ''}.${meta.defaultExt}`;
    const newTab: DocTab = {
      id: uid(),
      title,
      kind,
      bytes: new Uint8Array(0),
      dirty: false,
      isNew: true,
      version: 1,
    };
    set((s) => ({
      tabs: [...s.tabs, newTab],
      activeTabId: newTab.id,
    }));
  },

  openFileFromPath: async (filePath, options) => {
    const { mergeWindows, rememberRecent } = useSettingsStore.getState().settings;

    // When window merging is disabled and this window already has documents open,
    // spawn a separate UniOffice window for the newly opened file.
    if (
      !mergeWindows &&
      !options?.fromInit &&
      get().tabs.length > 0 &&
      (await isNativeRuntime())
    ) {
      try {
        await openFileInNewWindow(filePath);
      } catch (err) {
        get().showToast(
          err instanceof Error ? err.message : '无法在新窗口打开文件',
          'error'
        );
      }
      return;
    }

    const existing = get().tabs.find((t) => t.path === filePath);
    if (existing) {
      set({ activeTabId: existing.id });
      return;
    }

    const title = getBasename(filePath);
    const kind = detectKindFromFilename(title);
    if (!kind) {
      get().showToast(`暂不支持该文件格式：${title}`, 'error');
      return;
    }

    try {
      const bytes = await readNativeFile(filePath);
      const newTab: DocTab = {
        id: uid(),
        title,
        kind,
        path: filePath,
        bytes,
        dirty: false,
        isNew: false,
        version: 1,
      };
      let nextRecent = get().recent;
      if (rememberRecent) {
        nextRecent = addRecentEntry(get().recent, {
          title,
          kind,
          path: filePath,
        });
      }

      set((s) => ({
        tabs: [...s.tabs, newTab],
        activeTabId: newTab.id,
        recent: nextRecent,
      }));
    } catch (err) {
      get().showToast(
        err instanceof Error ? err.message : '打开文件失败',
        'error'
      );
    }
  },

  openFileFromBrowser: async (file) => {
    const kind = detectKindFromFilename(file.name);
    if (!kind) {
      get().showToast(`暂不支持该文件格式：${file.name}`, 'error');
      return;
    }
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const newTab: DocTab = {
      id: uid(),
      title: file.name,
      kind,
      bytes,
      dirty: false,
      isNew: false,
      version: 1,
    };
    set((s) => ({
      tabs: [...s.tabs, newTab],
      activeTabId: newTab.id,
    }));
  },

  triggerOpenDialog: async () => {
    if (await isNativeRuntime()) {
      const paths = await openNativeFileDialog();
      for (const p of paths) {
        await get().openFileFromPath(p);
      }
    } else {
      const files = await pickFilesInBrowser();
      for (const f of files) {
        await get().openFileFromBrowser(f);
      }
    }
  },

  setActiveTab: (id) => set({ activeTabId: id }),

  closeTab: (id) => {
    const { tabs, activeTabId } = get();
    const idx = tabs.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const target = tabs[idx];
    const { confirmCloseDirty } = useSettingsStore.getState().settings;
    if (
      target.dirty &&
      confirmCloseDirty &&
      !window.confirm(`文档「${target.title}」有未保存的修改，确定要关闭吗？`)
    ) {
      return;
    }
    const nextTabs = tabs.filter((t) => t.id !== id);
    let nextActive = activeTabId;
    if (activeTabId === id) {
      if (nextTabs.length === 0) {
        nextActive = null;
      } else {
        nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)].id;
      }
    }
    set({ tabs: nextTabs, activeTabId: nextActive });
  },

  setTabDirty: (id, dirty) => {
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === id ? { ...t, dirty } : t)),
    }));
  },

  saveActiveTab: async (bytes, defaultExt, saveAs = false) => {
    const { tabs, activeTabId, showToast } = get();
    const tab = tabs.find((t) => t.id === activeTabId);
    if (!tab) return false;

    const native = await isNativeRuntime();
    if (native) {
      let targetPath = !saveAs ? tab.path : undefined;
      if (!targetPath) {
        const chosen = await saveNativeFileDialog(tab.title, defaultExt);
        if (!chosen) return false;
        targetPath = chosen;
      }
      try {
        await writeNativeFile(targetPath, bytes);
        const newTitle = getBasename(targetPath);
        const { rememberRecent } = useSettingsStore.getState().settings;
        const nextRecent = rememberRecent
          ? addRecentEntry(get().recent, {
              title: newTitle,
              kind: tab.kind,
              path: targetPath,
            })
          : get().recent;
        set((s) => ({
          tabs: s.tabs.map((t) =>
            t.id === tab.id
              ? { ...t, path: targetPath, title: newTitle, bytes, dirty: false }
              : t
          ),
          recent: nextRecent,
        }));
        showToast(`已保存：${newTitle}`, 'success');
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : '保存失败', 'error');
        return false;
      }
    } else {
      const filename = tab.title.includes('.')
        ? tab.title
        : `${tab.title}.${defaultExt}`;
      downloadBlobInBrowser(bytes, filename);
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === tab.id ? { ...t, bytes, dirty: false } : t
        ),
      }));
      showToast(`已导出：${filename}`, 'success');
      return true;
    }
  },
}));
