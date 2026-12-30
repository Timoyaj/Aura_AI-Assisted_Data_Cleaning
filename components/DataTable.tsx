import React, { useEffect, useRef, useState } from 'react';
import {
  Hash,
  Type,
  Calendar,
  ToggleLeft,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  CellDiff,
  ColumnProfile,
  CsvData,
  DataViewMode,
  RowFilterMode,
  Suggestion,
} from '../types';
import {
  hasWhitespaceIssue,
  isEmptyValue,
  isMissingToken,
} from '../utils/dataProfiler';
import type { CaseMode } from '../utils/dataCleaner';

interface DataTableProps {
  csvData: CsvData;
  profiles: ColumnProfile[];
  activeColumnIndex: number | null;
  onSelectColumn: (colIndex: number) => void;
  highlightedSuggestion: Suggestion | null;
  duplicateRowSet: Set<number>;
  outlierCellMap: Map<string, boolean>;
  searchQuery: string;
  filterMode: RowFilterMode;
  diffMap: Map<string, CellDiff>;
  changedRowIndices: Set<number>;
  addedColumns: Set<string>;
  viewMode: DataViewMode;
  highlightChanges: boolean;
  readOnly?: boolean;
  // Column menu actions
  onSortColumn: (colIndex: number, dir: 'asc' | 'desc') => void;
  onTrimColumn: (colIndex: number) => void;
  onChangeCase: (colIndex: number, mode: CaseMode) => void;
  onOpenFuzzyCluster: (colIndex: number) => void;
  onOpenFillMissing: (colIndex: number) => void;
  onCleanNumeric: (colIndex: number) => void;
  onStandardizeDates: (colIndex: number) => void;
  onOpenSplitColumn: (colIndex: number) => void;
  onOpenCastType: (colIndex: number) => void;
  onMoveColumn: (colIndex: number, dir: 'left' | 'right') => void;
  onOpenRenameColumn: (colIndex: number) => void;
  onDuplicateColumn: (colIndex: number) => void;
  onDeleteColumn: (colIndex: number) => void;
}

const typeIcons = {
  number: Hash,
  date: Calendar,
  boolean: ToggleLeft,
  text: Type,
};

const DataTable: React.FC<DataTableProps> = ({
  csvData,
  profiles,
  activeColumnIndex,
  onSelectColumn,
  highlightedSuggestion,
  duplicateRowSet,
  outlierCellMap,
  searchQuery,
  filterMode,
  diffMap,
  changedRowIndices,
  addedColumns,
  viewMode,
  highlightChanges,
  readOnly = false,
  onSortColumn,
  onTrimColumn,
  onChangeCase,
  onOpenFuzzyCluster,
  onOpenFillMissing,
  onCleanNumeric,
  onStandardizeDates,
  onOpenSplitColumn,
  onOpenCastType,
  onMoveColumn,
  onOpenRenameColumn,
  onDuplicateColumn,
  onDeleteColumn,
}) => {
  const [openMenuCol, setOpenMenuCol] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const tableWrapRef = useRef<HTMLDivElement>(null);

  const highlightedColIndex = highlightedSuggestion
    ? csvData.header.indexOf(highlightedSuggestion.column_name)
    : -1;
  const highlightedRowIndex = highlightedSuggestion?.row_index;

  useEffect(() => {
    setPage(0);
  }, [searchQuery, filterMode, csvData.rows.length, pageSize]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (tableWrapRef.current && !tableWrapRef.current.contains(e.target as Node)) {
        setOpenMenuCol(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const lowerQuery = searchQuery.trim().toLowerCase();

  const indexedRows = csvData.rows
    .map((row, originalIndex) => ({ row, originalIndex }))
    .filter(({ row, originalIndex }) => {
      if (filterMode === 'changed') {
        if (!changedRowIndices.has(originalIndex)) return false;
      } else if (filterMode === 'missing') {
        const hasMiss = row.some((c) => isEmptyValue(c) || isMissingToken(c));
        if (!hasMiss) return false;
      } else if (filterMode === 'duplicates') {
        if (!duplicateRowSet.has(originalIndex)) return false;
      } else if (filterMode === 'outliers') {
        const hasOutlier = row.some((_, cIdx) => outlierCellMap.has(`${originalIndex}:${cIdx}`));
        if (!hasOutlier) return false;
      }

      if (lowerQuery) {
        return row.some((c) => (c ?? '').toLowerCase().includes(lowerQuery));
      }
      return true;
    });

  const totalPages = Math.max(1, Math.ceil(indexedRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageStart = safePage * pageSize;
  const visibleRows = indexedRows.slice(pageStart, pageStart + pageSize);

  const colAction = (fn: () => void) => {
    setOpenMenuCol(null);
    fn();
  };

  return (
    <div ref={tableWrapRef} className="flex flex-col flex-grow min-h-0">
      <div className="flex-grow overflow-auto">
        <table className="min-w-full divide-y divide-slate-200 text-xs">
          <thead className="bg-slate-50 sticky top-0 z-20 border-b border-slate-200">
            <tr>
              <th className="px-3 py-2 text-left font-medium text-slate-400 w-12 sticky left-0 bg-slate-50 z-30 border-r border-slate-200/70 tabular-nums">
                #
              </th>
              {csvData.header.map((col, colIndex) => {
                const profile = profiles[colIndex];
                const TypeIcon = profile ? typeIcons[profile.inferredType] : Type;
                const isActive = colIndex === activeColumnIndex;
                const isAiCol = colIndex === highlightedColIndex;
                const isAddedCol =
                  !readOnly && (highlightChanges || viewMode === 'diff') && addedColumns.has(col);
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
                    className={`p-0 text-left font-medium whitespace-nowrap align-top border-r border-slate-200/60 relative transition-colors ${
                      isAddedCol
                        ? 'bg-emerald-50/80'
                        : isActive
                          ? 'bg-slate-200/70'
                          : isAiCol
                            ? 'bg-slate-100'
                            : 'bg-slate-50 hover:bg-slate-100/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onSelectColumn(colIndex)}
                        className="text-left min-w-0 flex-grow focus-visible:outline-none"
                      >
                        <div className="flex items-center gap-1.5 text-slate-800 font-semibold">
                          <TypeIcon className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[160px]">{col}</span>
                          {isAddedCol && (
                            <span className="text-[10px] font-medium text-emerald-700">new</span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <div className="w-12 h-1 bg-slate-200 rounded-full overflow-hidden shrink-0">
                            <div
                              className={`h-full ${barColor}`}
                              style={{ width: `${Math.max(4, completeness)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-normal text-slate-500 font-mono tabular-nums">
                            {completeness.toFixed(0)}%
                          </span>
                        </div>
                      </button>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectColumn(colIndex);
                            setOpenMenuCol((prev) => (prev === colIndex ? null : colIndex));
                          }}
                          aria-label={`Column menu for ${col}`}
                          className="p-0.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 shrink-0"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {openMenuCol === colIndex && (
                      <div className="absolute right-1 top-full mt-0.5 w-48 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-50 font-normal">
                        <button
                          type="button"
                          onClick={() => colAction(() => onSortColumn(colIndex, 'asc'))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Sort ascending
                        </button>
                        <button
                          type="button"
                          onClick={() => colAction(() => onSortColumn(colIndex, 'desc'))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Sort descending
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => colAction(() => onTrimColumn(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Trim whitespace
                        </button>
                        <button
                          type="button"
                          onClick={() => colAction(() => onChangeCase(colIndex, 'title'))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Title Case
                        </button>
                        <button
                          type="button"
                          onClick={() => colAction(() => onOpenFuzzyCluster(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Cluster similar values...
                        </button>
                        <button
                          type="button"
                          onClick={() => colAction(() => onOpenFillMissing(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Fill missing values...
                        </button>
                        {profile?.inferredType === 'number' && (
                          <button
                            type="button"
                            onClick={() => colAction(() => onCleanNumeric(colIndex))}
                            className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                          >
                            Clean currency / commas
                          </button>
                        )}
                        {profile?.inferredType === 'date' && (
                          <button
                            type="button"
                            onClick={() => colAction(() => onStandardizeDates(colIndex))}
                            className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                          >
                            Standardize dates (ISO)
                          </button>
                        )}
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => colAction(() => onOpenSplitColumn(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Split column...
                        </button>
                        <button
                          type="button"
                          onClick={() => colAction(() => onOpenCastType(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Cast type...
                        </button>
                        <div className="flex border-y border-slate-100 my-1">
                          <button
                            type="button"
                            disabled={colIndex === 0}
                            onClick={() => colAction(() => onMoveColumn(colIndex, 'left'))}
                            className="flex-1 text-center px-2 py-1.5 text-[11px] text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:cursor-not-allowed"
                          >
                            &larr; Move left
                          </button>
                          <button
                            type="button"
                            disabled={colIndex === csvData.header.length - 1}
                            onClick={() => colAction(() => onMoveColumn(colIndex, 'right'))}
                            className="flex-1 text-center px-2 py-1.5 text-[11px] text-slate-700 hover:bg-slate-100 border-l border-slate-100 disabled:text-slate-300 disabled:cursor-not-allowed"
                          >
                            Move right &rarr;
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => colAction(() => onOpenRenameColumn(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Rename column...
                        </button>
                        <button
                          type="button"
                          onClick={() => colAction(() => onDuplicateColumn(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          Duplicate column
                        </button>
                        <button
                          type="button"
                          onClick={() => colAction(() => onDeleteColumn(colIndex))}
                          className="w-full text-left px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
                        >
                          Delete column
                        </button>
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="bg-white divide-y divide-slate-100">
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={csvData.header.length + 1}
                  className="px-6 py-12 text-center text-slate-500 text-xs"
                >
                  No rows match your current search or filter.
                </td>
              </tr>
            ) : (
              visibleRows.map(({ row, originalIndex }) => {
                const isDup = duplicateRowSet.has(originalIndex);
                const isAiRow = originalIndex === highlightedRowIndex;

                return (
                  <tr
                    key={originalIndex}
                    className={`transition-colors ${
                      isAiRow
                        ? 'bg-slate-100'
                        : isDup
                          ? 'bg-amber-50/50 hover:bg-amber-50/80'
                          : 'hover:bg-slate-50/90'
                    }`}
                  >
                    <td
                      className={`px-3 py-2 font-mono tabular-nums text-[11px] sticky left-0 z-10 border-r border-slate-100 ${
                        isDup
                          ? 'bg-amber-50/90 text-amber-700 font-medium'
                          : isAiRow
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-white text-slate-400'
                      }`}
                      title={isDup ? 'Duplicate row' : undefined}
                    >
                      {originalIndex + 1}
                    </td>
                    {row.map((cell, cellIndex) => {
                      const cellKey = `${originalIndex}:${cellIndex}`;
                      const cellDiff = !readOnly ? diffMap.get(cellKey) : undefined;
                      const showChangedStyle = Boolean(cellDiff && (highlightChanges || viewMode === 'diff'));
                      const isAddedCell =
                        !readOnly &&
                        (highlightChanges || viewMode === 'diff') &&
                        addedColumns.has(csvData.header[cellIndex]);
                      const empty = isEmptyValue(cell);
                      const missingTok = isMissingToken(cell);
                      const spaceIssue = !empty && hasWhitespaceIssue(cell);
                      const isOutlier = outlierCellMap.has(cellKey);
                      const isNumericCol = profiles[cellIndex]?.inferredType === 'number';
                      const isAiCell =
                        !readOnly &&
                        cellIndex === highlightedColIndex &&
                        originalIndex === highlightedRowIndex;
                      const isActiveCol = cellIndex === activeColumnIndex;

                      const tooltip = cellDiff
                        ? `Before: ${cellDiff.before === '' ? '(empty)' : JSON.stringify(cellDiff.before)} → After: ${cellDiff.after === '' ? '(empty)' : JSON.stringify(cellDiff.after)}`
                        : isOutlier
                          ? 'Statistical IQR outlier'
                          : missingTok
                            ? 'Missing value token'
                            : spaceIssue
                              ? 'Contains leading, trailing, or repeated spaces'
                              : cell;

                      return (
                        <td
                          key={cellIndex}
                          onClick={() => onSelectColumn(cellIndex)}
                          className={`px-3 py-2 whitespace-nowrap cursor-pointer border-r border-slate-50 ${
                            viewMode === 'diff' && cellDiff ? 'max-w-[360px]' : 'max-w-[260px]'
                          } truncate ${
                            isNumericCol ? 'text-right font-mono tabular-nums' : 'text-left'
                          } ${
                            isAiCell
                              ? 'ring-2 ring-slate-900 ring-inset bg-slate-100'
                              : showChangedStyle
                                ? viewMode === 'diff'
                                  ? 'bg-emerald-50/40 shadow-[inset_2px_0_0_0_#10b981]'
                                  : 'bg-emerald-50/75 text-emerald-950 font-medium shadow-[inset_2px_0_0_0_#10b981]'
                                : isAddedCell
                                  ? 'bg-emerald-50/30'
                                  : isOutlier
                                    ? 'bg-amber-50 text-amber-900 font-medium'
                                    : empty || missingTok
                                      ? 'bg-red-50/40 text-red-500/90 italic'
                                      : isActiveCol
                                        ? 'bg-slate-50/70'
                                        : ''
                          }`}
                          title={tooltip}
                        >
                          {viewMode === 'diff' && cellDiff ? (
                            <span className="inline-flex items-center gap-1.5 max-w-full">
                              <span className="line-through text-red-700/80 bg-red-50 px-1 rounded-sm truncate max-w-[140px]">
                                {cellDiff.before === '' ? 'empty' : cellDiff.before}
                              </span>
                              <span className="text-slate-400 shrink-0">&rarr;</span>
                              <span className="font-semibold text-emerald-800 bg-emerald-100/70 px-1 rounded-sm truncate max-w-[160px]">
                                {cellDiff.after === '' ? 'empty' : cellDiff.after}
                              </span>
                            </span>
                          ) : empty ? (
                            <span
                              className={`text-[11px] ${
                                showChangedStyle ? 'text-emerald-700 italic' : 'text-red-400/80'
                              }`}
                            >
                              empty
                            </span>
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
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3 text-xs text-slate-600 shrink-0">
        <div className="flex items-center gap-3 tabular-nums">
          <span>
            {readOnly && (
              <span className="font-semibold text-slate-700 mr-2">Original snapshot ·</span>
            )}
            {indexedRows.length === 0
              ? '0 rows'
              : `Showing ${pageStart + 1}–${Math.min(pageStart + pageSize, indexedRows.length)} of ${indexedRows.length} rows`}
            {indexedRows.length !== csvData.rows.length && (
              <span className="text-slate-400"> (filtered from {csvData.rows.length})</span>
            )}
          </span>
          <label className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <span>Rows/page</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="px-1.5 py-0.5 border border-slate-200 rounded bg-white text-slate-700 text-[11px] font-mono"
            >
              {[50, 100, 250, 500].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums text-[11px] px-1">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default DataTable;