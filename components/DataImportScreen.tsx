import React, { useCallback, useState } from 'react';
import {
  Upload,
  Table2,
  ArrowRight,
  AlertCircle,
  FileSpreadsheet,
  ClipboardPaste,
  GitBranch,
  Database,
  Globe,
  ChevronRight,
  X,
} from 'lucide-react';
import type { PendingImport } from '../types';
import { SAMPLE_DATASET, SAMPLE_DATASET_NAME } from '../utils/sampleData';
import {
  extractExcelSheetRows,
  normalizeConnectorUrl,
  parseTabularText,
  readExcelWorkbook,
  type ParsedWorkbook,
} from '../utils/dataParsers';
import DataConnectorsModal, {
  proxyFetchConnector,
  type ConnectorTab,
} from './DataConnectorsModal';
import Tooltip from './Tooltip';

interface DataImportScreenProps {
  onStageImport: (pending: PendingImport) => void;
}

const ACCEPTED_EXT = '.csv,.tsv,.txt,.json,.jsonl,.ndjson,.xlsx,.xls';

const DataImportScreen: React.FC<DataImportScreenProps> = ({
  onStageImport,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [url, setUrl] = useState('');
  const [isUrlLoading, setIsUrlLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [connectorTab, setConnectorTab] = useState<ConnectorTab | null>(null);
  const [pendingWorkbook, setPendingWorkbook] = useState<{
    fileName: string;
    parsed: ParsedWorkbook;
  } | null>(null);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setImportError(null);
    const lower = file.name.toLowerCase();

    try {
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const parsed = readExcelWorkbook(buffer);
        if (parsed.sheetNames.length === 1) {
          const rows = extractExcelSheetRows(parsed.workbook, parsed.sheetNames[0]);
          if (rows.length === 0) throw new Error('The Excel sheet appears empty.');
          onStageImport({ rawRows: rows, fileName: file.name, source: 'excel' });
        } else {
          setPendingWorkbook({ fileName: file.name, parsed });
        }
        return;
      }

      const isSupportedText =
        lower.endsWith('.csv') ||
        lower.endsWith('.tsv') ||
        lower.endsWith('.txt') ||
        lower.endsWith('.json') ||
        lower.endsWith('.jsonl') ||
        lower.endsWith('.ndjson');

      if (!isSupportedText) {
        setImportError('Upload a .csv, .tsv, .json, .jsonl, .xlsx, or .xls file.');
        return;
      }

      const text = await file.text();
      const parsed = parseTabularText(text, { fileName: file.name });
      if (parsed.rawRows.length === 0) {
        setImportError('The selected file is empty.');
        return;
      }
      onStageImport({
        rawRows: parsed.rawRows,
        fileName: file.name,
        delimiter: parsed.delimiter,
        source: 'file',
      });
    } catch (error) {
      setImportError(
        `Error reading file: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  };

  const handleSelectSheet = (sheetName: string) => {
    if (!pendingWorkbook) return;
    try {
      const rows = extractExcelSheetRows(pendingWorkbook.parsed.workbook, sheetName);
      if (rows.length === 0) throw new Error(`Sheet "${sheetName}" is empty.`);
      onStageImport({
        rawRows: rows,
        fileName: `${pendingWorkbook.fileName} (${sheetName})`,
        source: 'excel',
      });
      setPendingWorkbook(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse worksheet.');
    }
  };

  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        handleFile(files[0]);
      }
    },
    [onStageImport] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setImportError(null);
    setIsUrlLoading(true);
    try {
      const norm = normalizeConnectorUrl(url);
      const { content } = await proxyFetchConnector(norm.fetchUrl);
      const parsed = parseTabularText(content, { fileName: norm.suggestedFileName });
      if (parsed.rawRows.length === 0) {
        throw new Error('No tabular rows found at that URL.');
      }
      onStageImport({
        rawRows: parsed.rawRows,
        fileName: norm.suggestedFileName,
        delimiter: parsed.delimiter,
        source: norm.detectedSource,
      });
    } catch (error) {
      setImportError(
        `Could not import from URL: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    } finally {
      setIsUrlLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-53px)] px-6 py-12 bg-slate-100">
      <div className="text-center max-w-xl mb-10">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
          Clean, profile, and audit tabular data with full control
        </h1>
        <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
          Connect Google Drive, Sheets, Excel, GitHub, Hugging Face, or REST APIs—then clean with
          deterministic menus, live diffs, and reproducible Python or R scripts.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <Tooltip content="Load a built-in messy survey dataset with casing, missing values, dates, and outliers" placement="bottom">
            <button
              type="button"
              onClick={() =>
                onStageImport({
                  rawRows: [SAMPLE_DATASET.header, ...SAMPLE_DATASET.rows],
                  fileName: SAMPLE_DATASET_NAME,
                  delimiter: ',',
                  source: 'sample',
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Try sample survey dataset (24 rows)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
          <Tooltip content="Sign in with read-only Google access to browse Drive files and pick Google Sheet tabs" placement="bottom">
            <button
              type="button"
              onClick={() => setConnectorTab('drive')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-white text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Connect Google Drive & Sheets</span>
            </button>
          </Tooltip>
        </div>
      </div>

      {importError && (
        <div className="w-full max-w-4xl mb-6 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{importError}</span>
        </div>
      )}

      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Upload Local Files (CSV, TSV, JSON, JSONL, Excel) */}
        <div className="bg-white p-6 rounded-lg border border-slate-200 flex flex-col">
          <h2 className="text-sm font-semibold text-slate-900">Upload a file</h2>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Supports CSV, TSV, JSON, JSONL, and Excel (.xlsx / .xls) with multi-sheet picking.
          </p>
          <div
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={`relative flex-grow flex flex-col items-center justify-center border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
              isDragging
                ? 'border-slate-500 bg-slate-100'
                : 'border-slate-300 bg-slate-50/50 hover:bg-slate-50'
            }`}
          >
            <input
              type="file"
              id="file-upload"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              accept={ACCEPTED_EXT}
              onChange={(e) => {
                handleFile(e.target.files ? e.target.files[0] : null);
                e.target.value = '';
              }}
            />
            <div className="flex flex-col items-center text-slate-500 pointer-events-none">
              <Upload className="w-8 h-8 mb-3 text-slate-400" />
              <p className="text-sm font-medium text-slate-700">
                <span className="text-slate-900 underline underline-offset-2 font-semibold">
                  Click to upload
                </span>{' '}
                or drag and drop
              </p>
              <p className="text-xs mt-1.5 text-slate-500">
                CSV · TSV · JSON · JSONL · XLSX parsed locally in your browser
              </p>
            </div>
          </div>
        </div>

        {/* URL & Cloud Connectors */}
        <div className="flex flex-col gap-6">
          <div className="bg-white p-6 rounded-lg border border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Import from URL</h2>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Paste a CSV/JSON URL, GitHub link, Dropbox share link, or public Google Sheet link.
            </p>
            <form onSubmit={handleUrlImport} className="flex items-center gap-2">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://github.com/... or Google Sheet URL"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              />
              <Tooltip content="Fetch and auto-parse CSV, JSON, GitHub raw, Dropbox, or public Google Sheet URLs" placement="top">
                <button
                  type="submit"
                  disabled={isUrlLoading || !url}
                  className="px-4 py-2 text-xs bg-slate-900 text-white font-semibold rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  {isUrlLoading ? 'Loading...' : 'Import'}
                </button>
              </Tooltip>
            </form>
          </div>

          <div className="bg-white p-6 rounded-lg border border-slate-200 flex-grow">
            <h2 className="text-sm font-semibold text-slate-900">Professional Connectors</h2>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Browse cloud spreadsheets, code repos, open datasets, and APIs.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Tooltip className="w-full" content="Browse Google Drive spreadsheets, CSV, Excel, and JSON files with read-only access" placement="top">
                <button
                  type="button"
                  onClick={() => setConnectorTab('drive')}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs border border-slate-200 bg-white font-medium text-slate-800 rounded-md hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">Google Drive & Sheets</span>
                </button>
              </Tooltip>
              <Tooltip className="w-full" content="Paste cells from Excel, Sheets, CSV, Markdown tables, or JSON directly" placement="top">
                <button
                  type="button"
                  onClick={() => setConnectorTab('paste')}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs border border-slate-200 bg-white font-medium text-slate-800 rounded-md hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  <ClipboardPaste className="w-4 h-4 text-slate-600 shrink-0" />
                  <span className="truncate">Paste Excel / Table</span>
                </button>
              </Tooltip>
              <Tooltip className="w-full" content="Load GitHub blob/raw links or browse public repository files" placement="top">
                <button
                  type="button"
                  onClick={() => setConnectorTab('github')}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs border border-slate-200 bg-white font-medium text-slate-800 rounded-md hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  <GitBranch className="w-4 h-4 text-slate-800 shrink-0" />
                  <span className="truncate">GitHub Repos</span>
                </button>
              </Tooltip>
              <Tooltip className="w-full" content="Inspect configs/splits and sample rows from public Hugging Face datasets" placement="top">
                <button
                  type="button"
                  onClick={() => setConnectorTab('huggingface')}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs border border-slate-200 bg-white font-medium text-slate-800 rounded-md hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  <Database className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="truncate">Hugging Face Hub</span>
                </button>
              </Tooltip>
              <Tooltip className="w-full sm:col-span-2" content="Import from REST APIs (with optional in-memory auth & JSON path), Dropbox, or open-data portals" placement="bottom">
                <button
                  type="button"
                  onClick={() => setConnectorTab('api')}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs border border-slate-200 bg-white font-medium text-slate-800 rounded-md hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  <Globe className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>REST API, Dropbox & Open Data Portals</span>
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-sheet Excel Picker Modal */}
      {pendingWorkbook && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 truncate">
                  Select worksheet
                </h3>
                <p className="text-xs text-slate-500 truncate">{pendingWorkbook.fileName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPendingWorkbook(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {pendingWorkbook.parsed.sheetNames.map((sheetName) => (
                <button
                  key={sheetName}
                  type="button"
                  onClick={() => handleSelectSheet(sheetName)}
                  className="w-full px-5 py-3 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center justify-between"
                >
                  <span className="truncate">{sheetName}</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {connectorTab !== null && (
        <DataConnectorsModal
          initialTab={connectorTab}
          onClose={() => setConnectorTab(null)}
          onStageImport={onStageImport}
        />
      )}
    </div>
  );
};

export default DataImportScreen;