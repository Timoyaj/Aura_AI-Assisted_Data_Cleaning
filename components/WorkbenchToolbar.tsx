import React, { useEffect, useRef, useState } from 'react';
import {
  Undo2,
  Redo2,
  ChevronDown,
  Download,
  Upload,
  Type,
  Eraser,
  Hash,
  Calendar,
  Rows3,
  Columns3,
  Sparkles,
  FileSpreadsheet,
  FileCode2,
  FileJson,
  Keyboard,
  TableProperties,
  SlidersHorizontal,
  BarChart3,
} from 'lucide-react';
import type { DatePart } from '../types';
import type { CaseMode } from '../utils/dataCleaner';

export interface WorkbenchToolbarProps {
  activeColumnName: string | null;
  activeColumnIndex: number | null;
  columnCount: number;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  onUndo: () => void;
  onRedo: () => void;
  aiEnabled: boolean;
  onToggleAi: (enabled: boolean) => void;
  // Manual cleaning actions
  onTrimWhitespace: (scope: 'column' | 'all') => void;
  onChangeCase: (mode: CaseMode) => void;
  onUnifyCaseVariants: () => void;
  onOpenFuzzyCluster: () => void;
  onStripSpecialChars: () => void;
  onOpenFindReplace: (scope: 'column' | 'all') => void;
  onNormalizeMissing: (scope: 'column' | 'all') => void;
  onOpenFillMissing: () => void;
  onDropMissingRows: (scope: 'column' | 'all') => void;
  onRemoveDuplicates: (scope: 'column' | 'all') => void;
  onCleanNumeric: () => void;
  onRoundNumeric: (decimals: number) => void;
  onCapOutliers: () => void;
  onRemoveOutliers: () => void;
  onStandardizeDates: () => void;
  onExtractDatePart: (part: DatePart) => void;
  onOpenRenameColumn: () => void;
  onOpenSplitColumn: () => void;
  onOpenMergeColumns: () => void;
  onOpenCastType: () => void;
  onMoveColumn: (dir: 'left' | 'right') => void;
  onDuplicateColumn: () => void;
  onDeleteColumn: () => void;
  onSortColumn: (dir: 'asc' | 'desc') => void;
  onOpenMultiSort: () => void;
  // Advanced wrangling & transformation
  onOpenGroupBy: () => void;
  onOpenPivot: (mode: 'pivot' | 'unpivot') => void;
  onOpenRuleFilter: () => void;
  onOpenCalculatedColumn: (tab: 'formula' | 'conditional' | 'bin') => void;
  onOpenJoinAppend: (mode: 'join' | 'asof' | 'append') => void;
  onOpenSelectColumns: () => void;
  onOpenWindowFunction: () => void;
  onOpenRegexExplode: (tab: 'regex' | 'explode') => void;
  onOpenScaleEncode: () => void;
  onOpenValidationRules: () => void;
  onOpenSampleSplit: () => void;
  // Pro API / Explore tools
  onOpenInsights: (tab: 'alerts' | 'corr' | 'dict') => void;
  onOpenCleanStructure: (tab: 'names' | 'header' | 'empty' | 'transpose') => void;
  onOpenCoalesceComplete: (tab: 'coalesce' | 'complete') => void;
  onOpenGapFill: () => void;
  onOpenValueRecode: () => void;
  // Exports & imports
  onExportCsv: () => void;
  onExportTsv: () => void;
  onExportJson: () => void;
  onExportScript: (lang: 'python' | 'r') => void;
  onExportRecipe: () => void;
  onImportRecipeFile: (file: File) => void;
  onOpenShortcuts: () => void;
  logCount: number;
}

type MenuId =
  | 'text'
  | 'missing'
  | 'numbers'
  | 'dates'
  | 'rows'
  | 'columns'
  | 'transform'
  | 'wrangle'
  | 'explore'
  | 'export'
  | null;

interface MenuItemProps {
  label: string;
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({ label, hint, disabled, danger, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-4 transition-colors ${
      disabled
        ? 'text-slate-300 cursor-not-allowed'
        : danger
          ? 'text-red-600 hover:bg-red-50'
          : 'text-slate-700 hover:bg-slate-100'
    }`}
  >
    <span className="font-medium whitespace-nowrap">{label}</span>
    {hint && <span className="text-[11px] text-slate-400 whitespace-nowrap">{hint}</span>}
  </button>
);

const MenuDivider: React.FC = () => <div className="my-1 border-t border-slate-100" />;

const WorkbenchToolbar: React.FC<WorkbenchToolbarProps> = ({
  activeColumnName,
  activeColumnIndex,
  columnCount,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  aiEnabled,
  onToggleAi,
  onTrimWhitespace,
  onChangeCase,
  onUnifyCaseVariants,
  onOpenFuzzyCluster,
  onStripSpecialChars,
  onOpenFindReplace,
  onNormalizeMissing,
  onOpenFillMissing,
  onDropMissingRows,
  onRemoveDuplicates,
  onCleanNumeric,
  onRoundNumeric,
  onCapOutliers,
  onRemoveOutliers,
  onStandardizeDates,
  onExtractDatePart,
  onOpenRenameColumn,
  onOpenSplitColumn,
  onOpenMergeColumns,
  onOpenCastType,
  onMoveColumn,
  onDuplicateColumn,
  onDeleteColumn,
  onSortColumn,
  onOpenMultiSort,
  onOpenGroupBy,
  onOpenPivot,
  onOpenRuleFilter,
  onOpenCalculatedColumn,
  onOpenJoinAppend,
  onOpenSelectColumns,
  onOpenWindowFunction,
  onOpenRegexExplode,
  onOpenScaleEncode,
  onOpenValidationRules,
  onOpenSampleSplit,
  onOpenInsights,
  onOpenCleanStructure,
  onOpenCoalesceComplete,
  onOpenGapFill,
  onOpenValueRecode,
  onExportCsv,
  onExportTsv,
  onExportJson,
  onExportScript,
  onExportRecipe,
  onImportRecipeFile,
  onOpenShortcuts,
  logCount,
}) => {
  const [openMenu, setOpenMenu] = useState<MenuId>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const recipeInputRef = useRef<HTMLInputElement>(null);
  const hasCol = activeColumnIndex !== null;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const toggleMenu = (id: MenuId) => setOpenMenu((prev) => (prev === id ? null : id));
  const runAndClose = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const triggerBtnClass = (id: MenuId) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
      openMenu === id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
    }`;

  return (
    <div
      ref={toolbarRef}
      className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-3 flex-wrap lg:flex-nowrap relative z-30"
    >
      <input
        ref={recipeInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImportRecipeFile(file);
          e.target.value = '';
        }}
      />

      {/* Left: Undo/Redo + Manual Cleaning Menus */}
      <div className="flex items-center gap-1 flex-wrap">
        <div className="flex items-center gap-0.5 pr-2 mr-1 border-r border-slate-200">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo (Ctrl+Z)'}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Undo</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo (Ctrl+Shift+Z)'}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Redo</span>
          </button>
        </div>

        {/* Text Menu */}
        <div className="relative">
          <button type="button" onClick={() => toggleMenu('text')} className={triggerBtnClass('text')}>
            <Type className="w-3.5 h-3.5" />
            <span>Text</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'text' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Trim whitespace (all columns)"
                onClick={() => runAndClose(() => onTrimWhitespace('all'))}
              />
              <MenuItem
                label="Trim whitespace (active column)"
                hint={hasCol ? activeColumnName! : 'Select col'}
                disabled={!hasCol}
                onClick={() => runAndClose(() => onTrimWhitespace('column'))}
              />
              <MenuDivider />
              <MenuItem
                label="Convert to UPPERCASE"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onChangeCase('upper'))}
              />
              <MenuItem
                label="Convert to lowercase"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onChangeCase('lower'))}
              />
              <MenuItem
                label="Convert to Title Case"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onChangeCase('title'))}
              />
              <MenuItem
                label="Unify inconsistent casing"
                disabled={!hasCol}
                onClick={() => runAndClose(onUnifyCaseVariants)}
              />
              <MenuItem
                label="Cluster similar values..."
                hint="Fuzzy"
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenFuzzyCluster)}
              />
              <MenuDivider />
              <MenuItem
                label="Strip special characters"
                disabled={!hasCol}
                onClick={() => runAndClose(onStripSpecialChars)}
              />
              <MenuItem
                label="Find & replace..."
                hint="Ctrl+H"
                onClick={() => runAndClose(() => onOpenFindReplace(hasCol ? 'column' : 'all'))}
              />
            </div>
          )}
        </div>

        {/* Missing Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('missing')}
            className={triggerBtnClass('missing')}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Missing</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'missing' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Normalize missing tokens (all)"
                hint="N/A, null, -"
                onClick={() => runAndClose(() => onNormalizeMissing('all'))}
              />
              <MenuItem
                label="Normalize tokens (active col)"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onNormalizeMissing('column'))}
              />
              <MenuDivider />
              <MenuItem
                label="Fill missing values..."
                hint="Mean/Med/Mode"
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenFillMissing)}
              />
              <MenuDivider />
              <MenuItem
                label="Drop rows missing in active col"
                disabled={!hasCol}
                danger
                onClick={() => runAndClose(() => onDropMissingRows('column'))}
              />
              <MenuItem
                label="Drop rows with any missing cell"
                danger
                onClick={() => runAndClose(() => onDropMissingRows('all'))}
              />
            </div>
          )}
        </div>

        {/* Numbers Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('numbers')}
            className={triggerBtnClass('numbers')}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>Numbers</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'numbers' && (
            <div className="absolute left-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Clean currency / commas / %"
                disabled={!hasCol}
                onClick={() => runAndClose(onCleanNumeric)}
              />
              <MenuDivider />
              <MenuItem
                label="Round to integers (0 decimals)"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onRoundNumeric(0))}
              />
              <MenuItem
                label="Round to 2 decimals"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onRoundNumeric(2))}
              />
              <MenuDivider />
              <MenuItem
                label="Cap IQR outliers (winsorize)"
                disabled={!hasCol}
                onClick={() => runAndClose(onCapOutliers)}
              />
              <MenuItem
                label="Remove IQR outlier rows"
                disabled={!hasCol}
                danger
                onClick={() => runAndClose(onRemoveOutliers)}
              />
            </div>
          )}
        </div>

        {/* Dates Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('dates')}
            className={triggerBtnClass('dates')}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Dates</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'dates' && (
            <div className="absolute left-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Standardize to ISO (YYYY-MM-DD)"
                disabled={!hasCol}
                onClick={() => runAndClose(onStandardizeDates)}
              />
              <MenuDivider />
              <MenuItem
                label="Extract year to new column"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onExtractDatePart('year'))}
              />
              <MenuItem
                label="Extract month to new column"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onExtractDatePart('month'))}
              />
              <MenuItem
                label="Extract day to new column"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onExtractDatePart('day'))}
              />
            </div>
          )}
        </div>

        {/* Rows Menu */}
        <div className="relative">
          <button type="button" onClick={() => toggleMenu('rows')} className={triggerBtnClass('rows')}>
            <Rows3 className="w-3.5 h-3.5" />
            <span>Rows</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'rows' && (
            <div className="absolute left-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Remove exact duplicate rows"
                onClick={() => runAndClose(() => onRemoveDuplicates('all'))}
              />
              <MenuItem
                label="Deduplicate by active column"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onRemoveDuplicates('column'))}
              />
              <MenuDivider />
              <MenuItem
                label="Sort ascending by active col"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onSortColumn('asc'))}
              />
              <MenuItem
                label="Sort descending by active col"
                disabled={!hasCol}
                onClick={() => runAndClose(() => onSortColumn('desc'))}
              />
              <MenuItem
                label="Multi-column sort..."
                onClick={() => runAndClose(onOpenMultiSort)}
              />
            </div>
          )}
        </div>

        {/* Columns Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('columns')}
            className={triggerBtnClass('columns')}
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>Columns</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'columns' && (
            <div className="absolute left-0 top-full mt-1 w-56 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Split column by delimiter..."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenSplitColumn)}
              />
              <MenuItem
                label="Merge two columns..."
                disabled={columnCount < 2}
                onClick={() => runAndClose(onOpenMergeColumns)}
              />
              <MenuItem
                label="Cast column type..."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenCastType)}
              />
              <MenuDivider />
              <MenuItem
                label="Move column left"
                disabled={!hasCol || activeColumnIndex === 0}
                onClick={() => runAndClose(() => onMoveColumn('left'))}
              />
              <MenuItem
                label="Move column right"
                disabled={!hasCol || activeColumnIndex === columnCount - 1}
                onClick={() => runAndClose(() => onMoveColumn('right'))}
              />
              <MenuDivider />
              <MenuItem
                label="Rename active column..."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenRenameColumn)}
              />
              <MenuItem
                label="Duplicate active column"
                disabled={!hasCol}
                onClick={() => runAndClose(onDuplicateColumn)}
              />
              <MenuItem
                label="Delete active column"
                disabled={!hasCol}
                danger
                onClick={() => runAndClose(onDeleteColumn)}
              />
            </div>
          )}
        </div>

        {/* Transform Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('transform')}
            className={triggerBtnClass('transform')}
          >
            <TableProperties className="w-3.5 h-3.5" />
            <span>Transform</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'transform' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Group By & Summarize..."
                hint="Agg"
                onClick={() => runAndClose(onOpenGroupBy)}
              />
              <MenuItem
                label="Pivot (Long → Wide)..."
                hint="Reshape"
                disabled={columnCount < 2}
                onClick={() => runAndClose(() => onOpenPivot('pivot'))}
              />
              <MenuItem
                label="Unpivot / Melt (Wide → Long)..."
                hint="Reshape"
                disabled={columnCount < 2}
                onClick={() => runAndClose(() => onOpenPivot('unpivot'))}
              />
              <MenuDivider />
              <MenuItem
                label="Rule-based filter (AND/OR)..."
                hint="Keep/Drop"
                onClick={() => runAndClose(onOpenRuleFilter)}
              />
              <MenuDivider />
              <MenuItem
                label="Calculated column (Formula)..."
                hint="fx"
                onClick={() => runAndClose(() => onOpenCalculatedColumn('formula'))}
              />
              <MenuItem
                label="Conditional column (IF / ELSE)..."
                hint="Rules"
                onClick={() => runAndClose(() => onOpenCalculatedColumn('conditional'))}
              />
              <MenuItem
                label="Bin numeric column..."
                hint="Buckets"
                onClick={() => runAndClose(() => onOpenCalculatedColumn('bin'))}
              />
            </div>
          )}
        </div>

        {/* Wrangle Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('wrangle')}
            className={triggerBtnClass('wrangle')}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Wrangle</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'wrangle' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Join / Merge CSV..."
                hint="Left/Inner"
                onClick={() => runAndClose(() => onOpenJoinAppend('join'))}
              />
              <MenuItem
                label="As-Of Join (Nearest)..."
                hint="Time-series"
                onClick={() => runAndClose(() => onOpenJoinAppend('asof'))}
              />
              <MenuItem
                label="Append / Stack CSV..."
                hint="Union"
                onClick={() => runAndClose(() => onOpenJoinAppend('append'))}
              />
              <MenuItem
                label="Choose & reorder columns..."
                hint="Select"
                onClick={() => runAndClose(onOpenSelectColumns)}
              />
              <MenuDivider />
              <MenuItem
                label="Window & running functions..."
                hint="Lag/Rank"
                onClick={() => runAndClose(onOpenWindowFunction)}
              />
              <MenuItem
                label="Regex extract..."
                hint="Groups"
                onClick={() => runAndClose(() => onOpenRegexExplode('regex'))}
              />
              <MenuItem
                label="Explode / split to rows..."
                hint="Unnest"
                onClick={() => runAndClose(() => onOpenRegexExplode('explode'))}
              />
              <MenuDivider />
              <MenuItem
                label="Scale & encode features..."
                hint="ML Prep"
                onClick={() => runAndClose(onOpenScaleEncode)}
              />
              <MenuItem
                label="Validate & flag rules..."
                hint="QA"
                onClick={() => runAndClose(onOpenValidationRules)}
              />
              <MenuItem
                label="Sample & train/test split..."
                hint="Seeded"
                onClick={() => runAndClose(onOpenSampleSplit)}
              />
            </div>
          )}
        </div>

        {/* Explore / Pro API Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('explore')}
            className={triggerBtnClass('explore')}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Explore</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openMenu === 'explore' && (
            <div className="absolute left-0 top-full mt-1 w-68 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Data quality alerts & fixes..."
                hint="Audit"
                onClick={() => runAndClose(() => onOpenInsights('alerts'))}
              />
              <MenuItem
                label="Correlation matrix..."
                hint="r / ρ"
                onClick={() => runAndClose(() => onOpenInsights('corr'))}
              />
              <MenuItem
                label="Data dictionary & export..."
                hint="MD/CSV"
                onClick={() => runAndClose(() => onOpenInsights('dict'))}
              />
              <MenuDivider />
              <MenuItem
                label="Clean column names..."
                hint="snake_case"
                onClick={() => runAndClose(() => onOpenCleanStructure('names'))}
              />
              <MenuItem
                label="Promote row to header..."
                hint="row_to_names"
                onClick={() => runAndClose(() => onOpenCleanStructure('header'))}
              />
              <MenuItem
                label="Remove empty rows / cols..."
                hint="janitor"
                onClick={() => runAndClose(() => onOpenCleanStructure('empty'))}
              />
              <MenuItem
                label="Transpose table..."
                hint="Rows ↔ Cols"
                onClick={() => runAndClose(() => onOpenCleanStructure('transpose'))}
              />
              <MenuDivider />
              <MenuItem
                label="Coalesce fallback columns..."
                hint="First valid"
                onClick={() => runAndClose(() => onOpenCoalesceComplete('coalesce'))}
              />
              <MenuItem
                label="Complete missing combinations..."
                hint="Grid"
                onClick={() => runAndClose(() => onOpenCoalesceComplete('complete'))}
              />
              <MenuItem
                label="Fill down / up / interpolate..."
                hint="Polars"
                onClick={() => runAndClose(onOpenGapFill)}
              />
              <MenuItem
                label="Value facet & bulk recode..."
                hint="OpenRefine"
                onClick={() => runAndClose(onOpenValueRecode)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Right: Shortcuts + AI Assist Toggle + Export Menu */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
        >
          <Keyboard className="w-4 h-4" />
        </button>

        {/* Explicit Manual / AI Assist Toggle */}
        <div
          className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200"
          role="group"
          aria-label="AI assistance mode"
        >
          <button
            type="button"
            onClick={() => onToggleAi(false)}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
              !aiEnabled
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Manual Only
          </button>
          <button
            type="button"
            onClick={() => onToggleAi(true)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
              aiEnabled
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>AI Assist</span>
          </button>
        </div>

        {/* Export / Recipe Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu('export')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
            <ChevronDown className="w-3 h-3 opacity-80" />
          </button>
          {openMenu === 'export' && (
            <div className="absolute right-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <button
                type="button"
                onClick={() => runAndClose(onExportCsv)}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2.5"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">Download cleaned CSV</div>
                  <div className="text-[11px] text-slate-400">Standard comma-separated</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => runAndClose(onExportTsv)}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2.5"
              >
                <FileSpreadsheet className="w-4 h-4 text-slate-500 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">Download cleaned TSV</div>
                  <div className="text-[11px] text-slate-400">Tab-separated (Excel / R)</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => runAndClose(onExportJson)}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2.5"
              >
                <FileJson className="w-4 h-4 text-slate-700 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">Download cleaned JSON</div>
                  <div className="text-[11px] text-slate-400">Array of row objects</div>
                </div>
              </button>
              <MenuDivider />
              <button
                type="button"
                onClick={() => runAndClose(() => onExportScript('python'))}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2.5"
              >
                <FileCode2 className="w-4 h-4 text-blue-600 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">Download Python script (.py)</div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    pandas · {logCount} step{logCount === 1 ? '' : 's'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => runAndClose(() => onExportScript('r'))}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2.5"
              >
                <FileCode2 className="w-4 h-4 text-slate-600 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">Download R script (.R)</div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    tidyverse · {logCount} step{logCount === 1 ? '' : 's'}
                  </div>
                </div>
              </button>
              <MenuDivider />
              <button
                type="button"
                onClick={() => runAndClose(onExportRecipe)}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2.5"
              >
                <FileJson className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">Export replayable recipe (.json)</div>
                  <div className="text-[11px] text-slate-400">Re-run on future CSV exports</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => runAndClose(() => recipeInputRef.current?.click())}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-2.5"
              >
                <Upload className="w-4 h-4 text-slate-600 shrink-0" />
                <div>
                  <div className="font-medium text-slate-900">Import & replay recipe (.json)</div>
                  <div className="text-[11px] text-slate-400">Apply saved cleaning steps</div>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WorkbenchToolbar;
