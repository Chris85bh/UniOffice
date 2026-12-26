import { create } from 'zustand';
import {
  AppSettings,
  AssociationsResponse,
  DEFAULT_SETTINGS,
} from '../types/settings';
import {
  applyFileAssociations,
  getFileAssociations,
  getNativeSettings,
  isNativeRuntime,
  pickNativeFolderDialog,
  saveNativeSettings,
} from '../bridge/native';

const SETTINGS_STORAGE_KEY = 'unioffice_settings_v1';

function loadLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function persistLocalSettings(settings: AppSettings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  isNative: boolean;
  modalOpen: boolean;
  associations: AssociationsResponse | null;
  assocLoading: boolean;
  assocSaving: boolean;

  openModal: () => void;
  closeModal: () => void;
  loadSettings: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  browseDefaultSaveDir: () => Promise<string | null>;
  loadAssociations: () => Promise<void>;
  saveAssociations: (extensions: string[]) => Promise<AssociationsResponse>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: loadLocalSettings(),
  loaded: false,
  isNative: false,
  modalOpen: false,
  associations: null,
  assocLoading: false,
  assocSaving: false,

  openModal: () => {
    set({ modalOpen: true });
    get().loadSettings();
    get().loadAssociations();
  },

  closeModal: () => set({ modalOpen: false }),

  loadSettings: async () => {
    const native = await isNativeRuntime();
    if (native) {
      const remote = await getNativeSettings();
      if (remote) {
        const merged = { ...DEFAULT_SETTINGS, ...remote };
        persistLocalSettings(merged);
        set({ settings: merged, loaded: true, isNative: true });
        return;
      }
    }
    set({ settings: loadLocalSettings(), loaded: true, isNative: native });
  },

  updateSettings: async (patch) => {
    const next: AppSettings = { ...get().settings, ...patch };
    set({ settings: next });
    persistLocalSettings(next);

    if (await isNativeRuntime()) {
      const saved = await saveNativeSettings(next);
      if (saved) {
        persistLocalSettings(saved);
        set({ settings: saved, isNative: true });
      }
    }
  },

  browseDefaultSaveDir: async () => {
    if (!(await isNativeRuntime())) return null;
    const picked = await pickNativeFolderDialog(get().settings.defaultSaveDir);
    if (picked) {
      await get().updateSettings({ defaultSaveDir: picked });
      return picked;
    }
    return null;
  },

  loadAssociations: async () => {
    set({ assocLoading: true });
    try {
      const data = await getFileAssociations();
      set({ associations: data, assocLoading: false });
    } catch {
      set({ assocLoading: false });
    }
  },

  saveAssociations: async (extensions) => {
    set({ assocSaving: true });
    try {
      const updated = await applyFileAssociations(extensions);
      set({ associations: updated, assocSaving: false });
      return updated;
    } catch (err) {
      set({ assocSaving: false });
      throw err;
    }
  },
}));
