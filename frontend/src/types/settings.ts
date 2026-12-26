export interface AppSettings {
  /** Whether opening files merges into the current window as tabs (default: true) */
  mergeWindows: boolean;
  /** Default directory for saving files (empty = system default) */
  defaultSaveDir: string;
  /** Ask for confirmation before closing a tab with unsaved changes */
  confirmCloseDirty: boolean;
  /** Remember recently opened files */
  rememberRecent: boolean;
  /** Automatically save documents that already have a file path */
  autoSave: boolean;
  /** Auto-save interval in seconds */
  autoSaveIntervalSec: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  mergeWindows: true,
  defaultSaveDir: '',
  confirmCloseDirty: true,
  rememberRecent: true,
  autoSave: false,
  autoSaveIntervalSec: 60,
};

export interface ExtensionAssocStatus {
  ext: string;
  associated: boolean;
}

export interface AssociationsResponse {
  supported: boolean;
  exePath: string;
  items: ExtensionAssocStatus[];
}
