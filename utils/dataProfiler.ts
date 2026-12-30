import type {
  CaseVariantGroup,
  ColumnProfile,
  CsvData,
  DatasetHealth,
  HistogramBin,
  InferredColumnType,
  ValueFrequency,
} from '../types';

const MISSING_TOKENS = new Set([
  'n/a',
  'na',
  'null',
  'none',
  'nil',
  'nan',
  '-',
  '--',
  '?',
  'missing',
]);

const SENSITIVE_NAME_PATTERN =
  /\b(email|e[-_]?mail|phone|mobile|tel|ssn|social|passport|license|address|street|zip|postal|ip|password|secret|token|card|credit|dob|birth|full[-_]?name|first[-_]?name|last[-_]?name|name)\b/i;

export function isLikelySensitiveColumn(name: string): boolean {
  return SENSITIVE_NAME_PATTERN.test(name.replace(/_/g, ' '));
}

export function isEmptyValue(value: string | undefined): boolean {
  return value === undefined || value.trim() === '';
}

export function isMissingToken(value: string | undefined): boolean {
  if (value === undefined) return false;
  const trimmed = value.trim().toLowerCase();
  return trimmed !== '' && MISSING_TOKENS.has(trimmed);
}

export function isMissingLike(value: string | undefined): boolean {
  return isEmptyValue(value) || isMissingToken(value);
}

export function hasWhitespaceIssue(value: string | undefined): boolean {
  if (value === undefined || value === '') return false;
  return value !== value.trim() || /\s{2,}/.test(value);
}

export function parseNumericValue(value: string): number | null {
  const cleaned = value.trim().replace(/[$,%\s,]/g, '').replace(/,/g, '');
  if (cleaned === '') return null;
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseDateToIso(value: string): { iso: string; format: string } | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    if (isValidYMD(Number(y), Number(m), Number(d))) {
      return { iso: formatYMD(Number(y), Number(m), Number(d)), format: 'ISO' };
    }
  }

  const ymdSlash = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(trimmed);
  if (ymdSlash) {
    const [, y, m, d] = ymdSlash;
    if (isValidYMD(Number(y), Number(m), Number(d))) {
      return { iso: formatYMD(Number(y), Number(m), Number(d)), format: 'YYYY/MM/DD' };
    }
  }

  const sepMatch = /^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/.exec(trimmed);
  if (sepMatch) {
    const [, aStr, sep, bStr, yStr] = sepMatch;
    const a = Number(aStr);
    const b = Number(bStr);
    const y = Number(yStr);
    if (a > 12 && b <= 12 && isValidYMD(y, b, a)) {
      return { iso: formatYMD(y, b, a), format: `DD${sep}MM${sep}YYYY` };
    }
    if (isValidYMD(y, a, b)) {
      return { iso: formatYMD(y, a, b), format: `MM${sep}DD${sep}YYYY` };
    }
  }

  if (/[a-zA-Z]{3,}/.test(trimmed) && /\d{4}/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        iso: formatYMD(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1, parsed.getUTCDate()),
        format: 'TEXT',
      };
    }
  }

  return null;
}

function isValidYMD(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

function formatYMD(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function isBooleanToken(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return ['true', 'false', 'yes', 'no', 'y', 'n', '0', '1'].includes(lower);
}

export function inferColumnType(values: string[]): InferredColumnType {
  const nonMissing = values.filter((v) => !isMissingLike(v));
  if (nonMissing.length === 0) return 'text';

  let numericCount = 0;
  let dateCount = 0;
  let boolCount = 0;

  for (const val of nonMissing) {
    if (parseNumericValue(val) !== null) numericCount++;
    if (parseDateToIso(val) !== null) dateCount++;
    if (isBooleanToken(val)) boolCount++;
  }

  const ratio = (c: number) => c / nonMissing.length;
  if (ratio(boolCount) >= 0.9 && nonMissing.every((v) => !/^\d{2,}$/.test(v.trim()))) {
    const distinct = new Set(nonMissing.map((v) => v.trim().toLowerCase()));
    if (
      distinct.size <= 2 &&
      !(distinct.has('0') && distinct.has('1') && ratio(numericCount) === 1 && nonMissing.length > 5)
    ) {
      return 'boolean';
    }
  }
  if (ratio(numericCount) >= 0.7) return 'number';
  if (ratio(dateCount) >= 0.7) return 'date';
  return 'text';
}

export function computeColumnProfile(csvData: CsvData, colIndex: number): ColumnProfile {
  const name = csvData.header[colIndex] ?? `Column ${colIndex + 1}`;
  const totalCount = csvData.rows.length;
  const rawValues = csvData.rows.map((row) => row[colIndex] ?? '');

  let emptyCount = 0;
  let missingTokenCount = 0;
  let whitespaceIssueCount = 0;
  const freqMap = new Map<string, number>();

  for (const raw of rawValues) {
    if (isEmptyValue(raw)) {
      emptyCount++;
    } else if (isMissingToken(raw)) {
      missingTokenCount++;
    } else {
      if (hasWhitespaceIssue(raw)) whitespaceIssueCount++;
      const key = raw.trim();
      freqMap.set(key, (freqMap.get(key) ?? 0) + 1);
    }
  }

  const missingCount = emptyCount + missingTokenCount;
  const validCount = totalCount - missingCount;
  const missingPct = totalCount > 0 ? (missingCount / totalCount) * 100 : 0;
  const completenessPct = totalCount > 0 ? (validCount / totalCount) * 100 : 100;
  const uniqueCount = freqMap.size;

  const inferredType = inferColumnType(rawValues);

  const sortedFreqs = Array.from(freqMap.entries()).sort((a, b) => b[1] - a[1]);
  const topValues: ValueFrequency[] = sortedFreqs.slice(0, 8).map(([value, count]) => ({
    value,
    count,
    pct: validCount > 0 ? (count / validCount) * 100 : 0,
  }));

  const caseVariants: CaseVariantGroup[] = [];
  if (inferredType === 'text') {
    const lowerGroups = new Map<string, { value: string; count: number }[]>();
    for (const [val, count] of freqMap.entries()) {
      const k = val.toLowerCase();
      const arr = lowerGroups.get(k) ?? [];
      arr.push({ value: val, count });
      lowerGroups.set(k, arr);
    }
    for (const [, variants] of lowerGroups.entries()) {
      if (variants.length > 1) {
        variants.sort((a, b) => b.count - a.count);
        caseVariants.push({
          canonical: variants[0].value,
          variants,
        });
      }
    }
  }

  let min: number | undefined;
  let max: number | undefined;
  let mean: number | undefined;
  let median: number | undefined;
  let stdDev: number | undefined;
  let q1: number | undefined;
  let q3: number | undefined;
  let iqr: number | undefined;
  let histogram: HistogramBin[] | undefined;
  const outlierRowIndices: number[] = [];

  if (inferredType === 'number') {
    const nums: { rowIndex: number; val: number }[] = [];
    rawValues.forEach((raw, idx) => {
      if (!isMissingLike(raw)) {
        const parsed = parseNumericValue(raw);
        if (parsed !== null) nums.push({ rowIndex: idx, val: parsed });
      }
    });

    if (nums.length > 0) {
      const sortedVals = nums.map((n) => n.val).sort((a, b) => a - b);
      min = sortedVals[0];
      max = sortedVals[sortedVals.length - 1];
      const sum = sortedVals.reduce((acc, v) => acc + v, 0);
      mean = sum / sortedVals.length;
      median = quantile(sortedVals, 0.5);
      const variance =
        sortedVals.reduce((acc, v) => acc + (v - mean!) ** 2, 0) / sortedVals.length;
      stdDev = Math.sqrt(variance);

      if (sortedVals.length >= 4) {
        q1 = quantile(sortedVals, 0.25);
        q3 = quantile(sortedVals, 0.75);
        iqr = q3 - q1;
        const lowerBound = q1 - 1.5 * iqr;
        const upperBound = q3 + 1.5 * iqr;
        if (iqr > 0) {
          for (const item of nums) {
            if (item.val < lowerBound || item.val > upperBound) {
              outlierRowIndices.push(item.rowIndex);
            }
          }
        }
      }

      const binCount =
        max === min ? 1 : Math.min(6, Math.max(3, Math.ceil(Math.sqrt(sortedVals.length))));
      const span = max - min || 1;
      const binWidth = span / binCount;
      const bins: HistogramBin[] = Array.from({ length: binCount }, (_, i) => {
        const bMin = min! + i * binWidth;
        const bMax = i === binCount - 1 ? max! : min! + (i + 1) * binWidth;
        return {
          label: `${formatCompactNumber(bMin)}–${formatCompactNumber(bMax)}`,
          min: bMin,
          max: bMax,
          count: 0,
          pct: 0,
        };
      });

      for (const v of sortedVals) {
        const idx = max === min ? 0 : Math.min(binCount - 1, Math.floor((v - min) / binWidth));
        bins[idx].count++;
      }
      for (const b of bins) {
        b.pct = sortedVals.length > 0 ? (b.count / sortedVals.length) * 100 : 0;
      }
      histogram = bins;
    }
  }

  let minDate: string | undefined;
  let maxDate: string | undefined;
  let mixedDateFormats = false;
  let nonIsoDateCount = 0;

  if (inferredType === 'date') {
    const formats = new Set<string>();
    const isoDates: string[] = [];
    for (const raw of rawValues) {
      if (isMissingLike(raw)) continue;
      const parsed = parseDateToIso(raw);
      if (parsed) {
        formats.add(parsed.format);
        isoDates.push(parsed.iso);
        if (parsed.format !== 'ISO') nonIsoDateCount++;
      }
    }
    if (isoDates.length > 0) {
      isoDates.sort();
      minDate = isoDates[0];
      maxDate = isoDates[isoDates.length - 1];
      mixedDateFormats = formats.size > 1;
    }
  }

  return {
    index: colIndex,
    name,
    inferredType,
    totalCount,
    missingCount,
    missingTokenCount,
    emptyCount,
    validCount,
    missingPct,
    completenessPct,
    uniqueCount,
    whitespaceIssueCount,
    min,
    max,
    mean,
    median,
    stdDev,
    q1,
    q3,
    iqr,
    outlierCount: outlierRowIndices.length,
    outlierRowIndices,
    histogram,
    minDate,
    maxDate,
    mixedDateFormats,
    nonIsoDateCount,
    topValues,
    caseVariants,
  };
}

export function computeAllProfiles(csvData: CsvData): ColumnProfile[] {
  return csvData.header.map((_, idx) => computeColumnProfile(csvData, idx));
}

export function computeDatasetHealth(
  csvData: CsvData,
  profiles: ColumnProfile[]
): DatasetHealth {
  let missingCells = 0;
  let whitespaceCells = 0;
  let numericOutliers = 0;
  let nonIsoDates = 0;

  for (const p of profiles) {
    missingCells += p.missingCount;
    whitespaceCells += p.whitespaceIssueCount;
    numericOutliers += p.outlierCount;
    nonIsoDates += p.nonIsoDateCount;
  }

  const seen = new Set<string>();
  const duplicateRowIndices: number[] = [];
  csvData.rows.forEach((row, idx) => {
    const sig = JSON.stringify(row);
    if (seen.has(sig)) {
      duplicateRowIndices.push(idx);
    } else {
      seen.add(sig);
    }
  });

  const totalRows = csvData.rows.length;
  const totalCols = csvData.header.length;
  const totalCells = totalRows * totalCols;
  const issueCells = Math.min(
    totalCells,
    missingCells + whitespaceCells + numericOutliers + nonIsoDates + duplicateRowIndices.length * totalCols
  );
  const cleanCellPct = totalCells > 0 ? Math.max(0, ((totalCells - issueCells) / totalCells) * 100) : 100;

  return {
    totalRows,
    totalCols,
    totalCells,
    cleanCellPct,
    missingCells,
    duplicateRows: duplicateRowIndices.length,
    duplicateRowIndices,
    whitespaceCells,
    numericOutliers,
    nonIsoDates,
  };
}

export function formatCompactNumber(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(1);
}
