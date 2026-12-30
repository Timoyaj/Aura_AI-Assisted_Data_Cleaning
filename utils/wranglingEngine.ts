import type {
  AggFunction,
  CleaningResult,
  ConditionalRule,
  CsvData,
  FilterAction,
  FilterLogic,
  FilterOperator,
  FilterRule,
  GroupAggSpec,
  RecipeOperation,
} from '../types';
import { isEmptyValue, isMissingToken, parseNumericValue } from './dataProfiler';

const EMPTY_VAL_KEY = '(empty)';

function escapePy(val: string): string {
  return JSON.stringify(val);
}

function escapeR(val: string): string {
  return JSON.stringify(val);
}

function formatNumResult(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toFixed(4)));
}

function ensureUniqueName(baseName: string, existing: string[]): string {
  const clean = baseName.trim() || 'new_column';
  const set = new Set(existing);
  if (!set.has(clean)) return clean;
  let i = 2;
  while (set.has(`${clean}_${i}`)) i++;
  return `${clean}_${i}`;
}

export function computeAggregation(values: string[], fn: AggFunction): string {
  if (fn === 'count') {
    return String(values.length);
  }
  const nonEmpty = values.filter((v) => !isEmptyValue(v) && !isMissingToken(v));
  if (fn === 'nunique') {
    return String(new Set(nonEmpty.map((v) => v.trim())).size);
  }
  const nums = nonEmpty
    .map((v) => parseNumericValue(v))
    .filter((n): n is number => n !== null);
  if (nums.length === 0) return '';

  if (fn === 'sum') {
    return formatNumResult(nums.reduce((acc, n) => acc + n, 0));
  }
  if (fn === 'mean') {
    return formatNumResult(nums.reduce((acc, n) => acc + n, 0) / nums.length);
  }
  if (fn === 'min') {
    return formatNumResult(Math.min(...nums));
  }
  if (fn === 'max') {
    return formatNumResult(Math.max(...nums));
  }
  if (fn === 'median') {
    const sorted = [...nums].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const med =
      sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    return formatNumResult(med);
  }
  if (fn === 'std') {
    if (nums.length < 2) return '0';
    const mean = nums.reduce((acc, n) => acc + n, 0) / nums.length;
    const variance = nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / (nums.length - 1);
    return formatNumResult(Math.sqrt(variance));
  }
  return '';
}

/* ===========================
 * 1. GROUP BY & SUMMARIZE
 * =========================== */

export function groupBySummarize(
  csvData: CsvData,
  groupCols: string[],
  aggregations: GroupAggSpec[]
): CleaningResult {
  const validGroupCols = groupCols.filter((c) => csvData.header.includes(c));
  const validAggs = aggregations.filter(
    (a) => a.fn === 'count' || csvData.header.includes(a.columnName)
  );
  const groupIndices = validGroupCols.map((c) => csvData.header.indexOf(c));

  const aggHeaders: string[] = [];
  for (const agg of validAggs) {
    const base =
      agg.alias?.trim() ||
      (agg.fn === 'count' && !agg.columnName ? 'row_count' : `${agg.columnName}_${agg.fn}`);
    aggHeaders.push(ensureUniqueName(base, [...validGroupCols, ...aggHeaders]));
  }

  const nextHeader = [...validGroupCols, ...aggHeaders];

  const groups = new Map<string, { keyVals: string[]; rows: string[][] }>();
  if (validGroupCols.length === 0) {
    groups.set('__all__', { keyVals: [], rows: csvData.rows });
  } else {
    csvData.rows.forEach((row) => {
      const keyVals = groupIndices.map((idx) => (row[idx] ?? '').trim());
      const sig = JSON.stringify(keyVals);
      const existing = groups.get(sig);
      if (existing) {
        existing.rows.push(row);
      } else {
        groups.set(sig, { keyVals, rows: [row] });
      }
    });
  }

  const nextRows: string[][] = [];
  groups.forEach(({ keyVals, rows }) => {
    const aggValues = validAggs.map((agg) => {
      if (agg.fn === 'count' && (!agg.columnName || !csvData.header.includes(agg.columnName))) {
        return String(rows.length);
      }
      const cIdx = csvData.header.indexOf(agg.columnName);
      if (cIdx === -1) return '';
      const vals = rows.map((r) => r[cIdx] ?? '');
      return computeAggregation(vals, agg.fn);
    });
    nextRows.push([...keyVals, ...aggValues]);
  });

  const pyAggMap: Record<AggFunction, string> = {
    count: 'count',
    sum: 'sum',
    mean: 'mean',
    median: 'median',
    min: 'min',
    max: 'max',
    std: 'std',
    nunique: 'nunique',
  };
  const rAggMap: Record<AggFunction, string> = {
    count: 'n()',
    sum: 'sum({c}, na.rm = TRUE)',
    mean: 'mean({c}, na.rm = TRUE)',
    median: 'median({c}, na.rm = TRUE)',
    min: 'min({c}, na.rm = TRUE)',
    max: 'max({c}, na.rm = TRUE)',
    std: 'sd({c}, na.rm = TRUE)',
    nunique: 'n_distinct({c}, na.rm = TRUE)',
  };

  const pyAggParts = validAggs.map((agg, i) => {
    const col = agg.columnName || csvData.header[0];
    return `${escapePy(aggHeaders[i])}: (${escapePy(col)}, ${escapePy(pyAggMap[agg.fn])})`;
  });
  const pyCode =
    validGroupCols.length > 0
      ? `df = df.groupby([${validGroupCols.map(escapePy).join(', ')}], as_index=False).agg(**{${validAggs
          .map(
            (a, i) =>
              `${JSON.stringify(aggHeaders[i].replace(/\W+/g, '_'))}=(${escapePy(a.columnName || csvData.header[0])}, ${escapePy(pyAggMap[a.fn])})`
          )
          .join(', ')}}) # ${pyAggParts.length} metric(s)`
      : `df = df.agg({${validAggs
          .map((a) => `${escapePy(a.columnName || csvData.header[0])}: ${escapePy(pyAggMap[a.fn])}`)
          .join(', ')}})`;

  const rSummaries = validAggs.map((agg, i) => {
    const expr = rAggMap[agg.fn].replace('{c}', `\`${agg.columnName || ''}\``);
    return `\`${aggHeaders[i]}\` = ${expr}`;
  });
  const rCode =
    validGroupCols.length > 0
      ? `df <- df %>%\n  group_by(${validGroupCols.map((c) => `\`${c}\``).join(', ')}) %>%\n  summarise(${rSummaries.join(', ')}, .groups = "drop")`
      : `df <- df %>%\n  summarise(${rSummaries.join(', ')})`;

  const desc =
    validGroupCols.length > 0
      ? `Grouped by ${validGroupCols.join(', ')} (${nextRows.length} group${nextRows.length === 1 ? '' : 's'}, ${validAggs.length} metric${validAggs.length === 1 ? '' : 's'})`
      : `Summarized entire dataset (${validAggs.length} metric${validAggs.length === 1 ? '' : 's'})`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: nextRows.length * nextHeader.length,
    actionType: 'GROUP_SUMMARIZE',
    columnName: validGroupCols[0],
    description: desc,
    recipeOp: {
      op: 'group_summarize',
      params: { groupCols: validGroupCols, aggregations: validAggs },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* ===========================
 * 2. PIVOT (WIDER) & UNPIVOT (LONGER)
 * =========================== */

export function pivotWider(
  csvData: CsvData,
  indexCols: string[],
  pivotCol: string,
  valueCol: string,
  aggFn: AggFunction = 'sum',
  fillEmpty = ''
): CleaningResult {
  const validIndexCols = indexCols.filter((c) => csvData.header.includes(c) && c !== pivotCol);
  const indexIdxs = validIndexCols.map((c) => csvData.header.indexOf(c));
  const pivotIdx = csvData.header.indexOf(pivotCol);
  const valueIdx = csvData.header.indexOf(valueCol);

  if (pivotIdx === -1 || valueIdx === -1) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'PIVOT_WIDER',
      description: 'Pivot skipped: missing column',
      pseudoCode: { python: '', r: '' },
    };
  }

  const pivotValuesOrdered: string[] = [];
  const pivotValueSet = new Set<string>();
  const matrix = new Map<string, { keyVals: string[]; cells: Map<string, string[]> }>();

  csvData.rows.forEach((row) => {
    const keyVals = indexIdxs.map((i) => (row[i] ?? '').trim());
    const sig = JSON.stringify(keyVals);
    const rawPivot = (row[pivotIdx] ?? '').trim();
    const pKey = rawPivot === '' ? EMPTY_VAL_KEY : rawPivot;
    if (!pivotValueSet.has(pKey)) {
      pivotValueSet.add(pKey);
      pivotValuesOrdered.push(pKey);
    }
    const rawVal = row[valueIdx] ?? '';
    let entry = matrix.get(sig);
    if (!entry) {
      entry = { keyVals, cells: new Map() };
      matrix.set(sig, entry);
    }
    const bucket = entry.cells.get(pKey);
    if (bucket) {
      bucket.push(rawVal);
    } else {
      entry.cells.set(pKey, [rawVal]);
    }
  });

  // Cap extreme pivot explosions to keep UI responsive
  const limitedPivotValues = pivotValuesOrdered.slice(0, 60);
  const finalPivotHeaders: string[] = [];
  for (const pv of limitedPivotValues) {
    finalPivotHeaders.push(ensureUniqueName(pv, [...validIndexCols, ...finalPivotHeaders]));
  }
  const nextHeader = [...validIndexCols, ...finalPivotHeaders];

  const nextRows: string[][] = [];
  matrix.forEach(({ keyVals, cells }) => {
    const pivotedVals = limitedPivotValues.map((pv) => {
      const bucket = cells.get(pv);
      if (!bucket || bucket.length === 0) return fillEmpty;
      const computed = computeAggregation(bucket, aggFn);
      return computed === '' ? fillEmpty : computed;
    });
    nextRows.push([...keyVals, ...pivotedVals]);
  });

  const pyIndex = validIndexCols.length > 0 ? `[${validIndexCols.map(escapePy).join(', ')}]` : 'None';
  const pyCode = `df = pd.pivot_table(df, index=${pyIndex}, columns=${escapePy(pivotCol)}, values=${escapePy(valueCol)}, aggfunc=${escapePy(aggFn)}, fill_value=${escapePy(fillEmpty)}).reset_index()`;
  const rCode = `df <- df %>%\n  tidyr::pivot_wider(id_cols = c(${validIndexCols.map((c) => `\`${c}\``).join(', ')}), names_from = \`${pivotCol}\`, values_from = \`${valueCol}\`, values_fn = ${aggFn}, values_fill = ${escapeR(fillEmpty)})`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: nextRows.length * nextHeader.length,
    actionType: 'PIVOT_WIDER',
    columnName: pivotCol,
    description: `Pivoted '${pivotCol}' into ${finalPivotHeaders.length} columns (${aggFn} of '${valueCol}')`,
    recipeOp: {
      op: 'pivot_wider',
      params: {
        indexCols: validIndexCols,
        pivotCol,
        valueCol,
        aggFn,
        fillEmpty,
      },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

export function unpivotLonger(
  csvData: CsvData,
  idCols: string[],
  valueCols: string[],
  variableName = 'variable',
  valueName = 'value'
): CleaningResult {
  const validIdCols = idCols.filter((c) => csvData.header.includes(c));
  const validValCols = valueCols.filter((c) => csvData.header.includes(c));
  if (validValCols.length === 0) {
    return {
      nextData: csvData,
      affectedRows: 0,
      affectedCells: 0,
      actionType: 'UNPIVOT_LONGER',
      description: 'Unpivot skipped: select at least one value column',
      pseudoCode: { python: '', r: '' },
    };
  }

  const varCol = ensureUniqueName(variableName || 'variable', validIdCols);
  const valCol = ensureUniqueName(valueName || 'value', [...validIdCols, varCol]);
  const idIdxs = validIdCols.map((c) => csvData.header.indexOf(c));
  const valIdxs = validValCols.map((c) => csvData.header.indexOf(c));

  const nextHeader = [...validIdCols, varCol, valCol];
  const nextRows: string[][] = [];

  csvData.rows.forEach((row) => {
    const idVals = idIdxs.map((i) => row[i] ?? '');
    validValCols.forEach((colName, vPos) => {
      nextRows.push([...idVals, colName, row[valIdxs[vPos]] ?? '']);
    });
  });

  const pyCode = `df = df.melt(id_vars=[${validIdCols.map(escapePy).join(', ')}], value_vars=[${validValCols.map(escapePy).join(', ')}], var_name=${escapePy(varCol)}, value_name=${escapePy(valCol)})`;
  const rCode = `df <- df %>%\n  tidyr::pivot_longer(cols = c(${validValCols.map((c) => `\`${c}\``).join(', ')}), names_to = ${escapeR(varCol)}, values_to = ${escapeR(valCol)})`;

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: nextRows.length * nextHeader.length,
    actionType: 'UNPIVOT_LONGER',
    description: `Unpivoted ${validValCols.length} columns into '${varCol}' / '${valCol}' (${nextRows.length} rows)`,
    recipeOp: {
      op: 'unpivot_longer',
      params: {
        idCols: validIdCols,
        valueCols: validValCols,
        variableName: varCol,
        valueName: valCol,
      },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* ===========================
 * 3. RULE-BASED FILTER
 * =========================== */

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
  equals: 'equals',
  not_equals: 'does not equal',
  contains: 'contains',
  not_contains: 'does not contain',
  starts_with: 'starts with',
  ends_with: 'ends with',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  is_empty: 'is empty / missing',
  is_not_empty: 'is not empty',
};

export function evaluateFilterCondition(
  rawCell: string,
  operator: FilterOperator,
  targetValue: string
): boolean {
  const cell = rawCell ?? '';
  const cellTrim = cell.trim();
  const targetTrim = (targetValue ?? '').trim();

  if (operator === 'is_empty') {
    return isEmptyValue(cell) || isMissingToken(cell);
  }
  if (operator === 'is_not_empty') {
    return !isEmptyValue(cell) && !isMissingToken(cell);
  }

  const cLower = cellTrim.toLowerCase();
  const tLower = targetTrim.toLowerCase();

  if (operator === 'equals') return cLower === tLower;
  if (operator === 'not_equals') return cLower !== tLower;
  if (operator === 'contains') return cLower.includes(tLower);
  if (operator === 'not_contains') return !cLower.includes(tLower);
  if (operator === 'starts_with') return cLower.startsWith(tLower);
  if (operator === 'ends_with') return cLower.endsWith(tLower);

  // Numeric comparisons (with fallback to date/lexicographical when both aren't numeric)
  const numA = parseNumericValue(cellTrim);
  const numB = parseNumericValue(targetTrim);
  if (numA !== null && numB !== null) {
    if (operator === 'gt') return numA > numB;
    if (operator === 'gte') return numA >= numB;
    if (operator === 'lt') return numA < numB;
    if (operator === 'lte') return numA <= numB;
  }

  const dateA = Date.parse(cellTrim);
  const dateB = Date.parse(targetTrim);
  if (!Number.isNaN(dateA) && !Number.isNaN(dateB) && cellTrim.length >= 6 && targetTrim.length >= 6) {
    if (operator === 'gt') return dateA > dateB;
    if (operator === 'gte') return dateA >= dateB;
    if (operator === 'lt') return dateA < dateB;
    if (operator === 'lte') return dateA <= dateB;
  }

  return false;
}

export function rowMatchesFilterRules(
  row: string[],
  header: string[],
  rules: FilterRule[],
  logic: FilterLogic
): boolean {
  const validRules = rules.filter((r) => header.includes(r.columnName));
  if (validRules.length === 0) return true;

  const evalRule = (rule: FilterRule) => {
    const idx = header.indexOf(rule.columnName);
    return evaluateFilterCondition(row[idx] ?? '', rule.operator, rule.value);
  };

  return logic === 'AND' ? validRules.every(evalRule) : validRules.some(evalRule);
}

function ruleToPython(rule: FilterRule): string {
  const col = `df[${escapePy(rule.columnName)}]`;
  const val = escapePy(rule.value);
  const num = parseNumericValue(rule.value);
  switch (rule.operator) {
    case 'equals':
      return `(${col}.astype(str).str.strip().str.lower() == ${escapePy(rule.value.trim().toLowerCase())})`;
    case 'not_equals':
      return `(${col}.astype(str).str.strip().str.lower() != ${escapePy(rule.value.trim().toLowerCase())})`;
    case 'contains':
      return `(${col}.astype(str).str.contains(${val}, case=False, na=False))`;
    case 'not_contains':
      return `(~${col}.astype(str).str.contains(${val}, case=False, na=False))`;
    case 'starts_with':
      return `(${col}.astype(str).str.lower().str.startswith(${escapePy(rule.value.toLowerCase())}, na=False))`;
    case 'ends_with':
      return `(${col}.astype(str).str.lower().str.endswith(${escapePy(rule.value.toLowerCase())}, na=False))`;
    case 'gt':
      return `(pd.to_numeric(${col}, errors="coerce") > ${num ?? val})`;
    case 'gte':
      return `(pd.to_numeric(${col}, errors="coerce") >= ${num ?? val})`;
    case 'lt':
      return `(pd.to_numeric(${col}, errors="coerce") < ${num ?? val})`;
    case 'lte':
      return `(pd.to_numeric(${col}, errors="coerce") <= ${num ?? val})`;
    case 'is_empty':
      return `(${col}.isna() | (${col}.astype(str).str.strip() == ""))`;
    case 'is_not_empty':
      return `(${col}.notna() & (${col}.astype(str).str.strip() != ""))`;
  }
}

function ruleToR(rule: FilterRule): string {
  const col = `\`${rule.columnName}\``;
  const val = escapeR(rule.value);
  const num = parseNumericValue(rule.value);
  switch (rule.operator) {
    case 'equals':
      return `tolower(trimws(${col})) == ${escapeR(rule.value.trim().toLowerCase())}`;
    case 'not_equals':
      return `tolower(trimws(${col})) != ${escapeR(rule.value.trim().toLowerCase())}`;
    case 'contains':
      return `grepl(${val}, ${col}, ignore.case = TRUE)`;
    case 'not_contains':
      return `!grepl(${val}, ${col}, ignore.case = TRUE)`;
    case 'starts_with':
      return `startsWith(tolower(${col}), ${escapeR(rule.value.toLowerCase())})`;
    case 'ends_with':
      return `endsWith(tolower(${col}), ${escapeR(rule.value.toLowerCase())})`;
    case 'gt':
      return `as.numeric(${col}) > ${num ?? val}`;
    case 'gte':
      return `as.numeric(${col}) >= ${num ?? val}`;
    case 'lt':
      return `as.numeric(${col}) < ${num ?? val}`;
    case 'lte':
      return `as.numeric(${col}) <= ${num ?? val}`;
    case 'is_empty':
      return `(is.na(${col}) | trimws(${col}) == "")`;
    case 'is_not_empty':
      return `(!is.na(${col}) & trimws(${col}) != "")`;
  }
}

export function applyRuleFilter(
  csvData: CsvData,
  rules: FilterRule[],
  logic: FilterLogic,
  action: FilterAction
): CleaningResult {
  const validRules = rules.filter((r) => csvData.header.includes(r.columnName));
  const nextRows = csvData.rows.filter((row) => {
    const matched = rowMatchesFilterRules(row, csvData.header, validRules, logic);
    return action === 'keep' ? matched : !matched;
  });
  const removed = csvData.rows.length - nextRows.length;

  const pyJoin = logic === 'AND' ? ' & ' : ' | ';
  const rJoin = logic === 'AND' ? ' & ' : ' | ';
  const pyCond = validRules.map(ruleToPython).join(pyJoin) || 'True';
  const rCond = validRules.map(ruleToR).join(rJoin) || 'TRUE';

  const pyCode =
    action === 'keep' ? `df = df[${pyCond}].reset_index(drop=True)` : `df = df[~(${pyCond})].reset_index(drop=True)`;
  const rCode =
    action === 'keep' ? `df <- df %>% filter(${rCond})` : `df <- df %>% filter(!(${rCond}))`;

  return {
    nextData: { header: [...csvData.header], rows: nextRows },
    affectedRows: removed,
    affectedCells: removed * csvData.header.length,
    actionType: 'RULE_FILTER',
    description: `${action === 'keep' ? 'Kept' : 'Dropped'} rows matching ${validRules.length} ${logic} rule${validRules.length === 1 ? '' : 's'} (removed ${removed} row${removed === 1 ? '' : 's'})`,
    recipeOp: {
      op: 'rule_filter',
      params: { rules: validRules, logic, action },
    },
    pseudoCode: { python: pyCode, r: rCode },
  };
}

/* ===========================
 * 4. SAFE FORMULA EVALUATOR (NO eval / new Function)
 * =========================== */

type FormulaValue = number | string | null;

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'col'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenizeFormula(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Column reference [column name]
    if (ch === '[') {
      const end = expr.indexOf(']', i + 1);
      if (end === -1) throw new Error('Unclosed column reference "[".');
      tokens.push({ type: 'col', value: expr.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }

    // String literal "..." or '...'
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = '';
      i++;
      while (i < len && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < len) {
          str += expr[i + 1];
          i += 2;
        } else {
          str += expr[i++];
        }
      }
      if (i >= len) throw new Error('Unclosed string literal.');
      i++;
      tokens.push({ type: 'string', value: str });
      continue;
    }

    // Numeric literal
    if (/\d/.test(ch) || (ch === '.' && i + 1 < len && /\d/.test(expr[i + 1]))) {
      let numStr = '';
      while (i < len && /[\d.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      const n = Number(numStr);
      if (!Number.isFinite(n)) throw new Error(`Invalid number "${numStr}".`);
      tokens.push({ type: 'number', value: n });
      continue;
    }

    // Function / identifier
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < len && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i++];
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (['+', '-', '*', '/', '%'].includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected character "${ch}".`);
  }

  return tokens;
}

function toNum(v: FormulaValue): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null) return null;
  return parseNumericValue(String(v));
}

function toStr(v: FormulaValue): string {
  if (v === null) return '';
  return String(v);
}

function callFormulaFunction(name: string, args: FormulaValue[]): FormulaValue {
  switch (name) {
    case 'abs': {
      const n = toNum(args[0] ?? null);
      return n === null ? null : Math.abs(n);
    }
    case 'round': {
      const n = toNum(args[0] ?? null);
      const dec = toNum(args[1] ?? 0) ?? 0;
      if (n === null) return null;
      const factor = 10 ** Math.max(0, Math.min(8, Math.round(dec)));
      return Math.round(n * factor) / factor;
    }
    case 'floor': {
      const n = toNum(args[0] ?? null);
      return n === null ? null : Math.floor(n);
    }
    case 'ceil': {
      const n = toNum(args[0] ?? null);
      return n === null ? null : Math.ceil(n);
    }
    case 'min': {
      const nums = args.map(toNum).filter((n): n is number => n !== null);
      return nums.length === 0 ? null : Math.min(...nums);
    }
    case 'max': {
      const nums = args.map(toNum).filter((n): n is number => n !== null);
      return nums.length === 0 ? null : Math.max(...nums);
    }
    case 'len':
      return toStr(args[0] ?? null).length;
    case 'upper':
      return toStr(args[0] ?? null).toUpperCase();
    case 'lower':
      return toStr(args[0] ?? null).toLowerCase();
    case 'trim':
      return toStr(args[0] ?? null).trim();
    case 'concat':
      return args.map(toStr).join('');
    case 'coalesce': {
      for (const a of args) {
        const s = toStr(a).trim();
        if (s !== '' && !isMissingToken(s)) return a;
      }
      return '';
    }
    case 'days_between': {
      const d1 = Date.parse(toStr(args[0] ?? null));
      const d2 = Date.parse(toStr(args[1] ?? null));
      if (Number.isNaN(d1) || Number.isNaN(d2)) return null;
      return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    }
    default:
      throw new Error(`Unknown function "${name}()".`);
  }
}

export function validateFormulaSyntax(
  formula: string,
  header: string[]
): { valid: boolean; error?: string } {
  const trimmed = formula.trim();
  if (!trimmed) return { valid: false, error: 'Enter a formula expression.' };
  try {
    const tokens = tokenizeFormula(trimmed);
    const colSet = new Set(header);
    for (const tok of tokens) {
      if (tok.type === 'col' && !colSet.has(tok.value)) {
        return { valid: false, error: `Column "[${tok.value}]" was not found.` };
      }
    }
    // Dry-run parse against empty row to catch syntax errors
    const emptyRow = header.map(() => '1');
    evaluateTokens(tokens, emptyRow, header);
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid formula.' };
  }
}

function evaluateTokens(tokens: Token[], row: string[], header: string[]): FormulaValue {
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): FormulaValue {
    let left = parseTerm();
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      const a = toNum(left);
      const b = toNum(right);
      if (op === '+') {
        if (a !== null && b !== null) left = a + b;
        else left = toStr(left) + toStr(right);
      } else {
        left = a !== null && b !== null ? a - b : null;
      }
    }
    return left;
  }

  function parseTerm(): FormulaValue {
    let left = parseUnary();
    while (
      peek()?.type === 'op' &&
      ['*', '/', '%'].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary();
      const a = toNum(left);
      const b = toNum(right);
      if (a === null || b === null) {
        left = null;
      } else if (op === '*') {
        left = a * b;
      } else if (op === '/') {
        left = b === 0 ? null : a / b;
      } else {
        left = b === 0 ? null : a % b;
      }
    }
    return left;
  }

  function parseUnary(): FormulaValue {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      const val = toNum(parseUnary());
      return val === null ? null : -val;
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): FormulaValue {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of formula.');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }
    if (tok.type === 'string') {
      consume();
      return tok.value;
    }
    if (tok.type === 'col') {
      consume();
      const idx = header.indexOf(tok.value);
      if (idx === -1) throw new Error(`Unknown column "[${tok.value}]".`);
      return row[idx] ?? '';
    }
    if (tok.type === 'ident') {
      consume();
      if (peek()?.type !== 'lparen') {
        throw new Error(`Expected "(" after function "${tok.value}".`);
      }
      consume(); // (
      const args: FormulaValue[] = [];
      if (peek()?.type !== 'rparen') {
        args.push(parseExpression());
        while (peek()?.type === 'comma') {
          consume();
          args.push(parseExpression());
        }
      }
      if (peek()?.type !== 'rparen') {
        throw new Error(`Missing closing ")" for "${tok.value}()".`);
      }
      consume(); // )
      return callFormulaFunction(tok.value, args);
    }
    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing ")".');
      consume();
      return val;
    }
    throw new Error('Unexpected token in formula.');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing expression.');
  }
  return result;
}

export function evaluateFormulaOnRow(
  formula: string,
  row: string[],
  header: string[]
): string {
  try {
    const tokens = tokenizeFormula(formula.trim());
    const val = evaluateTokens(tokens, row, header);
    if (val === null) return '';
    if (typeof val === 'number') return formatNumResult(val);
    return val;
  } catch {
    return '';
  }
}

export function addCalculatedColumn(
  csvData: CsvData,
  newColName: string,
  formula: string
): CleaningResult {
  const safeName = ensureUniqueName(newColName, csvData.header);
  const tokens = tokenizeFormula(formula.trim());
  const nextHeader = [...csvData.header, safeName];
  let nonEmptyCount = 0;

  const nextRows = csvData.rows.map((row) => {
    let val: FormulaValue = null;
    try {
      val = evaluateTokens(tokens, row, csvData.header);
    } catch {
      val = null;
    }
    const strVal = val === null ? '' : typeof val === 'number' ? formatNumResult(val) : val;
    if (strVal !== '') nonEmptyCount++;
    return [...row, strVal];
  });

  const pyExpr = formula.replace(/\[([^\]]+)\]/g, (_, c) => `df[${escapePy(c.trim())}]`);
  const rExpr = formula.replace(/\[([^\]]+)\]/g, (_, c) => `\`${c.trim()}\``);

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: nonEmptyCount,
    actionType: 'CALCULATED_COLUMN',
    columnName: safeName,
    description: `Created calculated column '${safeName}' = ${formula.trim()}`,
    recipeOp: {
      op: 'calculated_column',
      columnName: safeName,
      params: { newColName: safeName, formula: formula.trim() },
    },
    pseudoCode: {
      python: `df[${escapePy(safeName)}] = ${pyExpr}`,
      r: `df <- df %>% mutate(\`${safeName}\` = ${rExpr})`,
    },
  };
}

/* ===========================
 * 5. CONDITIONAL (IF/ELSE) COLUMN
 * =========================== */

export function evaluateConditionalOnRow(
  row: string[],
  header: string[],
  rules: ConditionalRule[],
  elseValue: string
): string {
  for (const rule of rules) {
    const idx = header.indexOf(rule.columnName);
    if (idx === -1) continue;
    if (evaluateFilterCondition(row[idx] ?? '', rule.operator, rule.value)) {
      return rule.output;
    }
  }
  return elseValue;
}

export function addConditionalColumn(
  csvData: CsvData,
  newColName: string,
  rules: ConditionalRule[],
  elseValue: string
): CleaningResult {
  const safeName = ensureUniqueName(newColName, csvData.header);
  const validRules = rules.filter((r) => csvData.header.includes(r.columnName));
  const nextHeader = [...csvData.header, safeName];

  let matchedCount = 0;
  const nextRows = csvData.rows.map((row) => {
    const out = evaluateConditionalOnRow(row, csvData.header, validRules, elseValue);
    if (out !== '') matchedCount++;
    return [...row, out];
  });

  const pyConds = validRules.map((r) =>
    ruleToPython({ id: r.id, columnName: r.columnName, operator: r.operator, value: r.value })
  );
  const pyChoices = validRules.map((r) => escapePy(r.output));
  const rCases = validRules.map(
    (r) =>
      `${ruleToR({ id: r.id, columnName: r.columnName, operator: r.operator, value: r.value })} ~ ${escapeR(r.output)}`
  );

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: matchedCount,
    actionType: 'CONDITIONAL_COLUMN',
    columnName: safeName,
    description: `Created conditional column '${safeName}' (${validRules.length} rule${validRules.length === 1 ? '' : 's'})`,
    recipeOp: {
      op: 'conditional_column',
      columnName: safeName,
      params: { newColName: safeName, rules: validRules, elseValue },
    },
    pseudoCode: {
      python: `df[${escapePy(safeName)}] = np.select([${pyConds.join(', ')}], [${pyChoices.join(', ')}], default=${escapePy(elseValue)})`,
      r: `df <- df %>% mutate(\`${safeName}\` = case_when(${[...rCases, `TRUE ~ ${escapeR(elseValue)}`].join(', ')}))`,
    },
  };
}

/* ===========================
 * 6. NUMERIC BINNING COLUMN
 * =========================== */

export function computeBinEdges(
  csvData: CsvData,
  sourceCol: string,
  mode: 'equal_width' | 'custom',
  binCount: number,
  customEdgesText: string
): number[] {
  if (mode === 'custom') {
    const parsed = customEdgesText
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    return Array.from(new Set(parsed)).sort((a, b) => a - b);
  }

  const colIdx = csvData.header.indexOf(sourceCol);
  if (colIdx === -1) return [];
  const nums = csvData.rows
    .map((r) => parseNumericValue(r[colIdx] ?? ''))
    .filter((n): n is number => n !== null);
  if (nums.length === 0) return [];
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const count = Math.max(2, Math.min(20, Math.round(binCount)));
  if (min === max) return [min, min + 1];
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => Number((min + step * i).toFixed(2)));
}

export function assignBinLabel(value: number, edges: number[]): string {
  if (edges.length < 2) return '';
  if (value < edges[0]) return `< ${formatNumResult(edges[0])}`;
  for (let i = 0; i < edges.length - 1; i++) {
    const low = edges[i];
    const high = edges[i + 1];
    const isLast = i === edges.length - 2;
    if (isLast ? value >= low && value <= high : value >= low && value < high) {
      return `${formatNumResult(low)}–${formatNumResult(high)}`;
    }
  }
  return `> ${formatNumResult(edges[edges.length - 1])}`;
}

export function addBinnedColumn(
  csvData: CsvData,
  sourceCol: string,
  newColName: string,
  edges: number[]
): CleaningResult {
  const safeName = ensureUniqueName(newColName || `${sourceCol}_bin`, csvData.header);
  const colIdx = csvData.header.indexOf(sourceCol);
  const nextHeader = [...csvData.header, safeName];

  let assignedCount = 0;
  const nextRows = csvData.rows.map((row) => {
    const num = colIdx !== -1 ? parseNumericValue(row[colIdx] ?? '') : null;
    const label = num !== null ? assignBinLabel(num, edges) : '';
    if (label !== '') assignedCount++;
    return [...row, label];
  });

  return {
    nextData: { header: nextHeader, rows: nextRows },
    affectedRows: nextRows.length,
    affectedCells: assignedCount,
    actionType: 'BIN_COLUMN',
    columnName: safeName,
    description: `Binned '${sourceCol}' into ${Math.max(1, edges.length - 1)} intervals as '${safeName}'`,
    recipeOp: {
      op: 'bin_column',
      columnName: safeName,
      params: { sourceCol, newColName: safeName, edges },
    },
    pseudoCode: {
      python: `df[${escapePy(safeName)}] = pd.cut(pd.to_numeric(df[${escapePy(sourceCol)}], errors="coerce"), bins=[${edges.join(', ')}], include_lowest=True).astype(str)`,
      r: `df <- df %>% mutate(\`${safeName}\` = cut(as.numeric(\`${sourceCol}\`), breaks = c(${edges.join(', ')}), include.lowest = TRUE))`,
    },
  };
}

/* ===========================
 * RECIPE REPLAY
 * =========================== */

export function replayWranglingStep(
  csvData: CsvData,
  step: RecipeOperation
): CleaningResult | null {
  const params = step.params ?? {};
  switch (step.op) {
    case 'group_summarize':
      return groupBySummarize(
        csvData,
        (params.groupCols as string[]) ?? [],
        (params.aggregations as GroupAggSpec[]) ?? []
      );
    case 'pivot_wider':
      return pivotWider(
        csvData,
        (params.indexCols as string[]) ?? [],
        String(params.pivotCol ?? ''),
        String(params.valueCol ?? ''),
        (params.aggFn as AggFunction) ?? 'sum',
        String(params.fillEmpty ?? '')
      );
    case 'unpivot_longer':
      return unpivotLonger(
        csvData,
        (params.idCols as string[]) ?? [],
        (params.valueCols as string[]) ?? [],
        String(params.variableName ?? 'variable'),
        String(params.valueName ?? 'value')
      );
    case 'rule_filter':
      return applyRuleFilter(
        csvData,
        (params.rules as FilterRule[]) ?? [],
        (params.logic as FilterLogic) ?? 'AND',
        (params.action as FilterAction) ?? 'keep'
      );
    case 'calculated_column':
      return addCalculatedColumn(
        csvData,
        String(params.newColName ?? 'calculated'),
        String(params.formula ?? '')
      );
    case 'conditional_column':
      return addConditionalColumn(
        csvData,
        String(params.newColName ?? 'conditional'),
        (params.rules as ConditionalRule[]) ?? [],
        String(params.elseValue ?? '')
      );
    case 'bin_column':
      return addBinnedColumn(
        csvData,
        String(params.sourceCol ?? ''),
        String(params.newColName ?? 'binned'),
        Array.isArray(params.edges) ? (params.edges as number[]) : []
      );
    default:
      return null;
  }
}
