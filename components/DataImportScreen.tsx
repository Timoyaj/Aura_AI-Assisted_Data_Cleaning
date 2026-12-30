import React, { useCallback, useState } from 'react';
import Papa, { type ParseResult } from 'papaparse';
import { Upload, Table2, ArrowRight, AlertCircle } from 'lucide-react';
import { useGooglePicker } from '../hooks/useGooglePicker';
import type { PendingImport } from '../types';
import { SAMPLE_DATASET, SAMPLE_DATASET_NAME } from '../utils/sampleData';

interface DataImportScreenProps {
  onStageImport: (pending: PendingImport) => void;
}

const DataImportScreen: React.FC<DataImportScreenProps> = ({
  onStageImport,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [url, setUrl] = useState('');
  const [isUrlLoading, setIsUrlLoading] = useState(false);
  const [isDriveLoading, setIsDriveLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const handleParseComplete = (
    results: ParseResult<string[]>,
    fileName: string,
    source: PendingImport['source']
  ) => {
    setImportError(null);
    if (results.errors.length > 0) {
      setImportError(`Error parsing file: ${results.errors[0].message}`);
      return;
    }
    if (results.data.length === 0) {
      setImportError('The selected file is empty.');
      return;
    }
    onStageImport({
      rawRows: results.data,
      fileName,
      delimiter: results.meta?.delimiter,
      source,
    });
  };

  const { openPicker, isReady: isDriveReady, isConfigured: isDriveConfigured } = useGooglePicker({
    onFilePicked: ({ name, content }) => {
      setIsDriveLoading(true);
      setImportError(null);
      try {
        Papa.parse<string[]>(content, {
          complete: (results) => handleParseComplete(results, name, 'drive'),
          skipEmptyLines: true,
        });
      } catch (error) {
        setImportError(
          `Error processing file from Google Drive: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`
        );
      } finally {
        setIsDriveLoading(false);
      }
    },
    onError: (message) => {
      setIsDriveLoading(false);
      setImportError(message);
    },
    onAuthFailed: () => {
      setIsDriveLoading(false);
    },
  });

  const handleFile = (file: File | null) => {
    if (!file) return;
    setImportError(null);
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setImportError('Please upload a valid .csv file.');
      return;
    }
    Papa.parse(file, {
      complete: (results: ParseResult<string[]>) => {
        handleParseComplete(results, file.name, 'file');
      },
      error: (error: Error) => {
        setImportError(`Error parsing CSV: ${error.message}`);
      },
      skipEmptyLines: true,
    });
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
    [onStageImport]
  );

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url) return;
    setImportError(null);
    setIsUrlLoading(true);
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch (${response.status} ${response.statusText})`);
      }
      const text = await response.text();
      const fileName = url.substring(url.lastIndexOf('/') + 1).split('?')[0] || 'data_from_url.csv';
      Papa.parse(text, {
        complete: (results: ParseResult<string[]>) => {
          handleParseComplete(results, fileName, 'url');
        },
        error: (error: Error) => {
          setImportError(`Error parsing CSV from URL: ${error.message}`);
        },
        skipEmptyLines: true,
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
          Use deterministic cleaning menus, column profiling, undo/redo history, and reproducible
          Python or R scripts—with optional AI suggestions you can toggle on anytime.
        </p>
        <div className="mt-5 flex items-center justify-center">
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
        </div>
      </div>

      {importError && (
        <div className="w-full max-w-4xl mb-6 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{importError}</span>
        </div>
      )}

      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Upload CSV */}
        <div className="bg-white p-6 rounded-lg border border-slate-200 flex flex-col">
          <h2 className="text-sm font-semibold text-slate-900">Upload a CSV file</h2>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Drag and drop a file from your computer or browse locally.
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
              accept=".csv"
              onChange={(e) => handleFile(e.target.files ? e.target.files[0] : null)}
            />
            <div className="flex flex-col items-center text-slate-500 pointer-events-none">
              <Upload className="w-8 h-8 mb-3 text-slate-400" />
              <p className="text-sm font-medium text-slate-700">
                <span className="text-slate-900 underline underline-offset-2 font-semibold">
                  Click to upload
                </span>{' '}
                or drag and drop
              </p>
              <p className="text-xs mt-1.5 text-slate-500">CSV files parsed locally in your browser</p>
            </div>
          </div>
        </div>

        {/* URL & Cloud Sources */}
        <div className="flex flex-col gap-6">
          <div className="bg-white p-6 rounded-lg border border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Import from URL</h2>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Paste a direct link to a publicly accessible CSV file.
            </p>
            <form onSubmit={handleUrlImport} className="flex items-center gap-2">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/data.csv"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              />
              <button
                type="submit"
                disabled={isUrlLoading || !url}
                className="px-4 py-2 text-xs bg-slate-900 text-white font-semibold rounded-md hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                {isUrlLoading ? 'Loading...' : 'Import'}
              </button>
            </form>
          </div>

          <div className="bg-white p-6 rounded-lg border border-slate-200 flex-grow">
            <h2 className="text-sm font-semibold text-slate-900">Connect a Source</h2>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Cloud storage integrations for direct dataset loading.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsDriveLoading(true);
                  openPicker();
                }}
                disabled={!isDriveConfigured || !isDriveReady || isDriveLoading}
                className="flex items-center justify-center gap-2 w-full px-3 py-2 text-xs border border-slate-200 bg-white font-medium rounded-md hover:bg-slate-50 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
              >
                <span className={isDriveConfigured ? 'text-slate-700' : 'text-slate-400'}>
                  {isDriveLoading
                    ? 'Loading...'
                    : isDriveConfigured
                      ? 'Google Drive'
                      : 'Google Drive (Not connected)'}
                </span>
              </button>
              <button
                type="button"
                disabled
                className="flex items-center justify-center w-full px-3 py-2 text-xs border border-slate-200 bg-slate-50 text-slate-400 font-medium rounded-md cursor-not-allowed"
              >
                Dropbox (Soon)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DataImportScreen;