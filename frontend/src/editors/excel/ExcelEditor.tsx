import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  Trash2,
  Rows3,
  Columns3,
  FileDown,
  Bold,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlertCircle,
} from 'lucide-react';
import { EditorProps } from '../../types/document';
import { downloadBlobInBrowser } from '../../bridge/native';
import { useHistory } from '../../hooks/useHistory';
import { UndoRedoButtons } from '../../components/UndoRedoButtons';
import { ZoomControls } from '../../components/ZoomControls';

interface SheetData {
  name: string;
  rows: string[][];
}

interface CellStyle {
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
}

function colIndexToLetter(index: number): string {
  let letter = '';
  let n = index;
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

function colLetterToIndex(col: string): number {
  let res = 0;
  for (let i = 0; i < col.length; i++) {
    res = res * 26 + (col.charCodeAt(i) - 64);
  }
  return res - 1;
}

function createEmptyRows(rowCount = 24, colCount = 10): string[][] {
  return Array.from({ length: rowCount }, () => Array(colCount).fill(''));
}

function createDefaultWorkbook(): SheetData[] {
  const rows = createEmptyRows(24, 10);
  rows[0][0] = '项目';
  rows[0][1] = 'Q1';
  rows[0][2] = 'Q2';
  rows[0][3] = 'Q3';
  rows[0][4] = '合计';
  rows[1][0] = '研发投入';
  rows[1][1] = '120';
  rows[1][2] = '135';
  rows[1][3] = '150';
  rows[1][4] = '=SUM(B2:D2)';
  rows[2][0] = '市场推广';
  rows[2][1] = '80';
  rows[2][2] = '95';
  rows[2][3] = '110';
  rows[2][4] = '=SUM(B3:D3)';
  rows[3][0] = '总计';
  rows[3][1] = '=SUM(B2:B3)';
  rows[3][2] = '=SUM(C2:C3)';
  rows[3][3] = '=SUM(D2:D3)';
  rows[3][4] = '=SUM(E2:E3)';
  return [{ name: 'Sheet1', rows }];
}

/** Lightweight formula evaluator: SUM, AVERAGE, MIN, MAX, COUNT & basic arithmetic */
function evaluateCell(
  raw: string,
  rows: string[][],
  depth = 0
): string {
  if (!raw || !raw.startsWith('=')) return raw;
  if (depth > 8) return '#CYCLE!';

  const expr = raw.slice(1).trim();

  const getCellNumber = (ref: string): number => {
    const m = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
    if (!m) return 0;
    const c = colLetterToIndex(m[1].toUpperCase());
    const r = parseInt(m[2], 10) - 1;
    const val = rows[r]?.[c] ?? '';
    const evaluated = val.startsWith('=')
      ? evaluateCell(val, rows, depth + 1)
      : val;
    const num = parseFloat(evaluated);
    return Number.isFinite(num) ? num : 0;
  };

  const getRangeValues = (rangeStr: string): number[] => {
    const parts = rangeStr.split(':');
    if (parts.length !== 2) return [getCellNumber(rangeStr)];
    const m1 = /^([A-Z]+)(\d+)$/i.exec(parts[0].trim());
    const m2 = /^([A-Z]+)(\d+)$/i.exec(parts[1].trim());
    if (!m1 || !m2) return [];
    const c1 = colLetterToIndex(m1[1].toUpperCase());
    const r1 = parseInt(m1[2], 10) - 1;
    const c2 = colLetterToIndex(m2[1].toUpperCase());
    const r2 = parseInt(m2[2], 10) - 1;
    const vals: number[] = [];
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
        const v = rows[r]?.[c] ?? '';
        const ev = v.startsWith('=') ? evaluateCell(v, rows, depth + 1) : v;
        const num = parseFloat(ev);
        if (Number.isFinite(num)) vals.push(num);
      }
    }
    return vals;
  };

  const fnMatch = /^(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\(([^)]+)\)$/i.exec(expr);
  if (fnMatch) {
    const fn = fnMatch[1].toUpperCase();
    const args = fnMatch[2].split(',').flatMap((part) => getRangeValues(part));
    if (args.length === 0) return '0';
    let result = 0;
    if (fn === 'SUM') result = args.reduce((a, b) => a + b, 0);
    else if (fn === 'AVERAGE' || fn === 'AVG')
      result = args.reduce((a, b) => a + b, 0) / args.length;
    else if (fn === 'MIN') result = Math.min(...args);
    else if (fn === 'MAX') result = Math.max(...args);
    else if (fn === 'COUNT') result = args.length;
    return Number.isInteger(result) ? String(result) : result.toFixed(2);
  }

  // Simple cell arithmetic e.g. =A1+B1*2
  try {
    const replaced = expr.replace(/\b([A-Z]+\d+)\b/gi, (match) =>
      String(getCellNumber(match))
    );
    if (/^[0-9+\-*/().\s]+$/.test(replaced)) {
      const val = Function(`"use strict"; return (${replaced});`)();
      if (typeof val === 'number' && Number.isFinite(val)) {
        return Number.isInteger(val) ? String(val) : val.toFixed(2);
      }
    }
  } catch {
    return '#ERR!';
  }

  return raw;
}

interface WorkbookSnapshot {
  sheets: SheetData[];
  styles: Record<string, CellStyle>;
}

const DEFAULT_STYLES: Record<string, CellStyle> = {
  '0:0:0': { bold: true },
  '0:0:1': { bold: true },
  '0:0:2': { bold: true },
  '0:0:3': { bold: true },
  '0:0:4': { bold: true },
};

export const ExcelEditor: React.FC<EditorProps> = ({
  tab,
  onDirtyChange,
  registerHandle,
}) => {
  const { initialSheets, parseError } = useMemo<{
    initialSheets: SheetData[];
    parseError: string | null;
  }>(() => {
    if (tab.bytes.length === 0) {
      return {
        initialSheets: tab.isNew
          ? createDefaultWorkbook()
          : [{ name: 'Sheet1', rows: createEmptyRows() }],
        parseError: null,
      };
    }
    try {
      const wb = XLSX.read(tab.bytes, { type: 'array' });
      const parsed = wb.SheetNames.map((name) => {
        const ws = wb.Sheets[name];
        const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          raw: false,
        });
        const maxCols = Math.max(
          10,
          ...aoa.map((r) => (Array.isArray(r) ? r.length : 0))
        );
        const rowCount = Math.max(24, aoa.length + 4);
        const rows = Array.from({ length: rowCount }, (_, rIdx) => {
          const src = Array.isArray(aoa[rIdx]) ? aoa[rIdx] : [];
          return Array.from({ length: maxCols }, (_, cIdx) =>
            src[cIdx] !== undefined && src[cIdx] !== null
              ? String(src[cIdx])
              : ''
          );
        });
        return { name, rows };
      });
      return {
        initialSheets:
          parsed.length > 0
            ? parsed
            : [{ name: 'Sheet1', rows: createEmptyRows() }],
        parseError: null,
      };
    } catch (err) {
      return {
        initialSheets: [{ name: 'Sheet1', rows: createEmptyRows() }],
        parseError: err instanceof Error ? err.message : '无法解析该表格文件',
      };
    }
  }, [tab.bytes, tab.isNew]);

  const {
    state: workbook,
    stateRef: workbookRef,
    canUndo,
    canRedo,
    set: setWorkbook,
    undo: undoHistory,
    redo: redoHistory,
    markSaved,
  } = useHistory<WorkbookSnapshot>(
    () => ({
      sheets: initialSheets,
      styles: tab.isNew && tab.bytes.length === 0 ? DEFAULT_STYLES : {},
    }),
    { maxHistory: 60 }
  );

  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [selected, setSelected] = useState<{ r: number; c: number }>({
    r: 0,
    c: 0,
  });
  const [editing, setEditing] = useState(false);
  const [zoom, setZoom] = useState(1);

  const sheets = workbook.sheets;
  const styles = workbook.styles;
  const safeSheetIdx = Math.min(activeSheetIdx, Math.max(0, sheets.length - 1));
  const activeSheet = sheets[safeSheetIdx] ?? sheets[0];
  const cellKey = `${safeSheetIdx}:${selected.r}:${selected.c}`;
  const activeStyle = styles[cellKey] ?? {};
  const selectedRaw = activeSheet.rows[selected.r]?.[selected.c] ?? '';

  const handleUndo = useCallback(() => {
    const res = undoHistory();
    if (res) {
      setActiveSheetIdx((idx) => Math.min(idx, res.value.sheets.length - 1));
      onDirtyChange(res.isDirty);
    }
  }, [undoHistory, onDirtyChange]);

  const handleRedo = useCallback(() => {
    const res = redoHistory();
    if (res) {
      setActiveSheetIdx((idx) => Math.min(idx, res.value.sheets.length - 1));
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

  useEffect(() => {
    const ext = tab.title.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
    registerHandle({
      defaultExt: ext,
      exportBytes: async () => {
        if (parseError) {
          throw new Error('表格加载失败，无法保存');
        }
        const wb = XLSX.utils.book_new();
        for (const s of workbookRef.current.sheets) {
          const ws = XLSX.utils.aoa_to_sheet(s.rows);
          XLSX.utils.book_append_sheet(wb, ws, s.name);
        }
        const bookType = ext === 'csv' ? 'csv' : 'xlsx';
        const out = XLSX.write(wb, { bookType, type: 'array' }) as ArrayBuffer;
        return new Uint8Array(out);
      },
      undo: handleUndo,
      redo: handleRedo,
      zoomIn,
      zoomOut,
      resetZoom,
      markSaved,
    });
    return () => registerHandle(null);
  }, [registerHandle, tab.title, workbookRef, parseError, handleUndo, handleRedo, zoomIn, zoomOut, resetZoom, markSaved]);

  const updateCell = (r: number, c: number, val: string) => {
    setWorkbook(
      (prev) => ({
        ...prev,
        sheets: prev.sheets.map((s, idx) => {
          if (idx !== safeSheetIdx) return s;
          const nextRows = s.rows.map((row, rIdx) =>
            rIdx === r ? row.map((cell, cIdx) => (cIdx === c ? val : cell)) : row
          );
          return { ...s, rows: nextRows };
        }),
      }),
      { coalesceMs: 400, coalesceKey: `cell:${safeSheetIdx}:${r}:${c}` }
    );
    onDirtyChange(true);
  };

  const addRow = () => {
    setWorkbook((prev) => ({
      ...prev,
      sheets: prev.sheets.map((s, idx) =>
        idx === safeSheetIdx
          ? { ...s, rows: [...s.rows, Array(s.rows[0].length).fill('')] }
          : s
      ),
    }));
    onDirtyChange(true);
  };

  const addCol = () => {
    setWorkbook((prev) => ({
      ...prev,
      sheets: prev.sheets.map((s, idx) =>
        idx === safeSheetIdx
          ? { ...s, rows: s.rows.map((r) => [...r, '']) }
          : s
      ),
    }));
    onDirtyChange(true);
  };

  const addSheet = () => {
    const name = `Sheet${sheets.length + 1}`;
    setWorkbook((prev) => ({
      ...prev,
      sheets: [...prev.sheets, { name, rows: createEmptyRows() }],
    }));
    setActiveSheetIdx(sheets.length);
    onDirtyChange(true);
  };

  const deleteSheet = (idx: number) => {
    if (sheets.length <= 1) return;
    setWorkbook((prev) => ({
      ...prev,
      sheets: prev.sheets.filter((_, i) => i !== idx),
    }));
    setActiveSheetIdx(Math.max(0, idx - 1));
    onDirtyChange(true);
  };

  const toggleStyle = (patch: Partial<CellStyle>) => {
    setWorkbook((prev) => ({
      ...prev,
      styles: {
        ...prev.styles,
        [cellKey]: { ...(prev.styles[cellKey] ?? {}), ...patch },
      },
    }));
    onDirtyChange(true);
  };

  const exportCsv = () => {
    const ws = XLSX.utils.aoa_to_sheet(activeSheet.rows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const name = `${activeSheet.name}.csv`;
    downloadBlobInBrowser(new TextEncoder().encode(csv), name);
  };

  const colCount = activeSheet.rows[0]?.length ?? 10;

  return (
    <div className="flex h-full w-full flex-col bg-white">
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
            onClick={() => toggleStyle({ bold: !activeStyle.bold })}
            title="加粗"
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition ${
              activeStyle.bold
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => toggleStyle({ align: 'left' })}
            title="左对齐"
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition ${
              activeStyle.align === 'left'
                ? 'bg-zinc-200 text-zinc-900'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => toggleStyle({ align: 'center' })}
            title="居中"
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition ${
              activeStyle.align === 'center'
                ? 'bg-zinc-200 text-zinc-900'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => toggleStyle({ align: 'right' })}
            title="右对齐"
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition ${
              activeStyle.align === 'right'
                ? 'bg-zinc-200 text-zinc-900'
                : 'text-zinc-600 hover:bg-zinc-100'
            }`}
          >
            <AlignRight className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1.5 h-4 w-px bg-zinc-200" />

          <button
            onClick={addRow}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
          >
            <Rows3 className="h-3.5 w-3.5" />
            <span>加一行</span>
          </button>
          <button
            onClick={addCol}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>加一列</span>
          </button>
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
            onClick={exportCsv}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>导出 CSV</span>
          </button>
        </div>
      </div>

      {/* Formula Bar */}
      {parseError ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-[#fafafa] px-6 text-center">
          <AlertCircle className="h-8 w-8 text-rose-500" />
          <div className="text-sm font-medium text-zinc-800">
            无法打开表格文件
          </div>
          <div className="max-w-md text-xs text-zinc-500">{parseError}</div>
        </div>
      ) : (
      <>
      <div className="flex h-8 shrink-0 items-center border-b border-zinc-200/80 bg-[#fafafa] px-2 text-xs">
        <div className="flex w-14 shrink-0 items-center justify-center border-r border-zinc-200 font-mono font-medium text-zinc-600">
          {colIndexToLetter(selected.c)}
          {selected.r + 1}
        </div>
        <span className="px-2 font-serif italic text-zinc-400">fx</span>
        <input
          value={selectedRaw}
          onChange={(e) => updateCell(selected.r, selected.c, e.target.value)}
          placeholder="输入内容或公式，如 =SUM(B2:D2)"
          className="h-full flex-1 bg-transparent px-1 font-mono text-xs text-zinc-800 focus:outline-none"
        />
      </div>

      {/* Spreadsheet Grid */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table style={{ zoom }} className="border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-zinc-50">
            <tr>
              <th className="sticky left-0 z-20 h-7 w-11 border-r border-b border-zinc-200 bg-zinc-100 text-center font-normal text-zinc-400">
                #
              </th>
              {Array.from({ length: colCount }, (_, cIdx) => (
                <th
                  key={cIdx}
                  className={`h-7 min-w-[108px] border-r border-b border-zinc-200 text-center font-medium ${
                    selected.c === cIdx
                      ? 'bg-indigo-50/70 text-indigo-700'
                      : 'text-zinc-500'
                  }`}
                >
                  {colIndexToLetter(cIdx)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeSheet.rows.map((row, rIdx) => (
              <tr key={rIdx}>
                <td
                  className={`sticky left-0 z-10 h-7 border-r border-b border-zinc-200 text-center font-mono text-[11px] ${
                    selected.r === rIdx
                      ? 'bg-indigo-50/70 text-indigo-700'
                      : 'bg-zinc-50 text-zinc-400'
                  }`}
                >
                  {rIdx + 1}
                </td>
                {row.map((cell, cIdx) => {
                  const isSel = selected.r === rIdx && selected.c === cIdx;
                  const st = styles[`${safeSheetIdx}:${rIdx}:${cIdx}`];
                  const display = evaluateCell(cell, activeSheet.rows);
                  return (
                    <td
                      key={cIdx}
                      onClick={() => {
                        setSelected({ r: rIdx, c: cIdx });
                        setEditing(false);
                      }}
                      onDoubleClick={() => {
                        setSelected({ r: rIdx, c: cIdx });
                        setEditing(true);
                      }}
                      className={`h-7 max-w-[240px] border-r border-b border-zinc-200/80 px-2 select-none ${
                        isSel ? 'ring-2 ring-indigo-500 ring-inset bg-white' : 'bg-white'
                      } ${st?.bold ? 'font-semibold' : ''} ${
                        st?.align === 'center'
                          ? 'text-center'
                          : st?.align === 'right'
                            ? 'text-right'
                            : 'text-left'
                      }`}
                    >
                      {isSel && editing ? (
                        <input
                          autoFocus
                          value={cell}
                          onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                          onBlur={() => setEditing(false)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              setEditing(false);
                              setSelected({
                                r: Math.min(activeSheet.rows.length - 1, rIdx + 1),
                                c: cIdx,
                              });
                            } else if (e.key === 'Escape') {
                              setEditing(false);
                            }
                          }}
                          className="h-full w-full bg-transparent text-xs focus:outline-none"
                        />
                      ) : (
                        <div className="truncate text-zinc-800">{display}</div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Sheet Tabs */}
      <div className="flex h-8 shrink-0 items-center justify-between border-t border-zinc-200/80 bg-[#fafafa] px-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          {sheets.map((s, idx) => (
            <div
              key={s.name + idx}
              onClick={() => {
                setActiveSheetIdx(idx);
                setSelected({ r: 0, c: 0 });
              }}
              className={`group flex h-6 cursor-pointer items-center gap-1.5 rounded px-2.5 text-xs transition ${
                idx === safeSheetIdx
                  ? 'border border-zinc-200 bg-white font-medium text-zinc-900 shadow-2xs'
                  : 'text-zinc-500 hover:bg-zinc-200/60'
              }`}
            >
              <span>{s.name}</span>
              {sheets.length > 1 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSheet(idx);
                  }}
                  className="opacity-0 transition hover:text-rose-600 group-hover:opacity-100"
                  title="删除工作表"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={addSheet}
            title="新建工作表"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <span className="text-[11px] text-zinc-400">
          支持公式：SUM / AVERAGE / MIN / MAX / COUNT
        </span>
      </div>
      </>
      )}
    </div>
  );
};

export default ExcelEditor;
