import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Settings,
  FolderOpen,
  Link2,
  SlidersHorizontal,
  Check,
  ExternalLink,
  RotateCcw,
  Trash2,
  Loader2,
  FileText,
  Table2,
  FileSpreadsheet,
  FileCode2,
  Presentation,
  Network,
  Image as ImageIcon,
} from 'lucide-react';
import { useSettingsStore } from '../store/useSettingsStore';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { DOC_KIND_LIST, DocKind } from '../types/document';
import { openSystemDefaultApps } from '../bridge/native';

type SettingsSection = 'general' | 'storage' | 'associations';

const KIND_ICONS: Record<DocKind, React.FC<{ className?: string }>> = {
  word: FileText,
  excel: Table2,
  pdf: FileSpreadsheet,
  markdown: FileCode2,
  ppt: Presentation,
  mindmap: Network,
  image: ImageIcon,
};

const ASSOC_GROUPS: { kind: DocKind; label: string; extensions: string[] }[] = [
  { kind: 'word', label: 'Word 文档', extensions: ['docx'] },
  { kind: 'excel', label: 'Excel 表格', extensions: ['xlsx', 'xls', 'csv'] },
  { kind: 'pdf', label: 'PDF 文档', extensions: ['pdf'] },
  { kind: 'markdown', label: 'Markdown / 文本', extensions: ['md', 'markdown', 'txt'] },
  { kind: 'ppt', label: 'PPT 演示', extensions: ['pptx'] },
  { kind: 'mindmap', label: '思维导图', extensions: ['unimind', 'xmind', 'mm'] },
  { kind: 'image', label: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'svg'] },
];

const OFFICE_PRESET_EXTS = [
  'docx',
  'xlsx',
  'xls',
  'csv',
  'pdf',
  'md',
  'markdown',
  'pptx',
  'unimind',
  'xmind',
];

const ALL_ASSOC_EXTS = ASSOC_GROUPS.flatMap((g) => g.extensions);

const Switch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}> = ({ checked, onChange, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
      checked ? 'bg-zinc-900' : 'bg-zinc-200'
    }`}
  >
    <span
      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
        checked ? 'translate-x-4.5' : 'translate-x-1'
      }`}
    />
  </button>
);

export const SettingsModal: React.FC = () => {
  const {
    settings,
    isNative,
    modalOpen,
    associations,
    assocLoading,
    assocSaving,
    closeModal,
    updateSettings,
    browseDefaultSaveDir,
    saveAssociations,
  } = useSettingsStore();

  const { recent, clearRecent, showToast } = useWorkspaceStore();

  const [section, setSection] = useState<SettingsSection>('general');
  const [selectedExts, setSelectedExts] = useState<string[]>([]);
  const [dirInput, setDirInput] = useState(settings.defaultSaveDir);

  useEffect(() => {
    setDirInput(settings.defaultSaveDir);
  }, [settings.defaultSaveDir]);

  useEffect(() => {
    if (associations?.items) {
      setSelectedExts(
        associations.items.filter((i) => i.associated).map((i) => i.ext)
      );
    }
  }, [associations]);

  // Close on Escape
  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, closeModal]);

  const appliedExtsSet = useMemo(() => {
    const s = new Set<string>();
    associations?.items.forEach((i) => {
      if (i.associated) s.add(i.ext);
    });
    return s;
  }, [associations]);

  const hasAssocChanges = useMemo(() => {
    if (selectedExts.length !== appliedExtsSet.size) return true;
    return selectedExts.some((e) => !appliedExtsSet.has(e));
  }, [selectedExts, appliedExtsSet]);

  if (!modalOpen) return null;

  const handleUpdate = async (patch: Parameters<typeof updateSettings>[0]) => {
    try {
      await updateSettings(patch);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存设置失败', 'error');
    }
  };

  const handleBrowseFolder = async () => {
    try {
      const picked = await browseDefaultSaveDir();
      if (picked) {
        showToast('已更新默认存储位置', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '选择文件夹失败', 'error');
    }
  };

  const handleDirBlur = () => {
    const trimmed = dirInput.trim();
    if (trimmed !== settings.defaultSaveDir) {
      handleUpdate({ defaultSaveDir: trimmed });
    }
  };

  const toggleExt = (ext: string) => {
    setSelectedExts((prev) =>
      prev.includes(ext) ? prev.filter((e) => e !== ext) : [...prev, ext]
    );
  };

  const handleApplyAssociations = async () => {
    try {
      await saveAssociations(selectedExts);
      showToast(
        selectedExts.length > 0
          ? `已应用 ${selectedExts.length} 项文件关联`
          : '已清除所有 UniOffice 文件关联',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '应用文件关联失败',
        'error'
      );
    }
  };

  const handleOpenDefaultApps = async () => {
    try {
      await openSystemDefaultApps();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '无法打开系统设置',
        'error'
      );
    }
  };

  const navItems: {
    id: SettingsSection;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'general', label: '常规与窗口', icon: SlidersHorizontal },
    { id: 'storage', label: '存储与保存', icon: FolderOpen },
    { id: 'associations', label: '文件关联', icon: Link2 },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/35 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div className="flex h-[540px] w-full max-w-[700px] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl">
        {/* Left Navigation */}
        <aside className="flex w-44 shrink-0 flex-col border-r border-zinc-200/80 bg-[#fafafa] p-3">
          <div className="mb-3 flex items-center gap-2 px-2 py-1 text-sm font-semibold text-zinc-900">
            <Settings className="h-4 w-4 text-zinc-600" />
            <span>设置</span>
          </div>

          <nav className="flex flex-1 flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setSection(item.id)}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                    active
                      ? 'bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200/80'
                      : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="px-2 pt-2 text-[11px] text-zinc-400">
            UniOffice v0.1.0
          </div>
        </aside>

        {/* Right Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Header */}
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-200/80 px-5">
            <h2 className="text-sm font-semibold text-zinc-900">
              {navItems.find((i) => i.id === section)?.label}
            </h2>
            <button
              onClick={closeModal}
              title="关闭 (Esc)"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5">
            {section === 'general' && (
              <div className="space-y-5">
                {/* Merge Windows */}
                <div className="flex items-start justify-between gap-4 rounded-xl border border-zinc-200/80 bg-[#fafafa] p-4">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-zinc-900">
                      文件打开后合并窗口
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-500">
                      开启（默认）时，双击本地文件或打开新文档将在当前窗口以新标签页合并显示；关闭时，打开新文件将启动独立窗口。
                    </p>
                  </div>
                  <Switch
                    checked={settings.mergeWindows}
                    onChange={(v) => handleUpdate({ mergeWindows: v })}
                  />
                </div>

                {/* Confirm Close Dirty */}
                <div className="flex items-start justify-between gap-4 rounded-xl border border-zinc-200/80 bg-white p-4">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-zinc-900">
                      关闭未保存文档时确认
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-500">
                      关闭包含未保存修改的标签页或窗口前弹出提示确认，避免意外丢失编辑内容。
                    </p>
                  </div>
                  <Switch
                    checked={settings.confirmCloseDirty}
                    onChange={(v) => handleUpdate({ confirmCloseDirty: v })}
                  />
                </div>

                {/* Remember Recent */}
                <div className="rounded-xl border border-zinc-200/80 bg-white p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-zinc-900">
                        记住最近打开的文件
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-500">
                        记录最近打开的本地文档路径（当前共 {recent.length}{' '}
                        条记录）。
                      </p>
                    </div>
                    <Switch
                      checked={settings.rememberRecent}
                      onChange={(v) => handleUpdate({ rememberRecent: v })}
                    />
                  </div>
                  {recent.length > 0 && (
                    <div className="mt-3 border-t border-zinc-100 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          clearRecent();
                          showToast('已清空最近打开记录', 'info');
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
                      >
                        <Trash2 className="h-3 w-3" />
                        清空最近记录
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {section === 'storage' && (
              <div className="space-y-5">
                {/* Default Save Directory */}
                <div className="rounded-xl border border-zinc-200/80 bg-[#fafafa] p-4">
                  <div className="text-xs font-semibold text-zinc-900">
                    文件默认存储位置
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                    新建文档首次保存或“另存为”时默认打开的文件夹；留空则使用系统默认位置。
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <input
                      type="text"
                      value={dirInput}
                      onChange={(e) => setDirInput(e.target.value)}
                      onBlur={handleDirBlur}
                      placeholder="跟随系统默认目录"
                      className="h-8 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-800 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleBrowseFolder}
                      disabled={!isNative}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      选择文件夹
                    </button>
                    {dirInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setDirInput('');
                          handleUpdate({ defaultSaveDir: '' });
                          showToast('已重置为系统默认目录', 'info');
                        }}
                        title="重置为空"
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-zinc-200 bg-white px-2 text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-900"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {!isNative && (
                    <p className="mt-2 text-[11px] text-amber-600">
                      当前处于浏览器预览模式，选择本地文件夹需在桌面版 UniOffice 中使用。
                    </p>
                  )}
                </div>

                {/* Auto Save */}
                <div className="rounded-xl border border-zinc-200/80 bg-white p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-zinc-900">
                        定时自动保存
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-500">
                        对已关联本地路径且存在未保存修改的文档，按设定间隔自动写入磁盘。
                      </p>
                    </div>
                    <Switch
                      checked={settings.autoSave}
                      onChange={(v) => handleUpdate({ autoSave: v })}
                    />
                  </div>

                  {settings.autoSave && (
                    <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-3">
                      <span className="text-xs text-zinc-600">自动保存间隔</span>
                      <select
                        value={settings.autoSaveIntervalSec}
                        onChange={(e) =>
                          handleUpdate({
                            autoSaveIntervalSec: Number(e.target.value),
                          })
                        }
                        className="h-7 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-800 focus:border-zinc-400 focus:outline-none"
                      >
                        <option value={30}>每 30 秒</option>
                        <option value={60}>每 1 分钟</option>
                        <option value={180}>每 3 分钟</option>
                        <option value={300}>每 5 分钟</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}

            {section === 'associations' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-zinc-500">
                    勾选需要通过 UniOffice 打开的文件扩展名（写入当前用户注册表，无需管理员权限）。
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedExts([...OFFICE_PRESET_EXTS])}
                      className="cursor-pointer rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
                    >
                      常用办公格式
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExts([...ALL_ASSOC_EXTS])}
                      className="cursor-pointer rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExts([])}
                      className="cursor-pointer rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
                    >
                      清空
                    </button>
                  </div>
                </div>

                {!isNative ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-800">
                    文件关联仅在 Windows 桌面版 UniOffice 中可用。
                  </div>
                ) : assocLoading ? (
                  <div className="flex items-center justify-center py-10 text-xs text-zinc-400">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    正在读取系统文件关联状态...
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {ASSOC_GROUPS.map((group) => {
                      const Icon = KIND_ICONS[group.kind];
                      const meta = DOC_KIND_LIST.find(
                        (d) => d.kind === group.kind
                      );
                      return (
                        <div
                          key={group.kind}
                          className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-white px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <Icon
                              className={`h-3.5 w-3.5 shrink-0 ${meta?.accent ?? 'text-zinc-600'}`}
                            />
                            <span className="text-xs font-medium text-zinc-800">
                              {group.label}
                            </span>
                          </div>
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {group.extensions.map((ext) => {
                              const checked = selectedExts.includes(ext);
                              return (
                                <button
                                  key={ext}
                                  type="button"
                                  onClick={() => toggleExt(ext)}
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                                    checked
                                      ? 'border-zinc-900 bg-zinc-900 text-white'
                                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100'
                                  }`}
                                >
                                  {checked && <Check className="h-2.5 w-2.5" />}
                                  .{ext}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleOpenDefaultApps}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        打开 Windows 默认应用设置
                      </button>

                      <button
                        type="button"
                        onClick={handleApplyAssociations}
                        disabled={assocSaving || !hasAssocChanges}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {assocSaving && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        {assocSaving ? '正在应用...' : '应用文件关联'}
                      </button>
                    </div>

                    <p className="text-[11px] leading-relaxed text-zinc-400">
                      提示：在 Windows 10/11 中，若某格式此前已锁定其他默认程序，应用后可在“打开方式”中选择 UniOffice，或点击左侧按钮在系统默认应用中确认。
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
