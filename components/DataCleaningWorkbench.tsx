import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Undo2, Eye, EyeOff } from 'lucide-react';
import Tooltip from './Tooltip';
import type { DocsSectionId } from '../utils/apiDocsData';
import type {
  AiProviderConfig,
  AiScanOptions,
  CastTargetType,
  CleaningResult,
  CsvData,
  DataDiff,
  DataViewMode,
  DatePart,
  FuzzyClusterGroup,
  InspectorTab,
  RowFilterMode,
  SortRule,
  Suggestion,
  TransformationLogEntry,
} from '../types';
import {
  computeAllProfiles,
  computeDatasetHealth,
} from '../utils/dataProfiler';
import {
  applyFuzzyClusters,
  applyMultiSort,
  capIqrOutliers,
  castColumnType,
  changeTextCase,
  cleanNumericColumn,
  deleteColumn,
  dropRowsWithMissing,
  duplicateColumn,
  extractDatePart,
  fillMissingValues,
  findAndReplace,
  mergeColumns,
  moveColumn,
  normalizeMissingTokens,
  removeDuplicateRows,
  removeIqrOutliers,
  renameColumn,
  roundNumericColumn,
  sortByColumn,
  splitColumn,
  standardizeDatesToIso,
  stripSpecialChars,
  trimWhitespace,
  unifyCaseVariants,
  type CaseMode,
  type FillStrategy,
} from '../utils/dataCleaner';
import {
  exportCleanedCsv,
  exportCleanedJson,
  exportCleanedTsv,
  exportPipelineScript,
  exportRecipeJson,
  parseRecipeJson,
} from '../utils/exporter';
import DataTable from './DataTable';
import SuggestionsPanel from './SuggestionsPanel';
import TransformationLog from './TransformationLog';
import ColumnProfiler from './ColumnProfiler';
import WorkbenchToolbar from './WorkbenchToolbar';
import {
  FillMissingModal,
  FindReplaceModal,
  RenameColumnModal,
} from './CleaningModals';
import {
  CastTypeModal,
  FuzzyClusterModal,
  MergeColumnsModal,
  MultiSortModal,
  ShortcutsModal,
  SplitColumnModal,
} from './AdvancedCleaningModals';
import {
  CalculatedColumnModal,
  GroupByModal,
  PivotModal,
  RuleFilterModal,
} from './WranglingModals';
import {
  JoinAppendModal,
  RegexExplodeModal,
  SampleSplitModal,
  ScaleEncodeModal,
  SelectColumnsModal,
  ValidationRulesModal,
  WindowFunctionModal,
} from './AdvancedWranglingModals';
import {
  CleanStructureModal,
  CoalesceCompleteModal,
  GapFillModal,
  InsightsAlertsModal,
  ValueRecodeModal,
} from './ProWranglingModals';
import { computeQualityAlerts, type QualityAlert } from '../utils/proWranglingEngine';
import { scaleNumericColumn } from '../utils/advancedWranglingEngine';

interface DataCleaningWorkbenchProps {
  fileName: string;
  csvData: CsvData;
  originalCsvData: CsvData | null;
  lastActionDiff: DataDiff;
  stepDiffs: Record<number, DataDiff>;
  suggestions: Suggestion[];
  transformationLog: TransformationLogEntry[];
  onApplyCleaning: (result: CleaningResult) => void;
  onApproveSuggestion: (suggestion: Suggestion, index: number) => void;
  onRejectSuggestion: (index: number) => void;
  onResetOriginal: () => void;
  onRollbackToStep: (entryIndexFromNewest: number) => void;
  onReplayRecipe: (steps: ReturnType<typeof parseRecipeJson>) => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  onUndo: () => void;
  onRedo: () => void;
  aiEnabled: boolean;
  onToggleAi: (enabled: boolean) => void;
  onRunAiScan: (options: AiScanOptions) => void;
  activeProvider: AiProviderConfig;
  onOpenSettings: () => void;
  onOpenDocs?: (section?: DocsSectionId) => void;
  hasAiScanned: boolean;
  isLoading: boolean;
  error: string | null;
  onNotify: (kind: 'success' | 'info' | 'error', text: string) => void;
}

const DataCleaningWorkbench: React.FC<DataCleaningWorkbenchProps> = ({
  fileName,
  csvData,
  originalCsvData,
  lastActionDiff,
  stepDiffs,
  suggestions,
  transformationLog,
  onApplyCleaning,
  onApproveSuggestion,
  onRejectSuggestion,
  onResetOriginal,
  onRollbackToStep,
  onReplayRecipe,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  aiEnabled,
  onToggleAi,
  onRunAiScan,
  activeProvider,
  onOpenSettings,
  onOpenDocs,
  hasAiScanned,
  isLoading,
  error,
  onNotify,
}) => {
  const [selectedSuggestion, setSelectedSuggestion] = useState<Suggestion | null>(null);
  const [activeColumnIndex, setActiveColumnIndex] = useState<number | null>(
    csvData.header.length > 0 ? 0 : null
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('profiler');
  const [isLogCollapsed, setIsLogCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<RowFilterMode>('all');
  const [viewMode, setViewMode] = useState<DataViewMode>('current');
  const [highlightChanges, setHighlightChanges] = useState(true);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Modals
  const [findReplaceScope, setFindReplaceScope] = useState<'column' | 'all' | null>(null);
  const [fillMissingCol, setFillMissingCol] = useState<number | null>(null);
  const [renameCol, setRenameCol] = useState<number | null>(null);
  const [splitCol, setSplitCol] = useState<number | null>(null);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [castCol, setCastCol] = useState<number | null>(null);
  const [clusterCol, setClusterCol] = useState<number | null>(null);
  const [showMultiSort, setShowMultiSort] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showGroupBy, setShowGroupBy] = useState(false);
  const [pivotMode, setPivotMode] = useState<'pivot' | 'unpivot' | null>(null);
  const [showRuleFilter, setShowRuleFilter] = useState(false);
  const [calcTab, setCalcTab] = useState<'formula' | 'conditional' | 'bin' | null>(null);
  const [joinAppendMode, setJoinAppendMode] = useState<'join' | 'asof' | 'append' | null>(null);
  const [showSelectColumns, setShowSelectColumns] = useState(false);
  const [showWindowFn, setShowWindowFn] = useState(false);
  const [regexExplodeTab, setRegexExplodeTab] = useState<'regex' | 'explode' | null>(null);
  const [showScaleEncode, setShowScaleEncode] = useState(false);
  const [showValidationRules, setShowValidationRules] = useState(false);
  const [showSampleSplit, setShowSampleSplit] = useState(false);
  const [insightsTab, setInsightsTab] = useState<'alerts' | 'corr' | 'dict' | null>(null);
  const [structureTab, setStructureTab] = useState<'names' | 'header' | 'empty' | 'transpose' | null>(
    null
  );
  const [coalesceTab, setCoalesceTab] = useState<'coalesce' | 'complete' | null>(null);
  const [showGapFill, setShowGapFill] = useState(false);
  const [showValueRecode, setShowValueRecode] = useState(false);

  const safeActiveCol =
    activeColumnIndex !== null && activeColumnIndex < csvData.header.length
      ? activeColumnIndex
      : csvData.header.length > 0
        ? 0
        : null;

  const profiles = useMemo(() => computeAllProfiles(csvData), [csvData]);
  const health = useMemo(() => computeDatasetHealth(csvData, profiles), [csvData, profiles]);
  const alertCount = useMemo(() => computeQualityAlerts(csvData, profiles).length, [csvData, profiles]);

  const isOriginalView = viewMode === 'original' && originalCsvData !== null;
  const originalProfiles = useMemo(
    () => (isOriginalView && originalCsvData ? computeAllProfiles(originalCsvData) : []),
    [isOriginalView, originalCsvData]
  );
  const originalHealth = useMemo(
    () =>
      isOriginalView && originalCsvData
        ? computeDatasetHealth(originalCsvData, originalProfiles)
        : null,
    [isOriginalView, originalCsvData, originalProfiles]
  );

  const duplicateRowSet = useMemo(
    () => new Set(health.duplicateRowIndices),
    [health.duplicateRowIndices]
  );
  const originalDuplicateRowSet = useMemo(
    () => new Set(originalHealth?.duplicateRowIndices ?? []),
    [originalHealth]
  );

  const outlierCellMap = useMemo(() => {
    const map = new Map<string, boolean>();
    profiles.forEach((p, cIdx) => {
      p.outlierRowIndices.forEach((rIdx) => {
        map.set(`${rIdx}:${cIdx}`, true);
      });
    });
    return map;
  }, [profiles]);

  const originalOutlierCellMap = useMemo(() => {
    const map = new Map<string, boolean>();
    originalProfiles.forEach((p, cIdx) => {
      p.outlierRowIndices.forEach((rIdx) => {
        map.set(`${rIdx}:${cIdx}`, true);
      });
    });
    return map;
  }, [originalProfiles]);

  const addedColumnsSet = useMemo(
    () => new Set(lastActionDiff.addedColumns),
    [lastActionDiff.addedColumns]
  );

  // If the user switches away from an action that had cell diffs, clear the stale 'changed' filter
  useEffect(() => {
    if (filterMode === 'changed' && lastActionDiff.changedRowIndices.size === 0) {
      setFilterMode('all');
    }
  }, [filterMode, lastActionDiff.changedRowIndices.size]);

  const latestLogId = transformationLog[0]?.id ?? null;
  const prevLogIdRef = useRef<number | null>(latestLogId);
  useEffect(() => {
    if (latestLogId !== prevLogIdRef.current) {
      prevLogIdRef.current = latestLogId;
      setViewMode((prev) => (prev === 'original' ? 'current' : prev));
    }
  }, [latestLogId]);

  const displayedData = isOriginalView && originalCsvData ? originalCsvData : csvData;
  const displayedProfiles = isOriginalView ? originalProfiles : profiles;
  const displayedDupSet = isOriginalView ? originalDuplicateRowSet : duplicateRowSet;
  const displayedOutlierMap = isOriginalView ? originalOutlierCellMap : outlierCellMap;

  // Workbench keyboard shortcuts: Ctrl/Cmd+F (search), Ctrl/Cmd+H (find & replace), ? (shortcuts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (mod && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setFindReplaceScope(safeActiveCol !== null ? 'column' : 'all');
      } else if (!inInput && !mod && e.key === '?') {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
      } else if (e.key === 'Escape') {
        setFindReplaceScope(null);
        setFillMissingCol(null);
        setRenameCol(null);
        setSplitCol(null);
        setShowMergeModal(false);
        setCastCol(null);
        setClusterCol(null);
        setShowMultiSort(false);
        setShowShortcuts(false);
        setShowGroupBy(false);
        setPivotMode(null);
        setShowRuleFilter(false);
        setCalcTab(null);
        setJoinAppendMode(null);
        setShowSelectColumns(false);
        setShowWindowFn(false);
        setRegexExplodeTab(null);
        setShowScaleEncode(false);
        setShowValidationRules(false);
        setShowSampleSplit(false);
        setInsightsTab(null);
        setStructureTab(null);
        setCoalesceTab(null);
        setShowGapFill(false);
        setShowValueRecode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [safeActiveCol]);

  const handleToggleAi = (enabled: boolean) => {
    onToggleAi(enabled);
    if (enabled) setInspectorTab('ai');
  };

  const applyWithFeedback = (result: CleaningResult, emptyMessage?: string) => {
    if (result.affectedCells === 0 && result.affectedRows === 0) {
      onNotify('info', emptyMessage ?? 'No matching values needed changes.');
      return;
    }
    if (viewMode === 'original') setViewMode('current');
    onApplyCleaning(result);
  };

  const handleDeleteColumn = (colIdx: number) => {
    if (csvData.header.length <= 1) {
      onNotify('error', 'Cannot delete the last remaining column.');
      return;
    }
    const res = deleteColumn(csvData, colIdx);
    onApplyCleaning(res);
    setActiveColumnIndex((prev) => {
      if (prev === null) return 0;
      if (prev >= res.nextData.header.length) return res.nextData.header.length - 1;
      return prev;
    });
  };

  const handleMoveColumn = (colIdx: number, dir: 'left' | 'right') => {
    const res = moveColumn(csvData, colIdx, dir);
    if (res.affectedCells === 0) return;
    onApplyCleaning(res);
    setActiveColumnIndex(dir === 'left' ? colIdx - 1 : colIdx + 1);
  };

  const handleImportRecipeFile = async (file: File) => {
    try {
      const raw = await file.text();
      const steps = parseRecipeJson(raw);
      if (steps.length === 0) {
        onNotify('info', 'No replayable manual steps found in this recipe file.');
        return;
      }
      onReplayRecipe(steps);
    } catch (e) {
      onNotify(
        'error',
        e instanceof Error ? e.message : 'Failed to parse recipe JSON file.'
      );
    }
  };

  const activeColName = safeActiveCol !== null ? csvData.header[safeActiveCol] : null;
  const filterButtons: { id: RowFilterMode; label: string; count?: number }[] = [
    { id: 'all', label: 'All rows' },
    ...(lastActionDiff.changedRowIndices.size > 0 && !isOriginalView
      ? [{ id: 'changed' as RowFilterMode, label: 'Changed', count: lastActionDiff.changedRowIndices.size }]
      : []),
    { id: 'missing', label: 'Missing', count: health.missingCells },
    { id: 'duplicates', label: 'Duplicates', count: health.duplicateRows },
    { id: 'outliers', label: 'Outliers', count: health.numericOutliers },
  ];

  const healthTone =
    health.cleanCellPct >= 97
      ? 'text-emerald-700'
      : health.cleanCellPct >= 85
        ? 'text-amber-700'
        : 'text-red-700';

  return (
    <div className="h-[calc(100vh-53px)] flex flex-col bg-slate-100 overflow-hidden">
      {/* Unified Toolbar */}
      <WorkbenchToolbar
        activeColumnName={activeColName}
        activeColumnIndex={safeActiveCol}
        columnCount={csvData.header.length}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        onUndo={onUndo}
        onRedo={onRedo}
        aiEnabled={aiEnabled}
        onToggleAi={handleToggleAi}
        onTrimWhitespace={(scope) =>
          applyWithFeedback(
            trimWhitespace(csvData, scope === 'column' ? safeActiveCol : null),
            'No extra whitespace found.'
          )
        }
        onChangeCase={(mode: CaseMode) => {
          if (safeActiveCol === null) return;
          applyWithFeedback(changeTextCase(csvData, safeActiveCol, mode));
        }}
        onUnifyCaseVariants={() => {
          if (safeActiveCol === null) return;
          applyWithFeedback(
            unifyCaseVariants(csvData, safeActiveCol),
            'No inconsistent casing groups found in this column.'
          );
        }}
        onOpenFuzzyCluster={() => {
          if (safeActiveCol !== null) setClusterCol(safeActiveCol);
        }}
        onStripSpecialChars={() => {
          if (safeActiveCol === null) return;
          applyWithFeedback(
            stripSpecialChars(csvData, safeActiveCol),
            'No special characters found in this column.'
          );
        }}
        onOpenFindReplace={(scope) => setFindReplaceScope(scope)}
        onNormalizeMissing={(scope) =>
          applyWithFeedback(
            normalizeMissingTokens(csvData, scope === 'column' ? safeActiveCol : null),
            'No placeholder missing tokens found.'
          )
        }
        onOpenFillMissing={() => {
          if (safeActiveCol !== null) setFillMissingCol(safeActiveCol);
        }}
        onDropMissingRows={(scope) =>
          applyWithFeedback(
            dropRowsWithMissing(csvData, scope === 'column' ? safeActiveCol : null),
            'No rows with missing values found.'
          )
        }
        onRemoveDuplicates={(scope) =>
          applyWithFeedback(
            removeDuplicateRows(csvData, scope === 'column' ? safeActiveCol : null),
            'No duplicate rows found.'
          )
        }
        onCleanNumeric={() => {
          if (safeActiveCol === null) return;
          applyWithFeedback(
            cleanNumericColumn(csvData, safeActiveCol),
            'No currency, comma, or percentage symbols to clean.'
          );
        }}
        onRoundNumeric={(decimals) => {
          if (safeActiveCol === null) return;
          applyWithFeedback(roundNumericColumn(csvData, safeActiveCol, decimals));
        }}
        onCapOutliers={() => {
          if (safeActiveCol === null) return;
          applyWithFeedback(
            capIqrOutliers(csvData, safeActiveCol),
            'No IQR outliers detected in this column.'
          );
        }}
        onRemoveOutliers={() => {
          if (safeActiveCol === null) return;
          applyWithFeedback(
            removeIqrOutliers(csvData, safeActiveCol),
            'No IQR outlier rows detected in this column.'
          );
        }}
        onStandardizeDates={() => {
          if (safeActiveCol === null) return;
          applyWithFeedback(
            standardizeDatesToIso(csvData, safeActiveCol),
            'All recognizable dates are already ISO YYYY-MM-DD.'
          );
        }}
        onExtractDatePart={(part: DatePart) => {
          if (safeActiveCol === null) return;
          applyWithFeedback(
            extractDatePart(csvData, safeActiveCol, part),
            'No parseable dates found in this column.'
          );
        }}
        onOpenRenameColumn={() => {
          if (safeActiveCol !== null) setRenameCol(safeActiveCol);
        }}
        onOpenSplitColumn={() => {
          if (safeActiveCol !== null) setSplitCol(safeActiveCol);
        }}
        onOpenMergeColumns={() => setShowMergeModal(true)}
        onOpenCastType={() => {
          if (safeActiveCol !== null) setCastCol(safeActiveCol);
        }}
        onMoveColumn={(dir) => {
          if (safeActiveCol !== null) handleMoveColumn(safeActiveCol, dir);
        }}
        onDuplicateColumn={() => {
          if (safeActiveCol === null) return;
          onApplyCleaning(duplicateColumn(csvData, safeActiveCol));
        }}
        onDeleteColumn={() => {
          if (safeActiveCol !== null) handleDeleteColumn(safeActiveCol);
        }}
        onSortColumn={(dir) => {
          if (safeActiveCol === null) return;
          onApplyCleaning(sortByColumn(csvData, safeActiveCol, dir));
        }}
        onOpenMultiSort={() => setShowMultiSort(true)}
        onOpenGroupBy={() => setShowGroupBy(true)}
        onOpenPivot={(mode) => setPivotMode(mode)}
        onOpenRuleFilter={() => setShowRuleFilter(true)}
        onOpenCalculatedColumn={(tab) => setCalcTab(tab)}
        onOpenJoinAppend={(mode) => setJoinAppendMode(mode)}
        onOpenSelectColumns={() => setShowSelectColumns(true)}
        onOpenWindowFunction={() => setShowWindowFn(true)}
        onOpenRegexExplode={(tab) => setRegexExplodeTab(tab)}
        onOpenScaleEncode={() => setShowScaleEncode(true)}
        onOpenValidationRules={() => setShowValidationRules(true)}
        onOpenSampleSplit={() => setShowSampleSplit(true)}
        onOpenInsights={(tab) => setInsightsTab(tab)}
        onOpenCleanStructure={(tab) => setStructureTab(tab)}
        onOpenCoalesceComplete={(tab) => setCoalesceTab(tab)}
        onOpenGapFill={() => setShowGapFill(true)}
        onOpenValueRecode={() => setShowValueRecode(true)}
        onExportCsv={() => onNotify('success', `Exported ${exportCleanedCsv(csvData, fileName)}`)}
        onExportTsv={() => onNotify('success', `Exported ${exportCleanedTsv(csvData, fileName)}`)}
        onExportJson={() => onNotify('success', `Exported ${exportCleanedJson(csvData, fileName)}`)}
        onExportScript={(lang) =>
          onNotify('success', `Exported ${exportPipelineScript(transformationLog, fileName, lang)}`)
        }
        onExportRecipe={() =>
          onNotify('success', `Exported ${exportRecipeJson(transformationLog, fileName)}`)
        }
        onImportRecipeFile={handleImportRecipeFile}
        onOpenShortcuts={() => setShowShortcuts(true)}
        onOpenDocs={onOpenDocs}
        logCount={transformationLog.length}
      />

      {/* Main Split Grid */}
      <div className="flex-grow min-h-0 flex flex-col lg:flex-row gap-3 p-3 overflow-hidden">
        {/* Left Column: Table + Collapsible Log */}
        <div className="flex-grow min-w-0 min-h-0 flex flex-col gap-3">
          {/* Data Table Surface */}
          <div className="flex-grow min-h-0 bg-white rounded-lg border border-slate-200 flex flex-col overflow-hidden">
            {/* Compact Dataset Health & Search Strip */}
            <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 text-xs text-slate-600 flex-wrap tabular-nums">
                <span className="font-semibold text-slate-900">{fileName}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <Tooltip content="Percentage of cells with valid, non-missing, clean formatting" placement="bottom">
                  <span className={`font-semibold cursor-default ${healthTone}`}>
                    {health.cleanCellPct.toFixed(1)}% clean
                  </span>
                </Tooltip>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>{health.totalRows} rows</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>{health.totalCols} cols</span>
                {health.missingCells > 0 && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <Tooltip content="Click to filter rows with empty cells or placeholder missing tokens" placement="bottom">
                      <button
                        type="button"
                        onClick={() => setFilterMode('missing')}
                        className="text-red-600 font-medium hover:underline"
                      >
                        {health.missingCells} missing
                      </button>
                    </Tooltip>
                  </>
                )}
                {health.duplicateRows > 0 && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <Tooltip content="Click to filter exact duplicate rows" placement="bottom">
                      <button
                        type="button"
                        onClick={() => setFilterMode('duplicates')}
                        className="text-amber-700 font-medium hover:underline"
                      >
                        {health.duplicateRows} duplicate{health.duplicateRows === 1 ? '' : 's'}
                      </button>
                    </Tooltip>
                  </>
                )}
                {health.whitespaceCells > 0 && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <Tooltip content="Cells with leading, trailing, or repeated spaces (fix via Text → Trim whitespace)" placement="bottom">
                      <span className="text-slate-600 cursor-default">{health.whitespaceCells} whitespace</span>
                    </Tooltip>
                  </>
                )}
                {health.numericOutliers > 0 && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <Tooltip content="Click to filter rows containing 1.5×IQR numeric outliers" placement="bottom">
                      <button
                        type="button"
                        onClick={() => setFilterMode('outliers')}
                        className="text-amber-700 hover:underline"
                      >
                        {health.numericOutliers} outlier{health.numericOutliers === 1 ? '' : 's'}
                      </button>
                    </Tooltip>
                  </>
                )}
                {alertCount > 0 && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <Tooltip content="Open data quality alerts panel to inspect warnings and one-click fixes" placement="bottom">
                      <button
                        type="button"
                        onClick={() => setInsightsTab('alerts')}
                        className="text-slate-900 font-semibold hover:underline"
                      >
                        {alertCount} alert{alertCount === 1 ? '' : 's'}
                      </button>
                    </Tooltip>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {originalCsvData && (
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200">
                    {(
                      [
                        { id: 'current', label: 'Current', tip: 'Show the latest cleaned dataset' },
                        { id: 'diff', label: 'Diff', tip: 'Show inline before → after values for changed cells' },
                        { id: 'original', label: 'Original', tip: 'Inspect the untouched dataset as originally imported' },
                      ] as { id: DataViewMode; label: string; tip: string }[]
                    ).map((mode) => (
                      <Tooltip key={mode.id} content={mode.tip} placement="bottom">
                        <button
                          type="button"
                          onClick={() => setViewMode(mode.id)}
                          className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            viewMode === mode.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {mode.label}
                        </button>
                      </Tooltip>
                    ))}
                  </div>
                )}

                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200">
                  {filterButtons.map((btn) => {
                    const tipMap: Record<RowFilterMode, string> = {
                      all: 'Show every row in the dataset',
                      changed: 'Show only rows modified by the most recent step',
                      missing: 'Show only rows with empty cells or missing tokens',
                      duplicates: 'Show only exact duplicate rows',
                      outliers: 'Show only rows with numeric IQR outliers',
                    };
                    return (
                      <Tooltip key={btn.id} content={tipMap[btn.id]} placement="bottom">
                        <button
                          type="button"
                          onClick={() => setFilterMode(btn.id)}
                          className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap tabular-nums ${
                            filterMode === btn.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {btn.label}
                          {btn.count !== undefined && btn.count > 0 ? ` (${btn.count})` : ''}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>

                <Tooltip content="Filter visible rows containing your search term" shortcut="Ctrl+F" placement="bottom">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search rows..."
                      className="pl-8 pr-7 py-1 text-xs bg-white border border-slate-200 rounded-md w-40 focus:w-52 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </Tooltip>
              </div>
            </div>

            {/* Last Action Effect Strip */}
            {transformationLog.length > 0 && !isOriginalView && (
              <div className="px-4 py-1.5 bg-emerald-50/50 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-emerald-900 whitespace-nowrap">
                    Last action:
                  </span>
                  <span className="text-slate-800 truncate">{transformationLog[0].description}</span>
                  <span className="text-emerald-300" aria-hidden="true">·</span>
                  <span className="text-emerald-800 font-medium tabular-nums whitespace-nowrap">
                    {lastActionDiff.summaryText}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {lastActionDiff.totalChangedCells > 0 && (
                    <>
                      <Tooltip content="Toggle green highlights on cells changed by the last step" placement="bottom">
                        <button
                          type="button"
                          onClick={() => setHighlightChanges((prev) => !prev)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100/70 rounded transition-colors whitespace-nowrap"
                        >
                          {highlightChanges ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3" />
                          )}
                          <span>{highlightChanges ? 'Highlight on' : 'Highlight off'}</span>
                        </button>
                      </Tooltip>
                      <Tooltip content="Compare previous and new cell values side by side inside the table" placement="bottom">
                        <button
                          type="button"
                          onClick={() =>
                            setViewMode((prev) => (prev === 'diff' ? 'current' : 'diff'))
                          }
                          className="px-2 py-0.5 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-100/60 rounded transition-colors whitespace-nowrap"
                        >
                          {viewMode === 'diff' ? 'Hide inline diff' : 'Inline diff'}
                        </button>
                      </Tooltip>
                    </>
                  )}
                  {canUndo && (
                    <button
                      type="button"
                      onClick={onUndo}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
                    >
                      <Undo2 className="w-3 h-3" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {isOriginalView && (
              <div className="px-4 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-3 text-xs shrink-0">
                <span className="text-slate-700">
                  Viewing <span className="font-semibold text-slate-900">original imported dataset</span> (read-only comparison).
                </span>
                <button
                  type="button"
                  onClick={() => setViewMode('current')}
                  className="px-2 py-0.5 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors whitespace-nowrap"
                >
                  Return to current
                </button>
              </div>
            )}

            <DataTable
              csvData={displayedData}
              profiles={displayedProfiles}
              activeColumnIndex={safeActiveCol}
              onSelectColumn={(idx) => {
                setActiveColumnIndex(idx);
                setInspectorTab('profiler');
              }}
              highlightedSuggestion={selectedSuggestion}
              duplicateRowSet={displayedDupSet}
              outlierCellMap={displayedOutlierMap}
              searchQuery={searchQuery}
              filterMode={filterMode}
              diffMap={lastActionDiff.changedCells}
              changedRowIndices={lastActionDiff.changedRowIndices}
              addedColumns={addedColumnsSet}
              viewMode={viewMode}
              highlightChanges={highlightChanges}
              readOnly={isOriginalView}
              onSortColumn={(cIdx, dir) => onApplyCleaning(sortByColumn(csvData, cIdx, dir))}
              onTrimColumn={(cIdx) =>
                applyWithFeedback(trimWhitespace(csvData, cIdx), 'No extra whitespace in this column.')
              }
              onChangeCase={(cIdx, mode) => applyWithFeedback(changeTextCase(csvData, cIdx, mode))}
              onOpenFuzzyCluster={(cIdx) => setClusterCol(cIdx)}
              onOpenFillMissing={(cIdx) => setFillMissingCol(cIdx)}
              onCleanNumeric={(cIdx) =>
                applyWithFeedback(
                  cleanNumericColumn(csvData, cIdx),
                  'No currency, comma, or percentage symbols found.'
                )
              }
              onStandardizeDates={(cIdx) =>
                applyWithFeedback(
                  standardizeDatesToIso(csvData, cIdx),
                  'Dates already use ISO YYYY-MM-DD.'
                )
              }
              onOpenSplitColumn={(cIdx) => setSplitCol(cIdx)}
              onOpenCastType={(cIdx) => setCastCol(cIdx)}
              onMoveColumn={handleMoveColumn}
              onOpenRenameColumn={(cIdx) => setRenameCol(cIdx)}
              onDuplicateColumn={(cIdx) => onApplyCleaning(duplicateColumn(csvData, cIdx))}
              onDeleteColumn={handleDeleteColumn}
            />
          </div>

          {/* Collapsible Bottom Log & Script Drawer */}
          <div
            className={`bg-white rounded-lg border border-slate-200 overflow-hidden shrink-0 transition-all ${
              isLogCollapsed ? 'h-[37px]' : 'h-[190px]'
            }`}
          >
            <TransformationLog
              logEntries={transformationLog}
              stepDiffs={stepDiffs}
              fileName={fileName}
              isCollapsed={isLogCollapsed}
              onToggleCollapse={() => setIsLogCollapsed((prev) => !prev)}
              onExportScript={(lang) =>
                onNotify('success', `Exported ${exportPipelineScript(transformationLog, fileName, lang)}`)
              }
              onResetOriginal={onResetOriginal}
              onRollbackToStep={onRollbackToStep}
            />
          </div>
        </div>

        {/* Right Inspector Rail: Column Profiler | AI Suggestions */}
        <aside className="w-full lg:w-[348px] shrink-0 min-h-[260px] lg:min-h-0 bg-white rounded-lg border border-slate-200 flex flex-col overflow-hidden">
          <div className="px-2 border-b border-slate-200 bg-slate-50/70 flex items-center shrink-0">
            <Tooltip className="flex-1 flex" content="Pick any column to inspect statistics, missingness, histograms, outliers, and quick actions" placement="bottom">
              <button
                type="button"
                onClick={() => setInspectorTab('profiler')}
                className={`w-full py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  inspectorTab === 'profiler'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Column Profiler
              </button>
            </Tooltip>
            <Tooltip className="flex-1 flex" content="Run opt-in AI scans and approve or reject explainable cleaning suggestions" placement="bottom">
              <button
                type="button"
                onClick={() => setInspectorTab('ai')}
                className={`w-full py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  inspectorTab === 'ai'
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                AI Suggestions{aiEnabled && suggestions.length > 0 ? ` (${suggestions.length})` : ''}
              </button>
            </Tooltip>
          </div>

          <div className="flex-grow overflow-y-auto">
            {inspectorTab === 'profiler' ? (
              <ColumnProfiler
                profiles={displayedProfiles}
                activeColumnIndex={safeActiveCol}
                onSelectColumn={(idx) => setActiveColumnIndex(idx)}
                profile={
                  safeActiveCol !== null ? displayedProfiles[safeActiveCol] ?? null : null
                }
                columnCount={displayedData.header.length}
                readOnly={isOriginalView}
                onTrimWhitespace={() => {
                  if (safeActiveCol !== null) {
                    applyWithFeedback(trimWhitespace(csvData, safeActiveCol));
                  }
                }}
                onNormalizeMissing={() => {
                  if (safeActiveCol !== null) {
                    applyWithFeedback(normalizeMissingTokens(csvData, safeActiveCol));
                  }
                }}
                onOpenFillMissing={() => {
                  if (safeActiveCol !== null) setFillMissingCol(safeActiveCol);
                }}
                onUnifyCaseVariants={() => {
                  if (safeActiveCol !== null) {
                    applyWithFeedback(unifyCaseVariants(csvData, safeActiveCol));
                  }
                }}
                onChangeCase={(mode) => {
                  if (safeActiveCol !== null) {
                    applyWithFeedback(changeTextCase(csvData, safeActiveCol, mode));
                  }
                }}
                onOpenFuzzyCluster={() => {
                  if (safeActiveCol !== null) setClusterCol(safeActiveCol);
                }}
                onStandardizeDates={() => {
                  if (safeActiveCol !== null) {
                    applyWithFeedback(standardizeDatesToIso(csvData, safeActiveCol));
                  }
                }}
                onCapOutliers={() => {
                  if (safeActiveCol !== null) {
                    applyWithFeedback(capIqrOutliers(csvData, safeActiveCol));
                  }
                }}
                onCleanNumeric={() => {
                  if (safeActiveCol !== null) {
                    applyWithFeedback(cleanNumericColumn(csvData, safeActiveCol));
                  }
                }}
                onOpenFindReplace={() =>
                  setFindReplaceScope(safeActiveCol !== null ? 'column' : 'all')
                }
                onSortColumn={(dir) => {
                  if (safeActiveCol !== null) {
                    onApplyCleaning(sortByColumn(csvData, safeActiveCol, dir));
                  }
                }}
                onOpenSplitColumn={() => {
                  if (safeActiveCol !== null) setSplitCol(safeActiveCol);
                }}
                onOpenCastType={() => {
                  if (safeActiveCol !== null) setCastCol(safeActiveCol);
                }}
                onOpenRenameColumn={() => {
                  if (safeActiveCol !== null) setRenameCol(safeActiveCol);
                }}
                onDuplicateColumn={() => {
                  if (safeActiveCol !== null) {
                    onApplyCleaning(duplicateColumn(csvData, safeActiveCol));
                  }
                }}
                onDeleteColumn={() => {
                  if (safeActiveCol !== null) handleDeleteColumn(safeActiveCol);
                }}
              />
            ) : (
              <SuggestionsPanel
                aiEnabled={aiEnabled}
                onEnableAi={() => handleToggleAi(true)}
                onRunScan={onRunAiScan}
                activeProvider={activeProvider}
                onOpenSettings={onOpenSettings}
                columns={csvData.header}
                activeColumnName={activeColName}
                hasScanned={hasAiScanned}
                sampleSize={Math.min(20, csvData.rows.length)}
                suggestions={suggestions}
                onApprove={onApproveSuggestion}
                onReject={onRejectSuggestion}
                onSelect={setSelectedSuggestion}
                isLoading={isLoading}
                error={error}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Interactive Modals */}
      {findReplaceScope !== null && (
        <FindReplaceModal
          csvData={csvData}
          initialScope={findReplaceScope}
          activeColumnIndex={safeActiveCol}
          onClose={() => setFindReplaceScope(null)}
          onApply={(colIdx, findVal, replaceVal, options) => {
            applyWithFeedback(findAndReplace(csvData, colIdx, findVal, replaceVal, options));
          }}
        />
      )}

      {fillMissingCol !== null && profiles[fillMissingCol] && (
        <FillMissingModal
          profile={profiles[fillMissingCol]}
          onClose={() => setFillMissingCol(null)}
          onApply={(strategy: FillStrategy, constantValue: string) => {
            applyWithFeedback(fillMissingValues(csvData, fillMissingCol, strategy, constantValue));
          }}
        />
      )}

      {renameCol !== null && csvData.header[renameCol] && (
        <RenameColumnModal
          currentName={csvData.header[renameCol]}
          existingNames={csvData.header}
          onClose={() => setRenameCol(null)}
          onApply={(newName) => {
            onApplyCleaning(renameColumn(csvData, renameCol, newName));
          }}
        />
      )}

      {splitCol !== null && csvData.header[splitCol] && (
        <SplitColumnModal
          csvData={csvData}
          colIndex={splitCol}
          onClose={() => setSplitCol(null)}
          onApply={(delimiter, newNames, dropOriginal) => {
            applyWithFeedback(splitColumn(csvData, splitCol, delimiter, newNames, dropOriginal));
          }}
        />
      )}

      {showMergeModal && csvData.header.length >= 2 && (
        <MergeColumnsModal
          csvData={csvData}
          initialColA={safeActiveCol ?? 0}
          onClose={() => setShowMergeModal(false)}
          onApply={(colA, colB, sep, newName, dropOriginals) => {
            applyWithFeedback(mergeColumns(csvData, colA, colB, sep, newName, dropOriginals));
          }}
        />
      )}

      {castCol !== null && csvData.header[castCol] && (
        <CastTypeModal
          csvData={csvData}
          colIndex={castCol}
          onClose={() => setCastCol(null)}
          onApply={(targetType: CastTargetType, clearUnparseable: boolean) => {
            applyWithFeedback(castColumnType(csvData, castCol, targetType, clearUnparseable));
          }}
        />
      )}

      {clusterCol !== null && csvData.header[clusterCol] && (
        <FuzzyClusterModal
          csvData={csvData}
          colIndex={clusterCol}
          onClose={() => setClusterCol(null)}
          onApply={(clusters: FuzzyClusterGroup[]) => {
            applyWithFeedback(applyFuzzyClusters(csvData, clusterCol, clusters));
          }}
        />
      )}

      {showMultiSort && (
        <MultiSortModal
          csvData={csvData}
          initialColIndex={safeActiveCol ?? 0}
          onClose={() => setShowMultiSort(false)}
          onApply={(rules: SortRule[]) => {
            onApplyCleaning(applyMultiSort(csvData, rules));
          }}
        />
      )}

      {showGroupBy && (
        <GroupByModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          onClose={() => setShowGroupBy(false)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {pivotMode !== null && (
        <PivotModal
          csvData={csvData}
          initialMode={pivotMode}
          onClose={() => setPivotMode(null)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {showRuleFilter && (
        <RuleFilterModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          onClose={() => setShowRuleFilter(false)}
          onApply={(res) => applyWithFeedback(res, 'No rows matched the filter criteria to change.')}
        />
      )}

      {calcTab !== null && (
        <CalculatedColumnModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          initialTab={calcTab}
          onClose={() => setCalcTab(null)}
          onApply={(res) => applyWithFeedback(res, 'No values generated for the new column.')}
        />
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {joinAppendMode !== null && (
        <JoinAppendModal
          csvData={csvData}
          initialMode={joinAppendMode}
          onClose={() => setJoinAppendMode(null)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {showSelectColumns && (
        <SelectColumnsModal
          csvData={csvData}
          profiles={profiles}
          onClose={() => setShowSelectColumns(false)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {showWindowFn && (
        <WindowFunctionModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          onClose={() => setShowWindowFn(false)}
          onApply={(res) => applyWithFeedback(res, 'No values computed for window column.')}
        />
      )}

      {regexExplodeTab !== null && (
        <RegexExplodeModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          initialTab={regexExplodeTab}
          onClose={() => setRegexExplodeTab(null)}
          onApply={(res) => applyWithFeedback(res, 'No matches or expanded rows found.')}
        />
      )}

      {showScaleEncode && (
        <ScaleEncodeModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          onClose={() => setShowScaleEncode(false)}
          onApply={(res) => applyWithFeedback(res, 'No values transformed.')}
        />
      )}

      {showValidationRules && (
        <ValidationRulesModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          onClose={() => setShowValidationRules(false)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {showSampleSplit && (
        <SampleSplitModal
          csvData={csvData}
          onClose={() => setShowSampleSplit(false)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {insightsTab !== null && (
        <InsightsAlertsModal
          fileName={fileName}
          csvData={csvData}
          profiles={profiles}
          initialTab={insightsTab}
          onClose={() => setInsightsTab(null)}
          onQuickFix={(alert: QualityAlert) => {
            if (viewMode === 'original') setViewMode('current');
            switch (alert.actionKind) {
              case 'remove_duplicates':
                applyWithFeedback(removeDuplicateRows(csvData, null));
                break;
              case 'drop_column':
                if (alert.columnIndex !== undefined) handleDeleteColumn(alert.columnIndex);
                break;
              case 'log1p':
                if (alert.columnName) {
                  applyWithFeedback(scaleNumericColumn(csvData, alert.columnName, 'log1p', false));
                }
                break;
              case 'trim_whitespace':
                if (alert.columnIndex !== undefined) {
                  applyWithFeedback(trimWhitespace(csvData, alert.columnIndex));
                }
                break;
              case 'unify_case':
                if (alert.columnIndex !== undefined) {
                  applyWithFeedback(unifyCaseVariants(csvData, alert.columnIndex));
                }
                break;
              case 'standardize_dates':
                if (alert.columnIndex !== undefined) {
                  applyWithFeedback(standardizeDatesToIso(csvData, alert.columnIndex));
                }
                break;
              case 'normalize_missing':
                if (alert.columnIndex !== undefined) {
                  applyWithFeedback(normalizeMissingTokens(csvData, alert.columnIndex));
                }
                break;
            }
          }}
        />
      )}

      {structureTab !== null && (
        <CleanStructureModal
          csvData={csvData}
          initialTab={structureTab}
          onClose={() => setStructureTab(null)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {coalesceTab !== null && (
        <CoalesceCompleteModal
          csvData={csvData}
          initialTab={coalesceTab}
          onClose={() => setCoalesceTab(null)}
          onApply={(res) => {
            if (viewMode === 'original') setViewMode('current');
            onApplyCleaning(res);
          }}
        />
      )}

      {showGapFill && (
        <GapFillModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          onClose={() => setShowGapFill(false)}
          onApply={(res) => applyWithFeedback(res, 'No missing gaps could be filled.')}
        />
      )}

      {showValueRecode && (
        <ValueRecodeModal
          csvData={csvData}
          initialColumnIndex={safeActiveCol ?? 0}
          onClose={() => setShowValueRecode(false)}
          onApply={(res) => applyWithFeedback(res, 'No values changed.')}
        />
      )}
    </div>
  );
};

export default DataCleaningWorkbench;