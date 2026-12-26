import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Plus,
  CornerDownRight,
  Trash2,
  FileDown,
  Loader2,
  AlertCircle,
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
  width?: number;
  height?: number;
  children: MindNode[];
}

interface LayoutNode {
  node: MindNode;
  x: number;
  y: number;
  w: number;
  h: number;
  lines: number;
  depth: number;
  parent?: LayoutNode;
}

const COLORS = ['#18181b', '#2563eb', '#059669', '#d97706', '#7c3aed', '#e11d48'];

const NODE_FONT_SIZE = 12;
const NODE_LINE_HEIGHT = 18;
const NODE_H_PADDING = 28; // px-3 (24) + border (2) + safety (2)
const NODE_V_PADDING = 18; // py-2 (16) + border (2)
const MIN_NODE_H = 38;
const MIN_NODE_W = 80;
const MAX_NODE_W = 800;
const MAX_NODE_H = 600;
const DEFAULT_MAX_W = 360;

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCtx) {
    const canvas = document.createElement('canvas');
    measureCtx = canvas.getContext('2d');
  }
  if (measureCtx) {
    const bodyFont =
      typeof window !== 'undefined'
        ? window.getComputedStyle(document.body).fontFamily
        : '';
    const family =
      bodyFont ||
      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif';
    measureCtx.font = `500 ${NODE_FONT_SIZE}px ${family}`;
  }
  return measureCtx;
}

function measureTextPx(str: string): number {
  if (!str) return 0;
  const ctx = getMeasureContext();
  if (ctx) {
    return ctx.measureText(str).width;
  }
  // Fallback when canvas is unavailable
  let total = 0;
  for (const ch of str) {
    total += ch.charCodeAt(0) > 255 ? 12.5 : 7;
  }
  return total;
}

function wrapParagraphLines(paragraph: string, maxContentWidth: number): number {
  if (!paragraph) return 1;
  if (measureTextPx(paragraph) <= maxContentWidth) return 1;

  // Tokenize into words/spaces/CJK chars to closely match CSS break-words behavior
  const tokens = paragraph.match(/(\s+|[^\s\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+|.)/g) ?? [
    paragraph,
  ];

  let lines = 1;
  let currentLine = '';

  const pushCharByChar = (word: string) => {
    for (const ch of word) {
      const next = currentLine + ch;
      if (currentLine && measureTextPx(next) > maxContentWidth) {
        lines += 1;
        currentLine = ch;
      } else {
        currentLine = next;
      }
    }
  };

  for (const token of tokens) {
    const candidate = currentLine + token;
    if (measureTextPx(candidate) <= maxContentWidth) {
      currentLine = candidate;
    } else if (!currentLine) {
      pushCharByChar(token);
    } else if (/^\s+$/.test(token)) {
      // Trailing whitespace wraps cleanly onto next line
      lines += 1;
      currentLine = '';
    } else if (measureTextPx(token) <= maxContentWidth) {
      lines += 1;
      currentLine = token;
    } else {
      lines += 1;
      currentLine = '';
      pushCharByChar(token);
    }
  }

  return lines;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function measureNodeSize(
  node: MindNode,
  depth: number
): { w: number; h: number; lines: number } {
  const minAutoW = depth === 0 ? 150 : 112;
  const paragraphs = (node.text ?? '').split('\n');

  let w: number;
  if (typeof node.width === 'number' && Number.isFinite(node.width)) {
    w = Math.round(clamp(node.width, MIN_NODE_W, MAX_NODE_W));
  } else {
    let maxParaW = 0;
    for (const p of paragraphs) {
      const pw = measureTextPx(p);
      if (pw > maxParaW) maxParaW = pw;
    }
    w = Math.round(
      clamp(Math.ceil(maxParaW) + NODE_H_PADDING, minAutoW, DEFAULT_MAX_W)
    );
  }

  const maxContentWidth = Math.max(24, w - NODE_H_PADDING);
  let totalLines = 0;
  for (const p of paragraphs) {
    totalLines += wrapParagraphLines(p, maxContentWidth);
  }
  totalLines = Math.max(1, totalLines);

  const naturalH = Math.max(
    MIN_NODE_H,
    totalLines * NODE_LINE_HEIGHT + NODE_V_PADDING
  );
  const customH =
    typeof node.height === 'number' && Number.isFinite(node.height)
      ? Math.round(clamp(node.height, MIN_NODE_H, MAX_NODE_H))
      : 0;
  const h = Math.max(naturalH, customH);

  return { w, h, lines: totalLines };
}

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

function isValidMindNode(v: unknown): v is MindNode {
  if (!v || typeof v !== 'object') return false;
  const obj = v as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.text === 'string' &&
    Array.isArray(obj.children)
  );
}

/** Convert XMind content.json topic tree into MindNode */
function convertXmindTopic(topic: Record<string, unknown>): MindNode {
  const attached =
    (topic.children as { attached?: Record<string, unknown>[] } | undefined)
      ?.attached ?? [];
  const customWidth =
    typeof topic.customWidth === 'number' && Number.isFinite(topic.customWidth)
      ? clamp(topic.customWidth, MIN_NODE_W, MAX_NODE_W)
      : undefined;
  const customHeight =
    typeof topic.uniofficeHeight === 'number' &&
    Number.isFinite(topic.uniofficeHeight)
      ? clamp(topic.uniofficeHeight, MIN_NODE_H, MAX_NODE_H)
      : undefined;
  const color =
    typeof topic.uniofficeColor === 'string' ? topic.uniofficeColor : undefined;
  return {
    id: String(topic.id ?? uid()),
    text: String(topic.title ?? '节点'),
    ...(color ? { color } : {}),
    ...(customWidth !== undefined ? { width: customWidth } : {}),
    ...(customHeight !== undefined ? { height: customHeight } : {}),
    children: attached.map(convertXmindTopic),
  };
}

/** Convert MindNode tree into XMind content.json topic format */
function convertMindNodeToXmindTopic(node: MindNode): Record<string, unknown> {
  const topic: Record<string, unknown> = {
    id: node.id,
    title: node.text,
  };
  if (typeof node.width === 'number' && Number.isFinite(node.width)) {
    topic.customWidth = Math.round(clamp(node.width, MIN_NODE_W, MAX_NODE_W));
  }
  if (typeof node.height === 'number' && Number.isFinite(node.height)) {
    topic.uniofficeHeight = Math.round(
      clamp(node.height, MIN_NODE_H, MAX_NODE_H)
    );
  }
  if (node.color) {
    topic.uniofficeColor = node.color;
  }
  if (node.children.length > 0) {
    topic.children = {
      attached: node.children.map(convertMindNodeToXmindTopic),
    };
  }
  return topic;
}

/** Convert legacy XMind 8 content.xml <topic> element into MindNode */
function convertXmindXmlTopic(el: Element): MindNode {
  const id = el.getAttribute('id') || uid();
  let title = '节点';
  const children: MindNode[] = [];

  for (const child of Array.from(el.children)) {
    const tag = child.localName;
    if (tag === 'title') {
      title = child.textContent ?? '节点';
    } else if (tag === 'children') {
      for (const topicsEl of Array.from(child.children)) {
        if (topicsEl.localName === 'topics') {
          const type = topicsEl.getAttribute('type');
          if (!type || type === 'attached') {
            for (const subTopic of Array.from(topicsEl.children)) {
              if (subTopic.localName === 'topic') {
                children.push(convertXmindXmlTopic(subTopic));
              }
            }
          }
        }
      }
    }
  }
  return { id, text: title, children };
}

/** Convert FreeMind (.mm) <node> element into MindNode */
function convertFreeMindNode(el: Element): MindNode {
  const id = el.getAttribute('ID') || el.getAttribute('id') || uid();
  const text = el.getAttribute('TEXT') ?? '节点';
  const color = el.getAttribute('COLOR') || undefined;
  const children: MindNode[] = [];
  for (const child of Array.from(el.children)) {
    if (child.localName === 'node') {
      children.push(convertFreeMindNode(child));
    }
  }
  return {
    id,
    text,
    ...(color ? { color } : {}),
    children,
  };
}

/** Build a valid .xmind ZIP archive (preserving existing zip entries/sheets when available) */
async function buildXmindBytes(
  root: MindNode,
  existingZipBytes: Uint8Array | null
): Promise<Uint8Array> {
  let zip: JSZip;
  let sheets: Record<string, unknown>[] = [];

  if (existingZipBytes) {
    try {
      zip = await JSZip.loadAsync(existingZipBytes);
      const existingContent = zip.file('content.json');
      if (existingContent) {
        const parsed = JSON.parse(await existingContent.async('string'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          sheets = parsed as Record<string, unknown>[];
        } else if (parsed && typeof parsed === 'object') {
          sheets = [parsed as Record<string, unknown>];
        }
      }
    } catch {
      zip = new JSZip();
    }
  } else {
    zip = new JSZip();
  }

  const rootTopic = convertMindNodeToXmindTopic(root);
  if (sheets.length > 0) {
    sheets[0] = {
      ...sheets[0],
      rootTopic,
    };
  } else {
    sheets = [
      {
        id: 'sheet_' + uid(),
        class: 'sheet',
        title: root.text || '画布 1',
        rootTopic,
      },
    ];
  }

  zip.file('content.json', JSON.stringify(sheets, null, 2));
  if (!zip.file('metadata.json')) {
    zip.file(
      'metadata.json',
      JSON.stringify(
        { creator: { name: 'UniOffice', version: '1.0.0' } },
        null,
        2
      )
    );
  }
  if (!zip.file('manifest.json')) {
    zip.file(
      'manifest.json',
      JSON.stringify(
        {
          'file-entries': {
            'content.json': {},
            'metadata.json': {},
          },
        },
        null,
        2
      )
    );
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

function computeTreeLayout(root: MindNode): {
  nodes: LayoutNode[];
  width: number;
  height: number;
} {
  const H_GAP = 54;
  const V_GAP = 16;
  const nodes: LayoutNode[] = [];
  const sizeMap = new Map<string, { w: number; h: number; lines: number }>();
  const subtreeHMap = new Map<string, number>();

  const measureAll = (n: MindNode, depth: number): number => {
    const sz = measureNodeSize(n, depth);
    sizeMap.set(n.id, sz);
    if (n.children.length === 0) {
      subtreeHMap.set(n.id, sz.h);
      return sz.h;
    }
    const childrenSum = n.children.reduce(
      (acc, c) => acc + measureAll(c, depth + 1),
      0
    );
    const total = Math.max(
      sz.h,
      childrenSum + (n.children.length - 1) * V_GAP
    );
    subtreeHMap.set(n.id, total);
    return total;
  };

  measureAll(root, 0);

  const place = (
    node: MindNode,
    depth: number,
    x: number,
    yTop: number,
    parent?: LayoutNode
  ): LayoutNode => {
    const subH = subtreeHMap.get(node.id) ?? MIN_NODE_H;
    const { w, h, lines } = sizeMap.get(node.id) ?? {
      w: 140,
      h: MIN_NODE_H,
      lines: 1,
    };
    const y = yTop + subH / 2 - h / 2;
    const ln: LayoutNode = { node, x, y, w, h, lines, depth, parent };
    nodes.push(ln);

    if (node.children.length > 0) {
      const childrenTotal =
        node.children.reduce(
          (acc, c) => acc + (subtreeHMap.get(c.id) ?? MIN_NODE_H),
          0
        ) +
        (node.children.length - 1) * V_GAP;
      let cursorY = yTop + (subH - childrenTotal) / 2;
      for (const child of node.children) {
        const ch = subtreeHMap.get(child.id) ?? MIN_NODE_H;
        place(child, depth + 1, x + w + H_GAP, cursorY, ln);
        cursorY += ch + V_GAP;
      }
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
  const indent = depth === 0 ? '' : '  '.repeat(depth);
  const formattedText = node.text
    .split('\n')
    .map((line, i) => (i === 0 ? line : `${indent}${line}`))
    .join('\n');
  return [
    `${prefix}${formattedText}`,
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
    captureEntry,
    pushPastEntry,
    undo: undoHistory,
    redo: redoHistory,
    markSaved,
    reset: resetHistory,
  } = useHistory<MindNode>(createDefaultMindMap, { maxHistory: 50 });

  const needsInitialLoad = !tab.isNew && tab.bytes.length > 0;
  const [selectedId, setSelectedId] = useState<string>('root');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resizingId, setResizingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [loadState, setLoadState] = useState<'ready' | 'loading' | 'error'>(
    needsInitialLoad ? 'loading' : 'ready'
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadedKeyRef = useRef<string | null>(null);
  const xmindZipBytesRef = useRef<Uint8Array | null>(null);
  const loadStateRef = useRef(loadState);
  loadStateRef.current = loadState;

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

  // Load .unimind / .json / .xmind / .mm
  useEffect(() => {
    const key = `${tab.id}:${tab.version}`;
    if (loadedKeyRef.current === key) return;

    if (tab.isNew || tab.bytes.length === 0) {
      loadedKeyRef.current = key;
      xmindZipBytesRef.current = null;
      setLoadState('ready');
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoadState('loading');
    setLoadError(null);

    const load = async () => {
      try {
        const lowerTitle = tab.title.toLowerCase();
        let tree: MindNode | null = null;
        let validXmindZip: Uint8Array | null = null;

        if (lowerTitle.endsWith('.xmind')) {
          try {
            const zip = await JSZip.loadAsync(tab.bytes);
            validXmindZip = tab.bytes;
            const contentFile = zip.file('content.json');
            if (contentFile) {
              const json = JSON.parse(await contentFile.async('string'));
              const sheet = Array.isArray(json) ? json[0] : json;
              if (sheet?.rootTopic) {
                tree = convertXmindTopic(sheet.rootTopic);
              }
            } else {
              const xmlFile = zip.file('content.xml');
              if (xmlFile) {
                const xmlStr = await xmlFile.async('string');
                const doc = new DOMParser().parseFromString(
                  xmlStr,
                  'application/xml'
                );
                const rootTopicEl = doc.querySelector('sheet > topic, topic');
                if (rootTopicEl) {
                  tree = convertXmindXmlTopic(rootTopicEl);
                }
              }
            }
          } catch {
            // Compatibility recovery: if a .xmind file was previously saved as
            // plain UniOffice JSON, try parsing it as MindNode JSON so user data is recovered.
            validXmindZip = null;
            const text = new TextDecoder('utf-8').decode(tab.bytes);
            const parsed = JSON.parse(text);
            if (isValidMindNode(parsed)) {
              tree = parsed;
            }
          }
        } else if (lowerTitle.endsWith('.mm')) {
          const xmlStr = new TextDecoder('utf-8').decode(tab.bytes);
          const doc = new DOMParser().parseFromString(
            xmlStr,
            'application/xml'
          );
          const rootNodeEl = doc.querySelector('map > node, node');
          if (rootNodeEl) {
            tree = convertFreeMindNode(rootNodeEl);
          }
        } else {
          const text = new TextDecoder('utf-8').decode(tab.bytes);
          const parsed = JSON.parse(text);
          if (isValidMindNode(parsed)) {
            tree = parsed;
          }
        }

        if (!cancelled) {
          loadedKeyRef.current = key;
          if (tree) {
            xmindZipBytesRef.current = validXmindZip;
            resetHistory(tree);
            setSelectedId(tree.id);
            setLoadState('ready');
          } else {
            setLoadError('无法识别该思维导图文件的内部结构');
            setLoadState('error');
          }
        }
      } catch (err) {
        if (!cancelled) {
          loadedKeyRef.current = key;
          setLoadError(
            err instanceof Error ? err.message : '解析思维导图文件失败'
          );
          setLoadState('error');
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.version, tab.bytes, tab.title, tab.isNew, resetHistory]);

  const isXmindTab = tab.title.toLowerCase().endsWith('.xmind');

  useEffect(() => {
    registerHandle({
      defaultExt: isXmindTab ? 'xmind' : 'unimind',
      exportBytes: async () => {
        if (loadStateRef.current !== 'ready') {
          throw new Error('思维导图尚未加载完成，无法保存');
        }
        if (isXmindTab) {
          const bytes = await buildXmindBytes(
            rootRef.current,
            xmindZipBytesRef.current
          );
          xmindZipBytesRef.current = bytes;
          return bytes;
        }
        return new TextEncoder().encode(
          JSON.stringify(rootRef.current, null, 2)
        );
      },
      undo: handleUndo,
      redo: handleRedo,
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved,
    });
    return () => registerHandle(null);
  }, [
    registerHandle,
    rootRef,
    isXmindTab,
    handleUndo,
    handleRedo,
    zoomIn,
    zoomOut,
    resetZoom,
    markSaved,
  ]);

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

  const resetNodeSize = (id: string) => {
    mutateTree((tree) => {
      const walk = (n: MindNode) => {
        if (n.id === id) {
          delete n.width;
          delete n.height;
        }
        n.children.forEach(walk);
      };
      walk(tree);
      return tree;
    });
  };

  const startResize = (
    e: React.PointerEvent,
    ln: LayoutNode,
    mode: 'e' | 's' | 'se'
  ) => {
    e.stopPropagation();
    e.preventDefault();

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = ln.w;
    const startH = ln.h;
    const targetId = ln.node.id;
    const beforeEntry = captureEntry();
    const beforeTree = beforeEntry.value;
    const currentZoom = zoom;
    let moved = false;

    setSelectedId(targetId);
    setResizingId(targetId);

    const applySize = (nextW?: number, nextH?: number) => {
      const nextTree = structuredClone(beforeTree);
      const walk = (n: MindNode) => {
        if (n.id === targetId) {
          if (nextW !== undefined) n.width = nextW;
          if (nextH !== undefined) n.height = nextH;
        }
        n.children.forEach(walk);
      };
      walk(nextTree);
      return nextTree;
    };

    const onPointerMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / currentZoom;
      const dy = (ev.clientY - startY) / currentZoom;
      if (!moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      moved = true;

      const nextW =
        mode === 'e' || mode === 'se'
          ? Math.round(clamp(startW + dx, MIN_NODE_W, MAX_NODE_W))
          : undefined;
      const nextH =
        mode === 's' || mode === 'se'
          ? Math.round(clamp(startH + dy, MIN_NODE_H, MAX_NODE_H))
          : undefined;

      setRoot(applySize(nextW, nextH), { record: false });
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      setResizingId(null);

      if (moved) {
        // Push the original pre-drag HistoryEntry (preserving its revision id) onto past
        pushPastEntry(beforeEntry);
        onDirtyChange(true);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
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
    if (!isActive || loadState !== 'ready') return;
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
      {loadState === 'loading' ? (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-[#fafafa] text-sm text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          正在加载思维导图...
        </div>
      ) : loadState === 'error' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-[#fafafa] px-6 text-center">
          <AlertCircle className="h-8 w-8 text-rose-500" />
          <div className="text-sm font-medium text-zinc-800">
            无法打开思维导图文件
          </div>
          <div className="max-w-md text-xs text-zinc-500">
            {loadError || '文件格式不受支持或已损坏'}
          </div>
        </div>
      ) : (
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
              const isMultiline = ln.lines > 1 || ln.node.text.includes('\n');
              const alignClass =
                isRoot || !isMultiline ? 'text-center' : 'text-left';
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
                  className={`absolute flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium shadow-2xs ${
                    resizingId ? '' : 'transition'
                  } ${isSel ? 'ring-2 ring-indigo-500/30' : ''}`}
                >
                  {isEditing ? (
                    <textarea
                      autoFocus
                      value={ln.node.text}
                      onFocus={(e) => {
                        const el = e.currentTarget;
                        el.setSelectionRange(el.value.length, el.value.length);
                      }}
                      onChange={(e) => updateText(ln.node.id, e.target.value)}
                      onBlur={() => setEditingId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingId(null);
                        } else if (
                          e.key === 'Enter' &&
                          !e.shiftKey &&
                          !e.altKey &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          setEditingId(null);
                        }
                      }}
                      className={`h-full w-full resize-none overflow-hidden bg-transparent text-xs font-medium leading-[18px] focus:outline-none ${alignClass} ${
                        isRoot ? 'text-white' : 'text-zinc-900'
                      }`}
                    />
                  ) : (
                    <div
                      className={`w-full whitespace-pre-wrap break-words leading-[18px] ${alignClass}`}
                    >
                      {ln.node.text || '\u00A0'}
                    </div>
                  )}

                  {/* Resize handles for selected node */}
                  {isSel && !isEditing && (
                    <>
                      {/* Right edge: resize width */}
                      <div
                        onPointerDown={(e) => startResize(e, ln, 'e')}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          resetNodeSize(ln.node.id);
                        }}
                        title="拖拽调整宽度（双击恢复自动尺寸）"
                        className="absolute -right-1 top-1.5 bottom-1.5 w-2 cursor-ew-resize rounded-full hover:bg-indigo-500/30"
                      />
                      {/* Bottom edge: resize height */}
                      <div
                        onPointerDown={(e) => startResize(e, ln, 's')}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          resetNodeSize(ln.node.id);
                        }}
                        title="拖拽调整高度（双击恢复自动尺寸）"
                        className="absolute right-1.5 -bottom-1 left-1.5 h-2 cursor-ns-resize rounded-full hover:bg-indigo-500/30"
                      />
                      {/* Bottom-right corner: resize width & height */}
                      <div
                        onPointerDown={(e) => startResize(e, ln, 'se')}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          resetNodeSize(ln.node.id);
                        }}
                        title="拖拽调整宽高（双击恢复自动尺寸）"
                        className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-full border border-white bg-indigo-500 shadow-xs"
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      )}

      {/* Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-zinc-200/80 bg-white px-4 text-[11px] text-zinc-400">
        <span>
          快捷键：Tab 添加子节点 · Enter 添加同级 · 双击编辑（Shift+Enter
          换行）· 拖拽边缘调整宽高（双击重置）
        </span>
        <span>共 {layout.nodes.length} 个节点</span>
      </div>
    </div>
  );
};

export default MindMapEditor;
