import React, { useEffect, useMemo, useState } from 'react';
import { X, Plus, Trash2, AlertCircle } from 'lucide-react';
import type {
  AggFunction,
  CleaningResult,
  ConditionalRule,
  CsvData,
  FilterAction,
  FilterLogic,
  FilterOperator,
  FilterRule,
  GroupAggSpec,
} from '../types';
import {
  FILTER_OPERATOR_LABELS,
  addBinnedColumn,
  addCalculatedColumn,
  addConditionalColumn,
  applyRuleFilter,
  assignBinLabel,
  computeBinEdges,
  evaluateConditionalOnRow,
  evaluateFormulaOnRow,
  groupBySummarize,
  pivotWider,
  rowMatchesFilterRules,
  unpivotLonger,
  validateFormulaSyntax,
} from '../utils/wranglingEngine';
import { parseNumericValue } from '../utils/dataProfiler';

const AGG_OPTIONS: { value: AggFunction; label: string }[] = [
  { value: 'count', label: 'Count' },
  { value: 'sum', label: 'Sum' },
  { value: 'mean', label: 'Mean' },
  { value: 'median', label: 'Median' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'std', label: 'Std Dev' },
  { value: 'nunique', label: 'Unique Count' },
];

const OPERATOR_OPTIONS = Object.entries(FILTER_OPERATOR_LABELS) as [FilterOperator, string][];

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
    <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
      <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
        <span className="font-semibold text-slate-800">Live preview</span>
        <span>
          {data.rows.length} row{data.rows.length === 1 ? '' : 's'} × {data.header.length} col
          {data.header.length === 1 ? '' : 's'}
          {data.rows.length > limit ? ` (showing first ${limit})` : ''}
        </span>
      </div>
      <div className="overflow-x-auto max-h-48">
        <table className="min-w-full divide-y divide-slate-200 text-xs">
          <thead className="bg-slate-50 sticky top-0">
            <tr>
              {data.header.map((h, i) => (
                <th
                  key={`${h}-${i}`}
                  className="px-3 py-1.5 text-left font-semibold text-slate-700 whitespace-nowrap border-r border-slate-100"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, data.header.length)}
                  className="px-3 py-4 text-center text-slate-400"
                >
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-1.5 text-slate-700 whitespace-nowrap max-w-[200px] truncate border-r border-slate-50 font-mono text-[11px]"
                    >
                      {cell === '' ? <span className="text-slate-300 italic">empty</span> : cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ===========================
 * 1. GROUP BY & SUMMARIZE MODAL
 * =========================== */

export const GroupByModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, onClose, onApply }) => {
  const defaultGroup = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const defaultAggCol =
    csvData.header.find((c) => c !== defaultGroup) ?? csvData.header[0] ?? '';

  const [groupCols, setGroupCols] = useState<string[]>(defaultGroup ? [defaultGroup] : []);
  const [aggs, setAggs] = useState<(GroupAggSpec & { id: string })[]>([
    { id: 'agg-1', columnName: defaultAggCol, fn: 'count', alias: '' },
  ]);

  const toggleGroupCol = (col: string) => {
    setGroupCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const addAgg = () => {
    setAggs((prev) => [
      ...prev,
      {
        id: `agg-${Date.now()}`,
        columnName: csvData.header[0] ?? '',
        fn: 'mean',
        alias: '',
      },
    ]);
  };

  const updateAgg = (id: string, patch: Partial<GroupAggSpec>) => {
    setAggs((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const removeAgg = (id: string) => {
    setAggs((prev) => (prev.length > 1 ? prev.filter((a) => a.id !== id) : prev));
  };

  const previewResult = useMemo(
    () =>
      groupBySummarize(
        csvData,
        groupCols,
        aggs.map(({ columnName, fn, alias }) => ({ columnName, fn, alias }))
      ),
    [csvData, groupCols, aggs]
  );

  return (
    <ModalFrame
      title="Group By & Summarize"
      subtitle="Aggregate rows into summary metrics (reversible with Undo)."
      onClose={onClose}
    >
      <div className="p-5 overflow-y-auto space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-800 mb-1.5">
            Group by columns
          </label>
          <div className="flex flex-wrap gap-1.5">
            {csvData.header.map((col) => {
              const active = groupCols.includes(col);
              return (
                <button
                  key={col}
                  type="button"
                  onClick={() => toggleGroupCol(col)}
                  className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {col}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            Leave empty to compute a single overall summary row.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-800">Aggregations</label>
            <button
              type="button"
              onClick={addAgg}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add metric</span>
            </button>
          </div>

          <div className="space-y-2">
            {aggs.map((agg) => (
              <div key={agg.id} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={agg.fn}
                  onChange={(e) => updateAgg(agg.id, { fn: e.target.value as AggFunction })}
                  className="col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {AGG_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  value={agg.columnName}
                  onChange={(e) => updateAgg(agg.id, { columnName: e.target.value })}
                  className="col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {csvData.header.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={agg.alias ?? ''}
                  onChange={(e) => updateAgg(agg.id, { alias: e.target.value })}
                  placeholder={`${agg.columnName}_${agg.fn}`}
                  className="col-span-4 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  disabled={aggs.length <= 1}
                  onClick={() => removeAgg(agg.id)}
                  aria-label="Remove metric"
                  className="col-span-1 p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 justify-self-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <PreviewTable data={previewResult.nextData} />
      </div>

      <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-white"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onApply(previewResult);
            onClose();
          }}
          className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
        >
          Apply Summary Table
        </button>
      </div>
    </ModalFrame>
  );
};

/* ===========================
 * 2. PIVOT & UNPIVOT MODAL
 * =========================== */

export const PivotModal: React.FC<{
  csvData: CsvData;
  initialMode: 'pivot' | 'unpivot';
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialMode, onClose, onApply }) => {
  const [mode, setMode] = useState<'pivot' | 'unpivot'>(initialMode);

  // Pivot state (long -> wide)
  const [indexCols, setIndexCols] = useState<string[]>(
    csvData.header[0] ? [csvData.header[0]] : []
  );
  const [pivotCol, setPivotCol] = useState<string>(csvData.header[1] ?? csvData.header[0] ?? '');
  const [valueCol, setValueCol] = useState<string>(csvData.header[2] ?? csvData.header[0] ?? '');
  const [aggFn, setAggFn] = useState<AggFunction>('sum');
  const [fillEmpty, setFillEmpty] = useState('0');

  // Unpivot / Melt state (wide -> long)
  const [idCols, setIdCols] = useState<string[]>(csvData.header[0] ? [csvData.header[0]] : []);
  const [valueCols, setValueCols] = useState<string[]>(csvData.header.slice(1, 3));
  const [variableName, setVariableName] = useState('metric');
  const [valueName, setValueName] = useState('value');

  const toggleInList = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    col: string
  ) => {
    setter(list.includes(col) ? list.filter((c) => c !== col) : [...list, col]);
  };

  const previewResult = useMemo(() => {
    if (mode === 'pivot') {
      return pivotWider(csvData, indexCols, pivotCol, valueCol, aggFn, fillEmpty);
    }
    return unpivotLonger(csvData, idCols, valueCols, variableName, valueName);
  }, [mode, csvData, indexCols, pivotCol, valueCol, aggFn, fillEmpty, idCols, valueCols, variableName, valueName]);

  const canApply =
    mode === 'pivot'
      ? Boolean(pivotCol && valueCol && previewResult.nextData.header.length > 0)
      : valueCols.length > 0;

  return (
    <ModalFrame
      title="Pivot & Unpivot (Reshape)"
      subtitle="Convert between long and wide table shapes with a live preview."
      onClose={onClose}
    >
      <div className="px-5 pt-3 border-b border-slate-200 bg-slate-50/50 flex items-center gap-1 shrink-0">
        {(
          [
            { id: 'pivot', label: 'Pivot (Long → Wide)' },
            { id: 'unpivot', label: 'Unpivot / Melt (Wide → Long)' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              mode === tab.id
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="p-5 overflow-y-auto space-y-4">
        {mode === 'pivot' ? (
          <>
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Row index columns
              </label>
              <div className="flex flex-wrap gap-1.5">
                {csvData.header.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => toggleInList(indexCols, setIndexCols, col)}
                    className={`px-2.5 py-1 text-xs rounded border ${
                      indexCols.includes(col)
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Column headers from
                </label>
                <select
                  value={pivotCol}
                  onChange={(e) => setPivotCol(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {csvData.header.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Values from</label>
                <select
                  value={valueCol}
                  onChange={(e) => setValueCol(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {csvData.header.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Aggregation</label>
                <select
                  value={aggFn}
                  onChange={(e) => setAggFn(e.target.value as AggFunction)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {AGG_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Fill empty cells
                </label>
                <input
                  type="text"
                  value={fillEmpty}
                  onChange={(e) => setFillEmpty(e.target.value)}
                  placeholder="Leave blank or 0"
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Keep as ID columns
              </label>
              <div className="flex flex-wrap gap-1.5">
                {csvData.header.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => toggleInList(idCols, setIdCols, col)}
                    className={`px-2.5 py-1 text-xs rounded border ${
                      idCols.includes(col)
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Columns to unpivot into rows
              </label>
              <div className="flex flex-wrap gap-1.5">
                {csvData.header.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => toggleInList(valueCols, setValueCols, col)}
                    className={`px-2.5 py-1 text-xs rounded border ${
                      valueCols.includes(col)
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Variable column name
                </label>
                <input
                  type="text"
                  value={variableName}
                  onChange={(e) => setVariableName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Value column name
                </label>
                <input
                  type="text"
                  value={valueName}
                  onChange={(e) => setValueName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </>
        )}

        <PreviewTable
          data={previewResult.nextData}
          emptyLabel={mode === 'unpivot' ? 'Select at least one column to unpivot.' : 'No preview rows.'}
        />
      </div>

      <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-white"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!canApply}
          onClick={() => {
            onApply(previewResult);
            onClose();
          }}
          className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
        >
          {mode === 'pivot' ? 'Apply Pivot' : 'Apply Unpivot'}
        </button>
      </div>
    </ModalFrame>
  );
};

/* ===========================
 * 3. RULE-BASED FILTER MODAL
 * =========================== */

export const RuleFilterModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [logic, setLogic] = useState<FilterLogic>('AND');
  const [rules, setRules] = useState<FilterRule[]>([
    { id: 'r-1', columnName: defaultCol, operator: 'contains', value: '' },
  ]);

  const addRule = () => {
    setRules((prev) => [
      ...prev,
      { id: `r-${Date.now()}`, columnName: defaultCol, operator: 'equals', value: '' },
    ]);
  };

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRule = (id: string) => {
    setRules((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const matchedRows = useMemo(
    () => csvData.rows.filter((row) => rowMatchesFilterRules(row, csvData.header, rules, logic)),
    [csvData, rules, logic]
  );

  const runAction = (action: FilterAction) => {
    onApply(applyRuleFilter(csvData, rules, logic, action));
    onClose();
  };

  return (
    <ModalFrame
      title="Rule-Based Filter"
      subtitle="Combine AND / OR conditions to permanently keep or drop matching rows."
      onClose={onClose}
    >
      <div className="p-5 overflow-y-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md">
            {(['AND', 'OR'] as FilterLogic[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLogic(l)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  logic === l ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                {l === 'AND' ? 'Match ALL (AND)' : 'Match ANY (OR)'}
              </button>
            ))}
          </div>

          <span className="text-xs font-medium text-slate-700 tabular-nums">
            <span className="font-semibold text-slate-900">{matchedRows.length}</span> of{' '}
            {csvData.rows.length} rows match
          </span>
        </div>

        <div className="space-y-2">
          {rules.map((rule, idx) => {
            const hideValue = rule.operator === 'is_empty' || rule.operator === 'is_not_empty';
            return (
              <div key={rule.id} className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-1 text-[11px] font-semibold text-slate-400 text-right">
                  {idx === 0 ? 'IF' : logic}
                </span>
                <select
                  value={rule.columnName}
                  onChange={(e) => updateRule(rule.id, { columnName: e.target.value })}
                  className="col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {csvData.header.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={rule.operator}
                  onChange={(e) =>
                    updateRule(rule.id, { operator: e.target.value as FilterOperator })
                  }
                  className="col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {OPERATOR_OPTIONS.map(([op, label]) => (
                    <option key={op} value={op}>
                      {label}
                    </option>
                  ))}
                </select>
                <div className="col-span-3">
                  {!hideValue && (
                    <input
                      type="text"
                      value={rule.value}
                      onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                      placeholder="Value..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                  )}
                </div>
                <button
                  type="button"
                  disabled={rules.length <= 1}
                  onClick={() => removeRule(rule.id)}
                  aria-label="Remove rule"
                  className="col-span-1 p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 justify-self-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={addRule}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 pt-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add condition</span>
          </button>
        </div>

        <PreviewTable
          data={{ header: csvData.header, rows: matchedRows }}
          limit={5}
          emptyLabel="No rows match these conditions."
        />
      </div>

      <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-white"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={matchedRows.length === 0}
          onClick={() => runAction('drop')}
          className="px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-40"
        >
          Drop {matchedRows.length} matching
        </button>
        <button
          type="button"
          disabled={matchedRows.length === csvData.rows.length}
          onClick={() => runAction('keep')}
          className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
        >
          Keep only {matchedRows.length} matching
        </button>
      </div>
    </ModalFrame>
  );
};

/* ===========================
 * 4. CALCULATED / CONDITIONAL / BINNING MODAL
 * =========================== */

const FORMULA_HELPERS = [
  'round(',
  'abs(',
  'min(',
  'max(',
  'upper(',
  'lower(',
  'trim(',
  'concat(',
  'coalesce(',
  'days_between(',
];

export const CalculatedColumnModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  initialTab: 'formula' | 'conditional' | 'bin';
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, initialTab, onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [tab, setTab] = useState<'formula' | 'conditional' | 'bin'>(initialTab);
  const [newColName, setNewColName] = useState(
    initialTab === 'bin' ? `${defaultCol}_bin` : initialTab === 'conditional' ? `${defaultCol}_tier` : 'calculated'
  );

  // Formula state
  const [formula, setFormula] = useState(`[${defaultCol}]`);

  // Conditional state
  const [condRules, setCondRules] = useState<ConditionalRule[]>([
    { id: 'c-1', columnName: defaultCol, operator: 'gte', value: '50', output: 'High' },
  ]);
  const [elseValue, setElseValue] = useState('Low');

  // Binning state
  const [binSourceCol, setBinSourceCol] = useState(defaultCol);
  const [binMode, setBinMode] = useState<'equal_width' | 'custom'>('equal_width');
  const [binCount, setBinCount] = useState(4);
  const [customEdgesText, setCustomEdgesText] = useState('0, 25, 50, 75, 100');

  const formulaValidation = useMemo(
    () => validateFormulaSyntax(formula, csvData.header),
    [formula, csvData.header]
  );

  const binEdges = useMemo(
    () => computeBinEdges(csvData, binSourceCol, binMode, binCount, customEdgesText),
    [csvData, binSourceCol, binMode, binCount, customEdgesText]
  );

  const previewRows = useMemo(() => {
    const sample = csvData.rows.slice(0, 6);
    if (tab === 'formula') {
      return {
        header: ['Row', newColName.trim() || 'calculated'],
        rows: sample.map((r, i) => [
          `#${i + 1}`,
          formulaValidation.valid ? evaluateFormulaOnRow(formula, r, csvData.header) : '',
        ]),
      };
    }
    if (tab === 'conditional') {
      return {
        header: ['Row', newColName.trim() || 'conditional'],
        rows: sample.map((r, i) => [
          `#${i + 1}`,
          evaluateConditionalOnRow(r, csvData.header, condRules, elseValue),
        ]),
      };
    }
    const cIdx = csvData.header.indexOf(binSourceCol);
    return {
      header: ['Row', binSourceCol, newColName.trim() || `${binSourceCol}_bin`],
      rows: sample.map((r, i) => {
        const raw = cIdx !== -1 ? r[cIdx] ?? '' : '';
        const n = parseNumericValue(raw);
        return [`#${i + 1}`, raw, n !== null ? assignBinLabel(n, binEdges) : ''];
      }),
    };
  }, [tab, csvData, newColName, formula, formulaValidation.valid, condRules, elseValue, binSourceCol, binEdges]);

  const canApply =
    tab === 'formula'
      ? Boolean(newColName.trim() && formulaValidation.valid)
      : tab === 'conditional'
        ? Boolean(newColName.trim() && condRules.length > 0)
        : Boolean(newColName.trim() && binEdges.length >= 2);

  const handleApply = () => {
    if (tab === 'formula') {
      onApply(addCalculatedColumn(csvData, newColName, formula));
    } else if (tab === 'conditional') {
      onApply(addConditionalColumn(csvData, newColName, condRules, elseValue));
    } else {
      onApply(addBinnedColumn(csvData, binSourceCol, newColName, binEdges));
    }
    onClose();
  };

  return (
    <ModalFrame
      title="Derived & Conditional Columns"
      subtitle="Create calculated formulas, IF/ELSE categorizations, or numeric buckets safely."
      onClose={onClose}
    >
      <div className="px-5 pt-3 border-b border-slate-200 bg-slate-50/50 flex items-center gap-1 shrink-0">
        {(
          [
            { id: 'formula', label: 'Formula' },
            { id: 'conditional', label: 'Conditional (IF / ELSE)' },
            { id: 'bin', label: 'Numeric Bins' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === t.id
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="p-5 overflow-y-auto space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">New column name</label>
          <input
            type="text"
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            placeholder="new_column"
            className="w-full sm:w-72 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          />
        </div>

        {tab === 'formula' && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expression (supports +, -, *, /, %, strings, and helper functions)
              </label>
              <input
                type="text"
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                placeholder="round([price] * 1.1, 2)"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              />
              {!formulaValidation.valid && (
                <div className="mt-1.5 text-xs text-red-600 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{formulaValidation.error}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500">Insert column:</div>
              <div className="flex flex-wrap gap-1">
                {csvData.header.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setFormula((prev) => `${prev}[${col}]`)}
                    className="px-2 py-0.5 text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded"
                  >
                    [{col}]
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500">Functions:</div>
              <div className="flex flex-wrap gap-1">
                {FORMULA_HELPERS.map((fn) => (
                  <button
                    key={fn}
                    type="button"
                    onClick={() => setFormula((prev) => `${prev}${fn}`)}
                    className="px-2 py-0.5 text-[11px] font-mono bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 rounded"
                  >
                    {fn})
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'conditional' && (
          <div className="space-y-2.5">
            {condRules.map((rule, idx) => {
              const hideVal = rule.operator === 'is_empty' || rule.operator === 'is_not_empty';
              return (
                <div key={rule.id} className="grid grid-cols-12 gap-2 items-center">
                  <span className="col-span-1 text-[10px] font-semibold text-slate-400 text-right">
                    {idx === 0 ? 'IF' : 'ELIF'}
                  </span>
                  <select
                    value={rule.columnName}
                    onChange={(e) =>
                      setCondRules((prev) =>
                        prev.map((r) => (r.id === rule.id ? { ...r, columnName: e.target.value } : r))
                      )
                    }
                    className="col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {csvData.header.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={rule.operator}
                    onChange={(e) =>
                      setCondRules((prev) =>
                        prev.map((r) =>
                          r.id === rule.id
                            ? { ...r, operator: e.target.value as FilterOperator }
                            : r
                        )
                      )
                    }
                    className="col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {OPERATOR_OPTIONS.map(([op, label]) => (
                      <option key={op} value={op}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <div className="col-span-2">
                    {!hideVal && (
                      <input
                        type="text"
                        value={rule.value}
                        onChange={(e) =>
                          setCondRules((prev) =>
                            prev.map((r) => (r.id === rule.id ? { ...r, value: e.target.value } : r))
                          )
                        }
                        placeholder="Value"
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    )}
                  </div>
                  <input
                    type="text"
                    value={rule.output}
                    onChange={(e) =>
                      setCondRules((prev) =>
                        prev.map((r) => (r.id === rule.id ? { ...r, output: e.target.value } : r))
                      )
                    }
                    placeholder="THEN output"
                    className="col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    disabled={condRules.length <= 1}
                    onClick={() =>
                      setCondRules((prev) =>
                        prev.length > 1 ? prev.filter((r) => r.id !== rule.id) : prev
                      )
                    }
                    aria-label="Remove rule"
                    className="col-span-1 p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 justify-self-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  setCondRules((prev) => [
                    ...prev,
                    {
                      id: `c-${Date.now()}`,
                      columnName: defaultCol,
                      operator: 'equals',
                      value: '',
                      output: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add rule</span>
              </button>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <span className="font-medium text-slate-500">ELSE:</span>
                <input
                  type="text"
                  value={elseValue}
                  onChange={(e) => setElseValue(e.target.value)}
                  className="w-40 px-2.5 py-1 text-xs border border-slate-300 rounded-md"
                />
              </label>
            </div>
          </div>
        )}

        {tab === 'bin' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Source numeric column
                </label>
                <select
                  value={binSourceCol}
                  onChange={(e) => {
                    setBinSourceCol(e.target.value);
                    setNewColName(`${e.target.value}_bin`);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {csvData.header.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bin mode</label>
                <select
                  value={binMode}
                  onChange={(e) => setBinMode(e.target.value as 'equal_width' | 'custom')}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="equal_width">Equal-width bins</option>
                  <option value="custom">Custom cut points</option>
                </select>
              </div>
              <div>
                {binMode === 'equal_width' ? (
                  <>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Number of bins
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={20}
                      value={binCount}
                      onChange={(e) => setBinCount(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                    />
                  </>
                ) : (
                  <>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Cut points (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={customEdgesText}
                      onChange={(e) => setCustomEdgesText(e.target.value)}
                      placeholder="0, 18, 35, 65, 100"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                    />
                  </>
                )}
              </div>
            </div>
            {binEdges.length >= 2 && (
              <div className="text-[11px] text-slate-500 font-mono">
                Edges: [{binEdges.join(', ')}]
              </div>
            )}
          </div>
        )}

        <PreviewTable data={previewRows} limit={6} />
      </div>

      <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-white"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!canApply}
          onClick={handleApply}
          className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
        >
          Add Column
        </button>
      </div>
    </ModalFrame>
  );
};
