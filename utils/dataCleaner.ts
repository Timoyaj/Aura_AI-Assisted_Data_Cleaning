import type {
  CastTargetType,
  CleaningResult,
  CsvData,
  DatePart,
  FuzzyClusterGroup,
  RecipeOperation,
  SortRule,
} from '../types';
import {
  computeColumnProfile,
  isEmptyValue,
  isMissingLike,
  isMissingToken,
  parseDateToIso,
  parseNumericValue,
} from './dataProfiler';
import { replayWranglingStep } from './wranglingEngine';
import { replayAdvancedWranglingStep } from './advancedWranglingEngine';
import { replayProWranglingStep } from './proWranglingEngine';

function cloneData(csvData: CsvData): CsvData {
  return {
    header: [...csvData.header],
    rows: csvData.rows.map((r) => [...r]),
  };
}

function rCol(name: string): string {
  return `\`${name.replace(/`/g, '')}\``;
}

function pyCol(name: string): string {
  return `'${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function qStr(val: string): string {
  return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function toTitleCase(str: string): string {
  return str.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function ensureUniqueHeader(header: string[], base: string): string {
  let candidate = base.trim() || 'column';
  let suffix = 2;
  while (header.includes(candidate)) {
    candidate = `${base}_${suffix++}`;
  }
  return candidate;
}

export function trimWhitespace(csvData: CsvData, colIndex: number | null): CleaningResult {
  const next = cloneData(csvData);
  const targets = colIndex === null ? next.header.map((_, i) => i) : [colIndex];
  let affectedCells = 0;
  const rowSet = new Set<number>();

  next.rows.forEach((row, rIdx) => {
    targets.forEach((cIdx) => {
      const original = row[cIdx] ?? '';
      const cleaned = original.trim().replace(/\s{2,}/g, ' ');
      if (cleaned !== original) {
        row[cIdx] = cleaned;
        affectedCells++;
        rowSet.add(rIdx);
      }
    });
  });

  const colName = colIndex === null ? undefined : next.header[colIndex];
  const scopeLabel = colName ? `column '${colName}'` : 'all columns';
  return {
    nextData: next,
    affectedRows: rowSet.size,
    affectedCells,
    actionType: 'TRIM_WHITESPACE',
    columnName: colName,
    description: `Trimmed extra whitespace in ${scopeLabel}`,
    recipeOp: { op: 'trim_whitespace', columnName: colName },
    pseudoCode:
      colName === undefined
        ? {
            r: `# Trim whitespace across all text columns\ndf <- df %>% mutate(across(where(is.character), ~ str_squish(.x)))`,
            python: `# Trim whitespace across all text columns\nstr_cols = df.select_dtypes(include="object").columns\ndf[str_cols] = df[str_cols].apply(lambda s: s.str.strip().str.replace(r"\\s+", " ", regex=True))`,
          }
        : {
            r: `# Trim whitespace in '${colName}'\ndf <- df %>% mutate(${rCol(colName)} = str_squish(${rCol(colName)}))`,
            python: `# Trim whitespace in '${colName}'\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].astype(str).str.strip().str.replace(r"\\s+", " ", regex=True)`,
          },
  };
}

export type CaseMode = 'upper' | 'lower' | 'title';

export function changeTextCase(
  csvData: CsvData,
  colIndex: number,
  mode: CaseMode
): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  let affectedCells = 0;

  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    if (!orig) return;
    const updated =
      mode === 'upper'
        ? orig.toUpperCase()
        : mode === 'lower'
          ? orig.toLowerCase()
          : toTitleCase(orig);
    if (updated !== orig) {
      row[colIndex] = updated;
      affectedCells++;
    }
  });

  const label = mode === 'upper' ? 'UPPERCASE' : mode === 'lower' ? 'lowercase' : 'Title Case';
  const rFn = mode === 'upper' ? 'toupper' : mode === 'lower' ? 'tolower' : 'stringr::str_to_title';
  const pyFn = mode === 'upper' ? 'upper' : mode === 'lower' ? 'lower' : 'title';

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'CHANGE_CASE',
    columnName: colName,
    description: `Converted '${colName}' to ${label}`,
    recipeOp: { op: 'change_case', columnName: colName, params: { mode } },
    pseudoCode: {
      r: `# Convert '${colName}' to ${label}\ndf <- df %>% mutate(${rCol(colName)} = ${rFn}(${rCol(colName)}))`,
      python: `# Convert '${colName}' to ${label}\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].astype(str).str.${pyFn}()`,
    },
  };
}

export function unifyCaseVariants(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  const profile = computeColumnProfile(csvData, colIndex);
  const mapping = new Map<string, string>();
  profile.caseVariants.forEach((group) => {
    group.variants.forEach((v) => {
      if (v.value !== group.canonical) {
        mapping.set(v.value, group.canonical);
      }
    });
  });

  let affectedCells = 0;
  next.rows.forEach((row) => {
    const val = (row[colIndex] ?? '').trim();
    const target = mapping.get(val);
    if (target !== undefined) {
      row[colIndex] = target;
      affectedCells++;
    }
  });

  const pairsPy = Array.from(mapping.entries())
    .map(([k, v]) => `${pyCol(k)}: ${pyCol(v)}`)
    .join(', ');
  const pairsR = Array.from(mapping.entries())
    .map(([k, v]) => `${qStr(k)} = ${qStr(v)}`)
    .join(', ');

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'UNIFY_CASE',
    columnName: colName,
    description: `Unified inconsistent casing in '${colName}'`,
    recipeOp: { op: 'unify_case', columnName: colName },
    pseudoCode: {
      r: `# Standardize inconsistent casing in '${colName}'\ndf <- df %>% mutate(${rCol(colName)} = recode(${rCol(colName)}, ${pairsR}))`,
      python: `# Standardize inconsistent casing in '${colName}'\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].replace({${pairsPy}})`,
    },
  };
}

export function stripSpecialChars(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  let affectedCells = 0;

  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    const updated = orig.replace(/[^a-zA-Z0-9\s.,'-]/g, '');
    if (updated !== orig) {
      row[colIndex] = updated;
      affectedCells++;
    }
  });

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'STRIP_SPECIAL_CHARS',
    columnName: colName,
    description: `Removed special characters from '${colName}'`,
    recipeOp: { op: 'strip_special_chars', columnName: colName },
    pseudoCode: {
      r: `# Strip special characters in '${colName}'\ndf <- df %>% mutate(${rCol(colName)} = str_remove_all(${rCol(colName)}, "[^a-zA-Z0-9\\\\s.,'-]"))`,
      python: `# Strip special characters in '${colName}'\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].astype(str).str.replace(r"[^a-zA-Z0-9\\s.,'-]", "", regex=True)`,
    },
  };
}

export interface FindPreviewExample {
  rowNumber: number;
  columnName: string;
  before: string;
  after: string;
}

export function countFindMatches(
  csvData: CsvData,
  colIndex: number | null,
  findValue: string,
  replaceValue: string,
  options: { caseSensitive: boolean; useRegex: boolean }
): { cells: number; rows: number; examples: FindPreviewExample[]; invalidRegex?: string } {
  if (!findValue) return { cells: 0, rows: 0, examples: [] };
  const targets = colIndex === null ? csvData.header.map((_, i) => i) : [colIndex];
  let regex: RegExp;
  try {
    const escaped = findValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    regex = new RegExp(options.useRegex ? findValue : escaped, options.caseSensitive ? 'g' : 'gi');
  } catch (e) {
    return {
      cells: 0,
      rows: 0,
      examples: [],
      invalidRegex: e instanceof Error ? e.message : 'Invalid regular expression',
    };
  }

  let cells = 0;
  const rowSet = new Set<number>();
  const examples: FindPreviewExample[] = [];

  csvData.rows.forEach((row, rIdx) => {
    targets.forEach((cIdx) => {
      const val = row[cIdx] ?? '';
      regex.lastIndex = 0;
      if (regex.test(val)) {
        regex.lastIndex = 0;
        const after = val.replace(regex, replaceValue);
        cells++;
        rowSet.add(rIdx);
        if (examples.length < 5) {
          examples.push({
            rowNumber: rIdx + 1,
            columnName: csvData.header[cIdx],
            before: val,
            after,
          });
        }
      }
    });
  });

  return { cells, rows: rowSet.size, examples };
}

export function findAndReplace(
  csvData: CsvData,
  colIndex: number | null,
  findValue: string,
  replaceValue: string,
  options: { caseSensitive: boolean; useRegex: boolean }
): CleaningResult {
  const next = cloneData(csvData);
  const targets = colIndex === null ? next.header.map((_, i) => i) : [colIndex];
  let affectedCells = 0;
  const rowSet = new Set<number>();

  const escaped = findValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    options.useRegex ? findValue : escaped,
    options.caseSensitive ? 'g' : 'gi'
  );

  next.rows.forEach((row, rIdx) => {
    targets.forEach((cIdx) => {
      const orig = row[cIdx] ?? '';
      const updated = orig.replace(pattern, replaceValue);
      if (updated !== orig) {
        row[cIdx] = updated;
        affectedCells++;
        rowSet.add(rIdx);
      }
    });
  });

  const colName = colIndex === null ? undefined : next.header[colIndex];
  const scopeLabel = colName ? `'${colName}'` : 'all columns';
  const rPattern = options.useRegex ? findValue : escaped;
  const ignoreCaseFlag = options.caseSensitive ? '' : ', ignore_case = TRUE';
  const pyCase = options.caseSensitive ? 'True' : 'False';

  return {
    nextData: next,
    affectedRows: rowSet.size,
    affectedCells,
    actionType: 'FIND_REPLACE',
    columnName: colName,
    description: `Replaced ${qStr(findValue)} with ${qStr(replaceValue)} in ${scopeLabel}`,
    recipeOp: {
      op: 'find_replace',
      columnName: colName,
      params: { findValue, replaceValue, ...options },
    },
    pseudoCode:
      colName === undefined
        ? {
            r: `# Find & replace across all columns\ndf <- df %>% mutate(across(where(is.character), ~ str_replace_all(.x, regex(${qStr(rPattern)}${ignoreCaseFlag}), ${qStr(replaceValue)})))`,
            python: `# Find & replace across all columns\nstr_cols = df.select_dtypes(include="object").columns\ndf[str_cols] = df[str_cols].apply(lambda s: s.str.replace(${qStr(findValue)}, ${qStr(replaceValue)}, case=${pyCase}, regex=${options.useRegex ? 'True' : 'False'}))`,
          }
        : {
            r: `# Find & replace in '${colName}'\ndf <- df %>% mutate(${rCol(colName)} = str_replace_all(${rCol(colName)}, regex(${qStr(rPattern)}${ignoreCaseFlag}), ${qStr(replaceValue)}))`,
            python: `# Find & replace in '${colName}'\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].astype(str).str.replace(${qStr(findValue)}, ${qStr(replaceValue)}, case=${pyCase}, regex=${options.useRegex ? 'True' : 'False'})`,
          },
  };
}

export function normalizeMissingTokens(
  csvData: CsvData,
  colIndex: number | null
): CleaningResult {
  const next = cloneData(csvData);
  const targets = colIndex === null ? next.header.map((_, i) => i) : [colIndex];
  let affectedCells = 0;
  const rowSet = new Set<number>();

  next.rows.forEach((row, rIdx) => {
    targets.forEach((cIdx) => {
      const orig = row[cIdx] ?? '';
      if (isMissingToken(orig)) {
        row[cIdx] = '';
        affectedCells++;
        rowSet.add(rIdx);
      }
    });
  });

  const colName = colIndex === null ? undefined : next.header[colIndex];
  const scopeLabel = colName ? `'${colName}'` : 'all columns';
  return {
    nextData: next,
    affectedRows: rowSet.size,
    affectedCells,
    actionType: 'NORMALIZE_MISSING',
    columnName: colName,
    description: `Normalized missing tokens (N/A, null, -, None) to empty in ${scopeLabel}`,
    recipeOp: { op: 'normalize_missing', columnName: colName },
    pseudoCode: {
      r: `# Normalize placeholder tokens to NA in ${scopeLabel}\nmissing_tokens <- c("N/A", "NA", "n/a", "null", "NULL", "None", "nan", "-", "--", "?", "missing")\n${
        colName
          ? `df <- df %>% mutate(${rCol(colName)} = if_else(tolower(trimws(${rCol(colName)})) %in% tolower(missing_tokens), NA_character_, ${rCol(colName)}))`
          : `df <- df %>% mutate(across(where(is.character), ~ if_else(tolower(trimws(.x)) %in% tolower(missing_tokens), NA_character_, .x)))`
      }`,
      python: `# Normalize placeholder tokens to NaN in ${scopeLabel}\nmissing_tokens = {"n/a", "na", "null", "none", "nil", "nan", "-", "--", "?", "missing"}\n${
        colName
          ? `df[${pyCol(colName)}] = df[${pyCol(colName)}].apply(lambda x: pd.NA if isinstance(x, str) and x.strip().lower() in missing_tokens else x)`
          : `df = df.map(lambda x: pd.NA if isinstance(x, str) and x.strip().lower() in missing_tokens else x)`
      }`,
    },
  };
}

export type FillStrategy = 'constant' | 'mean' | 'median' | 'mode' | 'ffill';

export function fillMissingValues(
  csvData: CsvData,
  colIndex: number,
  strategy: FillStrategy,
  constantValue = ''
): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  const profile = computeColumnProfile(csvData, colIndex);
  let fillVal = constantValue;

  if (strategy === 'mean' && profile.mean !== undefined) {
    fillVal = Number.isInteger(profile.mean) ? String(profile.mean) : profile.mean.toFixed(2);
  } else if (strategy === 'median' && profile.median !== undefined) {
    fillVal = Number.isInteger(profile.median) ? String(profile.median) : profile.median.toFixed(2);
  } else if (strategy === 'mode' && profile.topValues.length > 0) {
    fillVal = profile.topValues[0].value;
  }

  let affectedCells = 0;
  let lastValid = '';
  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    if (isMissingLike(orig)) {
      if (strategy === 'ffill') {
        if (lastValid !== '') {
          row[colIndex] = lastValid;
          affectedCells++;
        }
      } else {
        row[colIndex] = fillVal;
        affectedCells++;
      }
    } else {
      lastValid = orig;
    }
  });

  const label =
    strategy === 'constant'
      ? `constant ${qStr(fillVal)}`
      : strategy === 'ffill'
        ? 'previous value (forward fill)'
        : `${strategy} (${fillVal || 'N/A'})`;

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'FILL_MISSING',
    columnName: colName,
    description: `Filled missing values in '${colName}' with ${label}`,
    recipeOp: { op: 'fill_missing', columnName: colName, params: { strategy, constantValue } },
    pseudoCode: {
      r:
        strategy === 'ffill'
          ? `# Forward fill missing values in '${colName}'\ndf <- df %>% tidyr::fill(${rCol(colName)}, .direction = "down")`
          : strategy === 'mean'
            ? `# Fill missing values in '${colName}' with mean\ndf <- df %>% mutate(${rCol(colName)} = coalesce(as.numeric(${rCol(colName)}), mean(as.numeric(${rCol(colName)}), na.rm = TRUE)))`
            : strategy === 'median'
              ? `# Fill missing values in '${colName}' with median\ndf <- df %>% mutate(${rCol(colName)} = coalesce(as.numeric(${rCol(colName)}), median(as.numeric(${rCol(colName)}), na.rm = TRUE)))`
              : `# Fill missing values in '${colName}' with ${label}\ndf <- df %>% mutate(${rCol(colName)} = if_else(is.na(${rCol(colName)}) | ${rCol(colName)} == "", ${qStr(fillVal)}, ${rCol(colName)}))`,
      python:
        strategy === 'ffill'
          ? `# Forward fill missing values in '${colName}'\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].ffill()`
          : strategy === 'mean'
            ? `# Fill missing values in '${colName}' with mean\ndf[${pyCol(colName)}] = pd.to_numeric(df[${pyCol(colName)}], errors="coerce").fillna(pd.to_numeric(df[${pyCol(colName)}], errors="coerce").mean())`
            : strategy === 'median'
              ? `# Fill missing values in '${colName}' with median\ndf[${pyCol(colName)}] = pd.to_numeric(df[${pyCol(colName)}], errors="coerce").fillna(pd.to_numeric(df[${pyCol(colName)}], errors="coerce").median())`
              : `# Fill missing values in '${colName}' with ${label}\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].replace("", pd.NA).fillna(${qStr(fillVal)})`,
    },
  };
}

export function dropRowsWithMissing(
  csvData: CsvData,
  colIndex: number | null
): CleaningResult {
  const next = cloneData(csvData);
  const before = next.rows.length;
  next.rows = next.rows.filter((row) => {
    if (colIndex === null) return row.every((cell) => !isMissingLike(cell));
    return !isMissingLike(row[colIndex]);
  });
  const removed = before - next.rows.length;
  const colName = colIndex === null ? undefined : next.header[colIndex];
  const scopeLabel = colName ? `'${colName}'` : 'any column';

  return {
    nextData: next,
    affectedRows: removed,
    affectedCells: removed * next.header.length,
    actionType: 'DROP_MISSING_ROWS',
    columnName: colName,
    description: `Dropped ${removed} row${removed === 1 ? '' : 's'} with missing values in ${scopeLabel}`,
    recipeOp: { op: 'drop_missing', columnName: colName },
    pseudoCode:
      colName === undefined
        ? {
            r: `# Drop rows with any missing value\ndf <- df %>% tidyr::drop_na()`,
            python: `# Drop rows with any missing value\ndf = df.dropna().reset_index(drop=True)`,
          }
        : {
            r: `# Drop rows with missing '${colName}'\ndf <- df %>% filter(!is.na(${rCol(colName)}) & trimws(${rCol(colName)}) != "")`,
            python: `# Drop rows with missing '${colName}'\ndf = df[df[${pyCol(colName)}].notna() & (df[${pyCol(colName)}].astype(str).str.strip() != "")].reset_index(drop=True)`,
          },
  };
}

export function removeDuplicateRows(
  csvData: CsvData,
  keyColIndex: number | null
): CleaningResult {
  const next = cloneData(csvData);
  const seen = new Set<string>();
  const kept: string[][] = [];

  next.rows.forEach((row) => {
    const key = keyColIndex === null ? JSON.stringify(row) : row[keyColIndex] ?? '';
    if (!seen.has(key)) {
      seen.add(key);
      kept.push(row);
    }
  });

  const removed = next.rows.length - kept.length;
  next.rows = kept;
  const colName = keyColIndex === null ? undefined : next.header[keyColIndex];

  return {
    nextData: next,
    affectedRows: removed,
    affectedCells: removed * next.header.length,
    actionType: 'REMOVE_DUPLICATES',
    columnName: colName,
    description: colName
      ? `Removed ${removed} duplicate row${removed === 1 ? '' : 's'} by '${colName}'`
      : `Removed ${removed} exact duplicate row${removed === 1 ? '' : 's'}`,
    recipeOp: { op: 'remove_duplicates', columnName: colName },
    pseudoCode:
      colName === undefined
        ? {
            r: `# Remove exact duplicate rows\ndf <- df %>% distinct()`,
            python: `# Remove exact duplicate rows\ndf = df.drop_duplicates().reset_index(drop=True)`,
          }
        : {
            r: `# Deduplicate rows by '${colName}'\ndf <- df %>% distinct(${rCol(colName)}, .keep_all = TRUE)`,
            python: `# Deduplicate rows by '${colName}'\ndf = df.drop_duplicates(subset=[${pyCol(colName)}], keep="first").reset_index(drop=True)`,
          },
  };
}

export function cleanNumericColumn(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  let affectedCells = 0;

  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    if (isEmptyValue(orig) || isMissingToken(orig)) return;
    const parsed = parseNumericValue(orig);
    if (parsed !== null && String(parsed) !== orig) {
      row[colIndex] = String(parsed);
      affectedCells++;
    }
  });

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'CLEAN_NUMERIC',
    columnName: colName,
    description: `Cleaned numeric formatting ($, commas, %) in '${colName}'`,
    recipeOp: { op: 'clean_numeric', columnName: colName },
    pseudoCode: {
      r: `# Strip currency/comma formatting and convert '${colName}' to numeric\ndf <- df %>% mutate(${rCol(colName)} = readr::parse_number(as.character(${rCol(colName)})))`,
      python: `# Strip currency/comma formatting and convert '${colName}' to numeric\ndf[${pyCol(colName)}] = pd.to_numeric(df[${pyCol(colName)}].astype(str).str.replace(r"[$,%\\s]", "", regex=True), errors="coerce")`,
    },
  };
}

export function roundNumericColumn(
  csvData: CsvData,
  colIndex: number,
  decimals: number
): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  let affectedCells = 0;

  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    const parsed = parseNumericValue(orig);
    if (parsed === null) return;
    const rounded = parsed.toFixed(decimals);
    if (rounded !== orig) {
      row[colIndex] = rounded;
      affectedCells++;
    }
  });

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'ROUND_NUMERIC',
    columnName: colName,
    description: `Rounded '${colName}' to ${decimals} decimal place${decimals === 1 ? '' : 's'}`,
    recipeOp: { op: 'round_numeric', columnName: colName, params: { decimals } },
    pseudoCode: {
      r: `# Round '${colName}' to ${decimals} decimal places\ndf <- df %>% mutate(${rCol(colName)} = round(as.numeric(${rCol(colName)}), ${decimals}))`,
      python: `# Round '${colName}' to ${decimals} decimal places\ndf[${pyCol(colName)}] = pd.to_numeric(df[${pyCol(colName)}], errors="coerce").round(${decimals})`,
    },
  };
}

export function capIqrOutliers(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  const profile = computeColumnProfile(csvData, colIndex);
  if (
    profile.q1 === undefined ||
    profile.q3 === undefined ||
    profile.iqr === undefined ||
    profile.iqr === 0
  ) {
    return {
      nextData: next,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'CAP_OUTLIERS',
      columnName: colName,
      description: `No IQR outliers found to cap in '${colName}'`,
      pseudoCode: {
        r: `# No IQR outliers detected in '${colName}'`,
        python: `# No IQR outliers detected in '${colName}'`,
      },
    };
  }

  const lower = profile.q1 - 1.5 * profile.iqr;
  const upper = profile.q3 + 1.5 * profile.iqr;
  let affectedCells = 0;

  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    const parsed = parseNumericValue(orig);
    if (parsed === null) return;
    if (parsed < lower) {
      row[colIndex] = String(Number(lower.toFixed(2)));
      affectedCells++;
    } else if (parsed > upper) {
      row[colIndex] = String(Number(upper.toFixed(2)));
      affectedCells++;
    }
  });

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'CAP_OUTLIERS',
    columnName: colName,
    description: `Capped ${affectedCells} IQR outlier${affectedCells === 1 ? '' : 's'} in '${colName}' to [${lower.toFixed(1)}, ${upper.toFixed(1)}]`,
    recipeOp: { op: 'cap_outliers', columnName: colName },
    pseudoCode: {
      r: `# Cap IQR outliers (winsorize) in '${colName}'\nq <- quantile(as.numeric(df$${rCol(colName)}), c(0.25, 0.75), na.rm = TRUE)\niqr_val <- q[2] - q[1]\ndf <- df %>% mutate(${rCol(colName)} = pmin(pmax(as.numeric(${rCol(colName)}), q[1] - 1.5 * iqr_val), q[2] + 1.5 * iqr_val))`,
      python: `# Cap IQR outliers (winsorize) in '${colName}'\ns = pd.to_numeric(df[${pyCol(colName)}], errors="coerce")\nq1, q3 = s.quantile(0.25), s.quantile(0.75)\niqr = q3 - q1\ndf[${pyCol(colName)}] = s.clip(lower=q1 - 1.5 * iqr, upper=q3 + 1.5 * iqr)`,
    },
  };
}

export function removeIqrOutliers(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  const profile = computeColumnProfile(csvData, colIndex);
  const outlierSet = new Set(profile.outlierRowIndices);
  next.rows = next.rows.filter((_, idx) => !outlierSet.has(idx));

  return {
    nextData: next,
    affectedRows: outlierSet.size,
    affectedCells: outlierSet.size * next.header.length,
    actionType: 'REMOVE_OUTLIERS',
    columnName: colName,
    description: `Removed ${outlierSet.size} IQR outlier row${outlierSet.size === 1 ? '' : 's'} from '${colName}'`,
    recipeOp: { op: 'remove_outliers', columnName: colName },
    pseudoCode: {
      r: `# Remove IQR outlier rows in '${colName}'\nq <- quantile(as.numeric(df$${rCol(colName)}), c(0.25, 0.75), na.rm = TRUE)\niqr_val <- q[2] - q[1]\ndf <- df %>% filter(between(as.numeric(${rCol(colName)}), q[1] - 1.5 * iqr_val, q[2] + 1.5 * iqr_val))`,
      python: `# Remove IQR outlier rows in '${colName}'\ns = pd.to_numeric(df[${pyCol(colName)}], errors="coerce")\nq1, q3 = s.quantile(0.25), s.quantile(0.75)\niqr = q3 - q1\ndf = df[s.between(q1 - 1.5 * iqr, q3 + 1.5 * iqr) | s.isna()].reset_index(drop=True)`,
    },
  };
}

export function standardizeDatesToIso(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  let affectedCells = 0;

  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    if (isMissingLike(orig)) return;
    const parsed = parseDateToIso(orig);
    if (parsed && parsed.iso !== orig) {
      row[colIndex] = parsed.iso;
      affectedCells++;
    }
  });

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'STANDARDIZE_DATES',
    columnName: colName,
    description: `Standardized dates in '${colName}' to ISO format (YYYY-MM-DD)`,
    recipeOp: { op: 'standardize_dates', columnName: colName },
    pseudoCode: {
      r: `# Standardize dates in '${colName}' to ISO YYYY-MM-DD\ndf <- df %>% mutate(${rCol(colName)} = format(lubridate::parse_date_time(${rCol(colName)}, orders = c("ymd", "mdy", "dmy")), "%Y-%m-%d"))`,
      python: `# Standardize dates in '${colName}' to ISO YYYY-MM-DD\ndf[${pyCol(colName)}] = pd.to_datetime(df[${pyCol(colName)}], errors="coerce", format="mixed").dt.strftime("%Y-%m-%d")`,
    },
  };
}

export function extractDatePart(
  csvData: CsvData,
  colIndex: number,
  part: DatePart
): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  const newName = ensureUniqueHeader(next.header, `${colName}_${part}`);
  let affectedCells = 0;

  next.header.splice(colIndex + 1, 0, newName);
  next.rows.forEach((row) => {
    const parsed = parseDateToIso(row[colIndex] ?? '');
    let out = '';
    if (parsed) {
      const [y, m, d] = parsed.iso.split('-');
      out = part === 'year' ? y : part === 'month' ? m : d;
      affectedCells++;
    }
    row.splice(colIndex + 1, 0, out);
  });

  const rPart = part === 'year' ? 'year' : part === 'month' ? 'month' : 'day';
  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'EXTRACT_DATE_PART',
    columnName: newName,
    description: `Extracted ${part} from '${colName}' into '${newName}'`,
    recipeOp: { op: 'extract_date_part', columnName: colName, params: { part } },
    pseudoCode: {
      r: `# Extract ${part} from '${colName}'\ndf <- df %>% mutate(${rCol(newName)} = lubridate::${rPart}(lubridate::parse_date_time(${rCol(colName)}, orders = c("ymd", "mdy", "dmy"))), .after = ${rCol(colName)})`,
      python: `# Extract ${part} from '${colName}'\ndf.insert(${colIndex + 1}, ${pyCol(newName)}, pd.to_datetime(df[${pyCol(colName)}], errors="coerce", format="mixed").dt.${part})`,
    },
  };
}

export function splitColumn(
  csvData: CsvData,
  colIndex: number,
  delimiter: string,
  newNames: [string, string],
  dropOriginal: boolean
): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  const tempHeader = [...next.header];
  const name1 = ensureUniqueHeader(tempHeader, newNames[0] || `${colName}_part1`);
  tempHeader.push(name1);
  const name2 = ensureUniqueHeader(tempHeader, newNames[1] || `${colName}_part2`);

  let affectedRows = 0;
  const insertAt = colIndex + 1;
  next.header.splice(insertAt, 0, name1, name2);

  next.rows.forEach((row) => {
    const raw = row[colIndex] ?? '';
    const idx = delimiter ? raw.indexOf(delimiter) : -1;
    let part1 = raw;
    let part2 = '';
    if (idx !== -1) {
      part1 = raw.slice(0, idx).trim();
      part2 = raw.slice(idx + delimiter.length).trim();
      affectedRows++;
    }
    row.splice(insertAt, 0, part1, part2);
  });

  if (dropOriginal) {
    next.header.splice(colIndex, 1);
    next.rows.forEach((row) => row.splice(colIndex, 1));
  }

  return {
    nextData: next,
    affectedRows,
    affectedCells: affectedRows * 2,
    actionType: 'SPLIT_COLUMN',
    columnName: name1,
    description: `Split '${colName}' on ${qStr(delimiter)} into '${name1}' and '${name2}'`,
    recipeOp: {
      op: 'split_column',
      columnName: colName,
      params: { delimiter, newNames: [name1, name2], dropOriginal },
    },
    pseudoCode: {
      r: `# Split '${colName}' into '${name1}' and '${name2}'\ndf <- df %>% tidyr::separate(${rCol(colName)}, into = c(${qStr(name1)}, ${qStr(name2)}), sep = ${qStr(delimiter)}, extra = "merge", fill = "right", remove = ${dropOriginal ? 'TRUE' : 'FALSE'})`,
      python: `# Split '${colName}' into '${name1}' and '${name2}'\nsplit_parts = df[${pyCol(colName)}].astype(str).str.split(${qStr(delimiter)}, n=1, expand=True)\ndf[${pyCol(name1)}] = split_parts[0].str.strip()\ndf[${pyCol(name2)}] = split_parts[1].fillna("").str.strip()${dropOriginal ? `\ndf = df.drop(columns=[${pyCol(colName)}])` : ''}`,
    },
  };
}

export function mergeColumns(
  csvData: CsvData,
  colIndexA: number,
  colIndexB: number,
  separator: string,
  newName: string,
  dropOriginals: boolean
): CleaningResult {
  const next = cloneData(csvData);
  const nameA = next.header[colIndexA];
  const nameB = next.header[colIndexB];
  const targetName = ensureUniqueHeader(next.header, newName || `${nameA}_${nameB}`);

  next.header.push(targetName);
  let affectedRows = 0;
  next.rows.forEach((row) => {
    const a = (row[colIndexA] ?? '').trim();
    const b = (row[colIndexB] ?? '').trim();
    const merged = [a, b].filter(Boolean).join(separator);
    row.push(merged);
    if (merged) affectedRows++;
  });

  if (dropOriginals) {
    const toRemove = [colIndexA, colIndexB].sort((x, y) => y - x);
    toRemove.forEach((idx) => {
      next.header.splice(idx, 1);
      next.rows.forEach((row) => row.splice(idx, 1));
    });
  }

  return {
    nextData: next,
    affectedRows,
    affectedCells: affectedRows,
    actionType: 'MERGE_COLUMNS',
    columnName: targetName,
    description: `Merged '${nameA}' and '${nameB}' into '${targetName}'`,
    recipeOp: {
      op: 'merge_columns',
      params: { colA: nameA, colB: nameB, separator, newName: targetName, dropOriginals },
    },
    pseudoCode: {
      r: `# Merge '${nameA}' and '${nameB}' into '${targetName}'\ndf <- df %>% tidyr::unite(${rCol(targetName)}, ${rCol(nameA)}, ${rCol(nameB)}, sep = ${qStr(separator)}, na.rm = TRUE, remove = ${dropOriginals ? 'TRUE' : 'FALSE'})`,
      python: `# Merge '${nameA}' and '${nameB}' into '${targetName}'\ndf[${pyCol(targetName)}] = df[[${pyCol(nameA)}, ${pyCol(nameB)}]].fillna("").agg(${qStr(separator)}.join, axis=1).str.strip()${dropOriginals ? `\ndf = df.drop(columns=[${pyCol(nameA)}, ${pyCol(nameB)}])` : ''}`,
    },
  };
}

export function previewCastColumn(
  csvData: CsvData,
  colIndex: number,
  targetType: CastTargetType
): { converted: number; unparseable: number; examples: FindPreviewExample[] } {
  let converted = 0;
  let unparseable = 0;
  const examples: FindPreviewExample[] = [];
  const colName = csvData.header[colIndex];

  csvData.rows.forEach((row, rIdx) => {
    const orig = row[colIndex] ?? '';
    if (isMissingLike(orig)) return;
    const result = convertValueToType(orig, targetType);
    if (result === null) {
      unparseable++;
    } else {
      if (result !== orig) {
        converted++;
        if (examples.length < 5) {
          examples.push({ rowNumber: rIdx + 1, columnName: colName, before: orig, after: result });
        }
      }
    }
  });

  return { converted, unparseable, examples };
}

function convertValueToType(orig: string, targetType: CastTargetType): string | null {
  switch (targetType) {
    case 'string':
      return orig.trim();
    case 'integer': {
      const n = parseNumericValue(orig);
      return n === null ? null : String(Math.round(n));
    }
    case 'float': {
      const n = parseNumericValue(orig);
      return n === null ? null : String(n);
    }
    case 'boolean': {
      const l = orig.trim().toLowerCase();
      if (['true', 'yes', 'y', '1'].includes(l)) return 'true';
      if (['false', 'no', 'n', '0'].includes(l)) return 'false';
      return null;
    }
    case 'date': {
      const parsed = parseDateToIso(orig);
      return parsed ? parsed.iso : null;
    }
  }
}

export function castColumnType(
  csvData: CsvData,
  colIndex: number,
  targetType: CastTargetType,
  clearUnparseable: boolean
): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  let affectedCells = 0;

  next.rows.forEach((row) => {
    const orig = row[colIndex] ?? '';
    if (isMissingLike(orig)) return;
    const converted = convertValueToType(orig, targetType);
    if (converted === null) {
      if (clearUnparseable) {
        row[colIndex] = '';
        affectedCells++;
      }
    } else if (converted !== orig) {
      row[colIndex] = converted;
      affectedCells++;
    }
  });

  const pyCodeMap: Record<CastTargetType, string> = {
    string: `df[${pyCol(colName)}] = df[${pyCol(colName)}].astype(str).str.strip()`,
    integer: `df[${pyCol(colName)}] = pd.to_numeric(df[${pyCol(colName)}], errors="coerce").round().astype("Int64")`,
    float: `df[${pyCol(colName)}] = pd.to_numeric(df[${pyCol(colName)}], errors="coerce").astype(float)`,
    boolean: `df[${pyCol(colName)}] = df[${pyCol(colName)}].astype(str).str.lower().map({"true": True, "yes": True, "y": True, "1": True, "false": False, "no": False, "n": False, "0": False})`,
    date: `df[${pyCol(colName)}] = pd.to_datetime(df[${pyCol(colName)}], errors="coerce", format="mixed").dt.strftime("%Y-%m-%d")`,
  };

  const rCodeMap: Record<CastTargetType, string> = {
    string: `df <- df %>% mutate(${rCol(colName)} = trimws(as.character(${rCol(colName)})))`,
    integer: `df <- df %>% mutate(${rCol(colName)} = as.integer(round(readr::parse_number(as.character(${rCol(colName)})))))`,
    float: `df <- df %>% mutate(${rCol(colName)} = readr::parse_number(as.character(${rCol(colName)})))`,
    boolean: `df <- df %>% mutate(${rCol(colName)} = tolower(trimws(${rCol(colName)})) %in% c("true", "yes", "y", "1"))`,
    date: `df <- df %>% mutate(${rCol(colName)} = format(lubridate::parse_date_time(${rCol(colName)}, orders = c("ymd", "mdy", "dmy")), "%Y-%m-%d"))`,
  };

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'CAST_TYPE',
    columnName: colName,
    description: `Cast column '${colName}' to ${targetType}`,
    recipeOp: {
      op: 'cast_type',
      columnName: colName,
      params: { targetType, clearUnparseable },
    },
    pseudoCode: {
      r: `# Cast '${colName}' to ${targetType}\n${rCodeMap[targetType]}`,
      python: `# Cast '${colName}' to ${targetType}\n${pyCodeMap[targetType]}`,
    },
  };
}

export function moveColumn(
  csvData: CsvData,
  colIndex: number,
  direction: 'left' | 'right'
): CleaningResult {
  const next = cloneData(csvData);
  const targetIndex = direction === 'left' ? colIndex - 1 : colIndex + 1;
  const colName = next.header[colIndex];
  if (targetIndex < 0 || targetIndex >= next.header.length) {
    return {
      nextData: next,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'MOVE_COLUMN',
      columnName: colName,
      description: `Column '${colName}' is already at the edge`,
      pseudoCode: { r: '', python: '' },
    };
  }

  const [movedHeader] = next.header.splice(colIndex, 1);
  next.header.splice(targetIndex, 0, movedHeader);
  next.rows.forEach((row) => {
    const [cell] = row.splice(colIndex, 1);
    row.splice(targetIndex, 0, cell);
  });

  return {
    nextData: next,
    affectedRows: 0,
    affectedCells: 1,
    actionType: 'MOVE_COLUMN',
    columnName: colName,
    description: `Moved column '${colName}' ${direction}`,
    recipeOp: { op: 'move_column', columnName: colName, params: { direction } },
    pseudoCode: {
      r: `# Reorder column '${colName}'\ndf <- df %>% relocate(${rCol(colName)}, ${direction === 'left' ? '.before' : '.after'} = ${targetIndex + 1})`,
      python: `# Reorder column '${colName}'\ncols = list(df.columns)\ncols.insert(${targetIndex}, cols.pop(${colIndex}))\ndf = df[cols]`,
    },
  };
}

export function renameColumn(
  csvData: CsvData,
  colIndex: number,
  newName: string
): CleaningResult {
  const next = cloneData(csvData);
  const oldName = next.header[colIndex];
  const cleanName = newName.trim();
  next.header[colIndex] = cleanName;

  return {
    nextData: next,
    affectedRows: 0,
    affectedCells: 1,
    actionType: 'RENAME_COLUMN',
    columnName: cleanName,
    description: `Renamed column '${oldName}' to '${cleanName}'`,
    recipeOp: { op: 'rename_column', columnName: oldName, params: { newName: cleanName } },
    pseudoCode: {
      r: `# Rename column '${oldName}' to '${cleanName}'\ndf <- df %>% rename(${rCol(cleanName)} = ${rCol(oldName)})`,
      python: `# Rename column '${oldName}' to '${cleanName}'\ndf = df.rename(columns={${pyCol(oldName)}: ${pyCol(cleanName)}})`,
    },
  };
}

export function duplicateColumn(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const origName = next.header[colIndex];
  const newName = ensureUniqueHeader(next.header, `${origName}_copy`);

  next.header.splice(colIndex + 1, 0, newName);
  next.rows.forEach((row) => {
    row.splice(colIndex + 1, 0, row[colIndex] ?? '');
  });

  return {
    nextData: next,
    affectedRows: next.rows.length,
    affectedCells: next.rows.length,
    actionType: 'DUPLICATE_COLUMN',
    columnName: newName,
    description: `Duplicated column '${origName}' as '${newName}'`,
    recipeOp: { op: 'duplicate_column', columnName: origName },
    pseudoCode: {
      r: `# Duplicate column '${origName}'\ndf <- df %>% mutate(${rCol(newName)} = ${rCol(origName)}, .after = ${rCol(origName)})`,
      python: `# Duplicate column '${origName}'\ndf.insert(${colIndex + 1}, ${pyCol(newName)}, df[${pyCol(origName)}])`,
    },
  };
}

export function deleteColumn(csvData: CsvData, colIndex: number): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  next.header.splice(colIndex, 1);
  next.rows.forEach((row) => {
    row.splice(colIndex, 1);
  });

  return {
    nextData: next,
    affectedRows: next.rows.length,
    affectedCells: next.rows.length,
    actionType: 'DELETE_COLUMN',
    columnName: colName,
    description: `Deleted column '${colName}'`,
    recipeOp: { op: 'delete_column', columnName: colName },
    pseudoCode: {
      r: `# Delete column '${colName}'\ndf <- df %>% select(-${rCol(colName)})`,
      python: `# Delete column '${colName}'\ndf = df.drop(columns=[${pyCol(colName)}])`,
    },
  };
}

export function sortByColumn(
  csvData: CsvData,
  colIndex: number,
  direction: 'asc' | 'desc'
): CleaningResult {
  return applyMultiSort(csvData, [{ columnIndex: colIndex, direction }]);
}

export function applyMultiSort(csvData: CsvData, rules: SortRule[]): CleaningResult {
  const next = cloneData(csvData);
  const validRules = rules.filter(
    (r) => r.columnIndex >= 0 && r.columnIndex < next.header.length
  );
  if (validRules.length === 0) {
    return {
      nextData: next,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'SORT_MULTI',
      description: 'No valid sort rules specified',
      pseudoCode: { r: '', python: '' },
    };
  }

  const profiles = validRules.map((r) => computeColumnProfile(csvData, r.columnIndex));

  next.rows.sort((a, b) => {
    for (let i = 0; i < validRules.length; i++) {
      const rule = validRules[i];
      const profile = profiles[i];
      const mult = rule.direction === 'asc' ? 1 : -1;
      const va = a[rule.columnIndex] ?? '';
      const vb = b[rule.columnIndex] ?? '';
      const ma = isMissingLike(va);
      const mb = isMissingLike(vb);
      if (ma && mb) continue;
      if (ma) return 1;
      if (mb) return -1;

      let cmp = 0;
      if (profile.inferredType === 'number') {
        const na = parseNumericValue(va);
        const nb = parseNumericValue(vb);
        if (na !== null && nb !== null) cmp = na - nb;
        else cmp = va.localeCompare(vb);
      } else if (profile.inferredType === 'date') {
        const da = parseDateToIso(va)?.iso ?? va;
        const db = parseDateToIso(vb)?.iso ?? vb;
        cmp = da.localeCompare(db);
      } else {
        cmp = va.localeCompare(vb);
      }
      if (cmp !== 0) return cmp * mult;
    }
    return 0;
  });

  const descCols = validRules
    .map((r) => `'${next.header[r.columnIndex]}' (${r.direction})`)
    .join(', ');

  return {
    nextData: next,
    affectedRows: next.rows.length,
    affectedCells: 0,
    actionType: 'SORT_MULTI',
    columnName: next.header[validRules[0].columnIndex],
    description: `Sorted dataset by ${descCols}`,
    recipeOp: {
      op: 'sort_multi',
      params: {
        rules: validRules.map((r) => ({
          columnName: next.header[r.columnIndex],
          direction: r.direction,
        })),
      },
    },
    pseudoCode: {
      r: `# Sort dataset\ndf <- df %>% arrange(${validRules
        .map((r) =>
          r.direction === 'desc'
            ? `desc(${rCol(next.header[r.columnIndex])})`
            : rCol(next.header[r.columnIndex])
        )
        .join(', ')})`,
      python: `# Sort dataset\ndf = df.sort_values(by=[${validRules
        .map((r) => pyCol(next.header[r.columnIndex]))
        .join(', ')}], ascending=[${validRules
        .map((r) => (r.direction === 'asc' ? 'True' : 'False'))
        .join(', ')}]).reset_index(drop=True)`,
    },
  };
}

// Deterministic fuzzy clustering (fingerprint + edit distance + common abbreviations)
const KNOWN_ALIASES: Record<string, string> = {
  usa: 'unitedstates',
  us: 'unitedstates',
  unitedstatesofamerica: 'unitedstates',
  unitedstates: 'unitedstates',
  uk: 'unitedkingdom',
  greatbritain: 'unitedkingdom',
  gb: 'unitedkingdom',
  unitedkingdom: 'unitedkingdom',
};

function fingerprint(str: string): string {
  const cleaned = str.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return KNOWN_ALIASES[cleaned] ?? cleaned;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function findFuzzyClusters(csvData: CsvData, colIndex: number): FuzzyClusterGroup[] {
  const freq = new Map<string, number>();
  csvData.rows.forEach((row) => {
    const val = (row[colIndex] ?? '').trim();
    if (!val || isMissingToken(val)) return;
    freq.set(val, (freq.get(val) ?? 0) + 1);
  });

  const entries = Array.from(freq.entries()).map(([value, count]) => ({ value, count }));
  const visited = new Set<string>();
  const clusters: FuzzyClusterGroup[] = [];

  for (let i = 0; i < entries.length; i++) {
    const seed = entries[i];
    if (visited.has(seed.value)) continue;
    const seedKey = fingerprint(seed.value);
    const members = [seed];
    visited.add(seed.value);

    for (let j = i + 1; j < entries.length; j++) {
      const cand = entries[j];
      if (visited.has(cand.value)) continue;
      const candKey = fingerprint(cand.value);
      const maxLen = Math.max(seedKey.length, candKey.length);
      const isMatch =
        seedKey === candKey ||
        (maxLen >= 5 && levenshtein(seedKey, candKey) <= (maxLen >= 10 ? 2 : 1));
      if (isMatch) {
        members.push(cand);
        visited.add(cand.value);
      }
    }

    if (members.length > 1) {
      members.sort((a, b) => b.count - a.count);
      clusters.push({
        id: seed.value,
        canonical: members[0].value,
        values: members,
        totalCount: members.reduce((sum, m) => sum + m.count, 0),
        selected: true,
      });
    }
  }

  return clusters;
}

export function applyFuzzyClusters(
  csvData: CsvData,
  colIndex: number,
  clusters: FuzzyClusterGroup[]
): CleaningResult {
  const next = cloneData(csvData);
  const colName = next.header[colIndex];
  const mapping: Record<string, string> = {};

  clusters
    .filter((c) => c.selected)
    .forEach((c) => {
      c.values.forEach((m) => {
        if (m.value !== c.canonical) {
          mapping[m.value] = c.canonical;
        }
      });
    });

  let affectedCells = 0;
  next.rows.forEach((row) => {
    const trimmed = (row[colIndex] ?? '').trim();
    if (trimmed in mapping) {
      row[colIndex] = mapping[trimmed];
      affectedCells++;
    }
  });

  const pairsPy = Object.entries(mapping)
    .map(([k, v]) => `${pyCol(k)}: ${pyCol(v)}`)
    .join(', ');
  const pairsR = Object.entries(mapping)
    .map(([k, v]) => `${qStr(k)} = ${qStr(v)}`)
    .join(', ');

  return {
    nextData: next,
    affectedRows: affectedCells,
    affectedCells,
    actionType: 'FUZZY_CLUSTER',
    columnName: colName,
    description: `Merged similar text values in '${colName}' (${clusters.filter((c) => c.selected).length} cluster${clusters.filter((c) => c.selected).length === 1 ? '' : 's'})`,
    recipeOp: { op: 'fuzzy_cluster', columnName: colName, params: { mapping } },
    pseudoCode: {
      r: `# Standardize clustered text values in '${colName}'\ndf <- df %>% mutate(${rCol(colName)} = recode(trimws(${rCol(colName)}), ${pairsR}))`,
      python: `# Standardize clustered text values in '${colName}'\ndf[${pyCol(colName)}] = df[${pyCol(colName)}].astype(str).str.strip().replace({${pairsPy}})`,
    },
  };
}

export function replayRecipeStep(
  csvData: CsvData,
  step: RecipeOperation
): CleaningResult | null {
  const colIdx = step.columnName ? csvData.header.indexOf(step.columnName) : null;
  if (step.columnName && colIdx === -1) return null;
  const params = step.params ?? {};

  switch (step.op) {
    case 'trim_whitespace':
      return trimWhitespace(csvData, colIdx);
    case 'change_case':
      return colIdx !== null ? changeTextCase(csvData, colIdx, (params.mode as CaseMode) ?? 'title') : null;
    case 'unify_case':
      return colIdx !== null ? unifyCaseVariants(csvData, colIdx) : null;
    case 'strip_special_chars':
      return colIdx !== null ? stripSpecialChars(csvData, colIdx) : null;
    case 'find_replace':
      return findAndReplace(
        csvData,
        colIdx,
        String(params.findValue ?? ''),
        String(params.replaceValue ?? ''),
        { caseSensitive: Boolean(params.caseSensitive), useRegex: Boolean(params.useRegex) }
      );
    case 'normalize_missing':
      return normalizeMissingTokens(csvData, colIdx);
    case 'fill_missing':
      return colIdx !== null
        ? fillMissingValues(
            csvData,
            colIdx,
            (params.strategy as FillStrategy) ?? 'mode',
            String(params.constantValue ?? '')
          )
        : null;
    case 'drop_missing':
      return dropRowsWithMissing(csvData, colIdx);
    case 'remove_duplicates':
      return removeDuplicateRows(csvData, colIdx);
    case 'clean_numeric':
      return colIdx !== null ? cleanNumericColumn(csvData, colIdx) : null;
    case 'round_numeric':
      return colIdx !== null ? roundNumericColumn(csvData, colIdx, Number(params.decimals ?? 0)) : null;
    case 'cap_outliers':
      return colIdx !== null ? capIqrOutliers(csvData, colIdx) : null;
    case 'remove_outliers':
      return colIdx !== null ? removeIqrOutliers(csvData, colIdx) : null;
    case 'standardize_dates':
      return colIdx !== null ? standardizeDatesToIso(csvData, colIdx) : null;
    case 'extract_date_part':
      return colIdx !== null ? extractDatePart(csvData, colIdx, (params.part as DatePart) ?? 'year') : null;
    case 'rename_column':
      return colIdx !== null ? renameColumn(csvData, colIdx, String(params.newName ?? step.columnName)) : null;
    case 'duplicate_column':
      return colIdx !== null ? duplicateColumn(csvData, colIdx) : null;
    case 'delete_column':
      return colIdx !== null ? deleteColumn(csvData, colIdx) : null;
    case 'split_column':
      return colIdx !== null
        ? splitColumn(
            csvData,
            colIdx,
            String(params.delimiter ?? ' '),
            (params.newNames as [string, string]) ?? [`${step.columnName}_1`, `${step.columnName}_2`],
            Boolean(params.dropOriginal)
          )
        : null;
    case 'merge_columns': {
      const idxA = csvData.header.indexOf(String(params.colA ?? ''));
      const idxB = csvData.header.indexOf(String(params.colB ?? ''));
      if (idxA === -1 || idxB === -1) return null;
      return mergeColumns(
        csvData,
        idxA,
        idxB,
        String(params.separator ?? ' '),
        String(params.newName ?? 'merged'),
        Boolean(params.dropOriginals)
      );
    }
    case 'cast_type':
      return colIdx !== null
        ? castColumnType(
            csvData,
            colIdx,
            (params.targetType as CastTargetType) ?? 'string',
            Boolean(params.clearUnparseable)
          )
        : null;
    case 'move_column':
      return colIdx !== null ? moveColumn(csvData, colIdx, (params.direction as 'left' | 'right') ?? 'left') : null;
    case 'sort_multi': {
      const rawRules = Array.isArray(params.rules) ? params.rules : [];
      const sortRules: SortRule[] = rawRules
        .map((r: { columnName?: string; direction?: string }) => ({
          columnIndex: csvData.header.indexOf(String(r.columnName ?? '')),
          direction: (r.direction === 'desc' ? 'desc' : 'asc') as 'asc' | 'desc',
        }))
        .filter((r) => r.columnIndex >= 0);
      return sortRules.length > 0 ? applyMultiSort(csvData, sortRules) : null;
    }
    case 'fuzzy_cluster': {
      if (colIdx === null) return null;
      const mapping = (params.mapping as Record<string, string>) ?? {};
      const next = cloneData(csvData);
      let affectedCells = 0;
      next.rows.forEach((row) => {
        const t = (row[colIdx] ?? '').trim();
        if (t in mapping) {
          row[colIdx] = mapping[t];
          affectedCells++;
        }
      });
      return {
        nextData: next,
        affectedRows: affectedCells,
        affectedCells,
        actionType: 'FUZZY_CLUSTER',
        columnName: step.columnName,
        description: `Applied clustered values to '${step.columnName}'`,
        recipeOp: step,
        pseudoCode: {
          r: `# Standardize clustered values in '${step.columnName}'`,
          python: `# Standardize clustered values in '${step.columnName}'`,
        },
      };
    }
    default:
      return (
        replayWranglingStep(csvData, step) ??
        replayAdvancedWranglingStep(csvData, step) ??
        replayProWranglingStep(csvData, step)
      );
  }
}
