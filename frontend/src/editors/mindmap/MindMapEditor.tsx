import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Plus,
  CornerDownRight,
  Trash2,
  FileDown,
} from 'lucide-react';
import { EditorProps } from '../../types/document';
import { downloadBlobInBrowser } from '../../bridge/native';
import { useHistory, SetHistoryOptions } from '../../hooks/useHistory';
import { UndoRedoButtons } from '../../components/UndoRedoButtons';
import { ZoomControls } from '../../components/ZoomControls';

interface MindNode {
  id: string;
  text: string;
  color?: string;
  children: MindNode[];
}

interface LayoutNode {
  node: MindNode;
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  parent?: LayoutNode;
}

const COLORS = ['#18181b', '#2563eb', '#059669', '#d97706', '#7c3aed', '#e11d48'];

function uid() {
  return 'n_' + Math.random().toString(36).slice(2, 9);
}

function createDefaultMindMap(): MindNode {
  return {
    id: 'root',
    text: 'UniOffice 架构规划',
    color: '#18181b',
    children: [
      {
        id: uid(),
        text: '桌面宿主层',
        color: '#2563eb',
        children: [
          { id: uid(), text: 'Rust (wry + tao)', children: [] },
          { id: uid(), text: 'Windows 单 EXE', children: [] },
        ],
      },
      {
        id: uid(),
        text: '7 大文档引擎',
        color: '#059669',
        children: [
          { id: uid(), text: 'Word / Excel / PDF', children: [] },
          { id: uid(), text: 'Markdown / PPT / 导图 / 图片', children: [] },
        ],
      },
      {
        id: uid(),
        text: '极简体验',
        color: '#7c3aed',
        children: [{ id: uid(), text: '浅色主题 · 多标签 · 快捷键', children: [] }],
      },
    ],
  };
}

/** Convert XMind content.json topic tree into MindNode */
function convertXmindTopic(topic: Record<string, unknown>): MindNode {
  const attached =
    (topic.children as { attached?: Record<string, unknown>[] } | undefined)
      ?.attached ?? [];
  return {
    id: String(topic.id ?? uid()),
    text: String(topic.title ?? '节点'),
    children: attached.map(convertXmindTopic),
  };
}

function measureWidth(text: string, depth: number): number {
  const base = depth === 0 ? 150 : 112;
  return Math.min(260, Math.max(base, text.length * 11 + 36));
}

function computeTreeLayout(root: MindNode): {
  nodes: LayoutNode[];
  width: number;
  height: number;
} {
  const H_GAP = 54;
  const V_GAP = 16;
  const NODE_H = 38;
  const nodes: LayoutNode[] = [];

  const getSubtreeHeight = (n: MindNode): number => {
    if (n.children.length === 0) return NODE_H;
    const sum = n.children.reduce((acc, c) => acc + getSubtreeHeight(c), 0);
    return Math.max(NODE_H, sum + (n.children.length - 1) * V_GAP);
  };

  const place = (
    node: MindNode,
    depth: number,
    x: number,
    yTop: number,
    parent?: LayoutNode
  ): LayoutNode => {
    const subH = getSubtreeHeight(node);
    const w = measureWidth(node.text, depth);
    const y = yTop + subH / 2 - NODE_H / 2;
    const ln: LayoutNode = { node, x, y, w, h: NODE_H, depth, parent };
    nodes.push(ln);

    let cursorY = yTop;
    for (const child of node.children) {
      const ch = getSubtreeHeight(child);
      place(child, depth + 1, x + w + H_GAP, cursorY, ln);
      cursorY += ch + V_GAP;
    }
    return ln;
  };

  place(root, 0, 60, 60);
  const maxX = Math.max(...nodes.map((n) => n.x + n.w)) + 120;
  const maxY = Math.max(...nodes.map((n) => n.y + n.h)) + 120;
  return { nodes, width: maxX, height: maxY };
}

function toMarkdown(node: MindNode, depth = 0): string {
  const prefix = depth === 0 ? '# ' : `${'  '.repeat(depth - 1)}- `;
  return [
    `${prefix}${node.text}`,
    ...node.children.map((c) => toMarkdown(c, depth + 1)),
  ].join('\n');
}

export const MindMapEditor: React.FC<EditorProps> = ({
  tab,
  isActive,
  onDirtyChange,
  registerHandle,
}) => {
  const {
    state: root,
    stateRef: rootRef,
    canUndo,
    canRedo,
    set: setRoot,
    undo: undoHistory,
    redo: redoHistory,
    markSaved,
    reset: resetHistory,
  } = useHistory<MindNode>(createDefaultMindMap, { maxHistory: 50 });

  const [selectedId, setSelectedId] = useState<string>('root');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const loadedKeyRef = useRef<string | null>(null);

  const handleUndo = useCallback(() => {
    const res = undoHistory();
    if (res) {
      setEditingId(null);
      onDirtyChange(res.isDirty);
    }
  }, [undoHistory, onDirtyChange]);

  const handleRedo = useCallback(() => {
    const res = redoHistory();
    if (res) {
      setEditingId(null);
      onDirtyChange(res.isDirty);
    }
  }, [redoHistory, onDirtyChange]);

  const zoomIn = useCallback(
    () => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2))),
    []
  );
  const zoomOut = useCallback(
    () => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2))),
    []
  );
  const resetZoom = useCallback(() => setZoom(1), []);

  // Load .unimind / .json / .xmind
  useEffect(() => {
    const key = `${tab.id}:${tab.version}`;
    if (loadedKeyRef.current === key) return;
    loadedKeyRef.current = key;

    if (tab.bytes.length === 0) return;
    let cancelled = false;
    const load = async () => {
      try {
        if (tab.title.toLowerCase().endsWith('.xmind')) {
          const zip = await JSZip.loadAsync(tab.bytes);
          const contentFile = zip.file('content.json');
          if (contentFile) {
            const json = JSON.parse(await contentFile.async('string'));
            const sheet = Array.isArray(json) ? json[0] : json;
            if (sheet?.rootTopic && !cancelled) {
              resetHistory(convertXmindTopic(sheet.rootTopic));
              setSelectedId('root');
            }
          }
        } else {
          const text = new TextDecoder('utf-8').decode(tab.bytes);
          const parsed = JSON.parse(text);
          if (parsed?.id && parsed?.text && !cancelled) {
            resetHistory(parsed);
            setSelectedId(parsed.id);
          }
        }
      } catch {
        // keep default mind map on invalid input
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.version, tab.bytes, tab.title, resetHistory]);

  useEffect(() => {
    registerHandle({
      defaultExt: 'unimind',
      exportBytes: async () =>
        new TextEncoder().encode(JSON.stringify(rootRef.current, null, 2)),
      undo: handleUndo,
      redo: handleRedo,
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved,
    });
    return () => registerHandle(null);
  }, [registerHandle, rootRef, handleUndo, handleRedo, zoomIn, zoomOut, resetZoom, markSaved]);

  const mutateTree = (
    fn: (node: MindNode) => MindNode,
    historyOpts?: SetHistoryOptions
  ) => {
    setRoot((prev) => fn(structuredClone(prev)), historyOpts);
    onDirtyChange(true);
  };

  const updateText = (id: string, text: string) => {
    mutateTree(
      (tree) => {
        const walk = (n: MindNode) => {
          if (n.id === id) n.text = text;
          n.children.forEach(walk);
        };
        walk(tree);
        return tree;
      },
      { coalesceMs: 400, coalesceKey: `node:${id}` }
    );
  };

  const updateColor = (id: string, color: string) => {
    mutateTree((tree) => {
      const walk = (n: MindNode) => {
        if (n.id === id) n.color = color;
        n.children.forEach(walk);
      };
      walk(tree);
      return tree;
    });
  };

  const addChild = (parentId: string) => {
    const newId = uid();
    mutateTree((tree) => {
      const walk = (n: MindNode) => {
        if (n.id === parentId) {
          n.children.push({ id: newId, text: '新主题', children: [] });
          return;
        }
        n.children.forEach(walk);
      };
      walk(tree);
      return tree;
    });
    setSelectedId(newId);
    setEditingId(newId);
  };

  const addSibling = (targetId: string) => {
    if (targetId === root.id) {
      addChild(root.id);
      return;
    }
    const newId = uid();
    mutateTree((tree) => {
      const walk = (n: MindNode) => {
        const idx = n.children.findIndex((c) => c.id === targetId);
        if (idx !== -1) {
          n.children.splice(idx + 1, 0, {
            id: newId,
            text: '同级主题',
            children: [],
          });
          return;
        }
        n.children.forEach(walk);
      };
      walk(tree);
      return tree;
    });
    setSelectedId(newId);
    setEditingId(newId);
  };

  const deleteNode = (targetId: string) => {
    if (targetId === root.id) return;
    mutateTree((tree) => {
      const walk = (n: MindNode) => {
        n.children = n.children.filter((c) => c.id !== targetId);
        n.children.forEach(walk);
      };
      walk(tree);
      return tree;
    });
    setSelectedId(root.id);
  };

  // Keyboard shortcuts: Tab = child, Enter = sibling, Delete = remove
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingId) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        addChild(selectedId);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        addSibling(selectedId);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId !== root.id) {
          e.preventDefault();
          deleteNode(selectedId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const layout = useMemo(() => computeTreeLayout(root), [root]);

  const exportMarkdown = () => {
    const md = toMarkdown(root);
    const name = tab.title.replace(/\.[^.]+$/, '') + '.md';
    downloadBlobInBrowser(new TextEncoder().encode(md), name);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#fafafa]">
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
            onClick={() => addChild(selectedId)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-700 hover:bg-zinc-100"
            title="添加子节点 (Tab)"
          >
            <CornerDownRight className="h-3.5 w-3.5" />
            <span>子节点</span>
          </button>
          <button
            onClick={() => addSibling(selectedId)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-700 hover:bg-zinc-100"
            title="添加同级节点 (Enter)"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>同级节点</span>
          </button>
          <button
            onClick={() => deleteNode(selectedId)}
            disabled={selectedId === root.id}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-600 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35"
            title="删除节点 (Delete)"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <div className="flex items-center gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => updateColor(selectedId, c)}
                style={{ backgroundColor: c }}
                className="h-4 w-4 cursor-pointer rounded-full border border-white shadow-xs transition hover:scale-110"
                title="设置节点强调色"
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <ZoomControls
            zoom={zoom}
            min={0.4}
            max={2}
            onZoomIn={zoomIn}
            onZoomOut={zoomOut}
            onReset={resetZoom}
          />

          <button
            onClick={exportMarkdown}
            className="ml-1 inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-600 hover:bg-zinc-50"
            title="导出为 Markdown 大纲"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>导出大纲</span>
          </button>
        </div>
      </div>

      {/* Mind Map Canvas */}
      <div className="min-h-0 flex-1 overflow-auto bg-[#fafafa]">
        <div
          className="relative origin-top-left"
          style={{
            width: layout.width * zoom,
            height: layout.height * zoom,
          }}
        >
          <div
            style={{
              width: layout.width,
              height: layout.height,
              transform: `scale(${zoom})`,
              transformOrigin: '0 0',
            }}
            className="relative"
          >
            {/* Bezier Connectors */}
            <svg
              width={layout.width}
              height={layout.height}
              className="pointer-events-none absolute inset-0"
            >
              {layout.nodes
                .filter((n) => n.parent)
                .map((n) => {
                  const p = n.parent!;
                  const x1 = p.x + p.w;
                  const y1 = p.y + p.h / 2;
                  const x2 = n.x;
                  const y2 = n.y + n.h / 2;
                  const cx = (x1 + x2) / 2;
                  return (
                    <path
                      key={`${p.node.id}-${n.node.id}`}
                      d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={n.node.color || '#d4d4d8'}
                      strokeWidth={1.75}
                    />
                  );
                })}
            </svg>

            {/* Interactive Nodes */}
            {layout.nodes.map((ln) => {
              const isSel = ln.node.id === selectedId;
              const isEditing = ln.node.id === editingId;
              const isRoot = ln.depth === 0;
              return (
                <div
                  key={ln.node.id}
                  onClick={() => setSelectedId(ln.node.id)}
                  onDoubleClick={() => setEditingId(ln.node.id)}
                  style={{
                    left: ln.x,
                    top: ln.y,
                    width: ln.w,
                    height: ln.h,
                    borderColor: isSel
                      ? '#4f46e5'
                      : ln.node.color || '#e4e4e7',
                    backgroundColor: isRoot ? '#18181b' : '#ffffff',
                    color: isRoot ? '#ffffff' : '#18181b',
                  }}
                  className={`absolute flex cursor-pointer items-center justify-center rounded-lg border px-3 text-xs font-medium shadow-2xs transition ${
                    isSel ? 'ring-2 ring-indigo-500/30' : ''
                  }`}
                >
                  {isEditing ? (
                    <input
                      autoFocus
                      value={ln.node.text}
                      onChange={(e) => updateText(ln.node.id, e.target.value)}
                      onBlur={() => setEditingId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      className={`w-full bg-transparent text-center text-xs focus:outline-none ${
                        isRoot ? 'text-white' : 'text-zinc-900'
                      }`}
                    />
                  ) : (
                    <span className="truncate">{ln.node.text}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-zinc-200/80 bg-white px-4 text-[11px] text-zinc-400">
        <span>快捷键：Tab 添加子节点 · Enter 添加同级 · 双击编辑文字</span>
        <span>共 {layout.nodes.length} 个节点</span>
      </div>
    </div>
  );
};

export default MindMapEditor;
