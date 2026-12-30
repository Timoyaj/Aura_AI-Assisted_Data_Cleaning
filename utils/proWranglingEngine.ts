import type {
  CleaningResult,
  ColumnProfile,
  CsvData,
  RecipeOperation,
} from '../types';
import { isEmptyValue, isMissingToken, parseNumericValue } from './dataProfiler';

function escapePy(val: string): string {
  return JSON.stringify(val);
}

function escapeR(val: string): string {
  return JSON.stringify(val);
}

function ensureUniqueName(base: string, existing: string[]): string {
  const clean = base.trim() || 'column';
  if (!existing.includes(clean)) return clean;
  let i = 2;
  while (existing.includes(`${clean}_${i}`)) i++;
  return `${clean}_${i}`;
}

function formatNum(n: number): string {
  if (!Number.isFinite(n)) return '';
  return String(Math.round(n * 10000) / 10000);
}

/* =====================================================
 * 1. YDATA-PROFILING: ALERTS, SKEWNESS & CORRELATIONS
 * ===================================================== */

export type AlertSeverity = 'high' | 'medium' | 'info';

export interface QualityAlert {
  id: string;
  severity: AlertSeverity;
  code: string;
  columnName?: string;
  columnIndex?: number;
  title: string;
  detail: string;
  metric?: string;
  actionKind?:
    | 'drop_column'
    | 'log1p'
    | 'remove_duplicates'
    | 'trim_whitespace'
    | 'unify_case'
    | 'standardize_dates'
    | 'normalize_missing';
  actionLabel?: string;
}

export function computeSkewnessAndKurtosis(nums: number[]): {
  skewness: number | null;
  kurtosis: number | null;
} {
  const n = nums.length;
  if (n < 3) return { skewness: null, kurtosis: null };
  const mean = nums.reduce((a, b) => a + b, 0) / n;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const x of nums) {
    const d = x - mean;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;
  if (m2 === 0) return { skewness: 0, kurtosis: 0 };
  const skewness = m3 / Math.pow(m2, 1.5);
  const kurtosis = m4 / (m2 * m2) - 3; // excess kurtosis
  return {
    skewness: Number.isFinite(skewness) ? Math.round(skewness * 100) / 100 : null,
    kurtosis: Number.isFinite(kurtosis) ? Math.round(kurtosis * 100) / 100 : null,
  };
}

export function computeQualityAlerts(
  csvData: CsvData,
  profiles: ColumnProfile[]
): QualityAlert[] {
  const alerts: QualityAlert[] = [];
  const totalRows = csvData.rows.length;
  if (totalRows === 0) return alerts;

  // Dataset-level duplicate rows
  const seen = new Set<string>();
  let dupRows = 0;
  for (const row of csvData.rows) {
    const key = row.map((v) => (v ?? '').trim()).join('\x1f');
    if (seen.has(key)) dupRows++;
    else seen.add(key);
  }
  if (dupRows > 0) {
    const pct = (dupRows / totalRows) * 100;
    alerts.push({
      id: 'ds-duplicates',
      severity: pct >= 5 ? 'high' : 'medium',
      code: 'DUPLICATES',
      title: `Dataset has ${dupRows} duplicate row${dupRows === 1 ? '' : 's'}`,
      detail: `${pct.toFixed(1)}% of rows are exact duplicates of an earlier row.`,
      metric: `${pct.toFixed(1)}%`,
      actionKind: 'remove_duplicates',
      actionLabel: 'Remove duplicates',
    });
  }

  profiles.forEach((p) => {
    // Constant column
    if (p.uniqueCount === 1 && p.validCount > 1) {
      alerts.push({
        id: `const-${p.index}`,
        severity: 'medium',
        code: 'CONSTANT',
        columnName: p.name,
        columnIndex: p.index,
        title: `'${p.name}' has a constant value`,
        detail: `All ${p.validCount} non-missing entries contain the exact same value.`,
        metric: '1 unique',
        actionKind: 'drop_column',
        actionLabel: 'Drop column',
      });
    } else if (p.uniqueCount === 0 && totalRows > 0) {
      alerts.push({
        id: `empty-${p.index}`,
        severity: 'high',
        code: 'EMPTY',
        columnName: p.name,
        columnIndex: p.index,
        title: `'${p.name}' is completely empty`,
        detail: `100% of values are missing or placeholder tokens.`,
        metric: '0% filled',
        actionKind: 'drop_column',
        actionLabel: 'Drop column',
      });
    }

    // High missingness
    if (p.missingPct >= 25 && p.uniqueCount > 0) {
      alerts.push({
        id: `missing-${p.index}`,
        severity: p.missingPct >= 50 ? 'high' : 'medium',
        code: 'MISSING',
        columnName: p.name,
        columnIndex: p.index,
        title: `'${p.name}' has ${p.missingPct.toFixed(1)}% missing values`,
        detail: `${p.missingCount} of ${totalRows} rows are empty or missing tokens.`,
        metric: `${p.missingPct.toFixed(0)}% missing`,
        ...(p.missingTokenCount > 0
          ? { actionKind: 'normalize_missing' as const, actionLabel: 'Normalize tokens' }
          : {}),
      });
    }

    // High cardinality (categorical/text)
    if (p.inferredType === 'text' && p.validCount >= 10 && p.uniqueCount / p.validCount >= 0.9) {
      alerts.push({
        id: `card-${p.index}`,
        severity: 'info',
        code: 'HIGH_CARDINALITY',
        columnName: p.name,
        columnIndex: p.index,
        title: `'${p.name}' has high cardinality`,
        detail: `${p.uniqueCount} unique values across ${p.validCount} rows (likely an ID, email, or free text).`,
        metric: `${Math.round((p.uniqueCount / p.validCount) * 100)}% unique`,
      });
    }

    // Numeric checks: high zeros + high skewness
    if (p.inferredType === 'number') {
      const nums: number[] = [];
      let zeroCount = 0;
      let negCount = 0;
      csvData.rows.forEach((row) => {
        const n = parseNumericValue(row[p.index] ?? '');
        if (n !== null) {
          nums.push(n);
          if (n === 0) zeroCount++;
          if (n < 0) negCount++;
        }
      });
      if (nums.length >= 5) {
        const zeroPct = (zeroCount / nums.length) * 100;
        if (zeroPct >= 50) {
          alerts.push({
            id: `zeros-${p.index}`,
            severity: 'info',
            code: 'HIGH_ZEROS',
            columnName: p.name,
            columnIndex: p.index,
            title: `'${p.name}' has ${zeroPct.toFixed(0)}% zeros`,
            detail: `${zeroCount} of ${nums.length} numeric values are zero.`,
            metric: `${zeroPct.toFixed(0)}% zeros`,
          });
        }
        const { skewness } = computeSkewnessAndKurtosis(nums);
        if (skewness !== null && Math.abs(skewness) >= 1.5) {
          alerts.push({
            id: `skew-${p.index}`,
            severity: Math.abs(skewness) >= 3 ? 'medium' : 'info',
            code: 'HIGH_SKEWNESS',
            columnName: p.name,
            columnIndex: p.index,
            title: `'${p.name}' is heavily skewed`,
            detail: `Skewness is ${skewness} (${skewness > 0 ? 'right-tailed' : 'left-tailed'}). Consider a log1p transform for modeling.`,
            metric: `skew ${skewness}`,
            ...(negCount === 0
              ? { actionKind: 'log1p' as const, actionLabel: 'Add log1p col' }
              : {}),
          });
        }
      }
    }

    // Whitespace
    if (p.whitespaceIssueCount > 0) {
      alerts.push({
        id: `ws-${p.index}`,
        severity: 'info',
        code: 'WHITESPACE',
        columnName: p.name,
        columnIndex: p.index,
        title: `'${p.name}' has extra whitespace`,
        detail: `${p.whitespaceIssueCount} cell(s) have leading, trailing, or repeated spaces.`,
        metric: `${p.whitespaceIssueCount} cells`,
        actionKind: 'trim_whitespace',
        actionLabel: 'Trim column',
      });
    }

    // Case variants
    if (p.caseVariants.length > 0) {
      alerts.push({
        id: `case-${p.index}`,
        severity: 'info',
        code: 'CASE_VARIANTS',
        columnName: p.name,
        columnIndex: p.index,
        title: `'${p.name}' has inconsistent casing`,
        detail: `${p.caseVariants.length} group(s) differ only by upper/lowercase.`,
        metric: `${p.caseVariants.length} groups`,
        actionKind: 'unify_case',
        actionLabel: 'Unify case',
      });
    }

    // Non-ISO dates
    if (p.nonIsoDateCount > 0) {
      alerts.push({
        id: `date-${p.index}`,
        severity: 'medium',
        code: 'NON_ISO_DATE',
        columnName: p.name,
        columnIndex: p.index,
        title: `'${p.name}' has non-ISO dates`,
        detail: `${p.nonIsoDateCount} date(s) do not use standard YYYY-MM-DD format.`,
        metric: `${p.nonIsoDateCount} dates`,
        actionKind: 'standardize_dates',
        actionLabel: 'Standardize ISO',
      });
    }
  });

  const order: Record<AlertSeverity, number> = { high: 0, medium: 1, info: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

function rankArrayAverage(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

function pearsonPair(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  if (denom === 0) return null;
  return Math.max(-1, Math.min(1, num / denom));
}

export interface CorrelationMatrixResult {
  columns: string[];
  matrix: (number | null)[][];
  pairCounts: number[][];
}

export function computeCorrelationMatrix(
  csvData: CsvData,
  profiles: ColumnProfile[],
  method: 'pearson' | 'spearman' = 'pearson'
): CorrelationMatrixResult {
  const numProfiles = profiles.filter((p) => p.inferredType === 'number').slice(0, 12);
  const columns = numProfiles.map((p) => p.name);
  const parsedCols = numProfiles.map((p) =>
    csvData.rows.map((r) => parseNumericValue(r[p.index] ?? ''))
  );

  const k = columns.length;
  const matrix: (number | null)[][] = Array.from({ length: k }, () => new Array(k).fill(null));
  const pairCounts: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));

  for (let i = 0; i < k; i++) {
    for (let j = i; j < k; j++) {
      if (i === j) {
        const count = parsedCols[i].filter((v) => v !== null).length;
        matrix[i][j] = count >= 2 ? 1 : null;
        pairCounts[i][j] = count;
        continue;
      }
      const xs: number[] = [];
      const ys: number[] = [];
      for (let r = 0; r < csvData.rows.length; r++) {
        const a = parsedCols[i][r];
        const b = parsedCols[j][r];
        if (a !== null && b !== null) {
          xs.push(a);
          ys.push(b);
        }
      }
      pairCounts[i][j] = xs.length;
      pairCounts[j][i] = xs.length;
      const val =
        method === 'spearman'
          ? pearsonPair(rankArrayAverage(xs), rankArrayAverage(ys))
          : pearsonPair(xs, ys);
      matrix[i][j] = val;
      matrix[j][i] = val;
    }
  }

  return { columns, matrix, pairCounts };
}

export interface DataDictionaryRow {
  column: string;
  type: string;
  completenessPct: string;
  missingCount: number;
  uniqueCount: number;
  summary: string;
  skewness: string;
}

export function buildDataDictionary(
  csvData: CsvData,
  profiles: ColumnProfile[]
): DataDictionaryRow[] {
  return profiles.map((p) => {
    let summary = '';
    let skewness = '—';
    if (p.inferredType === 'number') {
      const nums = csvData.rows
        .map((r) => parseNumericValue(r[p.index] ?? ''))
        .filter((n): n is number => n !== null);
      const stats = computeSkewnessAndKurtosis(nums);
      if (stats.skewness !== null) skewness = String(stats.skewness);
      summary =
        p.min !== undefined && p.max !== undefined
          ? `min ${formatNum(p.min)} · med ${p.median !== undefined ? formatNum(p.median) : '—'} · max ${formatNum(p.max)}`
          : '—';
    } else if (p.inferredType === 'date') {
      summary = p.minDate && p.maxDate ? `${p.minDate} to ${p.maxDate}` : '—';
    } else if (p.topValues.length > 0) {
      summary = `top: "${p.topValues[0].value}" (${p.topValues[0].count})`;
    }
    return {
      column: p.name,
      type: p.inferredType,
      completenessPct: `${p.completenessPct.toFixed(1)}%`,
      missingCount: p.missingCount,
      uniqueCount: p.uniqueCount,
      summary,
      skewness,
    };
  });
}

/* =====================================================
 * 2. PYJANITOR & POWER QUERY STRUCTURAL CLEANERS
 * ===================================================== */

export type NameCaseStyle = 'snake' | 'camel' | 'kebab' | 'upper_snake';

function formatColumnName(raw: string, style: NameCaseStyle, stripAccents: boolean): string {
  let s = raw.trim();
  if (stripAccents) {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  // Split camelCase boundaries and non-alphanumeric separators
  const words = s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());

  if (words.length === 0) return 'column';
  switch (style) {
    case 'snake':
      return words.join('_');
    case 'upper_snake':
      return words.join('_').toUpperCase();
    case 'kebab':
      return words.join('-');
    case 'camel':
      return words
        .map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
        .join('');
  }
}

export function cleanColumnNames(
  csvData: CsvData,
  style: NameCaseStyle = 'snake',
  stripAccents = true
): CleaningResult {
  const nextHeader: string[] = [];
  let changed = 0;

  csvData.header.forEach((h) => {
    const formatted = formatColumnName(h, style, stripAccents);
    const unique = ensureUniqueName(formatted, nextHeader);
    if (unique !== h) changed++;
    nextHeader.push(unique);
  });

  const pyCode =
    style === 'snake'
      ? `import janitor\ndf = df.clean_names(remove_special=True, strip_accents=${stripAccents ? 'True' : 'False'})`
      : `# Standardize column names to ${style}\ndf.columns = ${JSON.stringify(nextHeader)}`;
  const rCode =
    style === 'snake'
      ? `df <- janitor::clean_names(df)`
      : `colnames(df) <- c(${nextHeader.map(escapeR).join(', ')})`;

  return {
    nextData: { header: nextHeader, rows: csvData.rows.map((r) => [...r]) },
    affectedRows: changed > 0 ? 1 : 0,
    affectedCells: changed,
    actionType: 'CLEAN_NAMES',
    description: `Cleaned ${changed} column name(s) to ${style}`,
    recipeOp: {
      op: 'clean_names',
      params: { style, stripAccents },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

export function removeEmptyRowsAndCols(
  csvData: CsvData,
  target: 'both' | 'rows' | 'cols' = 'both'
): CleaningResult {
  let keepColIndices = csvData.header.map((_, i) => i);
  if (target === 'both' || target === 'cols') {
    keepColIndices = keepColIndices.filter((cIdx) =>
      csvData.rows.some((r) => !isEmptyValue(r[cIdx]) && !isMissingToken(r[cIdx]))
    );
    if (keepColIndices.length === 0) keepColIndices = [0]; // keep at least 1 col
  }
  const droppedCols = csvData.header.length - keepColIndices.length;
  const nextHeader = keepColIndices.map((i) => csvData.header[i]);

  let nextRows = csvData.rows.map((r) => keepColIndices.map((i) => r[i] ?? ''));
  let droppedRows = 0;
  if (target === 'both' || target === 'rows') {
    const filtered = nextRows.filter((r) =>
      r.some((v) => !isEmptyValue(v) && !isMissingToken(v))
    );
    droppedRows = nextRows.length - filtered.length;
    nextRows = filtered;
  }

  const totalAffected = droppedRows + droppedCols;
  const pyCode =
    target === 'both'
      ? `import janitor\ndf = df.remove_empty()`
      : target === 'rows'
        ? `df = df.dropna(how="all")`
        : `df = df.dropna(axis=1, how="all")`;
  const rCode = `df <- janitor::remove_empty(df, which = ${
    target === 'both' ? 'c("rows", "cols")' : escapeR(target)
  })`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: droppedRows,
    affectedCells: totalAffected > 0 ? droppedRows * csvData.header.length + droppedCols * csvData.rows.length : 0,
    actionType: 'REMOVE_EMPTY',
    description: `Removed ${droppedRows} empty row(s) and ${droppedCols} empty column(s)`,
    recipeOp: {
      op: 'remove_empty',
      params: { target },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

export function promoteRowToHeader(
  csvData: CsvData,
  rowIndex: number,
  dropRowsAbove = true
): CleaningResult {
  if (rowIndex < 0 || rowIndex >= csvData.rows.length) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'PROMOTE_HEADER',
      description: 'Selected row is out of range',
      pseudoCode: { python: '', r: '' },
    };
  }
  const sourceRow = csvData.rows[rowIndex];
  const nextHeader: string[] = [];
  sourceRow.forEach((cell, i) => {
    const raw = (cell ?? '').trim() || `column_${i + 1}`;
    nextHeader.push(ensureUniqueName(raw, nextHeader));
  });
  const nextRows = dropRowsAbove
    ? csvData.rows.slice(rowIndex + 1).map((r) => [...r])
    : csvData.rows.filter((_, idx) => idx !== rowIndex).map((r) => [...r]);

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: rowIndex + 1,
    affectedCells: nextHeader.length,
    actionType: 'PROMOTE_HEADER',
    description: `Promoted row #${rowIndex + 1} to column headers`,
    recipeOp: {
      op: 'promote_header',
      params: { rowIndex, dropRowsAbove },
    },
    pseudoCode: {
      python: `import janitor\ndf = df.row_to_names(row_number=${rowIndex}, remove_rows_above=${dropRowsAbove ? 'True' : 'False'})`,
      r: `df <- janitor::row_to_names(df, row_number = ${rowIndex + 1})`,
    },
  };
}

export function transposeDataset(csvData: CsvData): CleaningResult {
  const maxCols = 250;
  const rowsToUse = csvData.rows.slice(0, maxCols);
  const firstHeader = ensureUniqueName('field', []);
  const colHeaders: string[] = [firstHeader];

  rowsToUse.forEach((r, idx) => {
    const label = (r[0] ?? '').trim() || `row_${idx + 1}`;
    colHeaders.push(ensureUniqueName(label, colHeaders));
  });

  // Always preserve original header as the first column values
  const nextRows: string[][] = csvData.header.map((origCol, cIdx) => [
    origCol,
    ...rowsToUse.map((r) => r[cIdx] ?? ''),
  ]);

  return {
    nextData: { header: colHeaders, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: nextRows.length * colHeaders.length,
    actionType: 'TRANSPOSE',
    description: `Transposed table (${csvData.rows.length}×${csvData.header.length} → ${nextRows.length}×${colHeaders.length})`,
    recipeOp: { op: 'transpose' },
    pseudoCode: {
      python: `df = df.T.reset_index().rename(columns={"index": "field"})`,
      r: `df <- as.data.frame(t(df))`,
    },
  };
}

export function coalesceColumns(
  csvData: CsvData,
  sourceCols: string[],
  targetName: string,
  fallbackValue = '',
  dropSources = false
): CleaningResult {
  const validCols = sourceCols.filter((c) => csvData.header.includes(c));
  if (validCols.length === 0) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'COALESCE',
      description: 'Select at least one column',
      pseudoCode: { python: '', r: '' },
    };
  }
  const srcIndices = validCols.map((c) => csvData.header.indexOf(c));
  const finalName = ensureUniqueName(targetName || 'coalesced', csvData.header);

  let filledCount = 0;
  const keptIndices = dropSources
    ? csvData.header
        .map((_, i) => i)
        .filter((i) => !srcIndices.includes(i))
    : csvData.header.map((_, i) => i);

  const nextHeader = [...keptIndices.map((i) => csvData.header[i]), finalName];
  const nextRows = csvData.rows.map((row) => {
    let val = '';
    for (const idx of srcIndices) {
      const candidate = row[idx] ?? '';
      if (!isEmptyValue(candidate) && !isMissingToken(candidate)) {
        val = candidate;
        break;
      }
    }
    if (val === '' && fallbackValue !== '') val = fallbackValue;
    if (val !== '') filledCount++;
    return [...keptIndices.map((i) => row[i] ?? ''), val];
  });

  const pyCols = validCols.map(escapePy).join(', ');
  const rCols = validCols.map((c) => `\`${c}\``).join(', ');

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: filledCount,
    affectedCells: filledCount,
    actionType: 'COALESCE',
    columnName: finalName,
    description: `Coalesced [${validCols.join(' → ')}] into '${finalName}' (${filledCount} filled)`,
    recipeOp: {
      op: 'coalesce_columns',
      columnName: finalName,
      params: { sourceCols: validCols, targetName: finalName, fallbackValue, dropSources },
    },
    pseudoCode: {
      python: `import janitor\ndf = df.coalesce(${pyCols}, target_column_name=${escapePy(finalName)}${fallbackValue ? `, default_value=${escapePy(fallbackValue)}` : ''})`,
      r: `df <- df %>% dplyr::mutate(\`${finalName}\` = dplyr::coalesce(${rCols}))`,
    },
  };
}

export function completeMissingCombinations(
  csvData: CsvData,
  keyCols: string[],
  fillValue = '0'
): CleaningResult {
  const validKeys = keyCols.filter((c) => csvData.header.includes(c));
  if (validKeys.length < 2) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'COMPLETE_GRID',
      description: 'Select at least 2 columns to build combinations',
      pseudoCode: { python: '', r: '' },
    };
  }

  const keyIndices = validKeys.map((c) => csvData.header.indexOf(c));
  const uniquePerKey = keyIndices.map((idx) =>
    Array.from(new Set(csvData.rows.map((r) => (r[idx] ?? '').trim()).filter(Boolean)))
  );

  // Guard against cartesian explosion
  const totalCombos = uniquePerKey.reduce((acc, arr) => acc * Math.max(1, arr.length), 1);
  if (totalCombos > 5000) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'COMPLETE_GRID',
      description: `Combination grid too large (${totalCombos.toLocaleString()} rows, max 5,000). Choose lower-cardinality columns.`,
      pseudoCode: { python: '', r: '' },
    };
  }

  const existingKeys = new Set(
    csvData.rows.map((r) => keyIndices.map((idx) => (r[idx] ?? '').trim()).join('\x1f'))
  );

  const combos: string[][] = [[]];
  for (const vals of uniquePerKey) {
    const next: string[][] = [];
    for (const prefix of combos) {
      for (const v of vals) next.push([...prefix, v]);
    }
    combos.length = 0;
    combos.push(...next);
  }

  const addedRows: string[][] = [];
  for (const combo of combos) {
    const key = combo.join('\x1f');
    if (!existingKeys.has(key)) {
      const row = csvData.header.map((_, cIdx) => {
        const kPos = keyIndices.indexOf(cIdx);
        return kPos !== -1 ? combo[kPos] : fillValue;
      });
      addedRows.push(row);
    }
  }

  const nextRows = [...csvData.rows.map((r) => [...r]), ...addedRows];
  return {
    nextData: { header: [...csvData.header], rows: nextRows },
    affectedRows: addedRows.length,
    affectedCells: addedRows.length * csvData.header.length,
    actionType: 'COMPLETE_GRID',
    description: `Completed grid on [${validKeys.join(' × ')}] — added ${addedRows.length} missing combination row(s)`,
    recipeOp: {
      op: 'complete_grid',
      params: { keyCols: validKeys, fillValue },
    },
    pseudoCode: {
      python: `import janitor\ndf = df.complete(${JSON.stringify(validKeys)}, fill_value=${escapePy(fillValue)})`,
      r: `df <- df %>% tidyr::complete(${validKeys.map((c) => `\`${c}\``).join(', ')})`,
    },
  };
}

/* =====================================================
 * 3. POLARS: GAP FILL (FFILL / BFILL) & INTERPOLATION
 * ===================================================== */

export type GapFillMethod = 'ffill' | 'bfill' | 'linear';

export function fillAndInterpolate(
  csvData: CsvData,
  targetCol: string,
  method: GapFillMethod,
  partitionCol = ''
): CleaningResult {
  const targetIdx = csvData.header.indexOf(targetCol);
  if (targetIdx === -1) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'GAP_FILL',
      columnName: targetCol,
      description: 'Column not found',
      pseudoCode: { python: '', r: '' },
    };
  }
  const partIdx = partitionCol ? csvData.header.indexOf(partitionCol) : -1;
  const nextRows = csvData.rows.map((r) => [...r]);

  const groups = new Map<string, number[]>();
  nextRows.forEach((row, rIdx) => {
    const k = partIdx !== -1 ? (row[partIdx] ?? '').trim() : '__ALL__';
    const list = groups.get(k);
    if (list) list.push(rIdx);
    else groups.set(k, [rIdx]);
  });

  let filledCount = 0;

  groups.forEach((indices) => {
    if (method === 'ffill') {
      let last = '';
      for (const rIdx of indices) {
        const raw = nextRows[rIdx][targetIdx] ?? '';
        if (!isEmptyValue(raw) && !isMissingToken(raw)) {
          last = raw;
        } else if (last !== '') {
          nextRows[rIdx][targetIdx] = last;
          filledCount++;
        }
      }
    } else if (method === 'bfill') {
      let nextValid = '';
      for (let i = indices.length - 1; i >= 0; i--) {
        const rIdx = indices[i];
        const raw = nextRows[rIdx][targetIdx] ?? '';
        if (!isEmptyValue(raw) && !isMissingToken(raw)) {
          nextValid = raw;
        } else if (nextValid !== '') {
          nextRows[rIdx][targetIdx] = nextValid;
          filledCount++;
        }
      }
    } else {
      // Linear numeric interpolation
      const parsed = indices.map((rIdx) => parseNumericValue(nextRows[rIdx][targetIdx] ?? ''));
      let i = 0;
      while (i < parsed.length) {
        if (parsed[i] !== null) {
          i++;
          continue;
        }
        const startMissing = i;
        while (i < parsed.length && parsed[i] === null) i++;
        const endMissing = i - 1;
        const leftIdx = startMissing - 1;
        const rightIdx = i;
        if (leftIdx >= 0 && rightIdx < parsed.length) {
          const vL = parsed[leftIdx]!;
          const vR = parsed[rightIdx]!;
          const span = rightIdx - leftIdx;
          for (let pos = startMissing; pos <= endMissing; pos++) {
            const frac = (pos - leftIdx) / span;
            const interp = vL + frac * (vR - vL);
            nextRows[indices[pos]][targetIdx] = formatNum(interp);
            filledCount++;
          }
        }
      }
    }
  });

  const grpPy = partitionCol ? `.groupby(${escapePy(partitionCol)})` : '';
  const pyCode =
    method === 'linear'
      ? `df[${escapePy(targetCol)}] = df${grpPy}[${escapePy(targetCol)}].transform(lambda s: s.interpolate(method="linear"))`
      : `df[${escapePy(targetCol)}] = df${grpPy}[${escapePy(targetCol)}].${method}()`;
  const rCode =
    method === 'ffill'
      ? `df <- df %>%${partitionCol ? ` dplyr::group_by(\`${partitionCol}\`) %>%` : ''} tidyr::fill(\`${targetCol}\`, .direction = "down")`
      : method === 'bfill'
        ? `df <- df %>%${partitionCol ? ` dplyr::group_by(\`${partitionCol}\`) %>%` : ''} tidyr::fill(\`${targetCol}\`, .direction = "up")`
        : `df <- df %>% dplyr::mutate(\`${targetCol}\` = zoo::na.approx(\`${targetCol}\`, na.rm = FALSE))`;

  return {
    nextData: { header: [...csvData.header], rows: nextRows },
    affectedRows: filledCount,
    affectedCells: filledCount,
    actionType: 'GAP_FILL',
    columnName: targetCol,
    description: `Filled ${filledCount} gap(s) in '${targetCol}' via ${
      method === 'ffill' ? 'Fill Down' : method === 'bfill' ? 'Fill Up' : 'Linear Interpolation'
    }${partitionCol ? ` within '${partitionCol}'` : ''}`,
    recipeOp: {
      op: 'gap_fill',
      columnName: targetCol,
      params: { targetCol, method, partitionCol },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* =====================================================
 * 4. OPENREFINE: VALUE FACET & BULK RECODE MAPPING
 * ===================================================== */

export function recodeColumnValues(
  csvData: CsvData,
  columnName: string,
  mapping: Record<string, string>,
  trimMatch = true
): CleaningResult {
  const colIdx = csvData.header.indexOf(columnName);
  if (colIdx === -1) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'RECODE_VALUES',
      columnName,
      description: 'Column not found',
      pseudoCode: { python: '', r: '' },
    };
  }

  const nextRows = csvData.rows.map((r) => [...r]);
  let changed = 0;

  nextRows.forEach((row) => {
    const raw = row[colIdx] ?? '';
    const key = trimMatch ? raw.trim() : raw;
    if (Object.prototype.hasOwnProperty.call(mapping, key)) {
      const replacement = mapping[key];
      if (replacement !== raw) {
        row[colIdx] = replacement;
        changed++;
      }
    }
  });

  const activeEntries = Object.entries(mapping).filter(([k, v]) => k !== v);
  const pyMap = JSON.stringify(Object.fromEntries(activeEntries));
  const pyCode = `df[${escapePy(columnName)}] = df[${escapePy(columnName)}].replace(${pyMap})`;
  const rCode = `df <- df %>% dplyr::mutate(\`${columnName}\` = dplyr::recode(\`${columnName}\`, ${activeEntries
    .map(([k, v]) => `${escapeR(k)} = ${escapeR(v)}`)
    .join(', ')}))`;

  return {
    nextData: { header: [...csvData.header], rows: nextRows },
    affectedRows: changed,
    affectedCells: changed,
    actionType: 'RECODE_VALUES',
    columnName,
    description: `Recoded ${changed} cell(s) across ${activeEntries.length} value mapping(s) in '${columnName}'`,
    recipeOp: {
      op: 'recode_values',
      columnName,
      params: { columnName, mapping: Object.fromEntries(activeEntries), trimMatch },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* =====================================================
 * 5. POLARS / DUCKDB: AS-OF JOIN (NEAREST MATCH)
 * ===================================================== */

export type AsOfStrategy = 'backward' | 'forward' | 'nearest';

function parseComparableKey(raw: string): number | null {
  const num = parseNumericValue(raw);
  if (num !== null) return num;
  const ts = Date.parse(raw.trim());
  return Number.isFinite(ts) ? ts : null;
}

export function asOfJoinDatasets(
  leftData: CsvData,
  rightData: CsvData,
  rightFileName: string,
  leftOn: string,
  rightOn: string,
  strategy: AsOfStrategy = 'backward',
  options: {
    byLeft?: string;
    byRight?: string;
    rightColumns?: string[];
    rightSuffix?: string;
  } = {}
): CleaningResult {
  const {
    byLeft = '',
    byRight = '',
    rightColumns = rightData.header.filter((c) => c !== rightOn && c !== byRight),
    rightSuffix = '_right',
  } = options;

  const leftOnIdx = leftData.header.indexOf(leftOn);
  const rightOnIdx = rightData.header.indexOf(rightOn);
  const byLeftIdx = byLeft ? leftData.header.indexOf(byLeft) : -1;
  const byRightIdx = byRight ? rightData.header.indexOf(byRight) : -1;

  const selectedRightCols = rightColumns.filter((c) => rightData.header.includes(c));
  const selectedRightIndices = selectedRightCols.map((c) => rightData.header.indexOf(c));

  const finalRightHeaders: string[] = [];
  for (const c of selectedRightCols) {
    const base = leftData.header.includes(c) ? `${c}${rightSuffix}` : c;
    finalRightHeaders.push(ensureUniqueName(base, [...leftData.header, ...finalRightHeaders]));
  }

  // Group & sort right rows by numeric/timestamp key
  const rightGroups = new Map<string, { key: number; row: string[] }[]>();
  rightData.rows.forEach((row) => {
    const k = parseComparableKey(rightOnIdx !== -1 ? row[rightOnIdx] ?? '' : '');
    if (k === null) return;
    const g = byRightIdx !== -1 ? (row[byRightIdx] ?? '').trim().toLowerCase() : '__ALL__';
    const list = rightGroups.get(g);
    if (list) list.push({ key: k, row });
    else rightGroups.set(g, [{ key: k, row }]);
  });
  rightGroups.forEach((list) => list.sort((a, b) => a.key - b.key));

  const emptyRight = finalRightHeaders.map(() => '');
  let matched = 0;

  const nextRows = leftData.rows.map((lRow) => {
    const lKey = parseComparableKey(leftOnIdx !== -1 ? lRow[leftOnIdx] ?? '' : '');
    const g = byLeftIdx !== -1 ? (lRow[byLeftIdx] ?? '').trim().toLowerCase() : '__ALL__';
    const candidates = lKey !== null ? rightGroups.get(g) : undefined;
    if (!candidates || candidates.length === 0 || lKey === null) {
      return [...lRow, ...emptyRight];
    }

    // Binary search for insertion point
    let lo = 0;
    let hi = candidates.length - 1;
    let bestIdx = -1;
    if (strategy === 'backward') {
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (candidates[mid].key <= lKey) {
          bestIdx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
    } else if (strategy === 'forward') {
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (candidates[mid].key >= lKey) {
          bestIdx = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
    } else {
      // Nearest
      let pos = candidates.length;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (candidates[mid].key >= lKey) {
          pos = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      if (pos === 0) bestIdx = 0;
      else if (pos === candidates.length) bestIdx = candidates.length - 1;
      else {
        const dPrev = Math.abs(lKey - candidates[pos - 1].key);
        const dNext = Math.abs(candidates[pos].key - lKey);
        bestIdx = dPrev <= dNext ? pos - 1 : pos;
      }
    }

    if (bestIdx === -1) return [...lRow, ...emptyRight];
    matched++;
    const rRow = candidates[bestIdx].row;
    return [...lRow, ...selectedRightIndices.map((i) => rRow[i] ?? '')];
  });

  const nextHeader = [...leftData.header, ...finalRightHeaders];
  const pyCode = `other_df = pd.read_csv(${escapePy(rightFileName)})\ndf = pd.merge_asof(df.sort_values(${escapePy(leftOn)}), other_df.sort_values(${escapePy(rightOn)}), left_on=${escapePy(leftOn)}, right_on=${escapePy(rightOn)}${byLeft && byRight ? `, left_by=${escapePy(byLeft)}, right_by=${escapePy(byRight)}` : ''}, direction=${escapePy(strategy)})`;
  const rCode = `# DuckDB / Polars style AS-OF join (${strategy}) on '${leftOn}' ~ '${rightOn}'`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: matched,
    affectedCells: nextRows.length * nextHeader.length,
    actionType: 'ASOF_JOIN',
    columnName: leftOn,
    description: `AS-OF join (${strategy}) with '${rightFileName}' on ${leftOn} ~ ${rightOn} (${matched}/${leftData.rows.length} matched)`,
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* =====================================================
 * RECIPE REPLAY DISPATCH
 * ===================================================== */

export function replayProWranglingStep(
  csvData: CsvData,
  step: RecipeOperation
): CleaningResult | null {
  const params = step.params ?? {};
  switch (step.op) {
    case 'clean_names':
      return cleanColumnNames(
        csvData,
        (params.style as NameCaseStyle) ?? 'snake',
        Boolean(params.stripAccents ?? true)
      );
    case 'remove_empty':
      return removeEmptyRowsAndCols(
        csvData,
        (params.target as 'both' | 'rows' | 'cols') ?? 'both'
      );
    case 'promote_header':
      return promoteRowToHeader(
        csvData,
        Number(params.rowIndex ?? 0),
        Boolean(params.dropRowsAbove ?? true)
      );
    case 'transpose':
      return transposeDataset(csvData);
    case 'coalesce_columns':
      return coalesceColumns(
        csvData,
        (params.sourceCols as string[]) ?? [],
        String(params.targetName ?? 'coalesced'),
        String(params.fallbackValue ?? ''),
        Boolean(params.dropSources ?? false)
      );
    case 'complete_grid':
      return completeMissingCombinations(
        csvData,
        (params.keyCols as string[]) ?? [],
        String(params.fillValue ?? '0')
      );
    case 'gap_fill':
      return fillAndInterpolate(
        csvData,
        String(params.targetCol ?? ''),
        (params.method as GapFillMethod) ?? 'ffill',
        params.partitionCol ? String(params.partitionCol) : ''
      );
    case 'recode_values':
      return recodeColumnValues(
        csvData,
        String(params.columnName ?? ''),
        (params.mapping as Record<string, string>) ?? {},
        Boolean(params.trimMatch ?? true)
      );
    default:
      return null;
  }
}
