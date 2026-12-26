import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib';
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  FilePlus2,
  Trash2,
  Type,
  Stamp,
} from 'lucide-react';
import { EditorProps } from '../../types/document';
import { useHistory } from '../../hooks/useHistory';
import { UndoRedoButtons } from '../../components/UndoRedoButtons';
import { ZoomControls } from '../../components/ZoomControls';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

async function createSamplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  page.drawText('UniOffice PDF', {
    x: 64,
    y: 740,
    size: 26,
    font: bold,
    color: rgb(0.09, 0.09, 0.11),
  });
  page.drawText('Minimalist PDF Viewer & Editor powered by PDF.js + pdf-lib.', {
    x: 64,
    y: 706,
    size: 12,
    font,
    color: rgb(0.35, 0.35, 0.4),
  });
  page.drawText('Features: Rotate pages, insert/delete pages, add text notes & stamps.', {
    x: 64,
    y: 684,
    size: 11,
    font,
    color: rgb(0.45, 0.45, 0.5),
  });

  return doc.save();
}

interface PdfSnapshot {
  bytes: Uint8Array;
  pageNum: number;
}

export const PdfEditor: React.FC<EditorProps> = ({
  tab,
  onDirtyChange,
  registerHandle,
}) => {
  const {
    state: snapshot,
    stateRef: snapshotRef,
    canUndo,
    canRedo,
    set: setSnapshot,
    undo: undoHistory,
    redo: redoHistory,
    markSaved,
    reset: resetHistory,
  } = useHistory<PdfSnapshot | null>(null, { maxHistory: 20 });

  const [numPages, setNumPages] = useState(1);
  const [pageNum, setPageNum] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [noteMode, setNoteMode] = useState(false);
  const [noteText, setNoteText] = useState('Reviewed');
  const [rendering, setRendering] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedKeyRef = useRef<string | null>(null);
  const pdfBytes = snapshot?.bytes ?? null;

  const handleUndo = useCallback(() => {
    const res = undoHistory();
    if (res && res.value) {
      setPageNum(res.value.pageNum);
      onDirtyChange(res.isDirty);
    }
  }, [undoHistory, onDirtyChange]);

  const handleRedo = useCallback(() => {
    const res = redoHistory();
    if (res && res.value) {
      setPageNum(res.value.pageNum);
      onDirtyChange(res.isDirty);
    }
  }, [redoHistory, onDirtyChange]);

  const zoomIn = useCallback(
    () => setScale((s) => Math.min(3, +(s + 0.15).toFixed(2))),
    []
  );
  const zoomOut = useCallback(
    () => setScale((s) => Math.max(0.5, +(s - 0.15).toFixed(2))),
    []
  );
  const resetZoom = useCallback(() => setScale(1), []);

  // Initialize PDF bytes (either from file or create a fresh A4 PDF for new docs)
  useEffect(() => {
    const key = `${tab.id}:${tab.version}`;
    if (loadedKeyRef.current === key) return;

    let cancelled = false;
    setLoadError(null);
    if (tab.bytes.length > 0) {
      loadedKeyRef.current = key;
      resetHistory({ bytes: new Uint8Array(tab.bytes), pageNum: 1 });
    } else if (tab.isNew) {
      createSamplePdf().then((bytes) => {
        if (!cancelled) {
          loadedKeyRef.current = key;
          resetHistory({ bytes, pageNum: 1 });
        }
      });
    } else {
      loadedKeyRef.current = key;
      setLoadError('该 PDF 文件为空或无法读取');
    }
    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.version, tab.bytes, tab.isNew, resetHistory]);

  useEffect(() => {
    registerHandle({
      defaultExt: 'pdf',
      exportBytes: async () => {
        if (snapshotRef.current?.bytes) return snapshotRef.current.bytes;
        throw new Error('PDF 文档尚未加载完成，无法保存');
      },
      undo: handleUndo,
      redo: handleRedo,
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved,
    });
    return () => registerHandle(null);
  }, [registerHandle, snapshotRef, handleUndo, handleRedo, zoomIn, zoomOut, resetZoom, markSaved]);

  // Render current page via PDF.js
  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;

    const renderPage = async () => {
      setRendering(true);
      try {
        const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        setNumPages(pdf.numPages);
        const safePage = Math.min(Math.max(1, pageNum), pdf.numPages);
        if (safePage !== pageNum) {
          setPageNum(safePage);
        }
        const page = await pdf.getPage(safePage);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch (err) {
        console.error('PDF render error:', err);
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, pageNum, scale]);

  const mutatePdf = async (
    fn: (doc: PDFDocument) => Promise<number | void> | number | void
  ) => {
    if (!pdfBytes) return;
    const doc = await PDFDocument.load(pdfBytes);
    const nextPage = await fn(doc);
    const updated = await doc.save();
    const targetPage = typeof nextPage === 'number' ? nextPage : pageNum;
    setSnapshot({ bytes: updated, pageNum: targetPage });
    setPageNum(targetPage);
    onDirtyChange(true);
  };

  const rotateCurrentPage = () =>
    mutatePdf((doc) => {
      const page = doc.getPage(pageNum - 1);
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + 90) % 360));
    });

  const addBlankPage = () =>
    mutatePdf((doc) => {
      doc.insertPage(pageNum, [595.28, 841.89]);
      return pageNum + 1;
    });

  const deleteCurrentPage = () =>
    mutatePdf((doc) => {
      if (doc.getPageCount() <= 1) return pageNum;
      doc.removePage(pageNum - 1);
      return Math.max(1, pageNum - 1);
    });

  const addStamp = () =>
    mutatePdf(async (doc) => {
      const page = doc.getPage(pageNum - 1);
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const { width, height } = page.getSize();
      const stampText = noteText.trim() || 'APPROVED';
      page.drawRectangle({
        x: width - 170,
        y: height - 70,
        width: 130,
        height: 32,
        borderColor: rgb(0.85, 0.2, 0.25),
        borderWidth: 1.5,
      });
      page.drawText(stampText.slice(0, 18), {
        x: width - 158,
        y: height - 58,
        size: 12,
        font,
        color: rgb(0.85, 0.2, 0.25),
      });
    });

  const handleCanvasClick = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!noteMode || !canvasRef.current || !pdfBytes) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = 1 - (e.clientY - rect.top) / rect.height;

    await mutatePdf(async (doc) => {
      const page = doc.getPage(pageNum - 1);
      const { width, height } = page.getSize();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      // pdf-lib StandardFonts only support WinAnsi (ASCII); fallback safely
      const safeText = (noteText.trim() || 'Note').replace(/[^\x20-\x7E]/g, '?');
      page.drawText(safeText, {
        x: Math.max(12, Math.min(width - 40, relX * width)),
        y: Math.max(12, Math.min(height - 20, relY * height)),
        size: 13,
        font,
        color: rgb(0.15, 0.25, 0.85),
      });
    });
    setNoteMode(false);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#f4f4f5]">
      {/* Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white px-3">
        {/* Undo/Redo, Page Nav & Zoom */}
        <div className="flex items-center gap-1">
          <UndoRedoButtons
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <button
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            disabled={pageNum <= 1}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 disabled:opacity-35"
            title="上一页"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-xs text-zinc-600 tabular-nums">
            {pageNum} / {numPages}
          </span>
          <button
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            disabled={pageNum >= numPages}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 disabled:opacity-35"
            title="下一页"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <ZoomControls
            zoom={scale}
            min={0.5}
            max={3}
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onReset={resetZoom}
          />
        </div>

        {/* Page Edit & Annotations */}
        <div className="flex items-center gap-1.5">
          <input
            data-native-undo="true"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="批注/印章文本(英文)"
            className="h-7 w-36 rounded-md border border-zinc-200 bg-zinc-50 px-2 text-xs text-zinc-700 focus:border-zinc-400 focus:bg-white focus:outline-none"
          />
          <button
            onClick={() => setNoteMode((v) => !v)}
            className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs transition ${
              noteMode
                ? 'bg-indigo-600 text-white'
                : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
            }`}
            title="点击页面放置文字批注"
          >
            <Type className="h-3.5 w-3.5" />
            <span>{noteMode ? '点击页面放置' : '文字批注'}</span>
          </button>
          <button
            onClick={addStamp}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-600 hover:bg-zinc-50"
            title="在右上角添加印章"
          >
            <Stamp className="h-3.5 w-3.5" />
            <span>盖章</span>
          </button>

          <div className="mx-1 h-4 w-px bg-zinc-200" />

          <button
            onClick={rotateCurrentPage}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
            title="顺时针旋转当前页 90°"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={addBlankPage}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
            title="在当前页后插入空白页"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={deleteCurrentPage}
            disabled={numPages <= 1}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35"
            title="删除当前页"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* PDF Canvas Viewport */}
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-8">
        {loadError ? (
          <div className="my-auto text-sm text-rose-600">{loadError}</div>
        ) : (
        <div className="relative rounded-lg border border-zinc-200/80 bg-white shadow-sm">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            className={`block rounded-lg ${noteMode ? 'cursor-crosshair' : 'cursor-default'}`}
          />
          {rendering && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-white/60 text-xs text-zinc-500">
              渲染中...
            </div>
          )}
        </div>
        )}
      </div>

      {/* Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-zinc-200/80 bg-white px-4 text-[11px] text-zinc-400">
        <span>PDF 文档 · 支持旋转、增删页、文字批注与盖章</span>
        <span>
          第 {pageNum} 页 / 共 {numPages} 页
        </span>
      </div>
    </div>
  );
};

export default PdfEditor;
