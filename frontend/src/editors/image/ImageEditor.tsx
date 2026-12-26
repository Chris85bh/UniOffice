import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  RotateCw,
  RotateCcw,
  FlipHorizontal2,
  FlipVertical2,
  Pencil,
  MousePointer2,
  Sun,
  Contrast,
} from 'lucide-react';
import { EditorProps } from '../../types/document';
import { UndoRedoButtons } from '../../components/UndoRedoButtons';
import { ZoomControls } from '../../components/ZoomControls';

interface ImageSnapshot {
  id: number;
  imageData: ImageData;
  brightness: number;
  contrast: number;
  grayscale: boolean;
}

const MAX_IMAGE_HISTORY = 20;

export const ImageEditor: React.FC<EditorProps> = ({
  tab,
  onDirtyChange,
  registerHandle,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pastRef = useRef<ImageSnapshot[]>([]);
  const currentRef = useRef<ImageSnapshot | null>(null);
  const futureRef = useRef<ImageSnapshot[]>([]);
  const nextSnapIdRef = useRef(1);
  const savedSnapIdRef = useRef(1);
  const drawingRef = useRef(false);
  const loadedKeyRef = useRef<string | null>(null);
  const sliderStartRef = useRef<{
    brightness: number;
    contrast: number;
    grayscale: boolean;
  } | null>(null);

  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<'view' | 'draw'>('view');
  const [brushColor, setBrushColor] = useState('#e11d48');
  const [brushSize, setBrushSize] = useState(4);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [grayscale, setGrayscale] = useState(false);
  const [dims, setDims] = useState({ w: 960, h: 600 });
  const [historyFlags, setHistoryFlags] = useState({
    canUndo: false,
    canRedo: false,
  });

  const filtersRef = useRef({ brightness, contrast, grayscale });
  filtersRef.current = { brightness, contrast, grayscale };

  const syncHistoryFlags = useCallback(() => {
    setHistoryFlags({
      canUndo: pastRef.current.length > 0,
      canRedo: futureRef.current.length > 0,
    });
  }, []);

  const applySnapshot = useCallback((snap: ImageSnapshot) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.width = snap.imageData.width;
    canvas.height = snap.imageData.height;
    ctx.putImageData(snap.imageData, 0, 0);
    setDims({ w: snap.imageData.width, h: snap.imageData.height });
    setBrightness(snap.brightness);
    setContrast(snap.contrast);
    setGrayscale(snap.grayscale);
  }, []);

  const pushHistory = useCallback(
    (overrideFilters?: {
      brightness?: number;
      contrast?: number;
      grayscale?: boolean;
    }) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      nextSnapIdRef.current += 1;
      const nextSnap: ImageSnapshot = {
        id: nextSnapIdRef.current,
        imageData: ctx.getImageData(0, 0, canvas.width, canvas.height),
        brightness: overrideFilters?.brightness ?? filtersRef.current.brightness,
        contrast: overrideFilters?.contrast ?? filtersRef.current.contrast,
        grayscale: overrideFilters?.grayscale ?? filtersRef.current.grayscale,
      };
      if (currentRef.current) {
        pastRef.current.push(currentRef.current);
        if (pastRef.current.length > MAX_IMAGE_HISTORY) {
          pastRef.current.shift();
        }
      }
      currentRef.current = nextSnap;
      futureRef.current = [];
      syncHistoryFlags();
    },
    [syncHistoryFlags]
  );

  const undo = useCallback(() => {
    if (pastRef.current.length === 0 || !currentRef.current) return;
    const prev = pastRef.current.pop()!;
    futureRef.current.unshift(currentRef.current);
    if (futureRef.current.length > MAX_IMAGE_HISTORY) {
      futureRef.current.pop();
    }
    currentRef.current = prev;
    applySnapshot(prev);
    syncHistoryFlags();
    onDirtyChange(prev.id !== savedSnapIdRef.current);
  }, [applySnapshot, syncHistoryFlags, onDirtyChange]);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0 || !currentRef.current) return;
    const next = futureRef.current.shift()!;
    pastRef.current.push(currentRef.current);
    if (pastRef.current.length > MAX_IMAGE_HISTORY) {
      pastRef.current.shift();
    }
    currentRef.current = next;
    applySnapshot(next);
    syncHistoryFlags();
    onDirtyChange(next.id !== savedSnapIdRef.current);
  }, [applySnapshot, syncHistoryFlags, onDirtyChange]);

  const markSaved = useCallback(() => {
    if (currentRef.current) {
      savedSnapIdRef.current = currentRef.current.id;
    }
  }, []);

  const zoomIn = useCallback(
    () => setZoom((z) => Math.min(3, +(z + 0.15).toFixed(2))),
    []
  );
  const zoomOut = useCallback(
    () => setZoom((z) => Math.max(0.25, +(z - 0.15).toFixed(2))),
    []
  );
  const resetZoom = useCallback(() => setZoom(1), []);

  // Load initial image or blank canvas
  useEffect(() => {
    const key = `${tab.id}:${tab.version}`;
    if (loadedKeyRef.current === key) return;
    loadedKeyRef.current = key;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const initHistory = () => {
      nextSnapIdRef.current += 1;
      const initId = nextSnapIdRef.current;
      savedSnapIdRef.current = initId;
      pastRef.current = [];
      futureRef.current = [];
      currentRef.current = {
        id: initId,
        imageData: ctx.getImageData(0, 0, canvas.width, canvas.height),
        brightness: 100,
        contrast: 100,
        grayscale: false,
      };
      syncHistoryFlags();
    };

    if (tab.bytes.length === 0) {
      canvas.width = 960;
      canvas.height = 600;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 960, 600);
      ctx.fillStyle = '#a1a1aa';
      ctx.font = '16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('空白画布 · 切换“画笔”工具可直接标注或绘制', 480, 300);
      setDims({ w: 960, h: 600 });
      initHistory();
      return;
    }

    const blob = new Blob([tab.bytes as unknown as BlobPart]);
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      canvas.width = img.naturalWidth || 800;
      canvas.height = img.naturalHeight || 600;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      setDims({ w: canvas.width, h: canvas.height });
      initHistory();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [tab.id, tab.version, tab.bytes, syncHistoryFlags]);

  // Register image exporter (bakes CSS filters onto export canvas) and undo/redo/zoom
  useEffect(() => {
    const ext = tab.title.toLowerCase().endsWith('.jpg') ||
      tab.title.toLowerCase().endsWith('.jpeg')
      ? 'jpg'
      : tab.title.toLowerCase().endsWith('.webp')
        ? 'webp'
        : 'png';

    registerHandle({
      defaultExt: ext,
      exportBytes: async () => {
        const src = canvasRef.current;
        if (!src) return new Uint8Array(0);
        const out = document.createElement('canvas');
        out.width = src.width;
        out.height = src.height;
        const ctx = out.getContext('2d')!;
        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) ${
          grayscale ? 'grayscale(100%)' : ''
        }`;
        ctx.drawImage(src, 0, 0);
        const mime =
          ext === 'jpg'
            ? 'image/jpeg'
            : ext === 'webp'
              ? 'image/webp'
              : 'image/png';
        const blob = await new Promise<Blob | null>((resolve) =>
          out.toBlob(resolve, mime, 0.92)
        );
        if (!blob) return new Uint8Array(0);
        return new Uint8Array(await blob.arrayBuffer());
      },
      undo,
      redo,
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved,
    });
    return () => registerHandle(null);
  }, [registerHandle, tab.title, brightness, contrast, grayscale, undo, redo, zoomIn, zoomOut, resetZoom, markSaved]);

  const beginSliderEdit = () => {
    sliderStartRef.current = { ...filtersRef.current };
  };

  const commitSliderEdit = () => {
    const start = sliderStartRef.current;
    sliderStartRef.current = null;
    if (!start) return;
    const cur = filtersRef.current;
    if (
      start.brightness !== cur.brightness ||
      start.contrast !== cur.contrast ||
      start.grayscale !== cur.grayscale
    ) {
      pushHistory(cur);
    } else if (currentRef.current) {
      onDirtyChange(currentRef.current.id !== savedSnapIdRef.current);
    }
  };

  const rotate = (dir: 1 | -1) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const tmp = document.createElement('canvas');
    tmp.width = canvas.height;
    tmp.height = canvas.width;
    const tctx = tmp.getContext('2d')!;
    tctx.translate(tmp.width / 2, tmp.height / 2);
    tctx.rotate((dir * Math.PI) / 2);
    tctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    canvas.width = tmp.width;
    canvas.height = tmp.height;
    ctx.drawImage(tmp, 0, 0);
    setDims({ w: canvas.width, h: canvas.height });
    pushHistory();
    onDirtyChange(true);
  };

  const flip = (axis: 'h' | 'v') => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const tmp = document.createElement('canvas');
    tmp.width = canvas.width;
    tmp.height = canvas.height;
    const tctx = tmp.getContext('2d')!;
    tctx.translate(axis === 'h' ? tmp.width : 0, axis === 'v' ? tmp.height : 0);
    tctx.scale(axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1);
    tctx.drawImage(canvas, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(tmp, 0, 0);
    pushHistory();
    onDirtyChange(true);
  };

  const getCanvasPoint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onPointerDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool !== 'draw') return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const { x, y } = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const onPointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || tool !== 'draw') return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const onPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    pushHistory();
    onDirtyChange(true);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#f4f4f5]">
      {/* Toolbar */}
      <div className="flex h-10 shrink-0 flex-wrap items-center justify-between border-b border-zinc-200/80 bg-white px-3">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setTool('view')}
            className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs ${
              tool === 'view'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            <span>查看</span>
          </button>
          <button
            onClick={() => setTool('draw')}
            className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs ${
              tool === 'draw'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>画笔标注</span>
          </button>

          {tool === 'draw' && (
            <div className="ml-1 flex items-center gap-1.5">
              <input
                type="color"
                value={brushColor}
                onChange={(e) => setBrushColor(e.target.value)}
                className="h-6 w-6 cursor-pointer rounded border border-zinc-200 bg-transparent"
              />
              <input
                type="range"
                min={1}
                max={24}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-16 accent-zinc-900"
              />
            </div>
          )}

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <button
            onClick={() => rotate(-1)}
            title="向左旋转 90°"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => rotate(1)}
            title="向右旋转 90°"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => flip('h')}
            title="水平翻转"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => flip('v')}
            title="垂直翻转"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
          >
            <FlipVertical2 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <UndoRedoButtons
            canUndo={historyFlags.canUndo}
            canRedo={historyFlags.canRedo}
            onUndo={undo}
            onRedo={redo}
          />
        </div>

        {/* Filters & Zoom */}
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <label className="hidden items-center gap-1 md:flex" title="亮度">
            <Sun className="h-3.5 w-3.5" />
            <input
              type="range"
              min={50}
              max={150}
              value={brightness}
              onPointerDown={beginSliderEdit}
              onPointerUp={commitSliderEdit}
              onChange={(e) => {
                setBrightness(Number(e.target.value));
                onDirtyChange(true);
              }}
              className="w-16 accent-zinc-900"
            />
          </label>
          <label className="hidden items-center gap-1 md:flex" title="对比度">
            <Contrast className="h-3.5 w-3.5" />
            <input
              type="range"
              min={50}
              max={150}
              value={contrast}
              onPointerDown={beginSliderEdit}
              onPointerUp={commitSliderEdit}
              onChange={(e) => {
                setContrast(Number(e.target.value));
                onDirtyChange(true);
              }}
              className="w-16 accent-zinc-900"
            />
          </label>
          <button
            onClick={() => {
              const nextGray = !grayscale;
              setGrayscale(nextGray);
              pushHistory({ grayscale: nextGray });
              onDirtyChange(true);
            }}
            className={`h-6 cursor-pointer rounded px-2 text-xs ${
              grayscale
                ? 'bg-zinc-900 text-white'
                : 'border border-zinc-200 text-zinc-600'
            }`}
          >
            黑白
          </button>

          <div className="mx-1 h-4 w-px bg-zinc-200" />

          <ZoomControls
            zoom={zoom}
            min={0.25}
            max={3}
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onReset={resetZoom}
          />
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-8">
        <div className="rounded-lg border border-zinc-200/80 bg-white p-2 shadow-sm">
          <canvas
            ref={canvasRef}
            onMouseDown={onPointerDown}
            onMouseMove={onPointerMove}
            onMouseUp={onPointerUp}
            onMouseLeave={onPointerUp}
            style={{
              width: Math.round(dims.w * zoom),
              height: Math.round(dims.h * zoom),
              filter: `brightness(${brightness}%) contrast(${contrast}%) ${
                grayscale ? 'grayscale(100%)' : ''
              }`,
            }}
            className={`block rounded ${tool === 'draw' ? 'cursor-crosshair' : 'cursor-default'}`}
          />
        </div>
      </div>

      {/* Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-zinc-200/80 bg-white px-4 text-[11px] text-zinc-400">
        <span>图片编辑器 · 支持标注、旋转翻转、滤镜与导出</span>
        <span>
          {dims.w} × {dims.h} px
        </span>
      </div>
    </div>
  );
};

export default ImageEditor;
