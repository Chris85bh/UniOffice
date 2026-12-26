import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import mammoth from 'mammoth';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table as DocxTable,
  TableRow as DocxTableRow,
  TableCell as DocxTableCell,
  WidthType,
} from 'docx';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Table as TableIcon,
  Undo2,
  Redo2,
  Minus,
} from 'lucide-react';
import { EditorProps } from '../../types/document';
import { ZoomControls } from '../../components/ZoomControls';

const DEFAULT_HTML = `<h1>无标题文档</h1><p>在 UniOffice 中开始撰写你的 Word 文档，支持直接打开和保存为标准 <strong>.docx</strong> 文件。</p><ul><li>支持多级标题、列表、引用、表格与对齐排版</li><li>极简 A4 纸张视图，专注内容创作</li></ul>`;

/** Convert TipTap HTML DOM into docx library blocks for clean .docx export */
function htmlToDocxChildren(html: string): (Paragraph | DocxTable)[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const blocks: (Paragraph | DocxTable)[] = [];

  const extractRuns = (
    node: Node,
    style: { bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean } = {}
  ): TextRun[] => {
    const runs: TextRun[] = [];
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? '';
        if (text) {
          runs.push(
            new TextRun({
              text,
              bold: style.bold,
              italics: style.italics,
              underline: style.underline ? {} : undefined,
              strike: style.strike,
            })
          );
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tag = el.tagName.toLowerCase();
        if (tag === 'br') {
          runs.push(new TextRun({ break: 1 }));
        } else {
          const nextStyle = {
            bold: style.bold || tag === 'strong' || tag === 'b',
            italics: style.italics || tag === 'em' || tag === 'i',
            underline: style.underline || tag === 'u',
            strike: style.strike || tag === 's' || tag === 'del',
          };
          runs.push(...extractRuns(el, nextStyle));
        }
      }
    });
    return runs;
  };

  const getAlignment = (el: HTMLElement) => {
    const align = el.style?.textAlign;
    if (align === 'center') return AlignmentType.CENTER;
    if (align === 'right') return AlignmentType.RIGHT;
    if (align === 'justify') return AlignmentType.JUSTIFIED;
    return AlignmentType.LEFT;
  };

  const processElement = (el: HTMLElement) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const heading =
        tag === 'h1'
          ? HeadingLevel.HEADING_1
          : tag === 'h2'
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
      blocks.push(
        new Paragraph({
          heading,
          alignment: getAlignment(el),
          children: extractRuns(el),
        })
      );
    } else if (tag === 'p' || tag === 'blockquote') {
      blocks.push(
        new Paragraph({
          alignment: getAlignment(el),
          indent: tag === 'blockquote' ? { left: 480 } : undefined,
          children: extractRuns(el),
        })
      );
    } else if (tag === 'ul' || tag === 'ol') {
      el.querySelectorAll(':scope > li').forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
        blocks.push(
          new Paragraph({
            indent: { left: 360 },
            children: [new TextRun({ text: prefix }), ...extractRuns(li)],
          })
        );
      });
    } else if (tag === 'table') {
      const rows: DocxTableRow[] = [];
      el.querySelectorAll('tr').forEach((tr) => {
        const cells: DocxTableCell[] = [];
        tr.querySelectorAll('th, td').forEach((cell) => {
          cells.push(
            new DocxTableCell({
              children: [new Paragraph({ children: extractRuns(cell) })],
            })
          );
        });
        if (cells.length > 0) {
          rows.push(new DocxTableRow({ children: cells }));
        }
      });
      if (rows.length > 0) {
        blocks.push(
          new DocxTable({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          })
        );
      }
    } else if (tag === 'hr') {
      blocks.push(new Paragraph({ children: [new TextRun({ text: '────────────────────' })] }));
    } else if (tag === 'pre') {
      blocks.push(
        new Paragraph({
          children: [new TextRun({ text: el.textContent ?? '', font: 'Consolas' })],
        })
      );
    }
  };

  Array.from(doc.body.children).forEach((child) => {
    processElement(child as HTMLElement);
  });

  if (blocks.length === 0) {
    blocks.push(new Paragraph({ children: [new TextRun('')] }));
  }
  return blocks;
}

export const WordEditor: React.FC<EditorProps> = ({
  tab,
  onDirtyChange,
  registerHandle,
}) => {
  const [loading, setLoading] = useState(tab.bytes.length > 0);
  const [wordCount, setWordCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const dirtyRef = useRef(false);
  const loadedKeyRef = useRef<string | null>(null);
  const savedHtmlRef = useRef<string>('');

  const zoomIn = useCallback(
    () => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2))),
    []
  );
  const zoomOut = useCallback(
    () => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2))),
    []
  );
  const resetZoom = useCallback(() => setZoom(1), []);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Image,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: '开始输入文档内容...' }),
    ],
    content: tab.isNew && tab.bytes.length === 0 ? DEFAULT_HTML : '',
    editorProps: {
      attributes: {
        class: 'uni-prose min-h-[760px] focus:outline-none',
      },
    },
    onUpdate: ({ editor: ed }) => {
      setWordCount(ed.getText().replace(/\s+/g, '').length);
      if (dirtyRef.current) {
        onDirtyChange(ed.getHTML() !== savedHtmlRef.current);
      }
    },
  });

  // Load existing .docx via mammoth
  useEffect(() => {
    if (!editor) return;
    const key = `${tab.id}:${tab.version}`;
    if (loadedKeyRef.current === key) return;

    if (tab.bytes.length === 0) {
      loadedKeyRef.current = key;
      savedHtmlRef.current = editor.getHTML();
      setWordCount(editor.getText().replace(/\s+/g, '').length);
      dirtyRef.current = true;
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const arrayBuffer = tab.bytes.buffer.slice(
      tab.bytes.byteOffset,
      tab.bytes.byteOffset + tab.bytes.byteLength
    );

    mammoth
      .convertToHtml({ arrayBuffer: arrayBuffer as ArrayBuffer })
      .then((res) => {
        if (cancelled) return;
        loadedKeyRef.current = key;
        editor.commands.setContent(res.value || '<p></p>');
        savedHtmlRef.current = editor.getHTML();
        setWordCount(editor.getText().replace(/\s+/g, '').length);
        dirtyRef.current = true;
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        loadedKeyRef.current = key;
        editor.commands.setContent('<p>无法解析该 Word 文档，请检查文件是否损坏。</p>');
        savedHtmlRef.current = editor.getHTML();
        dirtyRef.current = true;
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [editor, tab.id, tab.version, tab.bytes]);

  // Register .docx exporter and undo/redo/zoom actions
  useEffect(() => {
    if (!editor) return;
    registerHandle({
      defaultExt: 'docx',
      exportBytes: async () => {
        const html = editor.getHTML();
        const children = htmlToDocxChildren(html);
        const docxFile = new Document({
          sections: [{ properties: {}, children }],
        });
        const blob = await Packer.toBlob(docxFile);
        const buf = await blob.arrayBuffer();
        return new Uint8Array(buf);
      },
      undo: () => {
        editor.chain().focus().undo().run();
      },
      redo: () => {
        editor.chain().focus().redo().run();
      },
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved: () => {
        savedHtmlRef.current = editor.getHTML();
      },
    });
    return () => registerHandle(null);
  }, [editor, registerHandle, zoomIn, zoomOut, resetZoom]);

  if (!editor) return null;

  return (
    <div className="flex h-full w-full flex-col bg-[#f4f4f5]">
      {/* Minimalist Formatting Toolbar */}
      <div className="flex h-10 shrink-0 flex-wrap items-center justify-between gap-1 border-b border-zinc-200/80 bg-white px-3">
        <div className="flex flex-wrap items-center gap-0.5">
        <Btn
          title="撤销 (Ctrl+Z)"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="重做 (Ctrl+Y / Ctrl+Shift+Z)"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </Btn>
        <Sep />
        <Btn
          title="标题 1"
          active={editor.isActive('heading', { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="标题 2"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="标题 3"
          active={editor.isActive('heading', { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 className="h-3.5 w-3.5" />
        </Btn>
        <Sep />
        <Btn
          title="加粗"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="斜体"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="下划线"
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="删除线"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </Btn>
        <Sep />
        <Btn
          title="左对齐"
          active={editor.isActive({ textAlign: 'left' })}
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="居中"
          active={editor.isActive({ textAlign: 'center' })}
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="右对齐"
          active={editor.isActive({ textAlign: 'right' })}
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
        >
          <AlignRight className="h-3.5 w-3.5" />
        </Btn>
        <Sep />
        <Btn
          title="无序列表"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="有序列表"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="引用"
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="分割线"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
        >
          <Minus className="h-3.5 w-3.5" />
        </Btn>
        <Btn
          title="插入 3×3 表格"
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
        >
          <TableIcon className="h-3.5 w-3.5" />
        </Btn>
        </div>

        <ZoomControls
          zoom={zoom}
          min={0.5}
          max={2}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          onReset={resetZoom}
        />
      </div>

      {/* A4 Page Canvas */}
      <div className="min-h-0 flex-1 overflow-auto px-6 py-8">
        <div
          style={{ zoom }}
          className="mx-auto w-full max-w-[816px] rounded-xl border border-zinc-200/80 bg-white px-14 py-12 shadow-xs"
        >
          {loading ? (
            <div className="py-20 text-center text-sm text-zinc-400">
              正在解析 Word 文档...
            </div>
          ) : (
            <EditorContent editor={editor} />
          )}
        </div>
      </div>

      {/* Status Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-zinc-200/80 bg-white px-4 text-[11px] text-zinc-400">
        <span>Word 文档 (.docx)</span>
        <span>{wordCount} 字</span>
      </div>
    </div>
  );
};

const Btn: React.FC<{
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ title, active, disabled, onClick, children }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition disabled:opacity-35 ${
      active
        ? 'bg-zinc-900 text-white'
        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
    }`}
  >
    {children}
  </button>
);

const Sep = () => <div className="mx-1 h-4 w-px bg-zinc-200" />;

export default WordEditor;
