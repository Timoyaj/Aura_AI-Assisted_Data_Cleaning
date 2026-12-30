import type {
  CleaningResult,
  CsvData,
  EncodeMethod,
  JoinType,
  RecipeOperation,
  ScaleMethod,
  ValidationAction,
  ValidationRule,
  ValidationRuleType,
  WindowFunctionType,
} from '../types';
import { isEmptyValue, isMissingToken, parseDateToIso, parseNumericValue } from './dataProfiler';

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
  const rounded = Math.round(n * 10000) / 10000;
  return String(rounded);
}

/* ===========================
 * 1. JOIN / MERGE & APPEND
 * =========================== */

export function joinDatasets(
  leftData: CsvData,
  rightData: CsvData,
  rightFileName: string,
  leftKey: string,
  rightKey: string,
  joinType: JoinType,
  options: {
    rightColumns?: string[];
    caseInsensitive?: boolean;
    trimKeys?: boolean;
    rightSuffix?: string;
  } = {}
): CleaningResult {
  const {
    rightColumns = rightData.header.filter((c) => c !== rightKey),
    caseInsensitive = true,
    trimKeys = true,
    rightSuffix = '_right',
  } = options;

  const leftKeyIdx = leftData.header.indexOf(leftKey);
  const rightKeyIdx = rightData.header.indexOf(rightKey);

  const normalizeKey = (raw: string | undefined): string => {
    let s = raw ?? '';
    if (trimKeys) s = s.trim();
    if (caseInsensitive) s = s.toLowerCase();
    return s;
  };

  const selectedRightCols = rightColumns.filter((c) => rightData.header.includes(c));
  const selectedRightIndices = selectedRightCols.map((c) => rightData.header.indexOf(c));

  const rightHeaders =
    joinType === 'anti'
      ? []
      : selectedRightCols.map((c) =>
          leftData.header.includes(c)
            ? ensureUniqueName(`${c}${rightSuffix}`, [...leftData.header])
            : c
        );

  const finalRightHeaders: string[] = [];
  for (const h of rightHeaders) {
    finalRightHeaders.push(ensureUniqueName(h, [...leftData.header, ...finalRightHeaders]));
  }

  const nextHeader = [...leftData.header, ...finalRightHeaders];

  // Index right rows by normalized key
  const rightMap = new Map<string, number[]>();
  rightData.rows.forEach((row, rIdx) => {
    const key = normalizeKey(rightKeyIdx !== -1 ? row[rightKeyIdx] : '');
    const list = rightMap.get(key);
    if (list) list.push(rIdx);
    else rightMap.set(key, [rIdx]);
  });

  const matchedRightIndices = new Set<number>();
  const emptyLeft = leftData.header.map(() => '');
  const emptyRight = finalRightHeaders.map(() => '');
  const nextRows: string[][] = [];
  let matchedLeftCount = 0;

  if (joinType === 'right') {
    const leftMap = new Map<string, number[]>();
    leftData.rows.forEach((row, lIdx) => {
      const key = normalizeKey(leftKeyIdx !== -1 ? row[leftKeyIdx] : '');
      const list = leftMap.get(key);
      if (list) list.push(lIdx);
      else leftMap.set(key, [lIdx]);
    });

    rightData.rows.forEach((rRow) => {
      const key = normalizeKey(rightKeyIdx !== -1 ? rRow[rightKeyIdx] : '');
      const lMatches = leftMap.get(key);
      const rVals = selectedRightIndices.map((idx) => rRow[idx] ?? '');
      if (lMatches && lMatches.length > 0) {
        lMatches.forEach((lIdx) => {
          nextRows.push([...leftData.rows[lIdx], ...rVals]);
        });
      } else {
        const filledLeft = [...emptyLeft];
        if (leftKeyIdx !== -1 && rightKeyIdx !== -1) {
          filledLeft[leftKeyIdx] = rRow[rightKeyIdx] ?? '';
        }
        nextRows.push([...filledLeft, ...rVals]);
      }
    });
  } else {
    leftData.rows.forEach((lRow) => {
      const key = normalizeKey(leftKeyIdx !== -1 ? lRow[leftKeyIdx] : '');
      const rMatches = key === '' && leftKeyIdx !== -1 ? undefined : rightMap.get(key);

      if (joinType === 'anti') {
        if (!rMatches || rMatches.length === 0) {
          nextRows.push([...lRow]);
        } else {
          matchedLeftCount++;
        }
        return;
      }

      if (rMatches && rMatches.length > 0) {
        matchedLeftCount++;
        rMatches.forEach((rIdx) => {
          matchedRightIndices.add(rIdx);
          const rVals = selectedRightIndices.map((idx) => rightData.rows[rIdx][idx] ?? '');
          nextRows.push([...lRow, ...rVals]);
        });
      } else if (joinType === 'left' || joinType === 'full') {
        nextRows.push([...lRow, ...emptyRight]);
      }
    });

    if (joinType === 'full') {
      rightData.rows.forEach((rRow, rIdx) => {
        if (!matchedRightIndices.has(rIdx)) {
          const filledLeft = [...emptyLeft];
          if (leftKeyIdx !== -1 && rightKeyIdx !== -1) {
            filledLeft[leftKeyIdx] = rRow[rightKeyIdx] ?? '';
          }
          const rVals = selectedRightIndices.map((idx) => rRow[idx] ?? '');
          nextRows.push([...filledLeft, ...rVals]);
        }
      });
    }
  }

  const pyHow = joinType === 'full' ? 'outer' : joinType === 'anti' ? 'left' : joinType;
  const pyCode =
    joinType === 'anti'
      ? `other_df = pd.read_csv(${escapePy(rightFileName)})\ndf = df[~df[${escapePy(leftKey)}].isin(other_df[${escapePy(rightKey)}])]`
      : `other_df = pd.read_csv(${escapePy(rightFileName)})\ndf = df.merge(other_df[${JSON.stringify([rightKey, ...selectedRightCols].filter((v, i, a) => a.indexOf(v) === i))}], left_on=${escapePy(leftKey)}, right_on=${escapePy(rightKey)}, how=${escapePy(pyHow)}, suffixes=("", ${escapePy(rightSuffix)}))`;

  const rJoinFn =
    joinType === 'left'
      ? 'left_join'
      : joinType === 'inner'
        ? 'inner_join'
        : joinType === 'right'
          ? 'right_join'
          : joinType === 'full'
            ? 'full_join'
            : 'anti_join';
  const rCode = `other_df <- readr::read_csv(${escapeR(rightFileName)})\ndf <- dplyr::${rJoinFn}(df, other_df, by = c(${escapeR(leftKey)} = ${escapeR(rightKey)}))`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: nextRows.length * nextHeader.length,
    actionType: 'JOIN_DATASETS',
    columnName: leftKey,
    description: `${joinType.toUpperCase()} join with '${rightFileName}' on ${leftKey} = ${rightKey} (${nextRows.length} rows, ${matchedLeftCount} left matched)`,
    pseudoCode: { python: pyCode, r: rCode },
  };
}

export function appendDatasets(
  baseData: CsvData,
  otherData: CsvData,
  otherFileName: string,
  mode: 'union_all' | 'common_only' = 'union_all',
  addSourceColumn = false
): CleaningResult {
  let nextHeader: string[];
  if (mode === 'common_only') {
    nextHeader = baseData.header.filter((c) => otherData.header.includes(c));
  } else {
    nextHeader = [...baseData.header];
    otherData.header.forEach((c) => {
      if (!nextHeader.includes(c)) nextHeader.push(c);
    });
  }

  const baseIndices = nextHeader.map((c) => baseData.header.indexOf(c));
  const otherIndices = nextHeader.map((c) => otherData.header.indexOf(c));

  const sourceColName = addSourceColumn ? ensureUniqueName('_source_file', nextHeader) : null;
  const finalHeader = sourceColName ? [...nextHeader, sourceColName] : nextHeader;

  const nextRows: string[][] = [
    ...baseData.rows.map((r) => {
      const mapped = baseIndices.map((idx) => (idx !== -1 ? r[idx] ?? '' : ''));
      return sourceColName ? [...mapped, 'primary'] : mapped;
    }),
    ...otherData.rows.map((r) => {
      const mapped = otherIndices.map((idx) => (idx !== -1 ? r[idx] ?? '' : ''));
      return sourceColName ? [...mapped, otherFileName] : mapped;
    }),
  ];

  const pyCode = `other_df = pd.read_csv(${escapePy(otherFileName)})\ndf = pd.concat([df, other_df], join=${escapePy(mode === 'common_only' ? 'inner' : 'outer')}, ignore_index=True)`;
  const rCode = `other_df <- readr::read_csv(${escapeR(otherFileName)})\ndf <- dplyr::bind_rows(df, other_df)`;

  return {
    nextData: { header: finalHeader, rows: nextRows },
    affectedRows: otherData.rows.length,
    affectedCells: otherData.rows.length * finalHeader.length,
    actionType: 'APPEND_DATASETS',
    description: `Appended ${otherData.rows.length} rows from '${otherFileName}' (${mode === 'common_only' ? 'common columns' : 'all columns'})`,
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* ===========================
 * 2. SELECT / REORDER / DROP COLUMNS
 * =========================== */

export function selectAndReorderColumns(
  csvData: CsvData,
  selectedColumns: string[]
): CleaningResult {
  const validCols = selectedColumns.filter((c) => csvData.header.includes(c));
  if (validCols.length === 0) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'SELECT_COLUMNS',
      description: 'No columns selected',
      pseudoCode: { python: '# No columns selected', r: '# No columns selected' },
    };
  }

  const colIndices = validCols.map((c) => csvData.header.indexOf(c));
  const droppedCount = csvData.header.length - validCols.length;
  const orderChanged =
    validCols.length !== csvData.header.length ||
    validCols.some((c, i) => csvData.header[i] !== c);

  const nextRows = csvData.rows.map((row) => colIndices.map((idx) => row[idx] ?? ''));
  const pyCols = `[${validCols.map(escapePy).join(', ')}]`;
  const rCols = validCols.map((c) => `\`${c}\``).join(', ');

  return {
    nextData: { header: validCols, rows: nextRows },
    affectedRows: orderChanged ? nextRows.length : 0,
    affectedCells: orderChanged ? Math.max(1, droppedCount * nextRows.length || nextRows.length) : 0,
    actionType: 'SELECT_COLUMNS',
    description:
      droppedCount > 0
        ? `Kept ${validCols.length} columns (dropped ${droppedCount})`
        : `Reordered ${validCols.length} columns`,
    recipeOp: {
      op: 'select_columns',
      params: { selectedColumns: validCols },
    },
    pseudoCode: {
      python: `df = df[${pyCols}]`,
      r: `df <- df %>% dplyr::select(${rCols})`,
    },
  };
}

/* ===========================
 * 3. WINDOW / RUNNING FUNCTIONS
 * =========================== */

export const WINDOW_FUNCTION_LABELS: Record<WindowFunctionType, string> = {
  cumsum: 'Running Total (Cumulative Sum)',
  cummean: 'Running Average',
  cumcount: 'Row Number (1, 2, 3...)',
  rank: 'Rank (Dense)',
  pct_of_total: '% of Group / Dataset Total',
  lag: 'Previous Value (Lag)',
  lead: 'Next Value (Lead)',
  diff: 'Difference vs Previous Row',
  pct_change: '% Change vs Previous Row',
  rolling_mean: 'Moving Average (Rolling Mean)',
  rolling_sum: 'Rolling Sum',
};

export function addWindowColumn(
  csvData: CsvData,
  options: {
    fn: WindowFunctionType;
    targetCol: string;
    newColName: string;
    partitionCol?: string;
    orderCol?: string;
    orderDir?: 'asc' | 'desc';
    offset?: number;
    windowSize?: number;
  }
): CleaningResult {
  const {
    fn,
    targetCol,
    newColName,
    partitionCol = '',
    orderCol = '',
    orderDir = 'asc',
    offset = 1,
    windowSize = 3,
  } = options;

  const targetIdx = csvData.header.indexOf(targetCol);
  const partIdx = partitionCol ? csvData.header.indexOf(partitionCol) : -1;
  const orderIdx = orderCol ? csvData.header.indexOf(orderCol) : -1;
  const finalName = ensureUniqueName(newColName || `${targetCol}_${fn}`, csvData.header);

  const safeOffset = Math.max(1, Math.floor(offset));
  const safeWindow = Math.max(1, Math.floor(windowSize));

  // Group row indices by partition
  const groups = new Map<string, number[]>();
  csvData.rows.forEach((row, rIdx) => {
    const key = partIdx !== -1 ? (row[partIdx] ?? '').trim() : '__ALL__';
    const list = groups.get(key);
    if (list) list.push(rIdx);
    else groups.set(key, [rIdx]);
  });

  const outValues: string[] = new Array(csvData.rows.length).fill('');

  groups.forEach((rowIndices) => {
    // Optionally sort within group by orderCol
    const ordered = [...rowIndices];
    if (orderIdx !== -1) {
      ordered.sort((a, b) => {
        const va = csvData.rows[a][orderIdx] ?? '';
        const vb = csvData.rows[b][orderIdx] ?? '';
        const na = parseNumericValue(va);
        const nb = parseNumericValue(vb);
        let cmp = 0;
        if (na !== null && nb !== null) cmp = na - nb;
        else cmp = va.localeCompare(vb);
        return orderDir === 'desc' ? -cmp : cmp;
      });
    }

    const nums = ordered.map((rIdx) =>
      targetIdx !== -1 ? parseNumericValue(csvData.rows[rIdx][targetIdx] ?? '') : null
    );
    const totalSum = nums.reduce<number>((acc, n) => acc + (n ?? 0), 0);

    // Dense rank helper (descending numeric for rank)
    const rankMap = new Map<number, number>();
    if (fn === 'rank') {
      const sortedUnique = Array.from(
        new Set(nums.filter((n): n is number => n !== null))
      ).sort((a, b) => b - a);
      sortedUnique.forEach((v, i) => rankMap.set(v, i + 1));
    }

    let runningSum = 0;
    let runningCount = 0;

    ordered.forEach((rIdx, pos) => {
      const n = nums[pos];
      switch (fn) {
        case 'cumcount':
          outValues[rIdx] = String(pos + 1);
          break;
        case 'cumsum':
          if (n !== null) {
            runningSum += n;
            runningCount++;
            outValues[rIdx] = formatNum(runningSum);
          }
          break;
        case 'cummean':
          if (n !== null) {
            runningSum += n;
            runningCount++;
            outValues[rIdx] = formatNum(runningSum / runningCount);
          }
          break;
        case 'rank':
          if (n !== null && rankMap.has(n)) {
            outValues[rIdx] = String(rankMap.get(n));
          }
          break;
        case 'pct_of_total':
          if (n !== null && totalSum !== 0) {
            outValues[rIdx] = `${formatNum((n / totalSum) * 100)}%`;
          }
          break;
        case 'lag':
          if (pos - safeOffset >= 0 && targetIdx !== -1) {
            outValues[rIdx] = csvData.rows[ordered[pos - safeOffset]][targetIdx] ?? '';
          }
          break;
        case 'lead':
          if (pos + safeOffset < ordered.length && targetIdx !== -1) {
            outValues[rIdx] = csvData.rows[ordered[pos + safeOffset]][targetIdx] ?? '';
          }
          break;
        case 'diff':
          if (pos - safeOffset >= 0 && n !== null && nums[pos - safeOffset] !== null) {
            outValues[rIdx] = formatNum(n - nums[pos - safeOffset]!);
          }
          break;
        case 'pct_change':
          if (
            pos - safeOffset >= 0 &&
            n !== null &&
            nums[pos - safeOffset] !== null &&
            nums[pos - safeOffset] !== 0
          ) {
            outValues[rIdx] = `${formatNum(((n - nums[pos - safeOffset]!) / nums[pos - safeOffset]!) * 100)}%`;
          }
          break;
        case 'rolling_mean':
        case 'rolling_sum': {
          const start = Math.max(0, pos - safeWindow + 1);
          const slice = nums.slice(start, pos + 1).filter((v): v is number => v !== null);
          if (slice.length > 0) {
            const sum = slice.reduce((a, b) => a + b, 0);
            outValues[rIdx] = formatNum(fn === 'rolling_sum' ? sum : sum / slice.length);
          }
          break;
        }
      }
    });
  });

  const nonEmptyCount = outValues.filter((v) => v !== '').length;
  const nextHeader = [...csvData.header, finalName];
  const nextRows = csvData.rows.map((r, i) => [...r, outValues[i]]);

  const grpPy = partitionCol ? `.groupby(${escapePy(partitionCol)})` : '';
  const colPy = `[${escapePy(targetCol)}]`;
  let pyExpr = '';
  switch (fn) {
    case 'cumsum':
      pyExpr = `df${grpPy}${colPy}.cumsum()`;
      break;
    case 'cummean':
      pyExpr = `df${grpPy}${colPy}.expanding().mean().reset_index(level=0, drop=True)`;
      break;
    case 'cumcount':
      pyExpr = partitionCol ? `df${grpPy}.cumcount() + 1` : `range(1, len(df) + 1)`;
      break;
    case 'rank':
      pyExpr = `df${grpPy}${colPy}.rank(method="dense", ascending=False)`;
      break;
    case 'pct_of_total':
      pyExpr = `df${colPy} / df${grpPy}${colPy}.transform("sum") * 100`;
      break;
    case 'lag':
      pyExpr = `df${grpPy}${colPy}.shift(${safeOffset})`;
      break;
    case 'lead':
      pyExpr = `df${grpPy}${colPy}.shift(-${safeOffset})`;
      break;
    case 'diff':
      pyExpr = `df${grpPy}${colPy}.diff(${safeOffset})`;
      break;
    case 'pct_change':
      pyExpr = `df${grpPy}${colPy}.pct_change(${safeOffset}) * 100`;
      break;
    case 'rolling_mean':
      pyExpr = `df${grpPy}${colPy}.transform(lambda s: s.rolling(${safeWindow}, min_periods=1).mean())`;
      break;
    case 'rolling_sum':
      pyExpr = `df${grpPy}${colPy}.transform(lambda s: s.rolling(${safeWindow}, min_periods=1).sum())`;
      break;
  }

  const sortPy = orderCol
    ? `df = df.sort_values(${escapePy(orderCol)}, ascending=${orderDir === 'asc' ? 'True' : 'False'})\n`
    : '';
  const pyCode = `${sortPy}df[${escapePy(finalName)}] = ${pyExpr}`;
  const rCode = `# Add window column '${finalName}' (${fn})${partitionCol ? ` grouped by '${partitionCol}'` : ''}\ndf <- df %>%${partitionCol ? ` dplyr::group_by(\`${partitionCol}\`) %>%` : ''} dplyr::mutate(\`${finalName}\` = ${fn}(\`${targetCol}\`))${partitionCol ? ' %>% dplyr::ungroup()' : ''}`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nonEmptyCount,
    affectedCells: nonEmptyCount,
    actionType: 'WINDOW_FUNCTION',
    columnName: finalName,
    description: `Added window column '${finalName}' (${fn}${partitionCol ? ` by '${partitionCol}'` : ''})`,
    recipeOp: {
      op: 'window_function',
      columnName: targetCol,
      params: options,
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* ===========================
 * 4. REGEX EXTRACT & EXPLODE ROWS
 * =========================== */

export function regexExtractColumns(
  csvData: CsvData,
  sourceCol: string,
  pattern: string,
  outputNames: string[],
  caseInsensitive = true
): { result: CleaningResult; error: string | null; matchCount: number } {
  let regex: RegExp;
  try {
    if (!pattern) throw new Error('Enter a regular expression pattern.');
    if (pattern.length > 250) throw new Error('Pattern is too long (max 250 chars).');
    regex = new RegExp(pattern, caseInsensitive ? 'i' : '');
  } catch (err) {
    return {
      result: {
        nextData: csvData,
        affectedRows: 0,
        affectedCells: 0,
        actionType: 'REGEX_EXTRACT',
        description: 'Invalid regex',
        pseudoCode: { python: '', r: '' },
      },
      error: err instanceof Error ? err.message : 'Invalid regular expression',
      matchCount: 0,
    };
  }

  const colIdx = csvData.header.indexOf(sourceCol);
  const groupNamesRaw = outputNames.length > 0 ? outputNames : [`${sourceCol}_extract`];
  const finalNames: string[] = [];
  for (const name of groupNamesRaw) {
    finalNames.push(ensureUniqueName(name || `${sourceCol}_extract`, [...csvData.header, ...finalNames]));
  }

  let matchCount = 0;
  let affectedCells = 0;
  const nextRows = csvData.rows.map((row) => {
    const val = colIdx !== -1 ? row[colIdx] ?? '' : '';
    const m = val.match(regex);
    if (m) matchCount++;
    const extracted = finalNames.map((_, gIdx) => {
      if (!m) return '';
      const captured = m[gIdx + 1] !== undefined ? m[gIdx + 1] : gIdx === 0 ? m[0] : '';
      if (captured !== '') affectedCells++;
      return captured;
    });
    return [...row, ...extracted];
  });

  const nextHeader = [...csvData.header, ...finalNames];
  const pyCode = `df[${JSON.stringify(finalNames)}] = df[${escapePy(sourceCol)}].astype(str).str.extract(r${escapePy(pattern)})`;
  const rCode = `df <- df %>% tidyr::extract(\`${sourceCol}\`, into = c(${finalNames.map(escapeR).join(', ')}), regex = ${escapeR(pattern)}, remove = FALSE)`;

  return {
    result: {
      nextData: { header: nextHeader, rows: nextRows },
      affectedRows: matchCount,
      affectedCells,
      actionType: 'REGEX_EXTRACT',
      columnName: sourceCol,
      description: `Extracted ${finalNames.join(', ')} from '${sourceCol}' (${matchCount} matched rows)`,
      recipeOp: {
        op: 'regex_extract',
        columnName: sourceCol,
        params: { sourceCol, pattern, outputNames: finalNames, caseInsensitive },
      },
      pseudoCode: { python: pyCode, r: rCode },
    },
    error: null,
    matchCount,
  };
}

export function explodeRows(
  csvData: CsvData,
  sourceCol: string,
  delimiter: string,
  options: { trimParts?: boolean; dropEmpty?: boolean } = {}
): CleaningResult {
  const { trimParts = true, dropEmpty = true } = options;
  const colIdx = csvData.header.indexOf(sourceCol);
  const actualDelim = delimiter === '\\n' ? '\n' : delimiter === '\\t' ? '\t' : delimiter;

  const nextRows: string[][] = [];
  let expandedRows = 0;

  csvData.rows.forEach((row) => {
    const raw = colIdx !== -1 ? row[colIdx] ?? '' : '';
    if (!actualDelim || !raw) {
      if (!dropEmpty || raw !== '') nextRows.push([...row]);
      else nextRows.push([...row]);
      return;
    }
    let parts = raw.split(actualDelim);
    if (trimParts) parts = parts.map((p) => p.trim());
    if (dropEmpty) parts = parts.filter((p) => p !== '');
    if (parts.length === 0) {
      nextRows.push([...row]);
      return;
    }
    if (parts.length > 1) expandedRows++;
    parts.forEach((part) => {
      const copy = [...row];
      if (colIdx !== -1) copy[colIdx] = part;
      nextRows.push(copy);
    });
  });

  const delta = nextRows.length - csvData.rows.length;
  const pyCode = `df[${escapePy(sourceCol)}] = df[${escapePy(sourceCol)}].astype(str).str.split(${escapePy(actualDelim)})\ndf = df.explode(${escapePy(sourceCol)}).reset_index(drop=True)`;
  const rCode = `df <- df %>% tidyr::separate_rows(\`${sourceCol}\`, sep = ${escapeR(actualDelim)})`;

  return {
    nextData: { header: [...csvData.header], rows: nextRows },
    affectedRows: Math.max(expandedRows, Math.abs(delta)),
    affectedCells: Math.max(expandedRows, Math.abs(delta)),
    actionType: 'EXPLODE_ROWS',
    columnName: sourceCol,
    description: `Exploded '${sourceCol}' on ${JSON.stringify(delimiter)} (${csvData.rows.length} → ${nextRows.length} rows)`,
    recipeOp: {
      op: 'explode_rows',
      columnName: sourceCol,
      params: { sourceCol, delimiter, trimParts, dropEmpty },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* ===========================
 * 5. SCALING & ENCODING
 * =========================== */

function computeQuantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined
    ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
    : sorted[base];
}

export function scaleNumericColumn(
  csvData: CsvData,
  sourceCol: string,
  method: ScaleMethod,
  overwrite = false
): CleaningResult {
  const colIdx = csvData.header.indexOf(sourceCol);
  const nums = csvData.rows
    .map((r) => (colIdx !== -1 ? parseNumericValue(r[colIdx] ?? '') : null))
    .filter((n): n is number => n !== null);

  if (nums.length === 0) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'SCALE_COLUMN',
      columnName: sourceCol,
      description: `No numeric values in '${sourceCol}'`,
      pseudoCode: { python: '', r: '' },
    };
  }

  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const variance = nums.reduce((acc, v) => acc + (v - mean) ** 2, 0) / nums.length;
  const std = Math.sqrt(variance) || 1;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const range = max - min || 1;
  const sorted = [...nums].sort((a, b) => a - b);
  const median = computeQuantile(sorted, 0.5);
  const q1 = computeQuantile(sorted, 0.25);
  const q3 = computeQuantile(sorted, 0.75);
  const iqr = q3 - q1 || 1;

  const transform = (n: number): string => {
    switch (method) {
      case 'zscore':
        return formatNum((n - mean) / std);
      case 'minmax':
        return formatNum((n - min) / range);
      case 'log1p':
        return n >= 0 ? formatNum(Math.log1p(n)) : '';
      case 'robust':
        return formatNum((n - median) / iqr);
    }
  };

  const targetName = overwrite ? sourceCol : ensureUniqueName(`${sourceCol}_${method}`, csvData.header);
  let changed = 0;

  const nextHeader = overwrite ? [...csvData.header] : [...csvData.header, targetName];
  const nextRows = csvData.rows.map((row) => {
    const num = colIdx !== -1 ? parseNumericValue(row[colIdx] ?? '') : null;
    const out = num !== null ? transform(num) : '';
    if (out !== '') changed++;
    if (overwrite) {
      const copy = [...row];
      if (colIdx !== -1 && num !== null && out !== '') copy[colIdx] = out;
      return copy;
    }
    return [...row, out];
  });

  const pyMap: Record<ScaleMethod, string> = {
    zscore: `(df[${escapePy(sourceCol)}] - df[${escapePy(sourceCol)}].mean()) / df[${escapePy(sourceCol)}].std()`,
    minmax: `(df[${escapePy(sourceCol)}] - df[${escapePy(sourceCol)}].min()) / (df[${escapePy(sourceCol)}].max() - df[${escapePy(sourceCol)}].min())`,
    log1p: `np.log1p(df[${escapePy(sourceCol)}])`,
    robust: `(df[${escapePy(sourceCol)}] - df[${escapePy(sourceCol)}].median()) / (df[${escapePy(sourceCol)}].quantile(0.75) - df[${escapePy(sourceCol)}].quantile(0.25))`,
  };
  const rCode = `df <- df %>% dplyr::mutate(\`${targetName}\` = scale(\`${sourceCol}\`))`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: changed,
    affectedCells: changed,
    actionType: 'SCALE_COLUMN',
    columnName: targetName,
    description: `Scaled '${sourceCol}' using ${method} → '${targetName}'`,
    recipeOp: {
      op: 'scale_column',
      columnName: sourceCol,
      params: { sourceCol, method, overwrite },
    },
    pseudoCode: {
      python: `df[${escapePy(targetName)}] = ${pyMap[method]}`,
      r: rCode,
    },
  };
}

export function encodeCategoricalColumn(
  csvData: CsvData,
  sourceCol: string,
  method: EncodeMethod,
  options: { dropFirst?: boolean; maxCategories?: number; labelOrder?: 'alpha' | 'freq' } = {}
): CleaningResult {
  const { dropFirst = false, maxCategories = 25, labelOrder = 'alpha' } = options;
  const colIdx = csvData.header.indexOf(sourceCol);

  const counts = new Map<string, number>();
  csvData.rows.forEach((row) => {
    const val = (colIdx !== -1 ? row[colIdx] ?? '' : '').trim();
    if (!isEmptyValue(val) && !isMissingToken(val)) {
      counts.set(val, (counts.get(val) ?? 0) + 1);
    }
  });

  if (counts.size === 0) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'ENCODE_COLUMN',
      columnName: sourceCol,
      description: `No non-empty values in '${sourceCol}'`,
      pseudoCode: { python: '', r: '' },
    };
  }

  const orderedCats = Array.from(counts.entries())
    .sort((a, b) => (labelOrder === 'freq' ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .map(([k]) => k);

  if (method === 'onehot') {
    const capped = orderedCats.slice(0, maxCategories);
    const activeCats = dropFirst && capped.length > 1 ? capped.slice(1) : capped;
    const newColNames: string[] = [];
    for (const cat of activeCats) {
      const slug = cat.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '') || 'val';
      newColNames.push(ensureUniqueName(`${sourceCol}_${slug}`, [...csvData.header, ...newColNames]));
    }
    const nextHeader = [...csvData.header, ...newColNames];
    const nextRows = csvData.rows.map((row) => {
      const val = (colIdx !== -1 ? row[colIdx] ?? '' : '').trim();
      return [...row, ...activeCats.map((cat) => (val === cat ? '1' : '0'))];
    });
    return {
      nextData: { header: nextHeader, rows: nextRows },
      affectedRows: nextRows.length,
      affectedCells: nextRows.length * newColNames.length,
      actionType: 'ENCODE_COLUMN',
      columnName: sourceCol,
      description: `One-hot encoded '${sourceCol}' into ${newColNames.length} indicator columns`,
      recipeOp: {
        op: 'encode_column',
        columnName: sourceCol,
        params: { sourceCol, method, dropFirst, maxCategories, labelOrder },
      },
      pseudoCode: {
        python: `df = pd.get_dummies(df, columns=[${escapePy(sourceCol)}], drop_first=${dropFirst ? 'True' : 'False'}, dtype=int)`,
        r: `# One-hot encode '${sourceCol}'\ndf <- fastDummies::dummy_cols(df, select_columns = ${escapeR(sourceCol)}, remove_first_dummy = ${dropFirst ? 'TRUE' : 'FALSE'})`,
      },
    };
  }

  if (method === 'label') {
    const map = new Map<string, string>();
    orderedCats.forEach((cat, i) => map.set(cat, String(i)));
    const newCol = ensureUniqueName(`${sourceCol}_code`, csvData.header);
    let count = 0;
    const nextRows = csvData.rows.map((row) => {
      const val = (colIdx !== -1 ? row[colIdx] ?? '' : '').trim();
      const code = map.get(val) ?? '';
      if (code !== '') count++;
      return [...row, code];
    });
    return {
      nextData: { header: [...csvData.header, newCol], rows: nextRows },
      affectedRows: count,
      affectedCells: count,
      actionType: 'ENCODE_COLUMN',
      columnName: newCol,
      description: `Label encoded '${sourceCol}' (${orderedCats.length} categories) → '${newCol}'`,
      recipeOp: {
        op: 'encode_column',
        columnName: sourceCol,
        params: { sourceCol, method, labelOrder },
      },
      pseudoCode: {
        python: `df[${escapePy(newCol)}] = df[${escapePy(sourceCol)}].astype("category").cat.codes`,
        r: `df <- df %>% dplyr::mutate(\`${newCol}\` = as.integer(factor(\`${sourceCol}\`)) - 1L)`,
      },
    };
  }

  // Frequency encoding
  const totalValid = Array.from(counts.values()).reduce((a, b) => a + b, 0) || 1;
  const newCol = ensureUniqueName(`${sourceCol}_freq`, csvData.header);
  let count = 0;
  const nextRows = csvData.rows.map((row) => {
    const val = (colIdx !== -1 ? row[colIdx] ?? '' : '').trim();
    const freq = counts.get(val);
    const out = freq !== undefined ? formatNum(freq / totalValid) : '';
    if (out !== '') count++;
    return [...row, out];
  });
  return {
    nextData: { header: [...csvData.header, newCol], rows: nextRows },
    affectedRows: count,
    affectedCells: count,
    actionType: 'ENCODE_COLUMN',
    columnName: newCol,
    description: `Frequency encoded '${sourceCol}' → '${newCol}'`,
    recipeOp: {
      op: 'encode_column',
      columnName: sourceCol,
      params: { sourceCol, method },
    },
    pseudoCode: {
      python: `df[${escapePy(newCol)}] = df[${escapePy(sourceCol)}].map(df[${escapePy(sourceCol)}].value_counts(normalize=True))`,
      r: `df <- df %>% dplyr::add_count(\`${sourceCol}\`) %>% dplyr::mutate(\`${newCol}\` = n / nrow(df)) %>% dplyr::select(-n)`,
    },
  };
}

/* ===========================
 * 6. VALIDATE & FLAG RULES
 * =========================== */

export const VALIDATION_RULE_LABELS: Record<ValidationRuleType, string> = {
  not_empty: 'Not empty / missing',
  numeric_range: 'Numeric range (min–max)',
  regex_match: 'Matches regex pattern',
  in_set: 'In allowed list (comma-sep)',
  unique: 'No duplicate values',
  is_email: 'Valid email format',
  is_date: 'Valid parseable date',
  max_length: 'Max character length',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function evaluateValidationRules(
  csvData: CsvData,
  rules: ValidationRule[]
): { rowErrors: string[][]; failingRowCount: number; ruleFailCounts: Record<string, number> } {
  const rowErrors: string[][] = csvData.rows.map(() => []);
  const ruleFailCounts: Record<string, number> = {};

  rules.forEach((rule) => {
    ruleFailCounts[rule.id] = 0;
    const colIdx = csvData.header.indexOf(rule.columnName);
    if (colIdx === -1) return;

    const dupSet = new Set<string>();
    if (rule.type === 'unique') {
      const seen = new Map<string, number>();
      csvData.rows.forEach((r) => {
        const k = (r[colIdx] ?? '').trim().toLowerCase();
        if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
      });
      seen.forEach((cnt, k) => {
        if (cnt > 1) dupSet.add(k);
      });
    }

    let compiledRegex: RegExp | null = null;
    if (rule.type === 'regex_match' && rule.param) {
      try {
        compiledRegex = new RegExp(rule.param.slice(0, 200));
      } catch {
        compiledRegex = null;
      }
    }

    const allowedSet =
      rule.type === 'in_set'
        ? new Set(
            (rule.param ?? '')
              .split(',')
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean)
          )
        : null;

    const minNum = rule.min !== undefined && rule.min.trim() !== '' ? Number(rule.min) : null;
    const maxNum = rule.max !== undefined && rule.max.trim() !== '' ? Number(rule.max) : null;
    const maxLen = rule.param !== undefined && rule.param.trim() !== '' ? Number(rule.param) : null;
    const label = rule.label?.trim() || `${rule.columnName}: ${rule.type}`;

    csvData.rows.forEach((row, rIdx) => {
      const raw = (row[colIdx] ?? '').trim();
      let ok = true;

      switch (rule.type) {
        case 'not_empty':
          ok = !isEmptyValue(raw) && !isMissingToken(raw);
          break;
        case 'numeric_range': {
          const n = parseNumericValue(raw);
          if (n === null) ok = false;
          else {
            if (minNum !== null && Number.isFinite(minNum) && n < minNum) ok = false;
            if (maxNum !== null && Number.isFinite(maxNum) && n > maxNum) ok = false;
          }
          break;
        }
        case 'regex_match':
          ok = compiledRegex ? compiledRegex.test(raw) : true;
          break;
        case 'in_set':
          ok = allowedSet ? allowedSet.has(raw.toLowerCase()) : true;
          break;
        case 'unique':
          ok = raw === '' ? true : !dupSet.has(raw.toLowerCase());
          break;
        case 'is_email':
          ok = EMAIL_RE.test(raw);
          break;
        case 'is_date':
          ok = parseDateToIso(raw) !== null;
          break;
        case 'max_length':
          ok = maxLen !== null && Number.isFinite(maxLen) ? raw.length <= maxLen : true;
          break;
      }

      if (!ok) {
        rowErrors[rIdx].push(label);
        ruleFailCounts[rule.id]++;
      }
    });
  });

  const failingRowCount = rowErrors.filter((errs) => errs.length > 0).length;
  return { rowErrors, failingRowCount, ruleFailCounts };
}

export function applyValidationRules(
  csvData: CsvData,
  rules: ValidationRule[],
  action: ValidationAction
): CleaningResult {
  const { rowErrors, failingRowCount } = evaluateValidationRules(csvData, rules);

  if (action === 'flag') {
    const validCol = ensureUniqueName('_is_valid', csvData.header);
    const errorsCol = ensureUniqueName('_validation_errors', [...csvData.header, validCol]);
    const nextHeader = [...csvData.header, validCol, errorsCol];
    const nextRows = csvData.rows.map((row, i) => [
      ...row,
      rowErrors[i].length === 0 ? 'TRUE' : 'FALSE',
      rowErrors[i].join('; '),
    ]);
    return {
      nextData: { header: nextHeader, rows: nextRows },
      affectedRows: failingRowCount,
      affectedCells: nextRows.length * 2,
      actionType: 'VALIDATE_RULES',
      description: `Validated ${rules.length} rule(s) — flagged ${failingRowCount} failing row(s)`,
      recipeOp: {
        op: 'validate_rules',
        params: { rules, action },
      },
      pseudoCode: {
        python: `# Validate ${rules.length} data quality rule(s) and flag results\n# failing rows detected: ${failingRowCount}`,
        r: `# Validate ${rules.length} data quality rule(s) and flag results\n# failing rows detected: ${failingRowCount}`,
      },
    };
  }

  const keepValid = action === 'keep_valid';
  const nextRows = csvData.rows.filter((_, i) =>
    keepValid ? rowErrors[i].length === 0 : rowErrors[i].length > 0
  );
  const removed = csvData.rows.length - nextRows.length;

  return {
    nextData: { header: [...csvData.header], rows: nextRows },
    affectedRows: removed,
    affectedCells: removed * csvData.header.length,
    actionType: 'VALIDATE_RULES',
    description: keepValid
      ? `Kept ${nextRows.length} valid row(s) (removed ${removed} failing)`
      : `Isolated ${nextRows.length} failing row(s) (removed ${removed} valid)`,
    recipeOp: {
      op: 'validate_rules',
      params: { rules, action },
    },
    pseudoCode: {
      python: `# Filter rows by ${rules.length} validation rule(s) (${action})`,
      r: `# Filter rows by ${rules.length} validation rule(s) (${action})`,
    },
  };
}

/* ===========================
 * 7. RANDOM SAMPLE & TRAIN/TEST SPLIT
 * =========================== */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], rand: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function applySampleOrSplit(
  csvData: CsvData,
  options: {
    mode: 'sample' | 'split';
    sampleType?: 'pct' | 'count';
    sampleValue?: number;
    seed?: number;
    stratifyCol?: string;
    trainPct?: number;
    valPct?: number;
    splitColName?: string;
  }
): CleaningResult {
  const {
    mode,
    sampleType = 'pct',
    sampleValue = 20,
    seed = 42,
    stratifyCol = '',
    trainPct = 80,
    valPct = 0,
    splitColName = 'split',
  } = options;

  const rand = mulberry32(Number.isFinite(seed) ? Math.floor(seed) : 42);
  const stratIdx = stratifyCol ? csvData.header.indexOf(stratifyCol) : -1;

  // Partition indices by stratum (or single group)
  const strata = new Map<string, number[]>();
  csvData.rows.forEach((row, i) => {
    const key = stratIdx !== -1 ? (row[stratIdx] ?? '').trim() : '__ALL__';
    const list = strata.get(key);
    if (list) list.push(i);
    else strata.set(key, [i]);
  });

  if (mode === 'sample') {
    const total = csvData.rows.length;
    const frac =
      sampleType === 'pct'
        ? Math.max(0.01, Math.min(1, sampleValue / 100))
        : Math.max(0.01, Math.min(1, sampleValue / Math.max(1, total)));

    const keptIndices = new Set<number>();
    strata.forEach((indices) => {
      const shuffled = seededShuffle(indices, rand);
      const take = Math.max(1, Math.round(indices.length * frac));
      shuffled.slice(0, take).forEach((idx) => keptIndices.add(idx));
    });

    const nextRows = csvData.rows.filter((_, i) => keptIndices.has(i));
    const removed = total - nextRows.length;
    const pyCode = stratifyCol
      ? `df = df.groupby(${escapePy(stratifyCol)}, group_keys=False).apply(lambda g: g.sample(frac=${formatNum(frac)}, random_state=${seed}))`
      : `df = df.sample(frac=${formatNum(frac)}, random_state=${seed})`;
    const rCode = `set.seed(${seed})\ndf <- df %>%${stratifyCol ? ` dplyr::group_by(\`${stratifyCol}\`) %>%` : ''} dplyr::slice_sample(prop = ${formatNum(frac)})${stratifyCol ? ' %>% dplyr::ungroup()' : ''}`;

    return {
      nextData: { header: [...csvData.header], rows: nextRows },
      affectedRows: removed,
      affectedCells: removed * csvData.header.length,
      actionType: 'SAMPLE_ROWS',
      description: `Sampled ${nextRows.length} of ${total} rows${stratifyCol ? ` (stratified by '${stratifyCol}')` : ''}, seed=${seed}`,
      recipeOp: { op: 'sample_split', params: options },
      pseudoCode: { python: pyCode, r: rCode },
    };
  }

  // Split mode: assign train / val / test
  const tFrac = Math.max(0.05, Math.min(0.95, trainPct / 100));
  const vFrac = Math.max(0, Math.min(0.9 - (tFrac - 0.05), valPct / 100));
  const labels: string[] = new Array(csvData.rows.length).fill('test');

  strata.forEach((indices) => {
    const shuffled = seededShuffle(indices, rand);
    const nTrain = Math.round(shuffled.length * tFrac);
    const nVal = vFrac > 0 ? Math.round(shuffled.length * vFrac) : 0;
    shuffled.forEach((rIdx, pos) => {
      if (pos < nTrain) labels[rIdx] = 'train';
      else if (pos < nTrain + nVal) labels[rIdx] = 'val';
      else labels[rIdx] = 'test';
    });
  });

  const colName = ensureUniqueName(splitColName || 'split', csvData.header);
  const nextHeader = [...csvData.header, colName];
  const nextRows = csvData.rows.map((r, i) => [...r, labels[i]]);
  const trainCount = labels.filter((l) => l === 'train').length;
  const valCount = labels.filter((l) => l === 'val').length;
  const testCount = labels.filter((l) => l === 'test').length;

  const summary =
    valPct > 0
      ? `train=${trainCount}, val=${valCount}, test=${testCount}`
      : `train=${trainCount}, test=${testCount}`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: nextRows.length,
    actionType: 'TRAIN_TEST_SPLIT',
    columnName: colName,
    description: `Assigned '${colName}' (${summary})${stratifyCol ? ` stratified by '${stratifyCol}'` : ''}, seed=${seed}`,
    recipeOp: { op: 'sample_split', params: options },
    pseudoCode: {
      python: `from sklearn.model_selection import train_test_split\ntrain_df, test_df = train_test_split(df, test_size=${formatNum(1 - tFrac)}, random_state=${seed}${stratifyCol ? `, stratify=df[${escapePy(stratifyCol)}]` : ''})`,
      r: `set.seed(${seed})\nidx <- sample(seq_len(nrow(df)), size = floor(${formatNum(tFrac)} * nrow(df)))\ndf$${colName} <- ifelse(seq_len(nrow(df)) %in% idx, "train", "test")`,
    },
  };
}

/* ===========================
 * RECIPE REPLAY DISPATCH
 * =========================== */

export function replayAdvancedWranglingStep(
  csvData: CsvData,
  step: RecipeOperation
): CleaningResult | null {
  const params = step.params ?? {};
  switch (step.op) {
    case 'select_columns':
      return selectAndReorderColumns(csvData, (params.selectedColumns as string[]) ?? []);
    case 'window_function':
      return addWindowColumn(csvData, {
        fn: (params.fn as WindowFunctionType) ?? 'cumsum',
        targetCol: String(params.targetCol ?? ''),
        newColName: String(params.newColName ?? 'window_col'),
        partitionCol: params.partitionCol ? String(params.partitionCol) : '',
        orderCol: params.orderCol ? String(params.orderCol) : '',
        orderDir: (params.orderDir as 'asc' | 'desc') ?? 'asc',
        offset: Number(params.offset ?? 1),
        windowSize: Number(params.windowSize ?? 3),
      });
    case 'regex_extract':
      return regexExtractColumns(
        csvData,
        String(params.sourceCol ?? ''),
        String(params.pattern ?? ''),
        (params.outputNames as string[]) ?? [],
        Boolean(params.caseInsensitive ?? true)
      ).result;
    case 'explode_rows':
      return explodeRows(csvData, String(params.sourceCol ?? ''), String(params.delimiter ?? ','), {
        trimParts: Boolean(params.trimParts ?? true),
        dropEmpty: Boolean(params.dropEmpty ?? true),
      });
    case 'scale_column':
      return scaleNumericColumn(
        csvData,
        String(params.sourceCol ?? ''),
        (params.method as ScaleMethod) ?? 'zscore',
        Boolean(params.overwrite ?? false)
      );
    case 'encode_column':
      return encodeCategoricalColumn(
        csvData,
        String(params.sourceCol ?? ''),
        (params.method as EncodeMethod) ?? 'onehot',
        {
          dropFirst: Boolean(params.dropFirst ?? false),
          maxCategories: Number(params.maxCategories ?? 25),
          labelOrder: (params.labelOrder as 'alpha' | 'freq') ?? 'alpha',
        }
      );
    case 'validate_rules':
      return applyValidationRules(
        csvData,
        (params.rules as ValidationRule[]) ?? [],
        (params.action as ValidationAction) ?? 'flag'
      );
    case 'sample_split':
      return applySampleOrSplit(csvData, {
        mode: (params.mode as 'sample' | 'split') ?? 'split',
        sampleType: (params.sampleType as 'pct' | 'count') ?? 'pct',
        sampleValue: Number(params.sampleValue ?? 20),
        seed: Number(params.seed ?? 42),
        stratifyCol: params.stratifyCol ? String(params.stratifyCol) : '',
        trainPct: Number(params.trainPct ?? 80),
        valPct: Number(params.valPct ?? 0),
        splitColName: String(params.splitColName ?? 'split'),
      });
    default:
      return null;
  }
}
