import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Hash,
  Type,
  Calendar,
  ToggleLeft,
  AlertCircle,
} from 'lucide-react';
import type { CsvData, PendingImport } from '../types';
import {
  computeAllProfiles,
  computeDatasetHealth,
  hasWhitespaceIssue,
  isEmptyValue,
  isMissingToken,
} from '../utils/dataProfiler';

interface ImportPreviewProps {
  pendingImport: PendingImport;
  onConfirm: (data: CsvData, fileName: string) => void;
  onCancel: () => void;
}

const PREVIEW_ROW_LIMIT = 25;

const typeIcons = {
  number: Hash,
  date: Calendar,
  boolean: ToggleLeft,
  text: Type,
};

const delimiterLabel = (delimiter?: string) => {
  if (!delimiter) return 'auto';
  if (delimiter === ',') return 'comma (,)';
  if (delimiter === '\t') return 'tab';
  if (delimiter === ';') return 'semicolon (;)';
  if (delimiter === '|') return 'pipe (|)';
  return delimiter;
};

const sourceLabel: Record<PendingImport['source'], string> = {
  file: 'Local File',
  excel: 'Excel Workbook',
  url: 'URL Import',
  drive: 'Google Drive',
  sheets: 'Google Sheets',
  paste: 'Clipboard Paste',
  github: 'GitHub',
  huggingface: 'Hugging Face',
  api: 'REST API',
  dropbox: 'Dropbox',
  sample: 'Sample Dataset',
};

const ImportPreview: React.FC<ImportPreviewProps> = ({
  pendingImport,
  onConfirm,
  onCancel,
}) => {
  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [trimHeaders, setTrimHeaders] = useState(true);
  const [skipMismatchedRows, setSkipMismatchedRows] = useState(true);

  const { structuredData, mismatchedCount, maxWidth } = useMemo(() => {
    const raw = pendingImport.rawRows;
    if (raw.length === 0) {
      return {
        structuredData: { header: [], rows: [] } as CsvData,
        mismatchedCount: 0,
        maxWidth: 0,
      };
    }

    const expectedWidth = raw[0].length;
    let width = expectedWidth;
    raw.forEach((r) => {
      if (r.length > width) width = r.length;
    });

    const rawHeader = hasHeaderRow
      ? raw[0].map((col, idx) => {
          const val = trimHeaders ? col.trim() : col;
          return val === '' ? `col_${idx + 1}` : val;
        })
      : Array.from({ length: expectedWidth }, (_, idx) => `col_${idx + 1}`);

    const bodyRows = hasHeaderRow ? raw.slice(1) : raw;
    let mismatched = 0;

    const rows: string[][] = [];
    bodyRows.forEach((row) => {
      if (row.length !== rawHeader.length) {
        mismatched++;
        if (skipMismatchedRows) return;
        const normalized = Array.from({ length: rawHeader.length }, (_, i) => row[i] ?? '');
        rows.push(normalized);
      } else {
        rows.push(row);
      }
    });

    return {
      structuredData: { header: rawHeader, rows },
      mismatchedCount: mismatched,
      maxWidth: width,
    };
  }, [pendingImport.rawRows, hasHeaderRow, trimHeaders, skipMismatchedRows]);

  const profiles = useMemo(() => computeAllProfiles(structuredData), [structuredData]);
  const health = useMemo(
    () => computeDatasetHealth(structuredData, profiles),
    [structuredData, profiles]
  );

  const previewRows = structuredData.rows.slice(0, PREVIEW_ROW_LIMIT);
  const canOpen = structuredData.header.length > 0;

  const healthTone =
    health.cleanCellPct >= 97
      ? 'text-emerald-700'
      : health.cleanCellPct >= 85
        ? 'text-amber-700'
        : 'text-red-700';

  return (
    <div className="min-h-[calc(100vh-53px)] bg-slate-100 flex flex-col">
      {/* Top Preview Action Strip */}
      <div className="bg-white border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <div className="h-5 w-px bg-slate-200 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 truncate">
              <span className="truncate">{pendingImport.fileName}</span>
              <span className="text-slate-300 font-normal" aria-hidden="true">·</span>
              <span className="text-xs font-normal text-slate-500 whitespace-nowrap">
                {sourceLabel[pendingImport.source]}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums mt-0.5 flex-wrap">
              <span className="font-medium text-slate-800">
                {structuredData.rows.length} rows × {structuredData.header.length} cols
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className={`font-medium ${healthTone}`}>
                {health.cleanCellPct.toFixed(1)}% clean
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>Delimiter: {delimiterLabel(pendingImport.delimiter)}</span>
              {health.missingCells > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-red-600">{health.missingCells} missing</span>
                </>
              )}
              {health.duplicateRows > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-amber-700">
                    {health.duplicateRows} duplicate{health.duplicateRows === 1 ? '' : 's'}
                  </span>
                </>
              )}
              {health.whitespaceCells > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span>{health.whitespaceCells} whitespace</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={!canOpen}
          onClick={() => onConfirm(structuredData, pendingImport.fileName)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open in Workbench</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-grow flex flex-col gap-3 p-4 max-w-[1600px] w-full mx-auto min-h-0">
        {/* Parse Options Bar */}
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hasHeaderRow}
                onChange={(e) => setHasHeaderRow(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>First row is header</span>
            </label>

            <label
              className={`inline-flex items-center gap-2 select-none ${
                hasHeaderRow ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={trimHeaders}
                disabled={!hasHeaderRow}
                onChange={(e) => setTrimHeaders(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>Trim header names</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipMismatchedRows}
                onChange={(e) => setSkipMismatchedRows(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>Skip rows with mismatched column counts</span>
            </label>
          </div>

          {mismatchedCount > 0 && (
            <div className="inline-flex items-center gap-1.5 text-xs text-amber-700">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {mismatchedCount} row{mismatchedCount === 1 ? '' : 's'} had mismatched width (max{' '}
                {maxWidth} cols) — {skipMismatchedRows ? 'skipped' : 'padded with empty cells'}
              </span>
            </div>
          )}
        </div>

        {/* Dataframe Preview Grid */}
        <div className="bg-white border border-slate-200 rounded-lg flex flex-col flex-grow min-h-[340px] max-h-[calc(100vh-215px)] overflow-hidden">
          <div className="px-4 py-2 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-xs text-slate-600 shrink-0">
            <span className="font-semibold text-slate-800">Dataframe preview</span>
            <span className="tabular-nums text-[11px] text-slate-500">
              Showing {previewRows.length} of {structuredData.rows.length} row
              {structuredData.rows.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex-grow overflow-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 sticky top-0 z-20 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-left font-medium text-slate-400 w-12 sticky left-0 bg-slate-50 z-30 border-r border-slate-200/70 tabular-nums">
                    #
                  </th>
                  {structuredData.header.map((col, colIndex) => {
                    const profile = profiles[colIndex];
                    const TypeIcon = profile ? typeIcons[profile.inferredType] : Type;
                    const completeness = profile?.completenessPct ?? 100;
                    const barColor =
                      completeness === 100
                        ? 'bg-emerald-500'
                        : completeness >= 80
                          ? 'bg-amber-400'
                          : 'bg-red-400';

                    return (
                      <th
                        key={`${col}-${colIndex}`}
                        className="px-3 py-2 text-left font-medium whitespace-nowrap border-r border-slate-200/60 align-top"
                      >
                        <div className="flex items-center gap-1.5 text-slate-900 font-semibold">
                          <TypeIcon className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[180px]">{col}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-[10px] font-normal text-slate-500 tabular-nums">
                          <span className="capitalize">{profile?.inferredType ?? 'text'}</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <div className="w-10 h-1 bg-slate-200 rounded-full overflow-hidden shrink-0">
                            <div
                              className={`h-full ${barColor}`}
                              style={{ width: `${Math.max(4, completeness)}%` }}
                            />
                          </div>
                          <span className="font-mono">{completeness.toFixed(0)}%</span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-100">
                {previewRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, structuredData.header.length + 1)}
                      className="px-6 py-12 text-center text-slate-500 text-xs"
                    >
                      No data rows available to preview.
                    </td>
                  </tr>
                ) : (
                  previewRows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2 font-mono tabular-nums text-[11px] text-slate-400 sticky left-0 bg-white border-r border-slate-100">
                        {rowIdx + 1}
                      </td>
                      {row.map((cell, cellIdx) => {
                        const empty = isEmptyValue(cell);
                        const missingTok = isMissingToken(cell);
                        const spaceIssue = !empty && hasWhitespaceIssue(cell);
                        const isNumeric = profiles[cellIdx]?.inferredType === 'number';

                        return (
                          <td
                            key={cellIdx}
                            className={`px-3 py-2 whitespace-nowrap border-r border-slate-50 max-w-[260px] truncate ${
                              isNumeric ? 'text-right font-mono tabular-nums' : 'text-left'
                            } ${
                              empty || missingTok
                                ? 'bg-red-50/40 text-red-500/90 italic'
                                : 'text-slate-800'
                            }`}
                            title={
                              missingTok
                                ? 'Missing value token'
                                : spaceIssue
                                  ? 'Contains leading, trailing, or repeated spaces'
                                  : cell
                            }
                          >
                            {empty ? (
                              <span className="text-red-400/80 text-[11px]">empty</span>
                            ) : spaceIssue ? (
                              <span className="underline decoration-amber-400 decoration-dotted underline-offset-2 whitespace-pre">
                                {cell}
                              </span>
                            ) : (
                              cell
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3 text-[11px] text-slate-500 shrink-0">
            <span>
              Red cells indicate empty values or missing tokens. Dotted underlines highlight extra
              whitespace.
            </span>
            <span className="tabular-nums shrink-0">
              {structuredData.rows.length > PREVIEW_ROW_LIMIT
                ? `+${structuredData.rows.length - PREVIEW_ROW_LIMIT} more rows inside workbench`
                : 'All rows shown'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImportPreview;
