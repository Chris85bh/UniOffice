import React from 'react';
import { Undo2, Redo2 } from 'lucide-react';

interface UndoRedoButtonsProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export const UndoRedoButtons: React.FC<UndoRedoButtonsProps> = ({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => (
  <div className="flex items-center gap-0.5">
    <button
      onClick={onUndo}
      disabled={!canUndo}
      title="撤销 (Ctrl+Z)"
      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <Undo2 className="h-3.5 w-3.5" />
    </button>
    <button
      onClick={onRedo}
      disabled={!canRedo}
      title="重做 (Ctrl+Y / Ctrl+Shift+Z)"
      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <Redo2 className="h-3.5 w-3.5" />
    </button>
  </div>
);
