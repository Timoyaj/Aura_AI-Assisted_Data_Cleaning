import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Hash,
  Type,
  Calendar,
  ToggleLeft,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  Columns2,
  Pencil,
  Copy,
  Trash2,
  Replace,
  Wand2,
  SlidersHorizontal,
} from 'lucide-react';
import type { ColumnProfile } from '../types';
import { formatCompactNumber } from '../utils/dataProfiler';
import type { CaseMode } from '../utils/dataCleaner';

interface ColumnProfilerProps {
  profiles: ColumnProfile[];
  activeColumnIndex: number | null;
  onSelectColumn: (colIndex: number) => void;
  profile: ColumnProfile | null;
  columnCount: number;
  readOnly?: boolean;
  onTrimWhitespace: () => void;
  onNormalizeMissing: () => void;
  onOpenFillMissing: () => void;
  onUnifyCaseVariants: () => void;
  onChangeCase: (mode: CaseMode) => void;
  onOpenFuzzyCluster: () => void;
  onStandardizeDates: () => void;
  onCapOutliers: () => void;
  onCleanNumeric: () => void;
  onOpenFindReplace: () => void;
  onSortColumn: (dir: 'asc' | 'desc') => void;
  onOpenSplitColumn: () => void;
  onOpenCastType: () => void;
  onOpenRenameColumn: () => void;
  onDuplicateColumn: () => void;
  onDeleteColumn: () => void;
}

const typeLabelMap = {
  number: { label: 'Numeric', Icon: Hash },
  date: { label: 'Date', Icon: Calendar },
  boolean: { label: 'Boolean', Icon: ToggleLeft },
  text: { label: 'Text', Icon: Type },
};

const getColumnIssueCount = (p: ColumnProfile): number =>
  p.missingCount +
  p.whitespaceIssueCount +
  p.caseVariants.length +
  p.outlierCount +
  p.nonIsoDateCount;

const ColumnProfiler: React.FC<ColumnProfilerProps> = ({
  profiles,
  activeColumnIndex,
  onSelectColumn,
  profile,
  columnCount,
  readOnly = false,
  onTrimWhitespace,
  onNormalizeMissing,
  onOpenFillMissing,
  onUnifyCaseVariants,
  onChangeCase,
  onOpenFuzzyCluster,
  onStandardizeDates,
  onCapOutliers,
  onCleanNumeric,
  onOpenFindReplace,
  onSortColumn,
  onOpenSplitColumn,
  onOpenCastType,
  onOpenRenameColumn,
  onDuplicateColumn,
  onDeleteColumn,
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [colFilter, setColFilter] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const filterInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  useEffect(() => {
    if (isDropdownOpen) {
      window.setTimeout(() => filterInputRef.current?.focus(), 0);
    } else {
      setColFilter('');
    }
  }, [isDropdownOpen]);

  const filteredProfiles = useMemo(() => {
    const q = colFilter.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) => p.name.toLowerCase().includes(q) || p.inferredType.toLowerCase().includes(q)
    );
  }, [profiles, colFilter]);

  const safeIdx = activeColumnIndex ?? 0;
  const canPrev = safeIdx > 0;
  const canNext = safeIdx < profiles.length - 1;

  if (!profile) {
    return (
      <div className="p-6 text-center text-slate-500 flex flex-col items-center justify-center h-full">
        <p className="text-sm font-medium text-slate-700">No column selected</p>
        <p className="text-xs mt-1">Select a column to inspect its details and operations.</p>
      </div>
    );
  }

  const { label: typeLabel, Icon: TypeIcon } = typeLabelMap[profile.inferredType];
  const hasIssues = getColumnIssueCount(profile) > 0;

  return (
    <div className="divide-y divide-slate-100">
      {/* Column Selector Dropdown */}
      <div className="p-3 bg-slate-50/70" ref={dropdownRef}>
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-1.5">
          <span>Selected Column</span>
          <span className="font-mono tabular-nums">
            {safeIdx + 1} / {profiles.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 relative">
          <div className="relative flex-grow min-w-0">
            <button
              type="button"
              onClick={() => setIsDropdownOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isDropdownOpen}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 bg-white border border-slate-300 hover:border-slate-400 rounded-md text-xs text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <span className="flex items-center gap-2 min-w-0">
                <TypeIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="font-semibold truncate">{profile.name}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {hasIssues && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-500"
                    title="Column has detected issues"
                  />
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 transition-transform ${
                    isDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {isDropdownOpen && (
              <div
                role="listbox"
                className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-50 overflow-hidden"
              >
                {profiles.length > 6 && (
                  <div className="p-2 border-b border-slate-100">
                    <div className="relative">
                      <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={filterInputRef}
                        type="text"
                        value={colFilter}
                        onChange={(e) => setColFilter(e.target.value)}
                        placeholder="Filter columns..."
                        className="w-full pl-6 pr-2 py-1 text-xs border border-slate-200 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-slate-400"
                      />
                    </div>
                  </div>
                )}

                <ul className="max-h-64 overflow-y-auto py-1 divide-y divide-slate-50">
                  {filteredProfiles.length === 0 ? (
                    <li className="px-3 py-3 text-xs text-slate-500 text-center">
                      No matching columns
                    </li>
                  ) : (
                    filteredProfiles.map((p) => {
                      const ItemIcon = typeLabelMap[p.inferredType].Icon;
                      const isSelected = p.index === profile.index;
                      const issues = getColumnIssueCount(p);

                      return (
                        <li key={`${p.name}-${p.index}`}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              onSelectColumn(p.index);
                              setIsDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                              isSelected
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <ItemIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSelected ? 'text-slate-300' : 'text-slate-400'
                                }`}
                              />
                              <span className="truncate font-medium">{p.name}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[10px]">
                              {issues > 0 && (
                                <span
                                  className={isSelected ? 'text-amber-300' : 'text-amber-600'}
                                >
                                  {issues} issue{issues === 1 ? '' : 's'}
                                </span>
                              )}
                              <span className={isSelected ? 'text-slate-300' : 'text-slate-500'}>
                                {p.completenessPct.toFixed(0)}%
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canPrev}
            onClick={() => onSelectColumn(safeIdx - 1)}
            aria-label="Previous column"
            className="p-2 bg-white border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={() => onSelectColumn(safeIdx + 1)}
            aria-label="Next column"
            className="p-2 bg-white border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Column Identity & Summary */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 truncate">{profile.name}</h3>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
              <TypeIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{typeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{profile.completenessPct.toFixed(0)}% complete</span>
            </div>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={onOpenRenameColumn}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 px-2 py-1 rounded-md whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3 h-3" />
              <span>Rename</span>
            </button>
          )}
        </div>

        {/* Completeness Bar */}
        <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all ${
              profile.completenessPct === 100
                ? 'bg-emerald-600'
                : profile.completenessPct >= 80
                  ? 'bg-amber-500'
                  : 'bg-red-500'
            }`}
            style={{ width: `${Math.max(2, profile.completenessPct)}%` }}
          />
        </div>

        {/* Summary Grid */}
        <dl className="grid grid-cols-4 gap-2 mt-4 text-left">
          <div>
            <dt className="text-[11px] text-slate-500">Valid</dt>
            <dd className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {profile.validCount}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Missing</dt>
            <dd
              className={`text-sm font-semibold font-mono tabular-nums ${
                profile.missingCount > 0 ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {profile.missingCount}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Unique</dt>
            <dd className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {profile.uniqueCount}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Spaces</dt>
            <dd
              className={`text-sm font-semibold font-mono tabular-nums ${
                profile.whitespaceIssueCount > 0 ? 'text-amber-600' : 'text-slate-900'
              }`}
            >
              {profile.whitespaceIssueCount}
            </dd>
          </div>
        </dl>
      </div>

      {/* Column Operations */}
      {!readOnly && (
        <div className="p-4">
          <h4 className="text-xs font-semibold text-slate-900 mb-2.5">Column Operations</h4>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => onSortColumn('asc')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <ArrowUpNarrowWide className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Sort A–Z</span>
            </button>
            <button
              type="button"
              onClick={() => onSortColumn('desc')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <ArrowDownWideNarrow className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Sort Z–A</span>
            </button>
            <button
              type="button"
              onClick={onOpenFindReplace}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Replace className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Find / Replace</span>
            </button>
            <button
              type="button"
              onClick={onOpenFillMissing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Fill missing</span>
            </button>
            <button
              type="button"
              onClick={onTrimWhitespace}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Trim spaces</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeCase('title')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Type className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Title Case</span>
            </button>
            <button
              type="button"
              onClick={onOpenFuzzyCluster}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Cluster similar</span>
            </button>
            <button
              type="button"
              onClick={onOpenCastType}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Cast type</span>
            </button>
            <button
              type="button"
              onClick={onOpenSplitColumn}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Columns2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Split column</span>
            </button>
            <button
              type="button"
              onClick={onDuplicateColumn}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Duplicate</span>
            </button>
            {profile.inferredType === 'number' && (
              <button
                type="button"
                onClick={onCleanNumeric}
                className="col-span-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              >
                <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">Clean currency / commas</span>
              </button>
            )}
            {profile.inferredType === 'date' && (
              <button
                type="button"
                onClick={onStandardizeDates}
                className="col-span-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-left font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">Standardize dates to ISO</span>
              </button>
            )}
            <button
              type="button"
              disabled={columnCount <= 1}
              onClick={onDeleteColumn}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 font-medium text-red-600 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Delete column</span>
            </button>
          </div>
        </div>
      )}

      {/* Detected Issues & One-Click Quick Fixes */}
      <div className="p-4">
        <div className="flex items-center justify-between mb-2.5">
          <h4 className="text-xs font-semibold text-slate-900">Quality Checks</h4>
          {!hasIssues && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Clean</span>
            </span>
          )}
        </div>

        {!hasIssues ? (
          <p className="text-xs text-slate-500">
            No missing values, whitespace, casing, date format, or IQR outlier issues detected.
          </p>
        ) : (
          <div className="space-y-2">
            {profile.missingTokenCount > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 bg-amber-50/70 border border-amber-200/80 rounded-md">
                <div className="flex items-center gap-1.5 text-amber-800 min-w-0">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate tabular-nums">
                    {profile.missingTokenCount} placeholder token
                    {profile.missingTokenCount === 1 ? '' : 's'} (N/A, null, -)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onNormalizeMissing}
                  className="font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Normalize
                </button>
              </div>
            )}

            {profile.missingCount > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 bg-red-50/70 border border-red-200/80 rounded-md">
                <div className="flex items-center gap-1.5 text-red-800 min-w-0">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate tabular-nums">
                    {profile.missingCount} missing value{profile.missingCount === 1 ? '' : 's'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenFillMissing}
                  className="font-semibold text-red-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Fill...
                </button>
              </div>
            )}

            {profile.whitespaceIssueCount > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-700 truncate tabular-nums">
                  {profile.whitespaceIssueCount} extra whitespace cell
                  {profile.whitespaceIssueCount === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={onTrimWhitespace}
                  className="font-semibold text-slate-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Trim
                </button>
              </div>
            )}

            {profile.caseVariants.length > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-700 truncate tabular-nums">
                  {profile.caseVariants.length} inconsistent casing group
                  {profile.caseVariants.length === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={onUnifyCaseVariants}
                  className="font-semibold text-slate-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Unify
                </button>
              </div>
            )}

            {profile.nonIsoDateCount > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-700 truncate tabular-nums">
                  {profile.nonIsoDateCount} non-ISO date{profile.nonIsoDateCount === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={onStandardizeDates}
                  className="font-semibold text-slate-900 hover:underline whitespace-nowrap shrink-0"
                >
                  To ISO
                </button>
              </div>
            )}

            {profile.outlierCount > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 bg-amber-50/70 border border-amber-200/80 rounded-md">
                <span className="text-amber-800 truncate tabular-nums">
                  {profile.outlierCount} IQR outlier{profile.outlierCount === 1 ? '' : 's'} detected
                </span>
                <button
                  type="button"
                  onClick={onCapOutliers}
                  className="font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Cap
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Numeric Stats & Histogram */}
      {profile.inferredType === 'number' && profile.min !== undefined && (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900">Numeric Distribution</h4>
            <button
              type="button"
              onClick={onCleanNumeric}
              className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
            >
              Strip $/commas
            </button>
          </div>

          <dl className="grid grid-cols-3 gap-y-2.5 gap-x-2 text-xs">
            <div>
              <dt className="text-[11px] text-slate-500">Min</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {formatCompactNumber(profile.min)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Median</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {profile.median !== undefined ? formatCompactNumber(profile.median) : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Max</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {profile.max !== undefined ? formatCompactNumber(profile.max) : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Mean</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {profile.mean !== undefined ? formatCompactNumber(profile.mean) : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Std Dev</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {profile.stdDev !== undefined ? formatCompactNumber(profile.stdDev) : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Outliers</dt>
              <dd
                className={`font-mono tabular-nums font-medium ${
                  profile.outlierCount > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {profile.outlierCount}
              </dd>
            </div>
          </dl>

          {profile.histogram && profile.histogram.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {profile.histogram.map((bin) => (
                <div key={bin.label} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                  <span className="col-span-5 text-slate-500 font-mono tabular-nums truncate">
                    {bin.label}
                  </span>
                  <div className="col-span-5 h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-slate-700 rounded-sm"
                      style={{ width: `${Math.max(bin.count > 0 ? 4 : 0, bin.pct)}%` }}
                    />
                  </div>
                  <span className="col-span-2 text-right font-mono tabular-nums text-slate-600">
                    {bin.count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Date Range */}
      {profile.inferredType === 'date' && profile.minDate && (
        <div className="p-4 space-y-2">
          <h4 className="text-xs font-semibold text-slate-900">Date Range</h4>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-[11px] text-slate-500">Earliest</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {profile.minDate}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Latest</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {profile.maxDate}
              </dd>
            </div>
          </dl>
          <p className="text-[11px] text-slate-500">
            {profile.mixedDateFormats
              ? 'Multiple date formats detected. Standardize to ISO YYYY-MM-DD.'
              : profile.nonIsoDateCount > 0
                ? 'Dates are parseable and can be normalized to ISO YYYY-MM-DD.'
                : 'All detected dates use ISO YYYY-MM-DD format.'}
          </p>
        </div>
      )}

      {/* Case Variants Detail */}
      {profile.caseVariants.length > 0 && (
        <div className="p-4 space-y-2">
          <h4 className="text-xs font-semibold text-slate-900">Casing Variants</h4>
          <div className="space-y-1.5">
            {profile.caseVariants.slice(0, 5).map((g) => (
              <div key={g.canonical} className="text-xs text-slate-600">
                <span className="font-medium text-slate-900">{g.canonical}</span>
                <span className="text-slate-400"> · </span>
                <span className="font-mono text-[11px]">
                  {g.variants.map((v) => `${v.value} (${v.count})`).join(', ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Values Frequency Chart */}
      {profile.topValues.length > 0 && (
        <div className="p-4 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-900">Top Values</h4>
          <div className="space-y-2">
            {profile.topValues.map((item) => (
              <div key={item.value} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-700 truncate font-mono text-[11px]">
                    {item.value}
                  </span>
                  <span className="text-slate-500 font-mono tabular-nums text-[11px] whitespace-nowrap shrink-0">
                    {item.count} ({item.pct.toFixed(0)}%)
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-slate-600 rounded-sm"
                    style={{ width: `${Math.max(3, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ColumnProfiler;
