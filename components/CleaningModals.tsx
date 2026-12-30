import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { ColumnProfile, CsvData } from '../types';
import { countFindMatches, type FillStrategy } from '../utils/dataCleaner';

interface FindReplaceModalProps {
  csvData: CsvData;
  initialScope: 'column' | 'all';
  activeColumnIndex: number | null;
  onClose: () => void;
  onApply: (
    colIndex: number | null,
    findValue: string,
    replaceValue: string,
    options: { caseSensitive: boolean; useRegex: boolean }
  ) => void;
}

export const FindReplaceModal: React.FC<FindReplaceModalProps> = ({
  csvData,
  initialScope,
  activeColumnIndex,
  onClose,
  onApply,
}) => {
  const [scope, setScope] = useState<'column' | 'all'>(
    initialScope === 'column' && activeColumnIndex !== null ? 'column' : 'all'
  );
  const [colIndex, setColIndex] = useState<number>(activeColumnIndex ?? 0);
  const [findValue, setFindValue] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);

  const preview = useMemo(
    () =>
      countFindMatches(
        csvData,
        scope === 'column' ? colIndex : null,
        findValue,
        replaceValue,
        { caseSensitive, useRegex }
      ),
    [csvData, scope, colIndex, findValue, replaceValue, caseSensitive, useRegex]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!findValue || preview.invalidRegex) return;
    onApply(scope === 'column' ? colIndex : null, findValue, replaceValue, {
      caseSensitive,
      useRegex,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Find and Replace</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Scope</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope('column')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  scope === 'column'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Single column
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  scope === 'all'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                All columns
              </button>
            </div>
          </div>

          {scope === 'column' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Column</label>
              <select
                value={colIndex}
                onChange={(e) => setColIndex(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                {csvData.header.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Find</label>
            <input
              type="text"
              autoFocus
              value={findValue}
              onChange={(e) => setFindValue(e.target.value)}
              placeholder="e.g. U.S.A."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Replace with</label>
            <input
              type="text"
              value={replaceValue}
              onChange={(e) => setReplaceValue(e.target.value)}
              placeholder="e.g. USA"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            />
          </div>

          <div className="flex items-center gap-5 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>Case sensitive</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useRegex}
                onChange={(e) => setUseRegex(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-400"
              />
              <span>Use regex</span>
            </label>
          </div>

          <div className="text-xs px-3 py-2 rounded-md bg-slate-50 border border-slate-200 tabular-nums">
            {preview.invalidRegex ? (
              <span className="text-red-600">Invalid regex: {preview.invalidRegex}</span>
            ) : !findValue ? (
              <span className="text-slate-500">Enter a value above to preview matching cells.</span>
            ) : (
              <span className="text-slate-700">
                Matches <strong>{preview.cells}</strong> cell{preview.cells === 1 ? '' : 's'} across{' '}
                <strong>{preview.rows}</strong> row{preview.rows === 1 ? '' : 's'}.
              </span>
            )}
          </div>

          {preview.examples.length > 0 && (
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                Before &rarr; After Preview
              </div>
              <div className="divide-y divide-slate-100 text-[11px] font-mono">
                {preview.examples.map((ex, i) => (
                  <div key={`${ex.rowNumber}-${ex.columnName}-${i}`} className="px-2.5 py-1.5 flex items-center gap-2 min-w-0">
                    <span className="text-slate-400 tabular-nums shrink-0">R{ex.rowNumber}</span>
                    <span className="text-red-600 line-through truncate">{ex.before}</span>
                    <span className="text-slate-400 shrink-0">&rarr;</span>
                    <span className="text-emerald-700 font-semibold truncate">
                      {ex.after || '""'}
                    </span>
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
              disabled={!findValue || !!preview.invalidRegex || preview.cells === 0}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              Replace {preview.cells > 0 ? `(${preview.cells})` : ''}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface FillMissingModalProps {
  profile: ColumnProfile;
  onClose: () => void;
  onApply: (strategy: FillStrategy, constantValue: string) => void;
}

export const FillMissingModal: React.FC<FillMissingModalProps> = ({
  profile,
  onClose,
  onApply,
}) => {
  const isNumeric = profile.inferredType === 'number';
  const [strategy, setStrategy] = useState<FillStrategy>(
    isNumeric && profile.median !== undefined
      ? 'median'
      : profile.topValues.length > 0
        ? 'mode'
        : 'constant'
  );
  const [constantValue, setConstantValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply(strategy, constantValue);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Fill Missing Values</h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Column '{profile.name}' · {profile.missingCount} missing cell
              {profile.missingCount === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {isNumeric && (
            <>
              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
                <input
                  type="radio"
                  checked={strategy === 'median'}
                  onChange={() => setStrategy('median')}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">Median</div>
                  <div className="text-slate-500 font-mono tabular-nums">
                    {profile.median !== undefined ? profile.median.toFixed(2) : 'Unavailable'}
                  </div>
                </div>
              </label>
              <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
                <input
                  type="radio"
                  checked={strategy === 'mean'}
                  onChange={() => setStrategy('mean')}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">Mean (average)</div>
                  <div className="text-slate-500 font-mono tabular-nums">
                    {profile.mean !== undefined ? profile.mean.toFixed(2) : 'Unavailable'}
                  </div>
                </div>
              </label>
            </>
          )}

          <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
            <input
              type="radio"
              checked={strategy === 'mode'}
              onChange={() => setStrategy('mode')}
              className="mt-0.5"
            />
            <div className="text-xs">
              <div className="font-semibold text-slate-900">Mode (most frequent)</div>
              <div className="text-slate-500 font-mono">
                {profile.topValues[0]?.value ?? 'Unavailable'}
              </div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
            <input
              type="radio"
              checked={strategy === 'ffill'}
              onChange={() => setStrategy('ffill')}
              className="mt-0.5"
            />
            <div className="text-xs">
              <div className="font-semibold text-slate-900">Forward fill</div>
              <div className="text-slate-500">Copy the previous valid row value downward</div>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
            <input
              type="radio"
              checked={strategy === 'constant'}
              onChange={() => setStrategy('constant')}
              className="mt-0.5"
            />
            <div className="text-xs flex-grow">
              <div className="font-semibold text-slate-900">Custom value</div>
              {strategy === 'constant' && (
                <input
                  type="text"
                  autoFocus
                  value={constantValue}
                  onChange={(e) => setConstantValue(e.target.value)}
                  placeholder="Enter replacement value..."
                  className="mt-2 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                />
              )}
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={profile.missingCount === 0}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              Apply Fill
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RenameColumnModalProps {
  currentName: string;
  existingNames: string[];
  onClose: () => void;
  onApply: (newName: string) => void;
}

export const RenameColumnModal: React.FC<RenameColumnModalProps> = ({
  currentName,
  existingNames,
  onClose,
  onApply,
}) => {
  const [name, setName] = useState(currentName);
  const trimmed = name.trim();
  const isDuplicate = trimmed !== currentName && existingNames.includes(trimmed);
  const isInvalid = trimmed === '' || isDuplicate;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isInvalid) return;
    onApply(trimmed);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-sm">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Rename Column</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">New column name</label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            />
            {isDuplicate && (
              <p className="text-xs text-red-600">A column with this name already exists.</p>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isInvalid || trimmed === currentName}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              Rename
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
