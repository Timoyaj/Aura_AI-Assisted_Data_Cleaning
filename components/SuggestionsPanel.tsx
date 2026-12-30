import React, { useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Lock,
} from 'lucide-react';
import type { AiFocusArea, AiProviderConfig, AiScanOptions, Suggestion } from '../types';
import { isLikelySensitiveColumn } from '../utils/dataProfiler';
import { isProviderReady } from '../utils/aiProviders';
import SuggestionCard from './SuggestionCard';

interface SuggestionsPanelProps {
  aiEnabled: boolean;
  onEnableAi: () => void;
  onRunScan: (options: AiScanOptions) => void;
  activeProvider: AiProviderConfig;
  onOpenSettings: () => void;
  columns: string[];
  activeColumnName: string | null;
  hasScanned: boolean;
  sampleSize: number;
  suggestions: Suggestion[];
  onApprove: (suggestion: Suggestion, index: number) => void;
  onReject: (index: number) => void;
  onSelect: (suggestion: Suggestion | null) => void;
  isLoading: boolean;
  error: string | null;
}

const FOCUS_OPTIONS: { id: AiFocusArea; label: string }[] = [
  { id: 'standardize', label: 'Standardize text' },
  { id: 'typos', label: 'Typos' },
  { id: 'formats', label: 'Formats & dates' },
  { id: 'outliers', label: 'Outliers' },
  { id: 'missing', label: 'Missing tokens' },
];

const LoadingSkeleton: React.FC = () => (
  <div className="p-4 space-y-4">
    {[0, 1, 2].map((i) => (
      <div key={i} className="animate-pulse space-y-2.5">
        <div className="h-3 bg-slate-200 rounded w-1/2" />
        <div className="h-3 bg-slate-100 rounded w-full" />
        <div className="h-3 bg-slate-100 rounded w-4/5" />
      </div>
    ))}
  </div>
);

const SuggestionsPanel: React.FC<SuggestionsPanelProps> = ({
  aiEnabled,
  onEnableAi,
  onRunScan,
  activeProvider,
  onOpenSettings,
  columns,
  activeColumnName,
  hasScanned,
  sampleSize,
  suggestions,
  onApprove,
  onReject,
  onSelect,
  isLoading,
  error,
}) => {
  const [scope, setScope] = useState<'all' | 'active'>('all');
  const [focusAreas, setFocusAreas] = useState<AiFocusArea[]>([
    'standardize',
    'typos',
    'formats',
    'outliers',
    'missing',
  ]);
  const [excludedColumns, setExcludedColumns] = useState<string[]>(() =>
    columns.filter((c) => isLikelySensitiveColumn(c))
  );
  const [showPrivacy, setShowPrivacy] = useState(false);

  const toggleFocus = (area: AiFocusArea) => {
    setFocusAreas((prev) =>
      prev.includes(area)
        ? prev.length > 1
          ? prev.filter((a) => a !== area)
          : prev
        : [...prev, area]
    );
  };

  const toggleExcluded = (col: string) => {
    setExcludedColumns((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const includedCount = columns.filter((c) => !excludedColumns.includes(c)).length;

  const triggerScan = () => {
    onRunScan({
      targetColumn: scope === 'active' && activeColumnName ? activeColumnName : null,
      focusAreas,
      excludedColumns,
    });
  };

  if (!aiEnabled) {
    return (
      <div className="p-6 flex flex-col items-center justify-center text-center h-full">
        <ShieldCheck className="w-8 h-8 text-slate-400 mb-3" />
        <h3 className="text-sm font-semibold text-slate-900">Manual Mode Active</h3>
        <p className="text-xs text-slate-500 mt-1.5 max-w-[260px] leading-relaxed">
          AI scanning is turned off. No dataset rows are sent externally. Use the toolbar menus,
          fuzzy clustering, and column profiler to clean data deterministically.
        </p>
        <button
          type="button"
          onClick={onEnableAi}
          className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Enable AI Assist</span>
        </button>
      </div>
    );
  }

  const providerReady = isProviderReady(activeProvider);

  return (
    <div className="flex flex-col h-full">
      {/* Scan Controls */}
      <div className="px-4 py-3 border-b border-slate-200 space-y-2.5 shrink-0 bg-slate-50/40">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900">On-Demand AI Scan</p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {includedCount}/{columns.length} cols · first {sampleSize} rows
            </p>
          </div>
          <button
            type="button"
            disabled={isLoading || includedCount === 0 || !providerReady}
            onClick={triggerScan}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Scanning...' : hasScanned ? 'Rescan' : 'Run Scan'}</span>
          </button>
        </div>

        {/* Active Provider Bar */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-[11px]">
          <div className="min-w-0 truncate text-slate-700">
            <span className="font-semibold text-slate-900">{activeProvider.name}</span>
            {activeProvider.model && (
              <span className="text-slate-400 font-mono"> · {activeProvider.model}</span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 shrink-0"
          >
            Change
          </button>
        </div>

        {!providerReady && (
          <div className="px-2.5 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center justify-between gap-2">
            <span>Add an API key / URL for {activeProvider.name} to scan.</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-semibold underline underline-offset-2 shrink-0"
            >
              Configure
            </button>
          </div>
        )}

        {/* Scope Selector */}
        <div className="inline-flex items-center p-0.5 bg-slate-100 rounded border border-slate-200 w-full">
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors ${
              scope === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            All included columns
          </button>
          <button
            type="button"
            disabled={!activeColumnName}
            onClick={() => setScope('active')}
            className={`flex-1 py-1 text-[11px] font-medium rounded transition-colors truncate px-1 ${
              scope === 'active' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            } disabled:opacity-40`}
          >
            {activeColumnName ? `Only: ${activeColumnName}` : 'Active column'}
          </button>
        </div>

        {/* Focus Areas */}
        <div className="flex flex-wrap gap-1.5">
          {FOCUS_OPTIONS.map((opt) => {
            const active = focusAreas.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => toggleFocus(opt.id)}
                className={`px-2 py-0.5 text-[11px] rounded border transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Collapsible Privacy Column Exclusion */}
        <div className="pt-1 border-t border-slate-200/70">
          <button
            type="button"
            onClick={() => setShowPrivacy((prev) => !prev)}
            className="w-full flex items-center justify-between text-[11px] font-medium text-slate-600 hover:text-slate-900"
          >
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3 h-3" />
              <span>
                Privacy exclusions ({excludedColumns.length} hidden)
              </span>
            </span>
            {showPrivacy ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {showPrivacy && (
            <div className="mt-2 space-y-1 max-h-32 overflow-y-auto pr-1">
              <p className="text-[10px] text-slate-400 mb-1">
                Checked columns are stripped in your browser before scanning.
              </p>
              {columns.map((col) => {
                const isExcl = excludedColumns.includes(col);
                return (
                  <label
                    key={col}
                    className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer py-0.5"
                  >
                    <input
                      type="checkbox"
                      checked={isExcl}
                      onChange={() => toggleExcluded(col)}
                      className="rounded border-slate-300"
                    />
                    <span className="truncate font-mono">{col}</span>
                    {isLikelySensitiveColumn(col) && (
                      <span className="text-[10px] text-amber-700 shrink-0">sensitive</span>
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Results Area */}
      <div className="flex-grow overflow-y-auto">
        {isLoading && <LoadingSkeleton />}

        {!isLoading && error && (
          <div className="p-4 m-4 text-xs text-red-800 bg-red-50 rounded-md border border-red-200 space-y-2.5">
            <div className="space-y-1">
              <h3 className="font-semibold">Unable to complete AI scan</h3>
              <p className="leading-relaxed">{error}</p>
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={!providerReady || includedCount === 0}
                onClick={triggerScan}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white text-red-900 border border-red-200 rounded hover:bg-red-100/70 disabled:opacity-50"
              >
                Retry scan
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-2.5 py-1 text-[11px] font-medium text-red-900 hover:underline underline-offset-2"
              >
                Switch provider / model
              </button>
            </div>
          </div>
        )}

        {!isLoading && !error && !hasScanned && (
          <div className="p-6 text-center text-slate-500 flex flex-col items-center justify-center h-full">
            <Sparkles className="w-7 h-7 text-slate-400 mb-2.5" />
            <h3 className="text-sm font-semibold text-slate-800">Ready to scan</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-[240px]">
              Choose scope and privacy exclusions above, then click <strong>Run Scan</strong>.
            </p>
          </div>
        )}

        {!isLoading && !error && hasScanned && suggestions.length === 0 && (
          <div className="p-6 text-center text-slate-500 flex flex-col items-center justify-center h-full">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mb-2" />
            <h3 className="text-sm font-semibold text-slate-800">No issues flagged</h3>
            <p className="text-xs text-slate-500 mt-1">
              No unambiguous issues were found for the selected focus areas.
            </p>
          </div>
        )}

        {!isLoading && !error && suggestions.length > 0 && (
          <ul className="divide-y divide-slate-200">
            {suggestions.map((suggestion, index) => (
              <li key={`${suggestion.column_name}-${suggestion.row_index ?? 'all'}-${index}`}>
                <SuggestionCard
                  suggestion={suggestion}
                  onApprove={() => onApprove(suggestion, index)}
                  onReject={() => onReject(index)}
                  onSelect={onSelect}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default SuggestionsPanel;