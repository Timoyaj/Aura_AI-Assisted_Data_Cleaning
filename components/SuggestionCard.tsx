import React from 'react';
import type { Suggestion } from '../types';

interface SuggestionCardProps {
  suggestion: Suggestion;
  onApprove: () => void;
  onReject: () => void;
  onSelect: (suggestion: Suggestion | null) => void;
}

const typeLabels: Record<Suggestion['suggestion_type'], string> = {
  STANDARDIZE_TEXT: 'Standardize',
  FLAG_OUTLIER: 'Outlier',
  FIX_FORMAT: 'Format',
  IMPUTE_MISSING: 'Missing',
  REMOVE_DUPLICATE: 'Duplicate',
};

const SuggestionCard: React.FC<SuggestionCardProps> = ({
  suggestion,
  onApprove,
  onReject,
  onSelect,
}) => {
  return (
    <div
      className="p-4 hover:bg-slate-50/70 transition-colors"
      onMouseEnter={() => onSelect(suggestion)}
      onMouseLeave={() => onSelect(null)}
    >
      <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1.5 flex-wrap">
        <span className="font-semibold text-slate-800">
          {typeLabels[suggestion.suggestion_type] ?? 'Review'}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono text-slate-700">{suggestion.column_name}</span>
        {suggestion.row_index !== undefined && (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Row {suggestion.row_index + 1}</span>
          </>
        )}
      </div>

      <p className="text-xs text-slate-800 leading-relaxed mb-2">{suggestion.description}</p>

      {suggestion.original_value !== undefined && suggestion.suggested_value !== undefined && (
        <div className="flex items-center gap-2 text-xs bg-slate-50 px-2.5 py-1.5 rounded-md border border-slate-200 overflow-x-auto">
          <span className="line-through text-red-600 font-mono whitespace-nowrap">
            {`'${suggestion.original_value}'`}
          </span>
          <span className="text-slate-400 shrink-0">&rarr;</span>
          <span className="font-semibold text-emerald-700 font-mono whitespace-nowrap">
            {`'${suggestion.suggested_value}'`}
          </span>
        </div>
      )}

      <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
        <span className="font-medium text-slate-600">Rationale:</span> {suggestion.rationale}
      </p>

      <div className="flex items-center justify-end gap-2 mt-3">
        <button
          type="button"
          onClick={onReject}
          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          Dismiss
        </button>
        <button
          type="button"
          onClick={onApprove}
          className="px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          Apply
        </button>
      </div>
    </div>
  );
};

export default SuggestionCard;