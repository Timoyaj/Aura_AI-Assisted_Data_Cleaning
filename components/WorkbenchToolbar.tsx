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
  BookOpen,
  TableProperties,
  SlidersHorizontal,
  BarChart3,
} from 'lucide-react';
import type { DatePart } from '../types';
import type { CaseMode } from '../utils/dataCleaner';
import type { DocsSectionId } from '../utils/apiDocsData';
import Tooltip from './Tooltip';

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
  onOpenDocs?: (section?: DocsSectionId) => void;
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
  tooltip?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({
  label,
  hint,
  tooltip,
  disabled,
  danger,
  onClick,
}) => {
  const btn = (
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

  if (!tooltip) return btn;
  return (
    <Tooltip
      content={disabled ? `${tooltip} (Select a column first to enable.)` : tooltip}
      placement="right"
      delayMs={240}
      className="block w-full"
    >
      {btn}
    </Tooltip>
  );
};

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
  onOpenDocs,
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
          <Tooltip
            content={undoLabel ? `Undo: ${undoLabel}` : 'Nothing to undo'}
            shortcut="Ctrl+Z"
            placement="bottom"
          >
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
          </Tooltip>
          <Tooltip
            content={redoLabel ? `Redo: ${redoLabel}` : 'Nothing to redo'}
            shortcut="Ctrl+Shift+Z"
            placement="bottom"
          >
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-slate-700 hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Redo</span>
            </button>
          </Tooltip>
        </div>

        {/* Text Menu */}
        <div className="relative">
          <Tooltip
            content="Trim spaces, standardize casing, fuzzy cluster near-duplicates, strip symbols, and find/replace"
            placement="bottom"
            disabled={openMenu === 'text'}
          >
            <button type="button" onClick={() => toggleMenu('text')} className={triggerBtnClass('text')}>
              <Type className="w-3.5 h-3.5" />
              <span>Text</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'text' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Trim whitespace (all columns)"
                tooltip="Strips leading/trailing spaces and collapses repeated spaces across every cell."
                onClick={() => runAndClose(() => onTrimWhitespace('all'))}
              />
              <MenuItem
                label="Trim whitespace (active column)"
                hint={hasCol ? activeColumnName! : 'Select col'}
                tooltip="Trims leading, trailing, and repeated spaces in the selected column only."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onTrimWhitespace('column'))}
              />
              <MenuDivider />
              <MenuItem
                label="Convert to UPPERCASE"
                tooltip="Transforms every text value in the active column to uppercase letters."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onChangeCase('upper'))}
              />
              <MenuItem
                label="Convert to lowercase"
                tooltip="Transforms every text value in the active column to lowercase letters."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onChangeCase('lower'))}
              />
              <MenuItem
                label="Convert to Title Case"
                tooltip="Capitalizes the first letter of each word in the active column."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onChangeCase('title'))}
              />
              <MenuItem
                label="Unify inconsistent casing"
                tooltip="Merges variants like 'usa', 'USA', and 'Usa' into the most common spelling."
                disabled={!hasCol}
                onClick={() => runAndClose(onUnifyCaseVariants)}
              />
              <MenuItem
                label="Cluster similar values..."
                hint="Fuzzy"
                tooltip="Detects near-duplicate typos and lets you merge them into one canonical label."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenFuzzyCluster)}
              />
              <MenuDivider />
              <MenuItem
                label="Strip special characters"
                tooltip="Removes stray punctuation and symbols while keeping letters, numbers, and spaces."
                disabled={!hasCol}
                onClick={() => runAndClose(onStripSpecialChars)}
              />
              <MenuItem
                label="Find & replace..."
                hint="Ctrl+H"
                tooltip="Replace exact text or regex patterns in the active column or entire table."
                onClick={() => runAndClose(() => onOpenFindReplace(hasCol ? 'column' : 'all'))}
              />
            </div>
          )}
        </div>

        {/* Missing Menu */}
        <div className="relative">
          <Tooltip
            content="Normalize placeholder nulls (N/A, null, -), impute blanks, or drop incomplete rows"
            placement="bottom"
            disabled={openMenu === 'missing'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('missing')}
              className={triggerBtnClass('missing')}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Missing</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'missing' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Normalize missing tokens (all)"
                hint="N/A, null, -"
                tooltip="Converts placeholders like N/A, null, None, ?, and - into true empty cells across all columns."
                onClick={() => runAndClose(() => onNormalizeMissing('all'))}
              />
              <MenuItem
                label="Normalize tokens (active col)"
                tooltip="Converts placeholder missing tokens to empty cells in the selected column only."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onNormalizeMissing('column'))}
              />
              <MenuDivider />
              <MenuItem
                label="Fill missing values..."
                hint="Mean/Med/Mode"
                tooltip="Impute blanks using mean, median, mode, forward-fill, or a custom value."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenFillMissing)}
              />
              <MenuDivider />
              <MenuItem
                label="Drop rows missing in active col"
                tooltip="Removes every row where the active column is empty or missing."
                disabled={!hasCol}
                danger
                onClick={() => runAndClose(() => onDropMissingRows('column'))}
              />
              <MenuItem
                label="Drop rows with any missing cell"
                tooltip="Keeps only complete rows with zero blank cells across all columns."
                danger
                onClick={() => runAndClose(() => onDropMissingRows('all'))}
              />
            </div>
          )}
        </div>

        {/* Numbers Menu */}
        <div className="relative">
          <Tooltip
            content="Clean currency/percent strings, round decimals, and cap or drop IQR statistical outliers"
            placement="bottom"
            disabled={openMenu === 'numbers'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('numbers')}
              className={triggerBtnClass('numbers')}
            >
              <Hash className="w-3.5 h-3.5" />
              <span>Numbers</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'numbers' && (
            <div className="absolute left-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Clean currency / commas / %"
                tooltip="Strips $, €, £, commas, and % symbols so numbers calculate and sort accurately."
                disabled={!hasCol}
                onClick={() => runAndClose(onCleanNumeric)}
              />
              <MenuDivider />
              <MenuItem
                label="Round to integers (0 decimals)"
                tooltip="Rounds all numeric values in the active column to the nearest whole number."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onRoundNumeric(0))}
              />
              <MenuItem
                label="Round to 2 decimals"
                tooltip="Formats all numeric values in the active column to two decimal places."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onRoundNumeric(2))}
              />
              <MenuDivider />
              <MenuItem
                label="Cap IQR outliers (winsorize)"
                tooltip="Clamps extreme values outside [Q1 − 1.5×IQR, Q3 + 1.5×IQR] without deleting rows."
                disabled={!hasCol}
                onClick={() => runAndClose(onCapOutliers)}
              />
              <MenuItem
                label="Remove IQR outlier rows"
                tooltip="Deletes rows whose active column value falls beyond the 1.5×IQR fences."
                disabled={!hasCol}
                danger
                onClick={() => runAndClose(onRemoveOutliers)}
              />
            </div>
          )}
        </div>

        {/* Dates Menu */}
        <div className="relative">
          <Tooltip
            content="Standardize mixed date formats to ISO YYYY-MM-DD and extract year, month, or day"
            placement="bottom"
            disabled={openMenu === 'dates'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('dates')}
              className={triggerBtnClass('dates')}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Dates</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'dates' && (
            <div className="absolute left-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Standardize to ISO (YYYY-MM-DD)"
                tooltip="Converts mixed date formats (MM/DD/YYYY, Jan 5 2026, etc.) into ISO 8601."
                disabled={!hasCol}
                onClick={() => runAndClose(onStandardizeDates)}
              />
              <MenuDivider />
              <MenuItem
                label="Extract year to new column"
                tooltip="Adds a new column containing only the 4-digit year from each date."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onExtractDatePart('year'))}
              />
              <MenuItem
                label="Extract month to new column"
                tooltip="Adds a new column containing the numeric month (1–12) from each date."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onExtractDatePart('month'))}
              />
              <MenuItem
                label="Extract day to new column"
                tooltip="Adds a new column containing the day of month (1–31) from each date."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onExtractDatePart('day'))}
              />
            </div>
          )}
        </div>

        {/* Rows Menu */}
        <div className="relative">
          <Tooltip
            content="Remove exact or key-based duplicate rows and sort by one or multiple columns"
            placement="bottom"
            disabled={openMenu === 'rows'}
          >
            <button type="button" onClick={() => toggleMenu('rows')} className={triggerBtnClass('rows')}>
              <Rows3 className="w-3.5 h-3.5" />
              <span>Rows</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'rows' && (
            <div className="absolute left-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Remove exact duplicate rows"
                tooltip="Keeps the first occurrence of identical rows and drops all exact copies."
                onClick={() => runAndClose(() => onRemoveDuplicates('all'))}
              />
              <MenuItem
                label="Deduplicate by active column"
                tooltip="Keeps only the first row for each unique value in the selected column."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onRemoveDuplicates('column'))}
              />
              <MenuDivider />
              <MenuItem
                label="Sort ascending by active col"
                tooltip="Orders rows from lowest/A to highest/Z using the selected column."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onSortColumn('asc'))}
              />
              <MenuItem
                label="Sort descending by active col"
                tooltip="Orders rows from highest/Z to lowest/A using the selected column."
                disabled={!hasCol}
                onClick={() => runAndClose(() => onSortColumn('desc'))}
              />
              <MenuItem
                label="Multi-column sort..."
                tooltip="Sort rows by multiple prioritized columns with ascending/descending order."
                onClick={() => runAndClose(onOpenMultiSort)}
              />
            </div>
          )}
        </div>

        {/* Columns Menu */}
        <div className="relative">
          <Tooltip
            content="Split, merge, cast types, reorder, rename, duplicate, or delete columns"
            placement="bottom"
            disabled={openMenu === 'columns'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('columns')}
              className={triggerBtnClass('columns')}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Columns</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'columns' && (
            <div className="absolute left-0 top-full mt-1 w-56 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Split column by delimiter..."
                tooltip="Breaks one column into multiple new columns at a comma, space, hyphen, or custom delimiter."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenSplitColumn)}
              />
              <MenuItem
                label="Merge two columns..."
                tooltip="Combines two columns with a separator into one new column."
                disabled={columnCount < 2}
                onClick={() => runAndClose(onOpenMergeColumns)}
              />
              <MenuItem
                label="Cast column type..."
                tooltip="Preview and convert values to string, integer, float, boolean, or ISO date."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenCastType)}
              />
              <MenuDivider />
              <MenuItem
                label="Move column left"
                tooltip="Shifts the active column one position earlier in the table."
                disabled={!hasCol || activeColumnIndex === 0}
                onClick={() => runAndClose(() => onMoveColumn('left'))}
              />
              <MenuItem
                label="Move column right"
                tooltip="Shifts the active column one position later in the table."
                disabled={!hasCol || activeColumnIndex === columnCount - 1}
                onClick={() => runAndClose(() => onMoveColumn('right'))}
              />
              <MenuDivider />
              <MenuItem
                label="Rename active column..."
                tooltip="Updates the header name of the selected column."
                disabled={!hasCol}
                onClick={() => runAndClose(onOpenRenameColumn)}
              />
              <MenuItem
                label="Duplicate active column"
                tooltip="Creates a copy of the selected column right beside it."
                disabled={!hasCol}
                onClick={() => runAndClose(onDuplicateColumn)}
              />
              <MenuItem
                label="Delete active column"
                tooltip="Removes the selected column from the dataset (undoable with Ctrl+Z)."
                disabled={!hasCol}
                danger
                onClick={() => runAndClose(onDeleteColumn)}
              />
            </div>
          )}
        </div>

        {/* Transform Menu */}
        <div className="relative">
          <Tooltip
            content="Group By aggregations, Pivot/Unpivot reshaping, AND/OR filters, formulas, and binning"
            placement="bottom"
            disabled={openMenu === 'transform'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('transform')}
              className={triggerBtnClass('transform')}
            >
              <TableProperties className="w-3.5 h-3.5" />
              <span>Transform</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'transform' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Group By & Summarize..."
                hint="Agg"
                tooltip="Aggregate rows by key columns using count, sum, mean, median, min, max, std, or nunique."
                onClick={() => runAndClose(onOpenGroupBy)}
              />
              <MenuItem
                label="Pivot (Long → Wide)..."
                hint="Reshape"
                tooltip="Rotate unique values from a column into new header columns with summary values."
                disabled={columnCount < 2}
                onClick={() => runAndClose(() => onOpenPivot('pivot'))}
              />
              <MenuItem
                label="Unpivot / Melt (Wide → Long)..."
                hint="Reshape"
                tooltip="Collapse multiple wide columns into tidy variable/value row pairs."
                disabled={columnCount < 2}
                onClick={() => runAndClose(() => onOpenPivot('unpivot'))}
              />
              <MenuDivider />
              <MenuItem
                label="Rule-based filter (AND/OR)..."
                hint="Keep/Drop"
                tooltip="Keep or drop rows matching compound AND/OR comparison rules."
                onClick={() => runAndClose(onOpenRuleFilter)}
              />
              <MenuDivider />
              <MenuItem
                label="Calculated column (Formula)..."
                hint="fx"
                tooltip="Create a column using arithmetic, [Column] references, and built-in functions (see Docs)."
                onClick={() => runAndClose(() => onOpenCalculatedColumn('formula'))}
              />
              <MenuItem
                label="Conditional column (IF / ELSE)..."
                hint="Rules"
                tooltip="Assign category labels using ordered IF / ELSE IF / ELSE conditions."
                onClick={() => runAndClose(() => onOpenCalculatedColumn('conditional'))}
              />
              <MenuItem
                label="Bin numeric column..."
                hint="Buckets"
                tooltip="Group continuous numbers into equal-width or equal-count (quantile) buckets."
                onClick={() => runAndClose(() => onOpenCalculatedColumn('bin'))}
              />
            </div>
          )}
        </div>

        {/* Wrangle Menu */}
        <div className="relative">
          <Tooltip
            content="Join/As-Of Join/Append CSVs, window functions, regex extract, explode, ML scaling, QA rules, and sampling"
            placement="bottom"
            disabled={openMenu === 'wrangle'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('wrangle')}
              className={triggerBtnClass('wrangle')}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Wrangle</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'wrangle' && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Join / Merge CSV..."
                hint="Left/Inner"
                tooltip="Join a second CSV file on matching key columns (left, inner, right, full, or anti join)."
                onClick={() => runAndClose(() => onOpenJoinAppend('join'))}
              />
              <MenuItem
                label="As-Of Join (Nearest)..."
                hint="Time-series"
                tooltip="Match rows to the nearest numeric or timestamp key in a second CSV table."
                onClick={() => runAndClose(() => onOpenJoinAppend('asof'))}
              />
              <MenuItem
                label="Append / Stack CSV..."
                hint="Union"
                tooltip="Vertically combine rows from another CSV table, aligning matching headers."
                onClick={() => runAndClose(() => onOpenJoinAppend('append'))}
              />
              <MenuItem
                label="Choose & reorder columns..."
                hint="Select"
                tooltip="Check which columns to keep and arrange their order in a single step."
                onClick={() => runAndClose(onOpenSelectColumns)}
              />
              <MenuDivider />
              <MenuItem
                label="Window & running functions..."
                hint="Lag/Rank"
                tooltip="Compute running totals, averages, ranks, lag/lead, % change, or rolling windows."
                onClick={() => runAndClose(onOpenWindowFunction)}
              />
              <MenuItem
                label="Regex extract..."
                hint="Groups"
                tooltip="Extract regex capture groups into structured new columns."
                onClick={() => runAndClose(() => onOpenRegexExplode('regex'))}
              />
              <MenuItem
                label="Explode / split to rows..."
                hint="Unnest"
                tooltip="Split delimited lists inside cells into individual normalized rows."
                onClick={() => runAndClose(() => onOpenRegexExplode('explode'))}
              />
              <MenuDivider />
              <MenuItem
                label="Scale & encode features..."
                hint="ML Prep"
                tooltip="Apply z-score, min-max, log1p, or robust scaling and one-hot/label/frequency encoding."
                onClick={() => runAndClose(onOpenScaleEncode)}
              />
              <MenuItem
                label="Validate & flag rules..."
                hint="QA"
                tooltip="Validate rows against range, regex, email, date, uniqueness, or allowed-set rules."
                onClick={() => runAndClose(onOpenValidationRules)}
              />
              <MenuItem
                label="Sample & train/test split..."
                hint="Seeded"
                tooltip="Draw reproducible random samples or label rows into train/test splits."
                onClick={() => runAndClose(onOpenSampleSplit)}
              />
            </div>
          )}
        </div>

        {/* Explore / Pro API Menu */}
        <div className="relative">
          <Tooltip
            content="Quality alerts, correlation matrix, data dictionary, janitor header cleanup, gap fill, and bulk recode"
            placement="bottom"
            disabled={openMenu === 'explore'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('explore')}
              className={triggerBtnClass('explore')}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Explore</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
          </Tooltip>
          {openMenu === 'explore' && (
            <div className="absolute left-0 top-full mt-1 w-68 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <MenuItem
                label="Data quality alerts & fixes..."
                hint="Audit"
                tooltip="Scan for skewness, high cardinality, constant columns, missing spikes, and one-click fixes."
                onClick={() => runAndClose(() => onOpenInsights('alerts'))}
              />
              <MenuItem
                label="Correlation matrix..."
                hint="r / ρ"
                tooltip="Inspect Pearson (r) and Spearman (ρ) correlation heatmaps across numeric columns."
                onClick={() => runAndClose(() => onOpenInsights('corr'))}
              />
              <MenuItem
                label="Data dictionary & export..."
                hint="MD/CSV"
                tooltip="Generate a documented schema table with types, stats, and Markdown/CSV export."
                onClick={() => runAndClose(() => onOpenInsights('dict'))}
              />
              <MenuDivider />
              <MenuItem
                label="Clean column names..."
                hint="snake_case"
                tooltip="Standardize all headers into snake_case, camelCase, or clean lowercase."
                onClick={() => runAndClose(() => onOpenCleanStructure('names'))}
              />
              <MenuItem
                label="Promote row to header..."
                hint="row_to_names"
                tooltip="Turn any row into the column header row (handy for messy spreadsheet exports)."
                onClick={() => runAndClose(() => onOpenCleanStructure('header'))}
              />
              <MenuItem
                label="Remove empty rows / cols..."
                hint="janitor"
                tooltip="Delete completely blank rows and completely empty columns in one pass."
                onClick={() => runAndClose(() => onOpenCleanStructure('empty'))}
              />
              <MenuItem
                label="Transpose table..."
                hint="Rows ↔ Cols"
                tooltip="Flip rows and columns so headers become the first column."
                onClick={() => runAndClose(() => onOpenCleanStructure('transpose'))}
              />
              <MenuDivider />
              <MenuItem
                label="Coalesce fallback columns..."
                hint="First valid"
                tooltip="Build a new column taking the first non-empty value across ordered fallback columns."
                onClick={() => runAndClose(() => onOpenCoalesceComplete('coalesce'))}
              />
              <MenuItem
                label="Complete missing combinations..."
                hint="Grid"
                tooltip="Expand key combinations so missing cross-tab rows appear explicitly."
                onClick={() => runAndClose(() => onOpenCoalesceComplete('complete'))}
              />
              <MenuItem
                label="Fill down / up / interpolate..."
                hint="Polars"
                tooltip="Forward-fill, back-fill, or linearly interpolate missing values in ordered sequences."
                onClick={() => runAndClose(onOpenGapFill)}
              />
              <MenuItem
                label="Value facet & bulk recode..."
                hint="OpenRefine"
                tooltip="Inspect distinct value counts and rename multiple labels in bulk."
                onClick={() => runAndClose(onOpenValueRecode)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Right: Docs + Shortcuts + AI Assist Toggle + Export Menu */}
      <div className="flex items-center gap-2 shrink-0">
        {onOpenDocs && (
          <Tooltip content="Open Docs & App API reference" placement="bottom">
            <button
              type="button"
              onClick={() => onOpenDocs('recipes')}
              aria-label="Documentation and App API"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <BookOpen className="w-4 h-4" />
            </button>
          </Tooltip>
        )}

        <Tooltip content="Keyboard shortcuts" shortcut="?" placement="bottom">
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <Keyboard className="w-4 h-4" />
          </button>
        </Tooltip>

        {/* Explicit Manual / AI Assist Toggle */}
        <div
          className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200"
          role="group"
          aria-label="AI assistance mode"
        >
          <Tooltip content="100% local deterministic cleaning—no data is sent to any AI provider" placement="bottom">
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
          </Tooltip>
          <Tooltip content="Opt-in AI scan using a small sample (up to 20 rows) to suggest fixes with explanations" placement="bottom">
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
          </Tooltip>
        </div>

        {/* Export / Recipe Dropdown */}
        <div className="relative">
          <Tooltip
            content="Download cleaned CSV/TSV/JSON, Python/R scripts, or export/replay JSON recipes"
            placement="bottom"
            disabled={openMenu === 'export'}
          >
            <button
              type="button"
              onClick={() => toggleMenu('export')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
              <ChevronDown className="w-3 h-3 opacity-80" />
            </button>
          </Tooltip>
          {openMenu === 'export' && (
            <div className="absolute right-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40">
              <Tooltip
                className="block w-full"
                placement="left"
                delayMs={240}
                content="Save the cleaned dataset as a standard comma-separated .csv file."
              >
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
              </Tooltip>
              <Tooltip
                className="block w-full"
                placement="left"
                delayMs={240}
                content="Save as tab-separated values, ideal for pasting into Excel or loading in R."
              >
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
              </Tooltip>
              <Tooltip
                className="block w-full"
                placement="left"
                delayMs={240}
                content="Export each row as a JSON object inside a JSON array."
              >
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
              </Tooltip>
              <MenuDivider />
              <Tooltip
                className="block w-full"
                placement="left"
                delayMs={240}
                content="Generates a reproducible pandas script representing every step in your log."
              >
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
              </Tooltip>
              <Tooltip
                className="block w-full"
                placement="left"
                delayMs={240}
                content="Generates a reproducible tidyverse R script representing every step in your log."
              >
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
              </Tooltip>
              <MenuDivider />
              <Tooltip
                className="block w-full"
                placement="left"
                delayMs={240}
                content="Save your manual cleaning pipeline as JSON so you can re-apply it to new files."
              >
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
              </Tooltip>
              <Tooltip
                className="block w-full"
                placement="left"
                delayMs={240}
                content="Upload a previously exported recipe JSON to run all matching steps on this dataset."
              >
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
              </Tooltip>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WorkbenchToolbar;
