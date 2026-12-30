export interface CsvData {
  header: string[];
  rows: string[][];
}

export type SuggestionType =
  | 'STANDARDIZE_TEXT'
  | 'FLAG_OUTLIER'
  | 'FIX_FORMAT'
  | 'IMPUTE_MISSING'
  | 'REMOVE_DUPLICATE';

export interface Suggestion {
  suggestion_type: SuggestionType;
  column_name: string;
  row_index?: number;
  description: string;
  rationale: string;
  original_value?: string;
  suggested_value?: string;
}

export interface PseudoCode {
  r: string;
  python: string;
}

export interface RecipeOperation {
  op:
    | 'trim_whitespace'
    | 'change_case'
    | 'unify_case'
    | 'strip_special_chars'
    | 'find_replace'
    | 'normalize_missing'
    | 'fill_missing'
    | 'drop_missing'
    | 'remove_duplicates'
    | 'clean_numeric'
    | 'round_numeric'
    | 'cap_outliers'
    | 'remove_outliers'
    | 'standardize_dates'
    | 'extract_date_part'
    | 'rename_column'
    | 'duplicate_column'
    | 'delete_column'
    | 'split_column'
    | 'merge_columns'
    | 'cast_type'
    | 'move_column'
    | 'sort_multi'
    | 'fuzzy_cluster'
    | 'group_summarize'
    | 'pivot_wider'
    | 'unpivot_longer'
    | 'rule_filter'
    | 'calculated_column'
    | 'conditional_column'
    | 'bin_column'
    | 'join_datasets'
    | 'append_datasets'
    | 'select_columns'
    | 'window_function'
    | 'regex_extract'
    | 'explode_rows'
    | 'scale_column'
    | 'encode_column'
    | 'validate_rules'
    | 'sample_split'
    | 'clean_names'
    | 'remove_empty'
    | 'promote_header'
    | 'transpose'
    | 'coalesce_columns'
    | 'complete_grid'
    | 'gap_fill'
    | 'recode_values';
  columnName?: string;
  params?: Record<string, unknown>;
}

export interface TransformationLogEntry {
  id: number;
  timestamp: string;
  source: 'manual' | 'ai';
  actionType: string;
  columnName?: string;
  description: string;
  affectedRows: number;
  affectedCells: number;
  suggestion?: Suggestion;
  recipeOp?: RecipeOperation;
  pseudoCode: PseudoCode;
}

export type InferredColumnType = 'number' | 'date' | 'boolean' | 'text';

export type CastTargetType = 'string' | 'integer' | 'float' | 'boolean' | 'date';

export type DatePart = 'year' | 'month' | 'day';

export interface ValueFrequency {
  value: string;
  count: number;
  pct: number;
}

export interface HistogramBin {
  label: string;
  min: number;
  max: number;
  count: number;
  pct: number;
}

export interface CaseVariantGroup {
  canonical: string;
  variants: { value: string; count: number }[];
}

export interface FuzzyClusterGroup {
  id: string;
  canonical: string;
  values: { value: string; count: number }[];
  totalCount: number;
  selected: boolean;
}

export interface SortRule {
  columnIndex: number;
  direction: 'asc' | 'desc';
}

export interface ColumnProfile {
  index: number;
  name: string;
  inferredType: InferredColumnType;
  totalCount: number;
  missingCount: number;
  missingTokenCount: number;
  emptyCount: number;
  validCount: number;
  missingPct: number;
  completenessPct: number;
  uniqueCount: number;
  whitespaceIssueCount: number;
  // Numeric stats
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  q1?: number;
  q3?: number;
  iqr?: number;
  outlierCount: number;
  outlierRowIndices: number[];
  histogram?: HistogramBin[];
  // Date stats
  minDate?: string;
  maxDate?: string;
  mixedDateFormats?: boolean;
  nonIsoDateCount: number;
  // Categorical / text stats
  topValues: ValueFrequency[];
  caseVariants: CaseVariantGroup[];
}

export interface DatasetHealth {
  totalRows: number;
  totalCols: number;
  totalCells: number;
  cleanCellPct: number;
  missingCells: number;
  duplicateRows: number;
  duplicateRowIndices: number[];
  whitespaceCells: number;
  numericOutliers: number;
  nonIsoDates: number;
}

export interface CleaningResult {
  nextData: CsvData;
  affectedRows: number;
  affectedCells: number;
  actionType: string;
  columnName?: string;
  description: string;
  recipeOp?: RecipeOperation;
  pseudoCode: PseudoCode;
}

export type AiFocusArea =
  | 'standardize'
  | 'typos'
  | 'formats'
  | 'outliers'
  | 'missing';

export interface AiScanOptions {
  targetColumn: string | null;
  focusAreas: AiFocusArea[];
  excludedColumns: string[];
}

export type RowFilterMode = 'all' | 'changed' | 'missing' | 'duplicates' | 'outliers';

export type DataViewMode = 'current' | 'diff' | 'original';

export type InspectorTab = 'profiler' | 'ai';

export interface PendingImport {
  rawRows: string[][];
  fileName: string;
  delimiter?: string;
  source:
    | 'file'
    | 'url'
    | 'drive'
    | 'sheets'
    | 'excel'
    | 'paste'
    | 'github'
    | 'huggingface'
    | 'api'
    | 'dropbox'
    | 'sample';
}

export interface CellDiff {
  before: string;
  after: string;
}

export interface SampleDiffEntry {
  rowNumber: number;
  columnName: string;
  before: string;
  after: string;
}

export interface DataDiff {
  changedCells: Map<string, CellDiff>;
  changedRowIndices: Set<number>;
  addedColumns: string[];
  removedColumns: string[];
  renamedColumns: { from: string; to: string }[];
  reorderedColumns: boolean;
  reorderedRows: boolean;
  rowsAdded: number;
  rowsRemoved: number;
  totalChangedCells: number;
  sampleDiffs: SampleDiffEntry[];
  summaryText: string;
  hasStructuralChange: boolean;
}

export interface ToastMessage {
  id: number;
  kind: 'success' | 'info' | 'error';
  text: string;
  undoable?: boolean;
}

export type AiApiStyle = 'gemini-builtin' | 'openai-compatible' | 'anthropic';

export interface AiProviderConfig {
  id: string;
  name: string;
  apiStyle: AiApiStyle;
  baseUrl: string;
  model: string;
  apiKey: string;
  isCustom?: boolean;
  keyPlaceholder?: string;
  docsUrl?: string;
  note?: string;
  suggestedModels?: string[];
  allowEmptyKey?: boolean;
  hasFreeTier?: boolean;
  freeTierNote?: string;
  supportsKeylessDiscovery?: boolean;
}

export interface DiscoveredModel {
  id: string;
  label: string;
  isFree: boolean;
  contextLength?: number;
  pricingNote?: string;
}

export interface AiSettings {
  activeProviderId: string;
  providers: AiProviderConfig[];
  persistKeys: boolean;
}

export type AggFunction =
  | 'count'
  | 'sum'
  | 'mean'
  | 'median'
  | 'min'
  | 'max'
  | 'std'
  | 'nunique';

export interface GroupAggSpec {
  columnName: string;
  fn: AggFunction;
  alias?: string;
}

export type FilterOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'is_empty'
  | 'is_not_empty';

export interface FilterRule {
  id: string;
  columnName: string;
  operator: FilterOperator;
  value: string;
}

export type FilterLogic = 'AND' | 'OR';
export type FilterAction = 'keep' | 'drop';

export interface ConditionalRule {
  id: string;
  columnName: string;
  operator: FilterOperator;
  value: string;
  output: string;
}

export type JoinType = 'left' | 'inner' | 'right' | 'full' | 'anti';

export type WindowFunctionType =
  | 'cumsum'
  | 'cummean'
  | 'cumcount'
  | 'rank'
  | 'pct_of_total'
  | 'lag'
  | 'lead'
  | 'diff'
  | 'pct_change'
  | 'rolling_mean'
  | 'rolling_sum';

export type ScaleMethod = 'zscore' | 'minmax' | 'log1p' | 'robust';
export type EncodeMethod = 'onehot' | 'label' | 'frequency';

export type ValidationRuleType =
  | 'not_empty'
  | 'numeric_range'
  | 'regex_match'
  | 'in_set'
  | 'unique'
  | 'is_email'
  | 'is_date'
  | 'max_length';

export interface ValidationRule {
  id: string;
  columnName: string;
  type: ValidationRuleType;
  param?: string; // regex, comma-separated set, max length
  min?: string;
  max?: string;
  label?: string;
}

export type ValidationAction = 'flag' | 'keep_valid' | 'keep_invalid';

