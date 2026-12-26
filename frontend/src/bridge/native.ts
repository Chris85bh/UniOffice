/**
 * Native bridge for Rust (wry + tao) custom protocol: http://unioffice.localhost/api/*
 * Automatically falls back to browser File API & Blob downloads when previewed in a normal browser.
 */

import { AppSettings, AssociationsResponse } from '../types/settings';

const NATIVE_API_BASE = 'http://unioffice.localhost';

let cachedIsNative: boolean | null = null;

export async function isNativeRuntime(): Promise<boolean> {
  if (cachedIsNative !== null) return cachedIsNative;

  if (window.location.hostname === 'unioffice.localhost') {
    cachedIsNative = true;
    return true;
  }

  try {
    const res = await fetch(`${NATIVE_API_BASE}/api/health`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      cachedIsNative = Boolean(data?.ok);
      return cachedIsNative;
    }
  } catch {
    // Running inside standard browser without wry host
  }
  cachedIsNative = false;
  return false;
}

export async function getInitialCliFiles(): Promise<string[]> {
  if (!(await isNativeRuntime())) return [];
  try {
    const res = await fetch(`${NATIVE_API_BASE}/api/init`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.files) ? data.files : [];
  } catch {
    return [];
  }
}

export async function openNativeFileDialog(): Promise<string[]> {
  const res = await fetch(`${NATIVE_API_BASE}/api/dialog/open`, {
    method: 'POST',
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.paths) ? data.paths : [];
}

export async function saveNativeFileDialog(
  defaultName: string,
  ext?: string
): Promise<string | null> {
  const res = await fetch(`${NATIVE_API_BASE}/api/dialog/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_name: defaultName, ext }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data.path === 'string' ? data.path : null;
}

export async function readNativeFile(path: string): Promise<Uint8Array> {
  const res = await fetch(
    `${NATIVE_API_BASE}/api/file?path=${encodeURIComponent(path)}`,
    { cache: 'no-store' }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error || `无法读取文件: ${path}`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export async function writeNativeFile(
  path: string,
  bytes: Uint8Array
): Promise<void> {
  const res = await fetch(
    `${NATIVE_API_BASE}/api/file?path=${encodeURIComponent(path)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: bytes as unknown as BodyInit,
    }
  );
  if (!res.ok) {
    throw new Error(`无法保存文件: ${path}`);
  }
}

export async function pickNativeFolderDialog(
  defaultDir?: string
): Promise<string | null> {
  const res = await fetch(`${NATIVE_API_BASE}/api/dialog/folder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_dir: defaultDir || undefined }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data.path === 'string' ? data.path : null;
}

export async function getNativeSettings(): Promise<AppSettings | null> {
  if (!(await isNativeRuntime())) return null;
  try {
    const res = await fetch(`${NATIVE_API_BASE}/api/settings`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as AppSettings;
  } catch {
    return null;
  }
}

export async function saveNativeSettings(
  settings: AppSettings
): Promise<AppSettings | null> {
  if (!(await isNativeRuntime())) return null;
  const res = await fetch(`${NATIVE_API_BASE}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || '保存设置失败');
  }
  return (await res.json()) as AppSettings;
}

export async function getFileAssociations(): Promise<AssociationsResponse | null> {
  if (!(await isNativeRuntime())) return null;
  try {
    const res = await fetch(`${NATIVE_API_BASE}/api/associations`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as AssociationsResponse;
  } catch {
    return null;
  }
}

export async function applyFileAssociations(
  extensions: string[]
): Promise<AssociationsResponse> {
  const res = await fetch(`${NATIVE_API_BASE}/api/associations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ extensions }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || '应用文件关联失败');
  }
  return (await res.json()) as AssociationsResponse;
}

export async function openSystemDefaultApps(): Promise<void> {
  const res = await fetch(`${NATIVE_API_BASE}/api/system/default-apps`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || '无法打开系统默认应用设置');
  }
}

export async function openFileInNewWindow(filePath?: string): Promise<void> {
  const res = await fetch(`${NATIVE_API_BASE}/api/window/open-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || '无法打开新窗口');
  }
}

export async function syncNativeDirtyState(dirtyTitles: string[]): Promise<void> {
  if (!(await isNativeRuntime())) return;
  try {
    await fetch(`${NATIVE_API_BASE}/api/window/dirty-state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dirty_titles: dirtyTitles }),
    });
  } catch {
    // ignore transient bridge errors
  }
}

/** Browser fallback: trigger download */
export function downloadBlobInBrowser(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as unknown as BlobPart]);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Browser fallback: pick local files via hidden input */
export function pickFilesInBrowser(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept =
      '.md,.markdown,.txt,.docx,.xlsx,.xls,.csv,.pdf,.pptx,.unimind,.xmind,.mm,.json,.png,.jpg,.jpeg,.webp,.bmp,.svg';
    input.onchange = () => {
      resolve(Array.from(input.files ?? []));
    };
    input.click();
  });
}
