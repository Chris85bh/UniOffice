import React from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';

interface ZoomControlsProps {
  zoom: number;
  min?: number;
  max?: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}

export const ZoomControls: React.FC<ZoomControlsProps> = ({
  zoom,
  min = 0.25,
  max = 3,
  onZoomIn,
  onZoomOut,
  onReset,
}) => (
  <div className="flex items-center gap-0.5">
    <button
      onClick={onZoomOut}
      disabled={zoom <= min + 0.001}
      title="缩小 (Ctrl+-)"
      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <ZoomOut className="h-3.5 w-3.5" />
    </button>
    <button
      onClick={onReset}
      title="重置缩放至 100% (Ctrl+0)"
      className="h-7 min-w-[44px] cursor-pointer rounded-md px-1 text-center text-xs text-zinc-600 tabular-nums transition hover:bg-zinc-100 hover:text-zinc-900"
    >
      {Math.round(zoom * 100)}%
    </button>
    <button
      onClick={onZoomIn}
      disabled={zoom >= max - 0.001}
      title="放大 (Ctrl++)"
      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <ZoomIn className="h-3.5 w-3.5" />
    </button>
  </div>
);
