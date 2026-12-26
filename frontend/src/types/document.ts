export type DocKind =
  | 'markdown'
  | 'word'
  | 'excel'
  | 'pdf'
  | 'ppt'
  | 'mindmap'
  | 'image';

export interface DocTab {
  id: string;
  title: string;
  kind: DocKind;
  /** Native OS file path when running in wry+tao, or undefined for unsaved/browser files */
  path?: string;
  /** Raw binary bytes loaded from disk or generated as initial template */
  bytes: Uint8Array;
  /** Whether the document has unsaved edits */
  dirty: boolean;
  /** True only for newly created untitled documents (not files opened from disk/browser) */
  isNew?: boolean;
  /** Incrementing version used to force editor reload if needed */
  version: number;
}

export interface EditorHandle {
  /** Serialize current editor state into binary bytes ready to write to disk */
  exportBytes: () => Promise<Uint8Array>;
  /** Suggested file extension without dot */
  defaultExt: string;
  /** Undo last edit */
  undo?: () => void;
  /** Redo last undone edit */
  redo?: () => void;
  /** Zoom in */
  zoomIn?: () => void;
  /** Zoom out */
  zoomOut?: () => void;
  /** Reset zoom to 100% */
  resetZoom?: () => void;
  /** Notify editor that current state has been saved to disk */
  markSaved?: () => void;
}

export interface EditorProps {
  tab: DocTab;
  isActive: boolean;
  onDirtyChange: (dirty: boolean) => void;
  registerHandle: (handle: EditorHandle | null) => void;
}

export interface DocKindMeta {
  kind: DocKind;
  label: string;
  shortLabel: string;
  defaultExt: string;
  extensions: string[];
  description: string;
  accent: string;
  badgeBg: string;
}

export const DOC_KIND_LIST: DocKindMeta[] = [
  {
    kind: 'word',
    label: 'Word 文档',
    shortLabel: 'DOCX',
    defaultExt: 'docx',
    extensions: ['docx'],
    description: '富文本排版与 .docx 读写',
    accent: 'text-blue-600',
    badgeBg: 'bg-blue-50 text-blue-600 border-blue-100',
  },
  {
    kind: 'excel',
    label: 'Excel 表格',
    shortLabel: 'XLSX',
    defaultExt: 'xlsx',
    extensions: ['xlsx', 'xls', 'csv'],
    description: '多表公式计算与表格编辑',
    accent: 'text-emerald-600',
    badgeBg: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  },
  {
    kind: 'pdf',
    label: 'PDF 文档',
    shortLabel: 'PDF',
    defaultExt: 'pdf',
    extensions: ['pdf'],
    description: '阅读、批注、旋转与页面管理',
    accent: 'text-rose-600',
    badgeBg: 'bg-rose-50 text-rose-600 border-rose-100',
  },
  {
    kind: 'markdown',
    label: 'Markdown',
    shortLabel: 'MD',
    defaultExt: 'md',
    extensions: ['md', 'markdown', 'txt'],
    description: '极简写作、实时分屏预览',
    accent: 'text-zinc-700',
    badgeBg: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  },
  {
    kind: 'ppt',
    label: 'PPT 演示',
    shortLabel: 'PPTX',
    defaultExt: 'pptx',
    extensions: ['pptx'],
    description: '幻灯片编排、放映与导出',
    accent: 'text-amber-600',
    badgeBg: 'bg-amber-50 text-amber-600 border-amber-100',
  },
  {
    kind: 'mindmap',
    label: '思维导图',
    shortLabel: 'MIND',
    defaultExt: 'unimind',
    extensions: ['unimind', 'xmind', 'mm', 'json'],
    description: '发散梳理、导出导图与大纲',
    accent: 'text-violet-600',
    badgeBg: 'bg-violet-50 text-violet-600 border-violet-100',
  },
  {
    kind: 'image',
    label: '图片编辑',
    shortLabel: 'IMG',
    defaultExt: 'png',
    extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'svg'],
    description: '查看、裁剪、标注与滤镜',
    accent: 'text-cyan-600',
    badgeBg: 'bg-cyan-50 text-cyan-600 border-cyan-100',
  },
];

export function getMetaByKind(kind: DocKind): DocKindMeta {
  return DOC_KIND_LIST.find((m) => m.kind === kind) ?? DOC_KIND_LIST[0];
}

export function detectKindFromFilename(filename: string): DocKind | null {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  for (const meta of DOC_KIND_LIST) {
    if (meta.extensions.includes(ext)) {
      return meta.kind;
    }
  }
  return null;
}

export function getBasename(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}
