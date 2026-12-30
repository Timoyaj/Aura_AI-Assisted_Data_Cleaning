import Papa from 'papaparse';
import type { CsvData, RecipeOperation, TransformationLogEntry } from '../types';
import { buildFullScript } from './codeGenerator';

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getBaseName(fileName: string): string {
  return (fileName || 'dataset').replace(/\.csv$/i, '').replace(/[^\w.-]+/g, '_');
}

export function exportCleanedCsv(csvData: CsvData, fileName: string): string {
  const csv = Papa.unparse([csvData.header, ...csvData.rows]);
  const outName = `${getBaseName(fileName)}_cleaned.csv`;
  triggerDownload(csv, outName, 'text/csv;charset=utf-8;');
  return outName;
}

export function exportCleanedTsv(csvData: CsvData, fileName: string): string {
  const tsv = Papa.unparse([csvData.header, ...csvData.rows], { delimiter: '\t' });
  const outName = `${getBaseName(fileName)}_cleaned.tsv`;
  triggerDownload(tsv, outName, 'text/tab-separated-values;charset=utf-8;');
  return outName;
}

export function exportCleanedJson(csvData: CsvData, fileName: string): string {
  const records = csvData.rows.map((row) => {
    const obj: Record<string, string> = {};
    csvData.header.forEach((col, i) => {
      obj[col] = row[i] ?? '';
    });
    return obj;
  });
  const outName = `${getBaseName(fileName)}_cleaned.json`;
  triggerDownload(JSON.stringify(records, null, 2), outName, 'application/json;charset=utf-8;');
  return outName;
}

export function exportPipelineScript(
  logEntries: TransformationLogEntry[],
  fileName: string,
  lang: 'r' | 'python'
): string {
  const script = buildFullScript(logEntries, fileName, lang);
  const ext = lang === 'python' ? 'py' : 'R';
  const outName = `${getBaseName(fileName)}_cleaning_pipeline.${ext}`;
  triggerDownload(script, outName, 'text/plain;charset=utf-8;');
  return outName;
}

export function exportRecipeJson(
  logEntries: TransformationLogEntry[],
  fileName: string
): string {
  const steps = [...logEntries].reverse();
  const payload = {
    version: 1,
    sourceFile: fileName || 'dataset.csv',
    exportedAt: new Date().toISOString(),
    stepCount: steps.length,
    steps: steps.map((s) => ({
      source: s.source,
      actionType: s.actionType,
      columnName: s.columnName ?? null,
      description: s.description,
      affectedRows: s.affectedRows,
      affectedCells: s.affectedCells,
      timestamp: s.timestamp,
      recipeOp: s.recipeOp ?? null,
      code: s.pseudoCode,
    })),
  };
  const outName = `${getBaseName(fileName)}_recipe.json`;
  triggerDownload(JSON.stringify(payload, null, 2), outName, 'application/json;charset=utf-8;');
  return outName;
}

export function parseRecipeJson(raw: string): RecipeOperation[] {
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.steps)) {
    throw new Error('Invalid recipe file: expected a "steps" array.');
  }
  return parsed.steps
    .map((s: { recipeOp?: RecipeOperation | null }) => s?.recipeOp)
    .filter((op: RecipeOperation | null | undefined): op is RecipeOperation => !!op && typeof op.op === 'string');
}
