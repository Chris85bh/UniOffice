import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import {
  Plus,
  Trash2,
  Copy,
  Type,
  Square,
  Play,
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { EditorProps } from '../../types/document';
import { useHistory, SetHistoryOptions } from '../../hooks/useHistory';
import { UndoRedoButtons } from '../../components/UndoRedoButtons';
import { ZoomControls } from '../../components/ZoomControls';

interface SlideElement {
  id: string;
  type: 'text' | 'rect';
  x: number; // percentage 0..100
  y: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  bold?: boolean;
  color: string;
  fill?: string;
}

interface Slide {
  id: string;
  bg: string;
  elements: SlideElement[];
}

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

function createDefaultSlides(): Slide[] {
  return [
    {
      id: uid(),
      bg: '#ffffff',
      elements: [
        {
          id: uid(),
          type: 'text',
          x: 10,
          y: 28,
          w: 80,
          h: 18,
          text: 'UniOffice 极简演示文稿',
          fontSize: 36,
          bold: true,
          color: '#18181b',
        },
        {
          id: uid(),
          type: 'text',
          x: 10,
          y: 50,
          w: 75,
          h: 14,
          text: '双击任意文本框即可编辑，拖拽调整位置，点击右上角全屏放映',
          fontSize: 18,
          color: '#71717a',
        },
      ],
    },
    {
      id: uid(),
      bg: '#fafafa',
      elements: [
        {
          id: uid(),
          type: 'text',
          x: 8,
          y: 12,
          w: 84,
          h: 14,
          text: '核心亮点',
          fontSize: 28,
          bold: true,
          color: '#18181b',
        },
        {
          id: uid(),
          type: 'rect',
          x: 8,
          y: 32,
          w: 26,
          h: 44,
          text: '轻量单 EXE\nRust + WebView2',
          fontSize: 16,
          color: '#18181b',
          fill: '#ffffff',
        },
        {
          id: uid(),
          type: 'rect',
          x: 37,
          y: 32,
          w: 26,
          h: 44,
          text: '7 合 1 办公\n多标签统一体验',
          fontSize: 16,
          color: '#18181b',
          fill: '#ffffff',
        },
        {
          id: uid(),
          type: 'rect',
          x: 66,
          y: 32,
          w: 26,
          h: 44,
          text: '标准 .pptx 读写\n即开即用',
          fontSize: 16,
          color: '#18181b',
          fill: '#ffffff',
        },
      ],
    },
  ];
}

/** Lightweight .pptx XML text extractor */
async function importPptxBytes(bytes: Uint8Array): Promise<Slide[]> {
  const zip = await JSZip.loadAsync(bytes);
  const slidePaths = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)/i)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(/slide(\d+)/i)?.[1] ?? '0', 10);
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new Error('该 PPTX 文件中未找到任何幻灯片');
  }

  const parser = new DOMParser();
  const slides: Slide[] = [];

  for (const path of slidePaths) {
    const xmlStr = await zip.files[path].async('string');
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const spNodes = Array.from(doc.getElementsByTagName('p:sp'));
    const elements: SlideElement[] = [];

    spNodes.forEach((sp, idx) => {
      const texts = Array.from(sp.getElementsByTagName('a:t'))
        .map((t) => t.textContent ?? '')
        .join(' ')
        .trim();
      if (!texts) return;
      elements.push({
        id: uid(),
        type: 'text',
        x: 8,
        y: Math.min(78, 12 + idx * 18),
        w: 84,
        h: 16,
        text: texts,
        fontSize: idx === 0 ? 28 : 16,
        bold: idx === 0,
        color: '#18181b',
      });
    });

    slides.push({
      id: uid(),
      bg: '#ffffff',
      elements:
        elements.length > 0
          ? elements
          : [
              {
                id: uid(),
                type: 'text',
                x: 10,
                y: 40,
                w: 80,
                h: 15,
                text: '（空白幻灯片）',
                fontSize: 20,
                color: '#71717a',
              },
            ],
    });
  }

  return slides;
}

export const PptEditor: React.FC<EditorProps> = ({
  tab,
  isActive,
  onDirtyChange,
  registerHandle,
}) => {
  const {
    state: slides,
    stateRef: slidesRef,
    canUndo,
    canRedo,
    set: setSlides,
    captureEntry,
    pushPastEntry,
    undo: undoHistory,
    redo: redoHistory,
    markSaved,
    reset: resetHistory,
  } = useHistory<Slide[]>(createDefaultSlides, { maxHistory: 50 });

  const needsInitialLoad = !tab.isNew && tab.bytes.length > 0;
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [loadState, setLoadState] = useState<'ready' | 'loading' | 'error'>(
    needsInitialLoad ? 'loading' : 'ready'
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const loadedKeyRef = useRef<string | null>(null);
  const loadStateRef = useRef(loadState);
  loadStateRef.current = loadState;

  const handleUndo = useCallback(() => {
    const res = undoHistory();
    if (res) {
      setActiveIdx((i) => Math.min(i, Math.max(0, res.value.length - 1)));
      onDirtyChange(res.isDirty);
    }
  }, [undoHistory, onDirtyChange]);

  const handleRedo = useCallback(() => {
    const res = redoHistory();
    if (res) {
      setActiveIdx((i) => Math.min(i, Math.max(0, res.value.length - 1)));
      onDirtyChange(res.isDirty);
    }
  }, [redoHistory, onDirtyChange]);

  const zoomIn = useCallback(
    () => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2))),
    []
  );
  const zoomOut = useCallback(
    () => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2))),
    []
  );
  const resetZoom = useCallback(() => setZoom(1), []);

  // Load .pptx if provided
  useEffect(() => {
    const key = `${tab.id}:${tab.version}`;
    if (loadedKeyRef.current === key) return;

    if (tab.isNew || tab.bytes.length === 0) {
      loadedKeyRef.current = key;
      if (!tab.isNew) {
        resetHistory([{ id: uid(), bg: '#ffffff', elements: [] }]);
        setActiveIdx(0);
      }
      setLoadState('ready');
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoadState('loading');
    setLoadError(null);

    importPptxBytes(tab.bytes)
      .then((loaded) => {
        if (!cancelled) {
          loadedKeyRef.current = key;
          resetHistory(loaded);
          setActiveIdx(0);
          setLoadState('ready');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          loadedKeyRef.current = key;
          setLoadError(
            err instanceof Error ? err.message : '解析 PPTX 文件失败'
          );
          setLoadState('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.version, tab.bytes, tab.isNew, resetHistory]);

  // Register .pptx export and undo/redo/zoom
  useEffect(() => {
    registerHandle({
      defaultExt: 'pptx',
      exportBytes: async () => {
        if (loadStateRef.current !== 'ready') {
          throw new Error('演示文稿尚未加载完成，无法保存');
        }
        const pptx = new PptxGenJS();
        pptx.layout = 'LAYOUT_16x9'; // 10 x 5.625 inches
        for (const s of slidesRef.current) {
          const slide = pptx.addSlide();
          slide.background = { color: s.bg.replace('#', '') };
          for (const el of s.elements) {
            const x = (el.x / 100) * 10;
            const y = (el.y / 100) * 5.625;
            const w = (el.w / 100) * 10;
            const h = (el.h / 100) * 5.625;
            if (el.type === 'rect') {
              slide.addShape(pptx.ShapeType.roundRect, {
                x,
                y,
                w,
                h,
                fill: { color: (el.fill || '#f4f4f5').replace('#', '') },
                line: { color: 'E4E4E7', width: 1 },
              });
            }
            slide.addText(el.text, {
              x,
              y,
              w,
              h,
              fontSize: Math.max(10, Math.round(el.fontSize * 0.75)),
              bold: el.bold,
              color: el.color.replace('#', ''),
              valign: el.type === 'rect' ? 'middle' : 'top',
              align: el.type === 'rect' ? 'center' : 'left',
            });
          }
        }
        const out = (await pptx.write({ outputType: 'uint8array' })) as Uint8Array;
        return out;
      },
      undo: handleUndo,
      redo: handleRedo,
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved,
    });
    return () => registerHandle(null);
  }, [registerHandle, slidesRef, handleUndo, handleRedo, zoomIn, zoomOut, resetZoom, markSaved]);

  // Keyboard navigation in Presentation mode
  useEffect(() => {
    if (!isActive || !presenting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresenting(false);
      else if (e.key === 'ArrowRight' || e.key === ' ') {
        setActiveIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setActiveIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isActive, presenting, slides.length]);

  const safeActiveIdx = Math.min(activeIdx, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeActiveIdx] ?? slides[0];
  const selectedEl =
    activeSlide.elements.find((e) => e.id === selectedElId) ?? null;

  const updateSlide = (
    updater: (s: Slide) => Slide,
    historyOpts?: SetHistoryOptions
  ) => {
    setSlides(
      (prev) =>
        prev.map((s, idx) => (idx === safeActiveIdx ? updater(s) : s)),
      historyOpts
    );
    onDirtyChange(true);
  };

  const updateElement = (
    id: string,
    patch: Partial<SlideElement>,
    historyOpts?: SetHistoryOptions
  ) => {
    updateSlide(
      (s) => ({
        ...s,
        elements: s.elements.map((el) =>
          el.id === id ? { ...el, ...patch } : el
        ),
      }),
      historyOpts
    );
  };

  const addSlide = () => {
    const next: Slide = {
      id: uid(),
      bg: '#ffffff',
      elements: [
        {
          id: uid(),
          type: 'text',
          x: 10,
          y: 16,
          w: 80,
          h: 16,
          text: `幻灯片 ${slides.length + 1}`,
          fontSize: 28,
          bold: true,
          color: '#18181b',
        },
      ],
    };
    setSlides((prev) => [...prev, next]);
    setActiveIdx(slides.length);
    setSelectedElId(null);
    onDirtyChange(true);
  };

  const duplicateSlide = () => {
    const copy: Slide = {
      id: uid(),
      bg: activeSlide.bg,
      elements: activeSlide.elements.map((el) => ({ ...el, id: uid() })),
    };
    setSlides((prev) => [
      ...prev.slice(0, activeIdx + 1),
      copy,
      ...prev.slice(activeIdx + 1),
    ]);
    setActiveIdx(activeIdx + 1);
    onDirtyChange(true);
  };

  const deleteSlide = () => {
    if (slides.length <= 1) return;
    setSlides((prev) => prev.filter((_, i) => i !== activeIdx));
    setActiveIdx(Math.max(0, activeIdx - 1));
    setSelectedElId(null);
    onDirtyChange(true);
  };

  const addElement = (type: 'text' | 'rect') => {
    const el: SlideElement =
      type === 'text'
        ? {
            id: uid(),
            type: 'text',
            x: 15,
            y: 42,
            w: 45,
            h: 14,
            text: '双击编辑文本',
            fontSize: 20,
            color: '#18181b',
          }
        : {
            id: uid(),
            type: 'rect',
            x: 32,
            y: 35,
            w: 28,
            h: 26,
            text: '卡片内容',
            fontSize: 16,
            color: '#18181b',
            fill: '#f4f4f5',
          };
    updateSlide((s) => ({ ...s, elements: [...s.elements, el] }));
    setSelectedElId(el.id);
  };

  const deleteSelectedEl = () => {
    if (!selectedElId) return;
    updateSlide((s) => ({
      ...s,
      elements: s.elements.filter((e) => e.id !== selectedElId),
    }));
    setSelectedElId(null);
  };

  const startDrag = (e: React.MouseEvent, el: SlideElement) => {
    if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
    e.stopPropagation();
    setSelectedElId(el.id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = el.x;
    const origY = el.y;

    const beforeDrag = captureEntry();
    let moved = false;

    const onMove = (ev: MouseEvent) => {
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;
      if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
        moved = true;
      }
      updateElement(
        el.id,
        {
          x: Math.max(0, Math.min(95, origX + dx)),
          y: Math.max(0, Math.min(92, origY + dy)),
        },
        { record: false }
      );
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) {
        pushPastEntry(beforeDrag);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#f4f4f5]">
      {/* Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white px-3">
        <div className="flex items-center gap-1">
          <UndoRedoButtons
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <button
            onClick={addSlide}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-700 hover:bg-zinc-100"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新幻灯片</span>
          </button>
          <button
            onClick={duplicateSlide}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
            title="复制当前页"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={deleteSlide}
            disabled={slides.length <= 1}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35"
            title="删除当前页"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <button
            onClick={() => addElement('text')}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-700 hover:bg-zinc-100"
          >
            <Type className="h-3.5 w-3.5" />
            <span>文本框</span>
          </button>
          <button
            onClick={() => addElement('rect')}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-700 hover:bg-zinc-100"
          >
            <Square className="h-3.5 w-3.5" />
            <span>卡片框</span>
          </button>

          {selectedEl && (
            <>
              <div className="mx-1.5 h-4 w-px bg-zinc-200" />
              <label className="flex items-center gap-1 text-xs text-zinc-500">
                字号
                <input
                  type="number"
                  min={12}
                  max={64}
                  value={selectedEl.fontSize}
                  onChange={(e) =>
                    updateElement(
                      selectedEl.id,
                      { fontSize: Number(e.target.value) || 18 },
                      { coalesceMs: 400, coalesceKey: `el:${selectedEl.id}:fs` }
                    )
                  }
                  className="h-6 w-14 rounded border border-zinc-200 px-1.5 text-xs text-zinc-800"
                />
              </label>
              <button
                onClick={() =>
                  updateElement(selectedEl.id, { bold: !selectedEl.bold })
                }
                className={`h-6 cursor-pointer rounded px-2 text-xs font-bold ${
                  selectedEl.bold
                    ? 'bg-zinc-900 text-white'
                    : 'border border-zinc-200 text-zinc-600'
                }`}
              >
                B
              </button>
              <button
                onClick={deleteSelectedEl}
                className="h-6 cursor-pointer rounded px-2 text-xs text-rose-600 hover:bg-rose-50"
              >
                删除元素
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <ZoomControls
            zoom={zoom}
            min={0.5}
            max={2}
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onReset={resetZoom}
          />
          <button
            onClick={() => setPresenting(true)}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-zinc-900 px-3 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>放映</span>
          </button>
        </div>
      </div>

      {/* Main Split: Thumbnails + Stage */}
      {loadState === 'loading' ? (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-[#f4f4f5] text-sm text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          正在加载演示文稿...
        </div>
      ) : loadState === 'error' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-[#f4f4f5] px-6 text-center">
          <AlertCircle className="h-8 w-8 text-rose-500" />
          <div className="text-sm font-medium text-zinc-800">
            无法打开演示文稿
          </div>
          <div className="max-w-md text-xs text-zinc-500">
            {loadError || '文件格式不受支持或已损坏'}
          </div>
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Slide List */}
        <aside className="w-48 shrink-0 overflow-y-auto border-r border-zinc-200/80 bg-white p-3">
          <div className="flex flex-col gap-2.5">
            {slides.map((s, idx) => (
              <div
                key={s.id}
                onClick={() => {
                  setActiveIdx(idx);
                  setSelectedElId(null);
                }}
                className={`cursor-pointer rounded-lg border p-1.5 transition ${
                  idx === activeIdx
                    ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900'
                    : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
                  <span>{idx + 1}</span>
                </div>
                <div
                  className="relative aspect-video w-full overflow-hidden rounded border border-zinc-200/70"
                  style={{ backgroundColor: s.bg }}
                >
                  {s.elements.map((el) => (
                    <div
                      key={el.id}
                      style={{
                        left: `${el.x}%`,
                        top: `${el.y}%`,
                        width: `${el.w}%`,
                        height: `${el.h}%`,
                        backgroundColor: el.type === 'rect' ? el.fill : 'transparent',
                      }}
                      className="absolute truncate rounded-xs p-0.5 text-[5px] leading-tight text-zinc-700"
                    >
                      {el.text}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Center 16:9 Stage */}
        <div
          className="flex min-w-0 flex-1 items-center justify-center overflow-auto p-8"
          onClick={() => setSelectedElId(null)}
        >
          <div
            style={{
              width: Math.round(920 * zoom),
              height: Math.round(517.5 * zoom),
            }}
            className="relative shrink-0"
          >
            <div
              ref={stageRef}
              className="relative overflow-hidden rounded-xl border border-zinc-200 shadow-sm"
              style={{
                width: 920,
                height: 517.5,
                backgroundColor: activeSlide.bg,
                transform: `scale(${zoom})`,
                transformOrigin: '0 0',
              }}
            >
              {activeSlide.elements.map((el) => {
                const isSel = el.id === selectedElId;
                return (
                  <div
                    key={el.id}
                    onMouseDown={(e) => startDrag(e, el)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedElId(el.id);
                    }}
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.w}%`,
                      height: `${el.h}%`,
                      backgroundColor:
                        el.type === 'rect' ? el.fill || '#f4f4f5' : 'transparent',
                    }}
                    className={`absolute flex cursor-move flex-col rounded-lg p-2.5 transition-shadow ${
                      el.type === 'rect' ? 'border border-zinc-200 shadow-2xs' : ''
                    } ${isSel ? 'ring-2 ring-indigo-500' : 'hover:ring-1 hover:ring-zinc-300'}`}
                  >
                    <textarea
                      value={el.text}
                      onChange={(e) =>
                        updateElement(
                          el.id,
                          { text: e.target.value },
                          { coalesceMs: 400, coalesceKey: `el:${el.id}:text` }
                        )
                      }
                      style={{
                        fontSize: `${el.fontSize}px`,
                        fontWeight: el.bold ? 700 : 400,
                        color: el.color,
                        textAlign: el.type === 'rect' ? 'center' : 'left',
                      }}
                      className="h-full w-full resize-none bg-transparent leading-snug focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Fullscreen Presentation Overlay */}
      {presenting && loadState === 'ready' && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950 p-6">
          <div
            className="relative aspect-video w-full max-w-[1200px] overflow-hidden rounded-lg shadow-2xl"
            style={{ backgroundColor: activeSlide.bg }}
          >
            {activeSlide.elements.map((el) => (
              <div
                key={el.id}
                style={{
                  left: `${el.x}%`,
                  top: `${el.y}%`,
                  width: `${el.w}%`,
                  height: `${el.h}%`,
                  backgroundColor:
                    el.type === 'rect' ? el.fill || '#f4f4f5' : 'transparent',
                  fontSize: `${el.fontSize * 1.15}px`,
                  fontWeight: el.bold ? 700 : 400,
                  color: el.color,
                }}
                className={`absolute flex items-center whitespace-pre-wrap rounded-lg p-3 leading-snug ${
                  el.type === 'rect'
                    ? 'justify-center border border-zinc-200 text-center'
                    : 'items-start text-left'
                }`}
              >
                {el.text}
              </div>
            ))}
          </div>

          <div className="mt-5 flex items-center gap-3 rounded-full bg-white/10 px-4 py-1.5 text-xs text-white backdrop-blur">
            <button
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
              className="cursor-pointer rounded p-1 hover:bg-white/15"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="tabular-nums">
              {activeIdx + 1} / {slides.length}
            </span>
            <button
              onClick={() =>
                setActiveIdx((i) => Math.min(slides.length - 1, i + 1))
              }
              className="cursor-pointer rounded p-1 hover:bg-white/15"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => setPresenting(false)}
              className="ml-2 cursor-pointer rounded p-1 hover:bg-white/15"
              title="退出放映 (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PptEditor;
