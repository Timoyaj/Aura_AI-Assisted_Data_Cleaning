import React, { useEffect, useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  X,
  Plus,
  Trash2,
  Upload,
  ArrowUp,
  ArrowDown,
  Search,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type {
  CleaningResult,
  ColumnProfile,
  CsvData,
  EncodeMethod,
  JoinType,
  ScaleMethod,
  ValidationAction,
  ValidationRule,
  ValidationRuleType,
  WindowFunctionType,
} from '../types';
import {
  VALIDATION_RULE_LABELS,
  WINDOW_FUNCTION_LABELS,
  addWindowColumn,
  appendDatasets,
  applySampleOrSplit,
  applyValidationRules,
  encodeCategoricalColumn,
  evaluateValidationRules,
  explodeRows,
  joinDatasets,
  regexExtractColumns,
  scaleNumericColumn,
  selectAndReorderColumns,
} from '../utils/advancedWranglingEngine';
import { asOfJoinDatasets, type AsOfStrategy } from '../utils/proWranglingEngine';

const ModalFrame: React.FC<{
  title: string;
  subtitle: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, onClose, wide = true, children }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white rounded-lg border border-slate-200 shadow-xl w-full ${
          wide ? 'max-w-3xl' : 'max-w-2xl'
        } max-h-[88vh] flex flex-col overflow-hidden`}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

const PreviewTable: React.FC<{ data: CsvData; limit?: number; emptyLabel?: string }> = ({
  data,
  limit = 6,
  emptyLabel = 'No preview rows.',
}) => {
  const rows = data.rows.slice(0, limit);
  return (
    <div className="border border-slate-200 rounded-md overflow-x-auto bg-white">
      {data.header.length === 0 || rows.length === 0 ? (
        <div className="px-3 py-4 text-xs text-slate-400 text-center">{emptyLabel}</div>
      ) : (
        <table className="w-full text-left text-[11px] border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              {data.header.map((h, i) => (
                <th
                  key={`${h}-${i}`}
                  className="px-2.5 py-1.5 font-semibold text-slate-700 whitespace-nowrap"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-slate-100 last:border-b-0">
                {data.header.map((_, cIdx) => (
                  <td
                    key={cIdx}
                    className="px-2.5 py-1 text-slate-700 font-mono whitespace-nowrap max-w-[180px] truncate"
                  >
                    {row[cIdx] === '' ? (
                      <span className="text-slate-300 italic">empty</span>
                    ) : (
                      row[cIdx]
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

const ModalFooter: React.FC<{
  summary?: string;
  applyLabel: string;
  disabled?: boolean;
  onCancel: () => void;
  onApply: () => void;
}> = ({ summary, applyLabel, disabled, onCancel, onApply }) => (
  <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
    <span className="text-xs text-slate-600 tabular-nums truncate">{summary}</span>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onCancel}
        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
      >
        Cancel
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onApply}
        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
      >
        {applyLabel}
      </button>
    </div>
  </div>
);

/* ===========================
 * 1. JOIN / MERGE & APPEND MODAL
 * =========================== */

export const JoinAppendModal: React.FC<{
  csvData: CsvData;
  initialMode?: 'join' | 'asof' | 'append';
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialMode = 'join', onClose, onApply }) => {
  const [mode, setMode] = useState<'join' | 'asof' | 'append'>(initialMode);
  const [otherData, setOtherData] = useState<CsvData | null>(null);
  const [otherFileName, setOtherFileName] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Join config
  const [joinType, setJoinType] = useState<JoinType>('left');
  const [leftKey, setLeftKey] = useState(csvData.header[0] ?? '');
  const [rightKey, setRightKey] = useState('');
  const [selectedRightCols, setSelectedRightCols] = useState<string[]>([]);
  const [caseInsensitive, setCaseInsensitive] = useState(true);
  const [trimKeys, setTrimKeys] = useState(true);
  const [rightSuffix, setRightSuffix] = useState('_right');

  // As-Of Join config
  const [asOfStrategy, setAsOfStrategy] = useState<AsOfStrategy>('backward');
  const [asOfByLeft, setAsOfByLeft] = useState('');
  const [asOfByRight, setAsOfByRight] = useState('');

  // Append config
  const [appendMode, setAppendMode] = useState<'union_all' | 'common_only'>('union_all');
  const [addSourceCol, setAddSourceCol] = useState(true);

  const handleFile = (file: File) => {
    setUploadError(null);
    Papa.parse<string[]>(file, {
      skipEmptyLines: true,
      complete: (results) => {
        const rows = (results.data ?? []).filter((r) => r.length > 0);
        if (rows.length < 1) {
          setUploadError('The selected file appears empty.');
          return;
        }
        const header = rows[0].map((h, i) => (h ?? '').trim() || `column_${i + 1}`);
        const dataRows = rows.slice(1).map((r) => header.map((_, i) => String(r[i] ?? '')));
        setOtherData({ header, rows: dataRows });
        setOtherFileName(file.name);

        // Auto-match key column if same name exists
        const shared = header.find((h) =>
          csvData.header.some((lh) => lh.toLowerCase() === h.toLowerCase())
        );
        const autoRightKey = shared ?? header[0] ?? '';
        setRightKey(autoRightKey);
        if (shared) {
          const matchingLeft = csvData.header.find(
            (lh) => lh.toLowerCase() === shared.toLowerCase()
          );
          if (matchingLeft) setLeftKey(matchingLeft);
        }
        setSelectedRightCols(header.filter((h) => h !== autoRightKey));
      },
      error: (err) => {
        setUploadError(err.message || 'Could not parse CSV/TSV file.');
      },
    });
  };

  const toggleRightCol = (col: string) => {
    setSelectedRightCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const previewResult = useMemo(() => {
    if (!otherData) return null;
    if (mode === 'append') {
      return appendDatasets(csvData, otherData, otherFileName, appendMode, addSourceCol);
    }
    if (!leftKey || !rightKey) return null;
    if (mode === 'asof') {
      return asOfJoinDatasets(csvData, otherData, otherFileName, leftKey, rightKey, asOfStrategy, {
        byLeft: asOfByLeft,
        byRight: asOfByRight,
        rightColumns: selectedRightCols,
        rightSuffix,
      });
    }
    return joinDatasets(csvData, otherData, otherFileName, leftKey, rightKey, joinType, {
      rightColumns: selectedRightCols,
      caseInsensitive,
      trimKeys,
      rightSuffix,
    });
  }, [
    otherData,
    otherFileName,
    mode,
    csvData,
    appendMode,
    addSourceCol,
    leftKey,
    rightKey,
    joinType,
    selectedRightCols,
    caseInsensitive,
    trimKeys,
    rightSuffix,
    asOfStrategy,
    asOfByLeft,
    asOfByRight,
  ]);

  return (
    <ModalFrame
      title="Join / Merge, As-Of Join & Append"
      subtitle="Combine your current dataset with a second CSV/TSV via exact join, nearest-key As-Of join, or row stacking."
      onClose={onClose}
    >
      <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200">
          <button
            type="button"
            onClick={() => setMode('join')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              mode === 'join' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Join / Merge
          </button>
          <button
            type="button"
            onClick={() => setMode('asof')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              mode === 'asof' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            As-Of Join (Nearest)
          </button>
          <button
            type="button"
            onClick={() => setMode('append')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              mode === 'append' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Append / Stack
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".csv,.tsv,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-800 hover:bg-slate-50"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{otherFileName ? 'Replace file...' : 'Load second CSV / TSV...'}</span>
        </button>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 text-xs">
        {uploadError && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-red-50 border border-red-200 text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {!otherData ? (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full py-10 border-2 border-dashed border-slate-200 rounded-lg hover:border-slate-400 hover:bg-slate-50 transition-colors flex flex-col items-center gap-2 text-slate-500"
          >
            <Upload className="w-6 h-6 text-slate-400" />
            <span className="font-medium text-slate-700">
              Select a second CSV or TSV file to combine
            </span>
            <span className="text-[11px]">
              Processed locally in your browser — nothing is uploaded to a server.
            </span>
          </button>
        ) : (
          <>
            <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-md">
              <span className="text-slate-700">
                Loaded <span className="font-semibold text-slate-900">{otherFileName}</span>
              </span>
              <span className="text-slate-500 tabular-nums">
                {otherData.rows.length} rows · {otherData.header.length} cols
              </span>
            </div>

            {mode === 'join' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">Join type</span>
                    <select
                      value={joinType}
                      onChange={(e) => setJoinType(e.target.value as JoinType)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      <option value="left">Left Join (keep all current rows)</option>
                      <option value="inner">Inner Join (matching rows only)</option>
                      <option value="right">Right Join (keep all second rows)</option>
                      <option value="full">Full Outer Join (all rows)</option>
                      <option value="anti">Anti Join (unmatched current rows)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">Current key column</span>
                    <select
                      value={leftKey}
                      onChange={(e) => setLeftKey(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      {csvData.header.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">Second key column</span>
                    <select
                      value={rightKey}
                      onChange={(e) => setRightKey(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      {otherData.header.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={caseInsensitive}
                      onChange={(e) => setCaseInsensitive(e.target.checked)}
                    />
                    Case-insensitive key match
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={trimKeys}
                      onChange={(e) => setTrimKeys(e.target.checked)}
                    />
                    Trim whitespace on keys
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span>Duplicate name suffix:</span>
                    <input
                      type="text"
                      value={rightSuffix}
                      onChange={(e) => setRightSuffix(e.target.value)}
                      className="w-20 px-2 py-0.5 border border-slate-200 rounded font-mono"
                    />
                  </label>
                </div>

                {joinType !== 'anti' && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-slate-600">
                      Columns to bring in from {otherFileName} ({selectedRightCols.length} selected)
                    </span>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-md">
                      {otherData.header.map((col) => {
                        const checked = selectedRightCols.includes(col);
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() => toggleRightCol(col)}
                            className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                              checked
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {col}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : mode === 'asof' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">Match strategy</span>
                    <select
                      value={asOfStrategy}
                      onChange={(e) => setAsOfStrategy(e.target.value as AsOfStrategy)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      <option value="backward">Backward (last prior ≤ key)</option>
                      <option value="forward">Forward (next ≥ key)</option>
                      <option value="nearest">Nearest (closest distance)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">
                      Current date / numeric key
                    </span>
                    <select
                      value={leftKey}
                      onChange={(e) => setLeftKey(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      {csvData.header.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">
                      Second date / numeric key
                    </span>
                    <select
                      value={rightKey}
                      onChange={(e) => setRightKey(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      {otherData.header.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">
                      Exact group match — current (optional)
                    </span>
                    <select
                      value={asOfByLeft}
                      onChange={(e) => setAsOfByLeft(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      <option value="">None (match across all rows)</option>
                      {csvData.header.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">
                      Exact group match — second (optional)
                    </span>
                    <select
                      value={asOfByRight}
                      onChange={(e) => setAsOfByRight(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    >
                      <option value="">None</option>
                      {otherData.header.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-slate-600">
                    Columns to bring in from {otherFileName} ({selectedRightCols.length} selected)
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-md">
                    {otherData.header.map((col) => {
                      const checked = selectedRightCols.includes(col);
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => toggleRightCol(col)}
                          className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                            checked
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {col}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-600 block">Column matching</span>
                  <select
                    value={appendMode}
                    onChange={(e) => setAppendMode(e.target.value as 'union_all' | 'common_only')}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                  >
                    <option value="union_all">Keep all columns (fill missing with empty)</option>
                    <option value="common_only">Keep common columns only</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-1.5 mt-4 text-slate-700">
                  <input
                    type="checkbox"
                    checked={addSourceCol}
                    onChange={(e) => setAddSourceCol(e.target.checked)}
                  />
                  Add <code className="font-mono text-[11px]">_source_file</code> column
                </label>
              </div>
            )}

            {previewResult && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-600">
                  Live preview ({previewResult.nextData.rows.length} rows ×{' '}
                  {previewResult.nextData.header.length} cols)
                </div>
                <PreviewTable data={previewResult.nextData} />
              </div>
            )}
          </>
        )}
      </div>

      <ModalFooter
        summary={
          previewResult
            ? `${previewResult.nextData.rows.length} rows · ${previewResult.nextData.header.length} cols`
            : 'Load a file to preview'
        }
        applyLabel={
          mode === 'join' ? 'Apply Join' : mode === 'asof' ? 'Apply As-Of Join' : 'Append Rows'
        }
        disabled={!previewResult}
        onCancel={onClose}
        onApply={() => {
          if (previewResult) {
            onApply(previewResult);
            onClose();
          }
        }}
      />
    </ModalFrame>
  );
};

/* ===========================
 * 2. CHOOSE & REORDER COLUMNS MODAL
 * =========================== */

export const SelectColumnsModal: React.FC<{
  csvData: CsvData;
  profiles: ColumnProfile[];
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, profiles, onClose, onApply }) => {
  const [order, setOrder] = useState<string[]>([...csvData.header]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(csvData.header));
  const [search, setSearch] = useState('');

  const profileMap = useMemo(() => {
    const map = new Map<string, ColumnProfile>();
    profiles.forEach((p) => map.set(p.name, p));
    return map;
  }, [profiles]);

  const move = (col: string, dir: -1 | 1) => {
    setOrder((prev) => {
      const idx = prev.indexOf(col);
      const nextIdx = idx + dir;
      if (idx === -1 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      return copy;
    });
  };

  const toggle = (col: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });
  };

  const filteredOrder = order.filter((c) => c.toLowerCase().includes(search.toLowerCase()));
  const finalCols = order.filter((c) => selected.has(c));

  return (
    <ModalFrame
      title="Choose & Reorder Columns"
      subtitle="Select which columns to keep, drop unneeded fields, and arrange their exact order."
      onClose={onClose}
      wide={false}
    >
      <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter columns..."
            className="pl-8 pr-3 py-1 text-xs border border-slate-200 rounded-md w-48"
          />
        </div>
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setSelected(new Set(order))}
            className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
          >
            None
          </button>
          <button
            type="button"
            onClick={() =>
              setSelected((prev) => new Set(order.filter((c) => !prev.has(c))))
            }
            className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
          >
            Invert
          </button>
          <button
            type="button"
            onClick={() => setOrder((prev) => [...prev].sort((a, b) => a.localeCompare(b)))}
            className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
          >
            Sort A→Z
          </button>
          <button
            type="button"
            onClick={() => {
              setOrder([...csvData.header]);
              setSelected(new Set(csvData.header));
            }}
            className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700"
          >
            Reset
          </button>
        </div>
      </div>

      <div className="p-4 overflow-y-auto space-y-1">
        {filteredOrder.map((col) => {
          const idx = order.indexOf(col);
          const prof = profileMap.get(col);
          const isChecked = selected.has(col);
          return (
            <div
              key={col}
              className={`flex items-center justify-between gap-3 px-3 py-2 rounded-md border text-xs ${
                isChecked
                  ? 'bg-white border-slate-200'
                  : 'bg-slate-50 border-slate-100 opacity-60'
              }`}
            >
              <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggle(col)}
                />
                <span className="font-medium text-slate-900 truncate">{col}</span>
                {prof && (
                  <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                    {prof.inferredType} · {prof.completenessPct.toFixed(0)}% filled
                  </span>
                )}
              </label>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(col, -1)}
                  title="Move up"
                  className="p-1 rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === order.length - 1}
                  onClick={() => move(col, 1)}
                  title="Move down"
                  className="p-1 rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <ModalFooter
        summary={`${finalCols.length} of ${csvData.header.length} columns kept`}
        applyLabel="Apply Columns"
        disabled={finalCols.length === 0}
        onCancel={onClose}
        onApply={() => {
          onApply(selectAndReorderColumns(csvData, finalCols));
          onClose();
        }}
      />
    </ModalFrame>
  );
};

/* ===========================
 * 3. WINDOW & RUNNING FUNCTIONS MODAL
 * =========================== */

export const WindowFunctionModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [fn, setFn] = useState<WindowFunctionType>('cumsum');
  const [targetCol, setTargetCol] = useState(defaultCol);
  const [partitionCol, setPartitionCol] = useState('');
  const [orderCol, setOrderCol] = useState('');
  const [orderDir, setOrderDir] = useState<'asc' | 'desc'>('asc');
  const [offset, setOffset] = useState(1);
  const [windowSize, setWindowSize] = useState(3);
  const [newColName, setNewColName] = useState(`${defaultCol}_cumsum`);

  const needsOffset = fn === 'lag' || fn === 'lead' || fn === 'diff' || fn === 'pct_change';
  const needsWindow = fn === 'rolling_mean' || fn === 'rolling_sum';

  const handleFnChange = (nextFn: WindowFunctionType) => {
    setFn(nextFn);
    setNewColName(`${targetCol}_${nextFn}`);
  };

  const previewResult = useMemo(
    () =>
      addWindowColumn(csvData, {
        fn,
        targetCol,
        newColName,
        partitionCol,
        orderCol,
        orderDir,
        offset,
        windowSize,
      }),
    [csvData, fn, targetCol, newColName, partitionCol, orderCol, orderDir, offset, windowSize]
  );

  const previewSubset = useMemo<CsvData>(() => {
    const keepCols = [
      partitionCol,
      orderCol,
      targetCol,
      previewResult.nextData.header[previewResult.nextData.header.length - 1],
    ].filter((v, i, a) => v && a.indexOf(v) === i);
    const idxs = keepCols.map((c) => previewResult.nextData.header.indexOf(c));
    return {
      header: keepCols,
      rows: previewResult.nextData.rows
        .slice(0, 8)
        .map((r) => idxs.map((idx) => (idx !== -1 ? r[idx] ?? '' : ''))),
    };
  }, [previewResult, partitionCol, orderCol, targetCol]);

  return (
    <ModalFrame
      title="Window & Running Functions"
      subtitle="Add running totals, moving averages, ranks, lags, leads, or % of group total without collapsing rows."
      onClose={onClose}
    >
      <div className="p-5 overflow-y-auto space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600">Window function</span>
            <select
              value={fn}
              onChange={(e) => handleFnChange(e.target.value as WindowFunctionType)}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
            >
              {(Object.entries(WINDOW_FUNCTION_LABELS) as [WindowFunctionType, string][]).map(
                ([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                )
              )}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600">Value column</span>
            <select
              value={targetCol}
              onChange={(e) => {
                setTargetCol(e.target.value);
                setNewColName(`${e.target.value}_${fn}`);
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
            >
              {csvData.header.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600">
              Partition / Group by (optional)
            </span>
            <select
              value={partitionCol}
              onChange={(e) => setPartitionCol(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
            >
              <option value="">Entire dataset</option>
              {csvData.header.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 space-y-1">
              <span className="text-[11px] font-medium text-slate-600">Order by (optional)</span>
              <select
                value={orderCol}
                onChange={(e) => setOrderCol(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="">Current order</option>
                {csvData.header.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600">Dir</span>
              <select
                value={orderDir}
                onChange={(e) => setOrderDir(e.target.value as 'asc' | 'desc')}
                className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="asc">Asc</option>
                <option value="desc">Desc</option>
              </select>
            </label>
          </div>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600">New column name</span>
            <input
              type="text"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
            />
          </label>
          {needsOffset && (
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600">Row offset (k)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={offset}
                onChange={(e) => setOffset(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums"
              />
            </label>
          )}
          {needsWindow && (
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600">Window size (rows)</span>
              <input
                type="number"
                min={1}
                max={200}
                value={windowSize}
                onChange={(e) => setWindowSize(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums"
              />
            </label>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-600">Live preview (first 8 rows)</div>
          <PreviewTable data={previewSubset} limit={8} />
        </div>
      </div>

      <ModalFooter
        summary={`${previewResult.affectedCells} cells computed`}
        applyLabel="Add Window Column"
        disabled={!newColName.trim()}
        onCancel={onClose}
        onApply={() => {
          onApply(previewResult);
          onClose();
        }}
      />
    </ModalFrame>
  );
};

/* ===========================
 * 4. REGEX EXTRACT & EXPLODE ROWS MODAL
 * =========================== */

const REGEX_PRESETS: { label: string; pattern: string; names: string }[] = [
  { label: 'Email domain', pattern: '@([^\\s]+)', names: 'email_domain' },
  { label: 'URL host', pattern: 'https?://([^/\\s]+)', names: 'url_host' },
  { label: 'First number', pattern: '([-+]?\\d+(?:\\.\\d+)?)', names: 'number' },
  { label: 'ISO date', pattern: '(\\d{4}-\\d{2}-\\d{2})', names: 'iso_date' },
  { label: 'In parentheses', pattern: '\\(([^)]+)\\)', names: 'paren_value' },
  { label: 'US ZIP code', pattern: '\\b(\\d{5}(?:-\\d{4})?)\\b', names: 'zip_code' },
];

export const RegexExplodeModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  initialTab?: 'regex' | 'explode';
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, initialTab = 'regex', onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [tab, setTab] = useState<'regex' | 'explode'>(initialTab);
  const [sourceCol, setSourceCol] = useState(defaultCol);

  // Regex state
  const [pattern, setPattern] = useState('@([^\\s]+)');
  const [outputColsRaw, setOutputColsRaw] = useState(`${defaultCol}_extracted`);
  const [caseInsensitive, setCaseInsensitive] = useState(true);

  // Explode state
  const [delimiter, setDelimiter] = useState(',');
  const [trimParts, setTrimParts] = useState(true);
  const [dropEmpty, setDropEmpty] = useState(true);

  const outputNames = useMemo(
    () =>
      outputColsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [outputColsRaw]
  );

  const regexPreview = useMemo(
    () => regexExtractColumns(csvData, sourceCol, pattern, outputNames, caseInsensitive),
    [csvData, sourceCol, pattern, outputNames, caseInsensitive]
  );

  const explodePreview = useMemo(
    () => explodeRows(csvData, sourceCol, delimiter, { trimParts, dropEmpty }),
    [csvData, sourceCol, delimiter, trimParts, dropEmpty]
  );

  const previewTable = useMemo<CsvData>(() => {
    if (tab === 'regex') {
      const added = regexPreview.result.nextData.header.slice(csvData.header.length);
      const cols = [sourceCol, ...added];
      const idxs = cols.map((c) => regexPreview.result.nextData.header.indexOf(c));
      return {
        header: cols,
        rows: regexPreview.result.nextData.rows
          .slice(0, 7)
          .map((r) => idxs.map((i) => (i !== -1 ? r[i] ?? '' : ''))),
      };
    }
    return {
      header: explodePreview.nextData.header,
      rows: explodePreview.nextData.rows.slice(0, 7),
    };
  }, [tab, regexPreview, explodePreview, csvData.header.length, sourceCol]);

  return (
    <ModalFrame
      title="Regex Extract & Explode Rows"
      subtitle="Pull structured substrings into new columns or split delimiter-separated cells into separate rows."
      onClose={onClose}
    >
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
        <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200">
          <button
            type="button"
            onClick={() => setTab('regex')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'regex' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Regex Extract
          </button>
          <button
            type="button"
            onClick={() => setTab('explode')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'explode' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Explode (Split to Rows)
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs">
          <span className="text-slate-500">Column:</span>
          <select
            value={sourceCol}
            onChange={(e) => setSourceCol(e.target.value)}
            className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs"
          >
            {csvData.header.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 text-xs">
        {tab === 'regex' ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              {REGEX_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setPattern(p.pattern);
                    setOutputColsRaw(p.names);
                  }}
                  className="px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">
                  Regex pattern (use parentheses for capture groups)
                </span>
                <input
                  type="text"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">
                  Output column name(s), comma-separated
                </span>
                <input
                  type="text"
                  value={outputColsRaw}
                  onChange={(e) => setOutputColsRaw(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <input
                type="checkbox"
                checked={caseInsensitive}
                onChange={(e) => setCaseInsensitive(e.target.checked)}
              />
              Case-insensitive match
            </label>
            {regexPreview.error && (
              <div className="flex items-center gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-md text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{regexPreview.error}</span>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600 block">Delimiter</span>
              <select
                value={delimiter}
                onChange={(e) => setDelimiter(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value=",">Comma (,)</option>
                <option value=";">Semicolon (;)</option>
                <option value="|">Pipe (|)</option>
                <option value="\\n">Newline (\n)</option>
                <option value="\\t">Tab (\t)</option>
                <option value=" ">Space</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 mt-4 text-slate-700">
              <input
                type="checkbox"
                checked={trimParts}
                onChange={(e) => setTrimParts(e.target.checked)}
              />
              Trim whitespace from parts
            </label>
            <label className="inline-flex items-center gap-1.5 mt-4 text-slate-700">
              <input
                type="checkbox"
                checked={dropEmpty}
                onChange={(e) => setDropEmpty(e.target.checked)}
              />
              Drop empty tokens
            </label>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-600">Live preview</div>
          <PreviewTable data={previewTable} limit={7} />
        </div>
      </div>

      <ModalFooter
        summary={
          tab === 'regex'
            ? regexPreview.error
              ? 'Fix regex pattern'
              : `${regexPreview.matchCount} of ${csvData.rows.length} rows matched`
            : `${csvData.rows.length} rows → ${explodePreview.nextData.rows.length} rows`
        }
        applyLabel={tab === 'regex' ? 'Extract Columns' : 'Explode Rows'}
        disabled={tab === 'regex' ? !!regexPreview.error : false}
        onCancel={onClose}
        onApply={() => {
          onApply(tab === 'regex' ? regexPreview.result : explodePreview);
          onClose();
        }}
      />
    </ModalFrame>
  );
};

/* ===========================
 * 5. SCALE & ENCODE FEATURES MODAL
 * =========================== */

export const ScaleEncodeModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [tab, setTab] = useState<'scale' | 'encode'>('scale');
  const [sourceCol, setSourceCol] = useState(defaultCol);

  // Scale
  const [scaleMethod, setScaleMethod] = useState<ScaleMethod>('zscore');
  const [overwrite, setOverwrite] = useState(false);

  // Encode
  const [encodeMethod, setEncodeMethod] = useState<EncodeMethod>('onehot');
  const [dropFirst, setDropFirst] = useState(false);
  const [labelOrder, setLabelOrder] = useState<'alpha' | 'freq'>('alpha');

  const previewResult = useMemo(() => {
    if (tab === 'scale') {
      return scaleNumericColumn(csvData, sourceCol, scaleMethod, overwrite);
    }
    return encodeCategoricalColumn(csvData, sourceCol, encodeMethod, {
      dropFirst,
      labelOrder,
    });
  }, [tab, csvData, sourceCol, scaleMethod, overwrite, encodeMethod, dropFirst, labelOrder]);

  const previewSubset = useMemo<CsvData>(() => {
    const newCols =
      tab === 'scale' && overwrite
        ? [sourceCol]
        : [sourceCol, ...previewResult.nextData.header.slice(csvData.header.length)];
    const idxs = newCols.slice(0, 8).map((c) => previewResult.nextData.header.indexOf(c));
    return {
      header: newCols.slice(0, 8),
      rows: previewResult.nextData.rows
        .slice(0, 7)
        .map((r) => idxs.map((i) => (i !== -1 ? r[i] ?? '' : ''))),
    };
  }, [previewResult, tab, overwrite, sourceCol, csvData.header.length]);

  return (
    <ModalFrame
      title="Scale & Encode Features"
      subtitle="Normalize numeric distributions or convert categorical columns into ML-ready numeric features."
      onClose={onClose}
    >
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
        <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200">
          <button
            type="button"
            onClick={() => setTab('scale')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'scale' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Numeric Scaling
          </button>
          <button
            type="button"
            onClick={() => setTab('encode')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'encode' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Categorical Encoding
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs">
          <span className="text-slate-500">Column:</span>
          <select
            value={sourceCol}
            onChange={(e) => setSourceCol(e.target.value)}
            className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs"
          >
            {csvData.header.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 text-xs">
        {tab === 'scale' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'zscore', title: 'Z-Score', desc: '(x − μ) / σ' },
                  { id: 'minmax', title: 'Min-Max', desc: '[0, 1] range' },
                  { id: 'robust', title: 'Robust', desc: '(x − med) / IQR' },
                  { id: 'log1p', title: 'Log1p', desc: 'ln(1 + x)' },
                ] as { id: ScaleMethod; title: string; desc: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScaleMethod(opt.id)}
                  className={`p-2.5 rounded-md border text-left transition-colors ${
                    scaleMethod === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="font-semibold">{opt.title}</div>
                  <div
                    className={`text-[11px] font-mono mt-0.5 ${
                      scaleMethod === opt.id ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={overwrite}
                onChange={(e) => setOverwrite(e.target.checked)}
              />
              Overwrite original column (otherwise adds <code className="font-mono">{sourceCol}_{scaleMethod}</code>)
            </label>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'onehot', title: 'One-Hot Encoding', desc: 'Binary 0/1 columns (max 25)' },
                  { id: 'label', title: 'Label Encoding', desc: 'Integer category codes' },
                  { id: 'frequency', title: 'Frequency Encoding', desc: 'Proportion share (0–1)' },
                ] as { id: EncodeMethod; title: string; desc: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEncodeMethod(opt.id)}
                  className={`p-2.5 rounded-md border text-left transition-colors ${
                    encodeMethod === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="font-semibold">{opt.title}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      encodeMethod === opt.id ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
            {encodeMethod === 'onehot' && (
              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <input
                  type="checkbox"
                  checked={dropFirst}
                  onChange={(e) => setDropFirst(e.target.checked)}
                />
                Drop first category (avoid collinearity)
              </label>
            )}
            {encodeMethod === 'label' && (
              <label className="inline-flex items-center gap-2 text-slate-700">
                <span>Code ordering:</span>
                <select
                  value={labelOrder}
                  onChange={(e) => setLabelOrder(e.target.value as 'alpha' | 'freq')}
                  className="px-2 py-1 border border-slate-200 rounded-md bg-white"
                >
                  <option value="alpha">Alphabetical</option>
                  <option value="freq">Most frequent first</option>
                </select>
              </label>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-600">Live preview</div>
          <PreviewTable data={previewSubset} limit={7} />
        </div>
      </div>

      <ModalFooter
        summary={
          previewResult.affectedCells > 0
            ? `${previewResult.description}`
            : 'No transformable values found in this column.'
        }
        applyLabel={tab === 'scale' ? 'Apply Scaling' : 'Apply Encoding'}
        disabled={previewResult.affectedCells === 0}
        onCancel={onClose}
        onApply={() => {
          onApply(previewResult);
          onClose();
        }}
      />
    </ModalFrame>
  );
};

/* ===========================
 * 6. VALIDATE & FLAG RULES MODAL
 * =========================== */

export const ValidationRulesModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [rules, setRules] = useState<ValidationRule[]>([
    { id: 'v-1', columnName: defaultCol, type: 'not_empty' },
  ]);
  const [action, setAction] = useState<ValidationAction>('flag');

  const addRule = () => {
    setRules((prev) => [
      ...prev,
      { id: `v-${Date.now()}`, columnName: defaultCol, type: 'not_empty' },
    ]);
  };

  const updateRule = (id: string, patch: Partial<ValidationRule>) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRule = (id: string) => {
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const evaluation = useMemo(() => evaluateValidationRules(csvData, rules), [csvData, rules]);
  const passCount = csvData.rows.length - evaluation.failingRowCount;

  return (
    <ModalFrame
      title="Validate & Flag Rules"
      subtitle="Run data quality assertions across columns and flag, keep valid, or isolate failing rows."
      onClose={onClose}
    >
      <div className="p-5 overflow-y-auto space-y-4 text-xs">
        <div className="flex items-center justify-between px-3 py-2 rounded-md border border-slate-200 bg-slate-50 tabular-nums">
          <div className="flex items-center gap-2">
            {evaluation.failingRowCount === 0 ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600" />
            )}
            <span className="font-medium text-slate-900">
              {passCount} / {csvData.rows.length} rows passing
            </span>
          </div>
          <span className="text-slate-600">
            {evaluation.failingRowCount} failing row{evaluation.failingRowCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="space-y-2">
          {rules.map((rule) => {
            const fails = evaluation.ruleFailCounts[rule.id] ?? 0;
            return (
              <div
                key={rule.id}
                className="p-2.5 bg-white border border-slate-200 rounded-md flex flex-wrap items-center gap-2"
              >
                <select
                  value={rule.columnName}
                  onChange={(e) => updateRule(rule.id, { columnName: e.target.value })}
                  className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                >
                  {csvData.header.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={rule.type}
                  onChange={(e) => updateRule(rule.id, { type: e.target.value as ValidationRuleType })}
                  className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                >
                  {(Object.entries(VALIDATION_RULE_LABELS) as [ValidationRuleType, string][]).map(
                    ([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    )
                  )}
                </select>

                {rule.type === 'numeric_range' && (
                  <>
                    <input
                      type="number"
                      placeholder="min"
                      value={rule.min ?? ''}
                      onChange={(e) => updateRule(rule.id, { min: e.target.value })}
                      className="w-20 px-2 py-1 border border-slate-200 rounded tabular-nums"
                    />
                    <input
                      type="number"
                      placeholder="max"
                      value={rule.max ?? ''}
                      onChange={(e) => updateRule(rule.id, { max: e.target.value })}
                      className="w-20 px-2 py-1 border border-slate-200 rounded tabular-nums"
                    />
                  </>
                )}

                {(rule.type === 'regex_match' ||
                  rule.type === 'in_set' ||
                  rule.type === 'max_length') && (
                  <input
                    type="text"
                    placeholder={
                      rule.type === 'regex_match'
                        ? '^[A-Z]{2}\\d+$'
                        : rule.type === 'in_set'
                          ? 'Active, Pending, Closed'
                          : 'e.g. 50'
                    }
                    value={rule.param ?? ''}
                    onChange={(e) => updateRule(rule.id, { param: e.target.value })}
                    className="flex-1 min-w-[140px] px-2 py-1 border border-slate-200 rounded font-mono"
                  />
                )}

                <span
                  className={`text-[11px] tabular-nums ml-auto ${
                    fails > 0 ? 'text-amber-700 font-medium' : 'text-emerald-700'
                  }`}
                >
                  {fails} fail
                </span>
                <button
                  type="button"
                  disabled={rules.length === 1}
                  onClick={() => removeRule(rule.id)}
                  className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={addRule}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
          >
            <Plus className="w-3.5 h-3.5" />
            Add validation rule
          </button>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-slate-100">
          <span className="text-[11px] font-medium text-slate-600 block">Action on results</span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'flag', label: 'Add _is_valid & _validation_errors columns' },
                { id: 'keep_valid', label: `Keep valid rows only (${passCount})` },
                { id: 'keep_invalid', label: `Isolate failing rows (${evaluation.failingRowCount})` },
              ] as { id: ValidationAction; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAction(opt.id)}
                className={`px-3 py-1.5 rounded-md border text-xs ${
                  action === opt.id
                    ? 'bg-slate-900 text-white border-slate-900 font-medium'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ModalFooter
        summary={`${rules.length} rule(s) · ${evaluation.failingRowCount} failing`}
        applyLabel="Apply Validation"
        disabled={rules.length === 0}
        onCancel={onClose}
        onApply={() => {
          onApply(applyValidationRules(csvData, rules, action));
          onClose();
        }}
      />
    </ModalFrame>
  );
};

/* ===========================
 * 7. SAMPLE & TRAIN/TEST SPLIT MODAL
 * =========================== */

export const SampleSplitModal: React.FC<{
  csvData: CsvData;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, onClose, onApply }) => {
  const [mode, setMode] = useState<'split' | 'sample'>('split');
  const [sampleType, setSampleType] = useState<'pct' | 'count'>('pct');
  const [sampleValue, setSampleValue] = useState(25);
  const [trainPct, setTrainPct] = useState(70);
  const [valPct, setValPct] = useState(15);
  const [stratifyCol, setStratifyCol] = useState('');
  const [seed, setSeed] = useState(42);
  const [splitColName, setSplitColName] = useState('split');

  const testPct = Math.max(0, 100 - trainPct - valPct);

  const previewResult = useMemo(
    () =>
      applySampleOrSplit(csvData, {
        mode,
        sampleType,
        sampleValue,
        seed,
        stratifyCol,
        trainPct,
        valPct,
        splitColName,
      }),
    [csvData, mode, sampleType, sampleValue, seed, stratifyCol, trainPct, valPct, splitColName]
  );

  return (
    <ModalFrame
      title="Sample & Train/Test Split"
      subtitle="Create reproducible random or stratified samples, or tag rows as train / val / test."
      onClose={onClose}
      wide={false}
    >
      <div className="px-5 py-3 border-b border-slate-100 shrink-0">
        <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200">
          <button
            type="button"
            onClick={() => setMode('split')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              mode === 'split' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Train / Val / Test Split
          </button>
          <button
            type="button"
            onClick={() => setMode('sample')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              mode === 'sample' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Random Sample Rows
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4 text-xs">
        {mode === 'split' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Train %</span>
                <input
                  type="number"
                  min={5}
                  max={95}
                  value={trainPct}
                  onChange={(e) => setTrainPct(Math.max(5, Math.min(95, Number(e.target.value) || 70)))}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Val % (0 = none)</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, 95 - trainPct)}
                  value={valPct}
                  onChange={(e) =>
                    setValPct(Math.max(0, Math.min(95 - trainPct, Number(e.target.value) || 0)))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums"
                />
              </label>
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Test %</span>
                <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md tabular-nums text-slate-700">
                  {testPct}%
                </div>
              </div>
            </div>
            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-slate-600">Split column name</span>
              <input
                type="text"
                value={splitColName}
                onChange={(e) => setSplitColName(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
              />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600">Sample mode</span>
              <select
                value={sampleType}
                onChange={(e) => setSampleType(e.target.value as 'pct' | 'count')}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                <option value="pct">Percentage (%)</option>
                <option value="count">Row count (approx.)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-600">
                {sampleType === 'pct' ? 'Percent to keep' : 'Number of rows'}
              </span>
              <input
                type="number"
                min={1}
                max={sampleType === 'pct' ? 100 : csvData.rows.length}
                value={sampleValue}
                onChange={(e) => setSampleValue(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums"
              />
            </label>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600">
              Stratify by column (optional)
            </span>
            <select
              value={stratifyCol}
              onChange={(e) => setStratifyCol(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
            >
              <option value="">None (simple random)</option>
              {csvData.header.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600">Random seed</span>
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 0)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md tabular-nums font-mono"
            />
          </label>
        </div>

        <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-slate-700">
          {previewResult.description}
        </div>
      </div>

      <ModalFooter
        summary={
          mode === 'sample'
            ? `${previewResult.nextData.rows.length} of ${csvData.rows.length} rows kept`
            : `Seeded split · ${csvData.rows.length} rows tagged`
        }
        applyLabel={mode === 'sample' ? 'Apply Sample' : 'Add Split Column'}
        onCancel={onClose}
        onApply={() => {
          onApply(previewResult);
          onClose();
        }}
      />
    </ModalFrame>
  );
};
