import React, { useMemo, useState } from 'react';
import { X, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import type {
  CastTargetType,
  CsvData,
  FuzzyClusterGroup,
  SortRule,
} from '../types';
import {
  findFuzzyClusters,
  previewCastColumn,
} from '../utils/dataCleaner';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  maxWidth?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  maxWidth = 'max-w-md',
  onClose,
  children,
}) => (
  <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
    <div className={`bg-white border border-slate-200 rounded-lg shadow-xl w-full ${maxWidth} max-h-[90vh] flex flex-col`}>
      <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="text-slate-400 hover:text-slate-700 p-1 rounded shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 overflow-y-auto">{children}</div>
    </div>
  </div>
);

interface SplitColumnModalProps {
  csvData: CsvData;
  colIndex: number;
  onClose: () => void;
  onApply: (delimiter: string, newNames: [string, string], dropOriginal: boolean) => void;
}

export const SplitColumnModal: React.FC<SplitColumnModalProps> = ({
  csvData,
  colIndex,
  onClose,
  onApply,
}) => {
  const colName = csvData.header[colIndex];
  const [delimiter, setDelimiter] = useState(' ');
  const [name1, setName1] = useState(`${colName}_part1`);
  const [name2, setName2] = useState(`${colName}_part2`);
  const [dropOriginal, setDropOriginal] = useState(false);

  const previewRows = useMemo(() => {
    if (!delimiter) return [];
    return csvData.rows
      .slice(0, 5)
      .map((row, idx) => {
        const raw = row[colIndex] ?? '';
        const i = raw.indexOf(delimiter);
        return {
          rowNumber: idx + 1,
          raw,
          p1: i === -1 ? raw : raw.slice(0, i).trim(),
          p2: i === -1 ? '' : raw.slice(i + delimiter.length).trim(),
        };
      });
  }, [csvData.rows, colIndex, delimiter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!delimiter) return;
    onApply(delimiter, [name1.trim(), name2.trim()], dropOriginal);
    onClose();
  };

  return (
    <ModalShell
      title="Split Column"
      subtitle={`Divide '${colName}' into two columns at the first delimiter match`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700">Delimiter</label>
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { label: 'Space', value: ' ' },
              { label: 'Comma (,)', value: ',' },
              { label: 'Hyphen (-)', value: '-' },
              { label: 'Slash (/)', value: '/' },
              { label: 'Pipe (|)', value: '|' },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setDelimiter(preset.value)}
                className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                  delimiter === preset.value
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={delimiter}
            onChange={(e) => setDelimiter(e.target.value)}
            placeholder="Custom delimiter"
            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">First column name</label>
            <input
              type="text"
              value={name1}
              onChange={(e) => setName1(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Second column name</label>
            <input
              type="text"
              value={name2}
              onChange={(e) => setName2(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={dropOriginal}
            onChange={(e) => setDropOriginal(e.target.checked)}
            className="rounded border-slate-300"
          />
          <span>Remove original '{colName}' column</span>
        </label>

        {previewRows.length > 0 && (
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Source</th>
                  <th className="px-2 py-1.5 text-left font-medium">{name1 || 'Part 1'}</th>
                  <th className="px-2 py-1.5 text-left font-medium">{name2 || 'Part 2'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {previewRows.map((p) => (
                  <tr key={p.rowNumber}>
                    <td className="px-2 py-1 text-slate-500 truncate max-w-[110px]">{p.raw}</td>
                    <td className="px-2 py-1 text-slate-900 truncate max-w-[110px]">{p.p1}</td>
                    <td className="px-2 py-1 text-emerald-700 truncate max-w-[110px]">{p.p2}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!delimiter}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
          >
            Split Column
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface MergeColumnsModalProps {
  csvData: CsvData;
  initialColA: number;
  onClose: () => void;
  onApply: (colA: number, colB: number, sep: string, newName: string, dropOriginals: boolean) => void;
}

export const MergeColumnsModal: React.FC<MergeColumnsModalProps> = ({
  csvData,
  initialColA,
  onClose,
  onApply,
}) => {
  const [colA, setColA] = useState(initialColA);
  const [colB, setColB] = useState(initialColA === 0 && csvData.header.length > 1 ? 1 : 0);
  const [separator, setSeparator] = useState(' ');
  const [newName, setNewName] = useState(
    `${csvData.header[initialColA] ?? 'col'}_${csvData.header[initialColA === 0 && csvData.header.length > 1 ? 1 : 0] ?? 'col'}`
  );
  const [dropOriginals, setDropOriginals] = useState(false);

  const previewRows = useMemo(
    () =>
      csvData.rows.slice(0, 4).map((row, idx) => ({
        idx: idx + 1,
        merged: [row[colA]?.trim(), row[colB]?.trim()].filter(Boolean).join(separator),
      })),
    [csvData.rows, colA, colB, separator]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (colA === colB || !newName.trim()) return;
    onApply(colA, colB, separator, newName.trim(), dropOriginals);
    onClose();
  };

  return (
    <ModalShell
      title="Merge Columns"
      subtitle="Combine two columns into a new column with a separator"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Column A</label>
            <select
              value={colA}
              onChange={(e) => setColA(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            >
              {csvData.header.map((h, i) => (
                <option key={`${h}-${i}`} value={i}>
                  {h}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Column B</label>
            <select
              value={colB}
              onChange={(e) => setColB(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            >
              {csvData.header.map((h, i) => (
                <option key={`${h}-${i}`} value={i}>
                  {h}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Separator</label>
            <input
              type="text"
              value={separator}
              onChange={(e) => setSeparator(e.target.value)}
              placeholder="e.g. ' - ' or ', '"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">New column name</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={dropOriginals}
            onChange={(e) => setDropOriginals(e.target.checked)}
            className="rounded border-slate-300"
          />
          <span>Remove original columns after merging</span>
        </label>

        <div className="bg-slate-50 border border-slate-200 rounded-md p-2.5 space-y-1">
          <div className="text-[11px] font-medium text-slate-500">Preview</div>
          {previewRows.map((p) => (
            <div key={p.idx} className="text-xs font-mono text-slate-800 truncate">
              <span className="text-slate-400 mr-2">#{p.idx}</span>
              {p.merged || '—'}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={colA === colB || !newName.trim()}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
          >
            Merge Columns
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface CastTypeModalProps {
  csvData: CsvData;
  colIndex: number;
  onClose: () => void;
  onApply: (targetType: CastTargetType, clearUnparseable: boolean) => void;
}

export const CastTypeModal: React.FC<CastTypeModalProps> = ({
  csvData,
  colIndex,
  onClose,
  onApply,
}) => {
  const colName = csvData.header[colIndex];
  const [targetType, setTargetType] = useState<CastTargetType>('integer');
  const [clearUnparseable, setClearUnparseable] = useState(false);

  const preview = useMemo(
    () => previewCastColumn(csvData, colIndex, targetType),
    [csvData, colIndex, targetType]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply(targetType, clearUnparseable);
    onClose();
  };

  return (
    <ModalShell
      title="Cast Column Type"
      subtitle={`Normalize values in '${colName}' to a consistent type`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-5 gap-1.5">
          {(['string', 'integer', 'float', 'boolean', 'date'] as CastTargetType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTargetType(t)}
              className={`py-2 text-xs font-medium rounded-md border capitalize transition-colors ${
                targetType === t
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="text-xs px-3 py-2 rounded-md bg-slate-50 border border-slate-200 tabular-nums">
          Will reformat <strong>{preview.converted}</strong> value{preview.converted === 1 ? '' : 's'}
          {preview.unparseable > 0 && (
            <span className="text-amber-700">
              {' '}· <strong>{preview.unparseable}</strong> cannot be parsed
            </span>
          )}
          .
        </div>

        {preview.unparseable > 0 && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={clearUnparseable}
              onChange={(e) => setClearUnparseable(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Clear unparseable values to empty</span>
          </label>
        )}

        {preview.examples.length > 0 && (
          <div className="border border-slate-200 rounded-md overflow-hidden">
            <div className="px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
              Sample Changes
            </div>
            <div className="divide-y divide-slate-100 text-[11px] font-mono">
              {preview.examples.map((ex, i) => (
                <div key={`${ex.rowNumber}-${i}`} className="px-2.5 py-1.5 flex items-center gap-2">
                  <span className="text-slate-400 tabular-nums">R{ex.rowNumber}</span>
                  <span className="text-red-600 line-through truncate">{ex.before}</span>
                  <span className="text-slate-400">&rarr;</span>
                  <span className="text-emerald-700 font-semibold truncate">{ex.after}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={preview.converted === 0 && !(clearUnparseable && preview.unparseable > 0)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
          >
            Apply Cast
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface FuzzyClusterModalProps {
  csvData: CsvData;
  colIndex: number;
  onClose: () => void;
  onApply: (clusters: FuzzyClusterGroup[]) => void;
}

export const FuzzyClusterModal: React.FC<FuzzyClusterModalProps> = ({
  csvData,
  colIndex,
  onClose,
  onApply,
}) => {
  const colName = csvData.header[colIndex];
  const initial = useMemo(() => findFuzzyClusters(csvData, colIndex), [csvData, colIndex]);
  const [clusters, setClusters] = useState<FuzzyClusterGroup[]>(initial);

  const selectedCount = clusters.filter((c) => c.selected).length;

  const updateCluster = (id: string, patch: Partial<FuzzyClusterGroup>) => {
    setClusters((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  return (
    <ModalShell
      title="Cluster Similar Values"
      subtitle={`Offline similarity grouping for '${colName}' (casing, punctuation, typos, aliases)`}
      maxWidth="max-w-lg"
      onClose={onClose}
    >
      {clusters.length === 0 ? (
        <div className="py-8 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-800">No near-duplicate clusters found</p>
          <p className="text-xs text-slate-500 mt-1">
            Values in '{colName}' appear distinct.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {clusters.map((cluster) => (
            <div
              key={cluster.id}
              className="p-3 rounded-md border border-slate-200 bg-slate-50/40 space-y-2"
            >
              <div className="flex items-start justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cluster.selected}
                    onChange={(e) => updateCluster(cluster.id, { selected: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  <span className="tabular-nums">
                    Merge {cluster.values.length} variants ({cluster.totalCount} rows)
                  </span>
                </label>
              </div>
              <div className="text-[11px] font-mono text-slate-600 flex flex-wrap gap-x-2 gap-y-1 pl-6">
                {cluster.values.map((v) => (
                  <button
                    key={v.value}
                    type="button"
                    onClick={() => updateCluster(cluster.id, { canonical: v.value })}
                    className={`underline-offset-2 hover:underline ${
                      v.value === cluster.canonical ? 'font-semibold text-slate-900 underline' : ''
                    }`}
                  >
                    {v.value} ({v.count})
                  </button>
                ))}
              </div>
              <div className="pl-6 flex items-center gap-2 text-xs">
                <span className="text-slate-500 whitespace-nowrap">Merge into:</span>
                <input
                  type="text"
                  value={cluster.canonical}
                  onChange={(e) => updateCluster(cluster.id, { canonical: e.target.value })}
                  className="px-2 py-1 text-xs border border-slate-300 rounded font-mono bg-white flex-grow"
                />
              </div>
            </div>
          ))}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={() => {
                onApply(clusters);
                onClose();
              }}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
            >
              Merge Selected ({selectedCount})
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
};

interface MultiSortModalProps {
  csvData: CsvData;
  initialColIndex: number;
  onClose: () => void;
  onApply: (rules: SortRule[]) => void;
}

export const MultiSortModal: React.FC<MultiSortModalProps> = ({
  csvData,
  initialColIndex,
  onClose,
  onApply,
}) => {
  const [rules, setRules] = useState<SortRule[]>([
    { columnIndex: initialColIndex, direction: 'asc' },
  ]);

  const updateRule = (idx: number, patch: Partial<SortRule>) => {
    setRules((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  return (
    <ModalShell
      title="Multi-Column Sort"
      subtitle="Sort rows by primary and secondary keys in order"
      onClose={onClose}
    >
      <div className="space-y-3">
        {rules.map((rule, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 w-12 shrink-0">
              {idx === 0 ? 'Sort by' : 'Then by'}
            </span>
            <select
              value={rule.columnIndex}
              onChange={(e) => updateRule(idx, { columnIndex: Number(e.target.value) })}
              className="flex-grow px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            >
              {csvData.header.map((h, i) => (
                <option key={`${h}-${i}`} value={i}>
                  {h}
                </option>
              ))}
            </select>
            <select
              value={rule.direction}
              onChange={(e) =>
                updateRule(idx, { direction: e.target.value === 'desc' ? 'desc' : 'asc' })
              }
              className="w-28 px-2 py-1.5 text-xs border border-slate-300 rounded-md"
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
            {rules.length > 1 && (
              <button
                type="button"
                onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                aria-label="Remove sort rule"
                className="p-1 text-slate-400 hover:text-red-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}

        {rules.length < 4 && (
          <button
            type="button"
            onClick={() =>
              setRules((prev) => [
                ...prev,
                {
                  columnIndex: (prev[prev.length - 1].columnIndex + 1) % csvData.header.length,
                  direction: 'asc',
                },
              ])
            }
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add sort level</span>
          </button>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(rules);
              onClose();
            }}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
          >
            Apply Sort
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

interface ShortcutsModalProps {
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  const shortcuts = [
    { keys: 'Ctrl / Cmd + Z', action: 'Undo last cleaning step' },
    { keys: 'Ctrl / Cmd + Shift + Z', action: 'Redo step' },
    { keys: 'Ctrl / Cmd + F', action: 'Focus row search box' },
    { keys: 'Ctrl / Cmd + H', action: 'Open Find & Replace dialog' },
    { keys: '?', action: 'Show keyboard shortcuts' },
    { keys: 'Esc', action: 'Close open menu or dialog' },
  ];

  return (
    <ModalShell title="Keyboard Shortcuts" maxWidth="max-w-sm" onClose={onClose}>
      <dl className="divide-y divide-slate-100">
        {shortcuts.map((s) => (
          <div key={s.keys} className="py-2 flex items-center justify-between gap-4 text-xs">
            <dt className="text-slate-600">{s.action}</dt>
            <dd className="font-mono text-[11px] text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 whitespace-nowrap">
              {s.keys}
            </dd>
          </div>
        ))}
      </dl>
    </ModalShell>
  );
};
