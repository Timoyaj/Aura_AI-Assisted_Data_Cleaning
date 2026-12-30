import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  Download,
  ArrowUp,
  ArrowDown,
  Search,
  RotateCcw,
} from 'lucide-react';
import type { CleaningResult, ColumnProfile, CsvData } from '../types';
import {
  buildDataDictionary,
  cleanColumnNames,
  coalesceColumns,
  completeMissingCombinations,
  computeCorrelationMatrix,
  computeQualityAlerts,
  fillAndInterpolate,
  promoteRowToHeader,
  recodeColumnValues,
  removeEmptyRowsAndCols,
  transposeDataset,
  type GapFillMethod,
  type NameCaseStyle,
  type QualityAlert,
} from '../utils/proWranglingEngine';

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
          wide ? 'max-w-4xl' : 'max-w-2xl'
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
  applyLabel?: string;
  disabled?: boolean;
  onCancel: () => void;
  onApply?: () => void;
}> = ({ summary, applyLabel, disabled, onCancel, onApply }) => (
  <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
    <span className="text-xs text-slate-600 tabular-nums truncate">{summary}</span>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onCancel}
        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
      >
        {onApply ? 'Cancel' : 'Close'}
      </button>
      {onApply && applyLabel && (
        <button
          type="button"
          disabled={disabled}
          onClick={onApply}
          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
        >
          {applyLabel}
        </button>
      )}
    </div>
  </div>
);

function downloadText(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* =====================================================
 * 1. INSIGHTS: ALERTS, CORRELATIONS & DATA DICTIONARY
 * ===================================================== */

function corrCellStyle(val: number | null): string {
  if (val === null) return 'bg-slate-50 text-slate-300';
  const abs = Math.abs(val);
  if (val > 0) {
    if (abs >= 0.75) return 'bg-emerald-700 text-white';
    if (abs >= 0.5) return 'bg-emerald-500 text-white';
    if (abs >= 0.25) return 'bg-emerald-100 text-emerald-900';
    return 'bg-emerald-50/60 text-slate-700';
  }
  if (abs >= 0.75) return 'bg-rose-700 text-white';
  if (abs >= 0.5) return 'bg-rose-500 text-white';
  if (abs >= 0.25) return 'bg-rose-100 text-rose-900';
  return 'bg-rose-50/60 text-slate-700';
}

export const InsightsAlertsModal: React.FC<{
  fileName: string;
  csvData: CsvData;
  profiles: ColumnProfile[];
  initialTab?: 'alerts' | 'corr' | 'dict';
  onClose: () => void;
  onQuickFix: (alert: QualityAlert) => void;
}> = ({ fileName, csvData, profiles, initialTab = 'alerts', onClose, onQuickFix }) => {
  const [tab, setTab] = useState<'alerts' | 'corr' | 'dict'>(initialTab);
  const [corrMethod, setCorrMethod] = useState<'pearson' | 'spearman'>('pearson');
  const [selectedPair, setSelectedPair] = useState<{ i: number; j: number } | null>(null);

  const alerts = useMemo(() => computeQualityAlerts(csvData, profiles), [csvData, profiles]);
  const corr = useMemo(
    () => computeCorrelationMatrix(csvData, profiles, corrMethod),
    [csvData, profiles, corrMethod]
  );
  const dictRows = useMemo(() => buildDataDictionary(csvData, profiles), [csvData, profiles]);

  const highCount = alerts.filter((a) => a.severity === 'high').length;
  const medCount = alerts.filter((a) => a.severity === 'medium').length;

  const exportMarkdown = () => {
    const base = (fileName || 'dataset').replace(/\.csv$/i, '');
    const lines = [
      `# Data Dictionary — ${fileName}`,
      '',
      `Rows: ${csvData.rows.length} · Columns: ${csvData.header.length}`,
      '',
      '| Column | Type | Filled | Missing | Unique | Skewness | Summary |',
      '| --- | --- | ---: | ---: | ---: | ---: | --- |',
      ...dictRows.map(
        (r) =>
          `| \`${r.column}\` | ${r.type} | ${r.completenessPct} | ${r.missingCount} | ${r.uniqueCount} | ${r.skewness} | ${r.summary} |`
      ),
    ];
    downloadText(lines.join('\n'), `${base}_dictionary.md`, 'text/markdown;charset=utf-8;');
  };

  const exportDictCsv = () => {
    const base = (fileName || 'dataset').replace(/\.csv$/i, '');
    const esc = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [
      ['column', 'type', 'completeness_pct', 'missing_count', 'unique_count', 'skewness', 'summary'],
      ...dictRows.map((r) => [
        r.column,
        r.type,
        r.completenessPct,
        r.missingCount,
        r.uniqueCount,
        r.skewness,
        r.summary,
      ]),
    ];
    downloadText(
      rows.map((r) => r.map(esc).join(',')).join('\n'),
      `${base}_dictionary.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  return (
    <ModalFrame
      title="Data Quality Insights & Correlations"
      subtitle="Automated anomaly alerts, skewness checks, Pearson/Spearman correlation matrix, and exportable data dictionary."
      onClose={onClose}
    >
      <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200">
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className={`px-3 py-1 text-xs font-medium rounded tabular-nums ${
              tab === 'alerts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Quality Alerts ({alerts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('corr')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'corr' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Correlation Matrix
          </button>
          <button
            type="button"
            onClick={() => setTab('dict')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'dict' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Data Dictionary
          </button>
        </div>

        {tab === 'corr' && (
          <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200 text-[11px]">
            <button
              type="button"
              onClick={() => setCorrMethod('pearson')}
              className={`px-2.5 py-1 rounded font-medium ${
                corrMethod === 'pearson' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Pearson (r)
            </button>
            <button
              type="button"
              onClick={() => setCorrMethod('spearman')}
              className={`px-2.5 py-1 rounded font-medium ${
                corrMethod === 'spearman' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Spearman (ρ)
            </button>
          </div>
        )}

        {tab === 'dict' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportMarkdown}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded hover:bg-slate-50 text-slate-700"
            >
              <Download className="w-3 h-3" />
              Markdown (.md)
            </button>
            <button
              type="button"
              onClick={exportDictCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded hover:bg-slate-50 text-slate-700"
            >
              <Download className="w-3 h-3" />
              CSV (.csv)
            </button>
          </div>
        )}
      </div>

      <div className="p-5 overflow-y-auto text-xs flex-grow">
        {tab === 'alerts' && (
          <div className="space-y-2">
            {alerts.length === 0 ? (
              <div className="py-12 flex flex-col items-center gap-2 text-emerald-700">
                <CheckCircle2 className="w-8 h-8" />
                <div className="font-semibold text-sm">No automated quality warnings detected</div>
                <p className="text-xs text-slate-500">
                  No duplicates, constant columns, high missingness, or severe skewness found.
                </p>
              </div>
            ) : (
              alerts.map((alert) => {
                const tone =
                  alert.severity === 'high'
                    ? 'border-red-200 bg-red-50/40'
                    : alert.severity === 'medium'
                      ? 'border-amber-200 bg-amber-50/40'
                      : 'border-slate-200 bg-white';
                return (
                  <div
                    key={alert.id}
                    className={`px-3.5 py-2.5 rounded-md border flex items-center justify-between gap-3 ${tone}`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {alert.severity === 'high' ? (
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      ) : alert.severity === 'medium' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                          <span>{alert.title}</span>
                          {alert.metric && (
                            <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                              {alert.metric}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">{alert.detail}</div>
                      </div>
                    </div>
                    {alert.actionKind && alert.actionLabel && (
                      <button
                        type="button"
                        onClick={() => onQuickFix(alert)}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded text-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors whitespace-nowrap shrink-0"
                      >
                        {alert.actionLabel}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'corr' && (
          <div className="space-y-3">
            {corr.columns.length < 2 ? (
              <div className="py-10 text-center text-slate-500">
                Need at least 2 numeric columns to compute a correlation matrix.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-[11px] border-collapse">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-2.5 py-2 text-left font-semibold text-slate-600 border-b border-r border-slate-200" />
                        {corr.columns.map((c) => (
                          <th
                            key={c}
                            className="px-2 py-2 font-semibold text-slate-700 border-b border-slate-200 whitespace-nowrap max-w-[110px] truncate"
                            title={c}
                          >
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {corr.columns.map((rowName, i) => (
                        <tr key={rowName}>
                          <td
                            className="px-2.5 py-2 font-semibold text-slate-700 bg-slate-50 border-r border-b border-slate-200 whitespace-nowrap max-w-[140px] truncate"
                            title={rowName}
                          >
                            {rowName}
                          </td>
                          {corr.columns.map((colName, j) => {
                            const val = corr.matrix[i][j];
                            const isSel = selectedPair?.i === i && selectedPair?.j === j;
                            return (
                              <td
                                key={`${i}-${j}`}
                                onClick={() => setSelectedPair({ i, j })}
                                title={`${rowName} vs ${colName}: ${val !== null ? val.toFixed(3) : 'n/a'} (n=${corr.pairCounts[i][j]})`}
                                className={`px-2 py-2 text-center font-mono tabular-nums border-b border-r border-white cursor-pointer transition-all ${corrCellStyle(
                                  val
                                )} ${isSel ? 'ring-2 ring-inset ring-slate-900' : ''}`}
                              >
                                {val !== null ? val.toFixed(2) : '—'}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div className="flex items-center gap-2">
                    <span className="inline-block w-3 h-3 rounded-sm bg-rose-600" />
                    <span>Strong negative (−1)</span>
                    <span className="inline-block w-3 h-3 rounded-sm bg-slate-100 border border-slate-200 ml-2" />
                    <span>None (0)</span>
                    <span className="inline-block w-3 h-3 rounded-sm bg-emerald-600 ml-2" />
                    <span>Strong positive (+1)</span>
                  </div>
                  {selectedPair && (
                    <span className="font-medium text-slate-900 tabular-nums">
                      {corr.columns[selectedPair.i]} ↔ {corr.columns[selectedPair.j]}:{' '}
                      {corr.matrix[selectedPair.i][selectedPair.j]?.toFixed(3) ?? 'n/a'} (n=
                      {corr.pairCounts[selectedPair.i][selectedPair.j]})
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'dict' && (
          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-semibold text-slate-700">Column</th>
                  <th className="px-3 py-2 font-semibold text-slate-700">Type</th>
                  <th className="px-3 py-2 font-semibold text-slate-700 text-right">Filled</th>
                  <th className="px-3 py-2 font-semibold text-slate-700 text-right">Missing</th>
                  <th className="px-3 py-2 font-semibold text-slate-700 text-right">Unique</th>
                  <th className="px-3 py-2 font-semibold text-slate-700 text-right">Skew</th>
                  <th className="px-3 py-2 font-semibold text-slate-700">Summary</th>
                </tr>
              </thead>
              <tbody>
                {dictRows.map((r) => (
                  <tr key={r.column} className="border-b border-slate-100 last:border-b-0">
                    <td className="px-3 py-1.5 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {r.column}
                    </td>
                    <td className="px-3 py-1.5 text-slate-600">{r.type}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-700">
                      {r.completenessPct}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-700">
                      {r.missingCount}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-700">
                      {r.uniqueCount}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums font-mono text-slate-600">
                      {r.skewness}
                    </td>
                    <td className="px-3 py-1.5 text-slate-600 max-w-[240px] truncate" title={r.summary}>
                      {r.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalFooter
        summary={`${alerts.length} alert(s) · ${highCount} high · ${medCount} medium · ${corr.columns.length} numeric cols`}
        onCancel={onClose}
      />
    </ModalFrame>
  );
};

/* =====================================================
 * 2. CLEAN STRUCTURE (PYJANITOR / POWER QUERY)
 * ===================================================== */

export const CleanStructureModal: React.FC<{
  csvData: CsvData;
  initialTab?: 'names' | 'header' | 'empty' | 'transpose';
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialTab = 'names', onClose, onApply }) => {
  const [tab, setTab] = useState<'names' | 'header' | 'empty' | 'transpose'>(initialTab);

  // clean_names
  const [nameStyle, setNameStyle] = useState<NameCaseStyle>('snake');
  const [stripAccents, setStripAccents] = useState(true);

  // promote_header
  const [headerRowIdx, setHeaderRowIdx] = useState(0);
  const [dropAbove, setDropAbove] = useState(true);

  // remove_empty
  const [emptyTarget, setEmptyTarget] = useState<'both' | 'rows' | 'cols'>('both');

  const previewResult = useMemo(() => {
    switch (tab) {
      case 'names':
        return cleanColumnNames(csvData, nameStyle, stripAccents);
      case 'header':
        return promoteRowToHeader(csvData, headerRowIdx, dropAbove);
      case 'empty':
        return removeEmptyRowsAndCols(csvData, emptyTarget);
      case 'transpose':
        return transposeDataset(csvData);
    }
  }, [tab, csvData, nameStyle, stripAccents, headerRowIdx, dropAbove, emptyTarget]);

  return (
    <ModalFrame
      title="Structural Cleaners (pyjanitor / Power Query)"
      subtitle="Standardize headers, promote a title row to column names, drop empty rows/columns, or transpose the table."
      onClose={onClose}
    >
      <div className="px-5 py-3 border-b border-slate-100 shrink-0">
        <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200 flex-wrap">
          {(
            [
              { id: 'names', label: 'Clean Names' },
              { id: 'header', label: 'Promote Header' },
              { id: 'empty', label: 'Remove Empty' },
              { id: 'transpose', label: 'Transpose' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1 text-xs font-medium rounded ${
                tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 text-xs">
        {tab === 'names' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'snake', label: 'snake_case', ex: 'first_name' },
                  { id: 'camel', label: 'camelCase', ex: 'firstName' },
                  { id: 'kebab', label: 'kebab-case', ex: 'first-name' },
                  { id: 'upper_snake', label: 'UPPER_SNAKE', ex: 'FIRST_NAME' },
                ] as { id: NameCaseStyle; label: string; ex: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setNameStyle(s.id)}
                  className={`p-2.5 rounded-md border text-left ${
                    nameStyle === s.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="font-semibold">{s.label}</div>
                  <div
                    className={`font-mono text-[11px] mt-0.5 ${
                      nameStyle === s.id ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {s.ex}
                  </div>
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={stripAccents}
                onChange={(e) => setStripAccents(e.target.checked)}
              />
              Strip accented characters (e.g. é → e)
            </label>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-semibold text-slate-600">Before</th>
                    <th className="px-3 py-1.5 text-left font-semibold text-slate-600">After</th>
                  </tr>
                </thead>
                <tbody>
                  {csvData.header.map((orig, i) => {
                    const next = previewResult.nextData.header[i];
                    const changed = orig !== next;
                    return (
                      <tr key={i} className="border-b border-slate-100 last:border-b-0">
                        <td className="px-3 py-1 font-mono text-slate-600">{orig}</td>
                        <td
                          className={`px-3 py-1 font-mono ${
                            changed ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {next}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'header' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600 block">
                  Row to promote to column headers
                </span>
                <select
                  value={headerRowIdx}
                  onChange={(e) => setHeaderRowIdx(Number(e.target.value))}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                >
                  {csvData.rows.slice(0, Math.min(20, csvData.rows.length)).map((r, idx) => (
                    <option key={idx} value={idx}>
                      Row #{idx + 1}: {r.slice(0, 3).join(' | ').slice(0, 50)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inline-flex items-center gap-1.5 mt-4 text-slate-700">
                <input
                  type="checkbox"
                  checked={dropAbove}
                  onChange={(e) => setDropAbove(e.target.checked)}
                />
                Drop all rows above the promoted row
              </label>
            </div>
            <PreviewTable data={previewResult.nextData} />
          </div>
        )}

        {tab === 'empty' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'both', label: 'Empty rows & columns' },
                  { id: 'rows', label: 'Empty rows only' },
                  { id: 'cols', label: 'Empty columns only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEmptyTarget(opt.id)}
                  className={`px-3 py-1.5 rounded-md border text-xs ${
                    emptyTarget === opt.id
                      ? 'bg-slate-900 text-white border-slate-900 font-medium'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-md text-slate-700">
              {previewResult.description}
            </div>
          </div>
        )}

        {tab === 'transpose' && (
          <div className="space-y-3">
            <div className="text-slate-600">
              Flips rows into columns (capped at first 250 rows to keep the browser grid fast).
              Original column names become the first column (<code className="font-mono">field</code>).
            </div>
            <PreviewTable data={previewResult.nextData} limit={8} />
          </div>
        )}
      </div>

      <ModalFooter
        summary={previewResult.description}
        applyLabel="Apply Change"
        disabled={
          (tab === 'names' || tab === 'empty') &&
          previewResult.affectedCells === 0 &&
          previewResult.affectedRows === 0
        }
        onCancel={onClose}
        onApply={() => {
          onApply(previewResult);
          onClose();
        }}
      />
    </ModalFrame>
  );
};

/* =====================================================
 * 3. COALESCE & COMPLETE GRID MODAL
 * ===================================================== */

export const CoalesceCompleteModal: React.FC<{
  csvData: CsvData;
  initialTab?: 'coalesce' | 'complete';
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialTab = 'coalesce', onClose, onApply }) => {
  const [tab, setTab] = useState<'coalesce' | 'complete'>(initialTab);

  // Coalesce
  const [sourceCols, setSourceCols] = useState<string[]>(csvData.header.slice(0, 2));
  const [targetName, setTargetName] = useState('coalesced_value');
  const [fallbackValue, setFallbackValue] = useState('');
  const [dropSources, setDropSources] = useState(false);

  // Complete grid
  const [gridCols, setGridCols] = useState<string[]>(csvData.header.slice(0, 2));
  const [gridFill, setGridFill] = useState('0');

  const toggleCol = (
    col: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter((prev) => (prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]));
  };

  const moveCoalesce = (col: string, dir: -1 | 1) => {
    setSourceCols((prev) => {
      const idx = prev.indexOf(col);
      const nextIdx = idx + dir;
      if (idx === -1 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      return copy;
    });
  };

  const previewResult = useMemo(() => {
    if (tab === 'coalesce') {
      return coalesceColumns(csvData, sourceCols, targetName, fallbackValue, dropSources);
    }
    return completeMissingCombinations(csvData, gridCols, gridFill);
  }, [tab, csvData, sourceCols, targetName, fallbackValue, dropSources, gridCols, gridFill]);

  return (
    <ModalFrame
      title="Coalesce & Complete Grid"
      subtitle="Combine fallback columns left-to-right (first non-missing) or materialize missing key combinations."
      onClose={onClose}
    >
      <div className="px-5 py-3 border-b border-slate-100 shrink-0">
        <div className="inline-flex p-0.5 bg-slate-100 rounded-md border border-slate-200">
          <button
            type="button"
            onClick={() => setTab('coalesce')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'coalesce' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Coalesce Columns
          </button>
          <button
            type="button"
            onClick={() => setTab('complete')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              tab === 'complete' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Complete Missing Combinations
          </button>
        </div>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 text-xs">
        {tab === 'coalesce' ? (
          <>
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-600 block">
                Toggle columns to evaluate (in priority order)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {csvData.header.map((c) => {
                  const active = sourceCols.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleCol(c, setSourceCols)}
                      className={`px-2 py-1 rounded border text-[11px] ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>

            {sourceCols.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600 block">
                  Priority order (top wins first)
                </span>
                <div className="space-y-1 max-w-sm">
                  {sourceCols.map((c, idx) => (
                    <div
                      key={c}
                      className="flex items-center justify-between px-2.5 py-1 bg-slate-50 border border-slate-200 rounded"
                    >
                      <span className="font-mono text-slate-800">
                        {idx + 1}. {c}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveCoalesce(c, -1)}
                          className="p-0.5 text-slate-500 hover:bg-slate-200 rounded disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sourceCols.length - 1}
                          onClick={() => moveCoalesce(c, 1)}
                          className="p-0.5 text-slate-500 hover:bg-slate-200 rounded disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">Target column name</span>
                <input
                  type="text"
                  value={targetName}
                  onChange={(e) => setTargetName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">
                  Fallback default if all empty (optional)
                </span>
                <input
                  type="text"
                  value={fallbackValue}
                  onChange={(e) => setFallbackValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={dropSources}
                onChange={(e) => setDropSources(e.target.checked)}
              />
              Drop original source columns after coalescing
            </label>
          </>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-600 block">
                Select 2 or more key columns to form complete combinations (max 5,000 rows)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {csvData.header.map((c) => {
                  const active = gridCols.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleCol(c, setGridCols)}
                      className={`px-2 py-1 rounded border text-[11px] ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="space-y-1 block max-w-xs">
              <span className="text-[11px] font-medium text-slate-600">
                Fill value for non-key columns in new rows
              </span>
              <input
                type="text"
                value={gridFill}
                onChange={(e) => setGridFill(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
              />
            </label>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-600">Live preview</div>
          <PreviewTable data={previewResult.nextData} />
        </div>
      </div>

      <ModalFooter
        summary={previewResult.description}
        applyLabel={tab === 'coalesce' ? 'Create Coalesced Column' : 'Complete Grid'}
        disabled={
          tab === 'coalesce'
            ? sourceCols.length === 0
            : gridCols.length < 2 || previewResult.affectedRows === 0
        }
        onCancel={onClose}
        onApply={() => {
          onApply(previewResult);
          onClose();
        }}
      />
    </ModalFrame>
  );
};

/* =====================================================
 * 4. GAP FILL & LINEAR INTERPOLATION MODAL
 * ===================================================== */

export const GapFillModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [targetCol, setTargetCol] = useState(defaultCol);
  const [method, setMethod] = useState<GapFillMethod>('ffill');
  const [partitionCol, setPartitionCol] = useState('');

  const previewResult = useMemo(
    () => fillAndInterpolate(csvData, targetCol, method, partitionCol),
    [csvData, targetCol, method, partitionCol]
  );

  const previewSubset = useMemo<CsvData>(() => {
    const cols = [partitionCol, targetCol].filter((v, i, a) => v && a.indexOf(v) === i);
    const idxs = cols.map((c) => csvData.header.indexOf(c));
    return {
      header: [...cols, `${targetCol}_after`],
      rows: csvData.rows.slice(0, 10).map((r, rIdx) => {
        const nextIdx = csvData.header.indexOf(targetCol);
        return [
          ...idxs.map((i) => r[i] ?? ''),
          previewResult.nextData.rows[rIdx]?.[nextIdx] ?? '',
        ];
      }),
    };
  }, [csvData, previewResult, partitionCol, targetCol]);

  return (
    <ModalFrame
      title="Fill Down / Up & Linear Interpolation"
      subtitle="Propagate values across blank gaps in hierarchical reports or interpolate missing numeric points."
      onClose={onClose}
      wide={false}
    >
      <div className="p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-slate-600">Target column</span>
            <select
              value={targetCol}
              onChange={(e) => setTargetCol(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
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
              Group / partition by (optional)
            </span>
            <select
              value={partitionCol}
              onChange={(e) => setPartitionCol(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
            >
              <option value="">Entire column</option>
              {csvData.header.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              { id: 'ffill', title: 'Fill Down (ffill)', desc: 'Carry last valid value forward' },
              { id: 'bfill', title: 'Fill Up (bfill)', desc: 'Carry next valid value backward' },
              { id: 'linear', title: 'Linear Interpolate', desc: 'Estimate numeric gaps smoothly' },
            ] as { id: GapFillMethod; title: string; desc: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMethod(opt.id)}
              className={`p-2.5 rounded-md border text-left ${
                method === opt.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
              }`}
            >
              <div className="font-semibold">{opt.title}</div>
              <div
                className={`text-[11px] mt-0.5 ${
                  method === opt.id ? 'text-slate-300' : 'text-slate-400'
                }`}
              >
                {opt.desc}
              </div>
            </button>
          ))}
        </div>

        <PreviewTable data={previewSubset} limit={10} />
      </div>

      <ModalFooter
        summary={previewResult.description}
        applyLabel="Apply Gap Fill"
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

/* =====================================================
 * 5. OPENREFINE-STYLE VALUE FACET & BULK RECODE MODAL
 * ===================================================== */

export const ValueRecodeModal: React.FC<{
  csvData: CsvData;
  initialColumnIndex: number;
  onClose: () => void;
  onApply: (result: CleaningResult) => void;
}> = ({ csvData, initialColumnIndex, onClose, onApply }) => {
  const defaultCol = csvData.header[initialColumnIndex] ?? csvData.header[0] ?? '';
  const [columnName, setColumnName] = useState(defaultCol);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'count' | 'alpha'>('count');
  const [mapping, setMapping] = useState<Record<string, string>>({});

  const facets = useMemo(() => {
    const colIdx = csvData.header.indexOf(columnName);
    const counts = new Map<string, number>();
    if (colIdx !== -1) {
      csvData.rows.forEach((r) => {
        const val = (r[colIdx] ?? '').trim();
        counts.set(val, (counts.get(val) ?? 0) + 1);
      });
    }
    const total = Math.max(1, csvData.rows.length);
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count, pct: (count / total) * 100 }))
      .sort((a, b) => (sortBy === 'count' ? b.count - a.count : a.value.localeCompare(b.value)));
  }, [csvData, columnName, sortBy]);

  const filteredFacets = useMemo(
    () =>
      facets
        .filter((f) => f.value.toLowerCase().includes(search.toLowerCase()))
        .slice(0, 150),
    [facets, search]
  );

  const previewResult = useMemo(
    () => recodeColumnValues(csvData, columnName, mapping, true),
    [csvData, columnName, mapping]
  );

  const modifiedKeyCount = Object.entries(mapping).filter(([k, v]) => k !== v).length;

  return (
    <ModalFrame
      title="Value Facet & Bulk Recode (OpenRefine)"
      subtitle="Audit every unique value with exact row counts and recode or merge messy labels inline."
      onClose={onClose}
    >
      <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <select
            value={columnName}
            onChange={(e) => {
              setColumnName(e.target.value);
              setMapping({});
            }}
            className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white text-xs font-medium"
          >
            {csvData.header.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter unique values..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md w-44"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setSortBy((prev) => (prev === 'count' ? 'alpha' : 'count'))}
            className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          >
            Sort: {sortBy === 'count' ? 'Frequency' : 'A→Z'}
          </button>
          {modifiedKeyCount > 0 && (
            <button
              type="button"
              onClick={() => setMapping({})}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
            >
              <RotateCcw className="w-3 h-3" />
              Reset edits
            </button>
          )}
        </div>
      </div>

      <div className="p-4 overflow-y-auto flex-grow">
        <div className="border border-slate-200 rounded-md overflow-hidden">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2 font-semibold text-slate-700">Original value</th>
                <th className="px-3 py-2 font-semibold text-slate-700 text-right w-28">Count</th>
                <th className="px-3 py-2 font-semibold text-slate-700">Replace with</th>
              </tr>
            </thead>
            <tbody>
              {filteredFacets.map((f) => {
                const mapped = Object.prototype.hasOwnProperty.call(mapping, f.value)
                  ? mapping[f.value]
                  : f.value;
                const isEdited = mapped !== f.value;
                return (
                  <tr
                    key={f.value === '' ? '__EMPTY__' : f.value}
                    className={`border-b border-slate-100 last:border-b-0 ${
                      isEdited ? 'bg-emerald-50/40' : ''
                    }`}
                  >
                    <td className="px-3 py-1.5 font-mono text-slate-700 max-w-[220px] truncate">
                      {f.value === '' ? (
                        <span className="text-slate-300 italic">(empty)</span>
                      ) : (
                        f.value
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">
                      {f.count} <span className="text-[11px] text-slate-400">({f.pct.toFixed(0)}%)</span>
                    </td>
                    <td className="px-3 py-1">
                      <input
                        type="text"
                        value={mapped}
                        onChange={(e) =>
                          setMapping((prev) => ({
                            ...prev,
                            [f.value]: e.target.value,
                          }))
                        }
                        className={`w-full px-2 py-1 text-xs font-mono border rounded ${
                          isEdited
                            ? 'border-emerald-400 bg-white text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-800'
                        }`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {facets.length > 150 && (
          <div className="text-[11px] text-slate-400 mt-2">
            Showing first 150 of {facets.length} unique values. Use the filter box to narrow down.
          </div>
        )}
      </div>

      <ModalFooter
        summary={`${previewResult.affectedCells} cell(s) across ${modifiedKeyCount} mapping(s)`}
        applyLabel="Apply Recode"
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
