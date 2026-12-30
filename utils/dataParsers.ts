import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export interface ParsedTabularResult {
  rawRows: string[][];
  delimiter?: string;
  formatLabel: string;
}

export interface ParsedWorkbook {
  workbook: XLSX.WorkBook;
  sheetNames: string[];
}

/* ============================================
 * 1. EXCEL WORKBOOKS (.xlsx / .xls / .ods)
 * ============================================ */

export function readExcelWorkbook(buffer: ArrayBuffer): ParsedWorkbook {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('This workbook contains no readable sheets.');
  }
  return { workbook, sheetNames: workbook.SheetNames };
}

export function extractExcelSheetRows(
  workbook: XLSX.WorkBook,
  sheetName: string
): string[][] {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error(`Sheet "${sheetName}" not found.`);
  const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  });
  let maxCols = 0;
  raw.forEach((row) => {
    if (Array.isArray(row) && row.length > maxCols) maxCols = row.length;
  });
  if (maxCols === 0) return [];
  return raw.map((row) =>
    Array.from({ length: maxCols }, (_, i) => {
      const cell = Array.isArray(row) ? row[i] : '';
      if (cell === null || cell === undefined) return '';
      if (cell instanceof Date) return cell.toISOString().slice(0, 10);
      return String(cell);
    })
  );
}

/* ============================================
 * 2. JSON / JSONL FLATTENING & PATH EXTRACTION
 * ============================================ */

function flattenRecord(
  obj: unknown,
  prefix = '',
  out: Record<string, string> = {},
  depth = 0
): Record<string, string> {
  if (obj === null || obj === undefined) {
    if (prefix) out[prefix] = '';
    return out;
  }
  if (typeof obj !== 'object' || depth >= 4) {
    out[prefix || 'value'] =
      typeof obj === 'object' ? JSON.stringify(obj) : String(obj);
    return out;
  }
  if (Array.isArray(obj)) {
    out[prefix || 'value'] = obj
      .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item ?? '')))
      .join(', ');
    return out;
  }
  Object.entries(obj as Record<string, unknown>).forEach(([key, val]) => {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
      flattenRecord(val, nextKey, out, depth + 1);
    } else if (Array.isArray(val)) {
      out[nextKey] = val
        .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item ?? '')))
        .join(', ');
    } else {
      out[nextKey] = val === null || val === undefined ? '' : String(val);
    }
  });
  return out;
}

export function resolveJsonPath(data: unknown, pathStr: string): unknown {
  const trimmed = pathStr.trim();
  if (!trimmed) return data;
  const parts = trimmed.split('.').map((p) => p.trim()).filter(Boolean);
  let cur: unknown = data;
  for (const part of parts) {
    if (cur && typeof cur === 'object') {
      if (Array.isArray(cur)) {
        const idx = Number(part);
        cur = Number.isInteger(idx) ? cur[idx] : undefined;
      } else {
        cur = (cur as Record<string, unknown>)[part];
      }
    } else {
      return undefined;
    }
  }
  return cur;
}

function autoFindArrayInJson(data: unknown): unknown[] | null {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  // Check common REST/Open Data array envelopes first
  for (const key of ['data', 'items', 'results', 'records', 'rows', 'features', 'values', 'entries']) {
    if (Array.isArray(obj[key])) return obj[key] as unknown[];
  }
  for (const val of Object.values(obj)) {
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
      return val;
    }
  }
  return [obj];
}

export function jsonRecordsToRows(records: unknown[]): string[][] {
  if (records.length === 0) return [];
  const flattened = records.map((rec) => flattenRecord(rec));
  const keyOrder: string[] = [];
  const seen = new Set<string>();
  flattened.forEach((rec) => {
    Object.keys(rec).forEach((k) => {
      if (!seen.has(k)) {
        seen.add(k);
        keyOrder.push(k);
      }
    });
  });
  if (keyOrder.length === 0) return [];
  return [
    keyOrder,
    ...flattened.map((rec) => keyOrder.map((k) => rec[k] ?? '')),
  ];
}

export function parseJsonOrJsonlText(text: string, jsonPath = ''): ParsedTabularResult | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Try standard JSON first
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const target = jsonPath ? resolveJsonPath(parsed, jsonPath) : autoFindArrayInJson(parsed);
      if (Array.isArray(target)) {
        return {
          rawRows: jsonRecordsToRows(target),
          formatLabel: 'JSON',
        };
      }
      if (target && typeof target === 'object') {
        return {
          rawRows: jsonRecordsToRows([target]),
          formatLabel: 'JSON',
        };
      }
    } catch {
      // Fall through to JSONL attempt
    }
  }

  // Try JSONL / NDJSON (one JSON object per line)
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length >= 1 && lines.every((l) => l.trim().startsWith('{'))) {
    try {
      const records = lines.map((l) => JSON.parse(l));
      return {
        rawRows: jsonRecordsToRows(records),
        formatLabel: 'JSONL',
      };
    } catch {
      return null;
    }
  }

  return null;
}

/* ============================================
 * 3. MARKDOWN TABLE PARSER
 * ============================================ */

function parseMarkdownTable(text: string): ParsedTabularResult | null {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return null;
  if (!lines[0].includes('|') || !/^\|?[\s:|-]+\|?$/.test(lines[1]) || !lines[1].includes('-')) {
    return null;
  }

  const splitRow = (line: string) =>
    line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  const header = splitRow(lines[0]);
  const body = lines
    .slice(2)
    .filter((l) => l.includes('|'))
    .map(splitRow);

  if (header.length < 2 || body.length === 0) return null;
  return {
    rawRows: [header, ...body],
    delimiter: '|',
    formatLabel: 'Markdown Table',
  };
}

/* ============================================
 * 4. UNIVERSAL TEXT PARSER (CSV / TSV / MD / JSON)
 * ============================================ */

export function parseTabularText(
  text: string,
  options: { fileName?: string; jsonPath?: string } = {}
): ParsedTabularResult {
  const { fileName = '', jsonPath = '' } = options;
  const lowerName = fileName.toLowerCase();

  // Explicit JSON or auto-detected JSON/JSONL
  if (lowerName.endsWith('.json') || lowerName.endsWith('.jsonl') || lowerName.endsWith('.ndjson') || jsonPath) {
    const jsonRes = parseJsonOrJsonlText(text, jsonPath);
    if (jsonRes && jsonRes.rawRows.length > 0) return jsonRes;
    if (jsonPath) {
      throw new Error(`JSON path "${jsonPath}" did not resolve to an array or object.`);
    }
  } else {
    const maybeJson = parseJsonOrJsonlText(text);
    if (maybeJson && maybeJson.rawRows.length > 0) return maybeJson;
  }

  // Markdown pipe table (e.g., pasted from GitHub or docs)
  const mdRes = parseMarkdownTable(text);
  if (mdRes) return mdRes;

  // CSV / TSV / semicolon / pipe via PapaParse
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: true,
    delimiter: lowerName.endsWith('.tsv') ? '\t' : '',
  });
  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(parsed.errors[0].message);
  }
  const delim = parsed.meta?.delimiter;
  const formatLabel =
    delim === '\t' ? 'TSV' : delim === ';' ? 'CSV (;)' : delim === '|' ? 'Delimited (|)' : 'CSV';

  return {
    rawRows: parsed.data.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c)))),
    delimiter: delim,
    formatLabel,
  };
}

/* ============================================
 * 5. URL NORMALIZERS (GitHub, Dropbox, Sheets)
 * ============================================ */

export function extractGoogleSheetId(url: string): string | null {
  const match = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  return match ? match[1] : null;
}

export function normalizeConnectorUrl(rawUrl: string): {
  fetchUrl: string;
  suggestedFileName: string;
  detectedSource: 'github' | 'dropbox' | 'sheets' | 'url';
} {
  const trimmed = rawUrl.trim();
  const baseName = trimmed.split('/').pop()?.split('?')[0] || 'dataset.csv';

  // GitHub blob URL -> raw.githubusercontent.com
  const ghMatch = trimmed.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i
  );
  if (ghMatch) {
    const [, owner, repo, branch, filePath] = ghMatch;
    return {
      fetchUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`,
      suggestedFileName: filePath.split('/').pop() || baseName,
      detectedSource: 'github',
    };
  }

  // Dropbox shared link -> direct download
  if (/^https?:\/\/(www\.)?dropbox\.com\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      u.hostname = 'dl.dropboxusercontent.com';
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
      return {
        fetchUrl: u.toString(),
        suggestedFileName: baseName,
        detectedSource: 'dropbox',
      };
    } catch {
      // fall through
    }
  }

  // Google Sheets public URL -> CSV export
  const sheetId = extractGoogleSheetId(trimmed);
  if (sheetId) {
    const gidMatch = trimmed.match(/[?&#]gid=(\d+)/i);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return {
      fetchUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`,
      suggestedFileName: `google_sheet_${sheetId.slice(0, 6)}.csv`,
      detectedSource: 'sheets',
    };
  }

  return {
    fetchUrl: trimmed,
    suggestedFileName: baseName,
    detectedSource: 'url',
  };
}
