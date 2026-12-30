import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  RefreshCw,
  LogOut,
  FileSpreadsheet,
  FileText,
  FileJson,
  ClipboardPaste,
  GitBranch,
  Database,
  Globe,
  AlertCircle,
  Loader2,
  ArrowLeft,
  ChevronRight,
  FolderOpen,
  ExternalLink,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PendingImport } from '../types';
import {
  WorkspaceAuthError,
  clearWorkspaceToken,
  downloadDriveFileBytes,
  fetchSheetTabRows,
  fetchSpreadsheetTabs,
  initGoogleWorkspaceAuth,
  listDriveTabularFiles,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  type DriveFileEntry,
  type SheetTabInfo,
} from '../services/googleWorkspaceAuth';
import {
  extractExcelSheetRows,
  extractGoogleSheetId,
  jsonRecordsToRows,
  normalizeConnectorUrl,
  parseTabularText,
  readExcelWorkbook,
  type ParsedWorkbook,
} from '../utils/dataParsers';

export type ConnectorTab = 'drive' | 'paste' | 'github' | 'huggingface' | 'api';

interface DataConnectorsModalProps {
  initialTab: ConnectorTab;
  onClose: () => void;
  onStageImport: (pending: PendingImport) => void;
}

export async function proxyFetchConnector(
  url: string,
  headers?: Record<string, string>
): Promise<{ content: string; contentType: string; finalUrl: string; truncated: boolean }> {
  const res = await fetch('/api/connectors/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, headers }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    content?: string;
    contentType?: string;
    finalUrl?: string;
    truncated?: boolean;
    error?: string;
  };
  if (!res.ok || !data.ok || typeof data.content !== 'string') {
    throw new Error(data.error || `Request failed (HTTP ${res.status}).`);
  }
  return {
    content: data.content,
    contentType: data.contentType ?? '',
    finalUrl: data.finalUrl ?? url,
    truncated: Boolean(data.truncated),
  };
}

const GoogleLogo: React.FC = () => (
  <svg
    version="1.1"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    className="w-4 h-4 shrink-0"
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

function formatBytes(raw?: string): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function driveTypeLabel(mime: string): string {
  if (mime === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mime.includes('spreadsheetml') || mime.includes('ms-excel')) return 'Excel';
  if (mime === 'application/json') return 'JSON';
  if (mime.includes('tab-separated')) return 'TSV';
  return 'CSV';
}

const TABS: { id: ConnectorTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'drive', label: 'Google Drive & Sheets', icon: FileSpreadsheet },
  { id: 'paste', label: 'Paste Data', icon: ClipboardPaste },
  { id: 'github', label: 'GitHub', icon: GitBranch },
  { id: 'huggingface', label: 'Hugging Face', icon: Database },
  { id: 'api', label: 'REST API / Dropbox', icon: Globe },
];

const OPEN_DATA_STARTERS = [
  {
    label: 'USGS Earthquakes (CSV)',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.csv',
    jsonPath: '',
  },
  {
    label: 'Seaborn Penguins (GitHub)',
    url: 'https://raw.githubusercontent.com/mwaskom/seaborn-data/master/penguins.csv',
    jsonPath: '',
  },
  {
    label: 'Seaborn Tips (GitHub)',
    url: 'https://raw.githubusercontent.com/mwaskom/seaborn-data/master/tips.csv',
    jsonPath: '',
  },
];

interface GhItem {
  name: string;
  path: string;
  type: 'file' | 'dir';
  size: number;
  download_url?: string | null;
}

interface HfSplit {
  dataset: string;
  config: string;
  split: string;
}

const DataConnectorsModal: React.FC<DataConnectorsModalProps> = ({
  initialTab,
  onClose,
  onStageImport,
}) => {
  const [tab, setTab] = useState<ConnectorTab>(initialTab);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Google Workspace Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [wsUser, setWsUser] = useState<User | null>(null);
  const [wsToken, setWsToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Drive browser state
  const [driveFiles, setDriveFiles] = useState<DriveFileEntry[]>([]);
  const [isDriveFetching, setIsDriveFetching] = useState(false);
  const [driveSearch, setDriveSearch] = useState('');
  const [driveFilter, setDriveFilter] = useState<'all' | 'sheets' | 'csv' | 'excel' | 'json'>('all');
  const [directSheetUrl, setDirectSheetUrl] = useState('');

  // Sheet/Workbook tab picker state
  const [pendingSheet, setPendingSheet] = useState<{
    id: string;
    title: string;
    tabs: SheetTabInfo[];
    kind: 'google_sheet';
  } | null>(null);
  const [pendingWorkbook, setPendingWorkbook] = useState<{
    fileName: string;
    parsed: ParsedWorkbook;
    source: PendingImport['source'];
  } | null>(null);

  // Paste state
  const [pasteText, setPasteText] = useState('');

  // GitHub state
  const [ghUrl, setGhUrl] = useState('');
  const [ghRepo, setGhRepo] = useState('mwaskom/seaborn-data');
  const [ghPath, setGhPath] = useState('');
  const [ghItems, setGhItems] = useState<GhItem[]>([]);
  const [isGhLoading, setIsGhLoading] = useState(false);

  // Hugging Face state
  const [hfDatasetId, setHfDatasetId] = useState('scikit-learn/iris');
  const [hfSplits, setHfSplits] = useState<HfSplit[]>([]);
  const [hfSelectedSplit, setHfSelectedSplit] = useState<string>('');
  const [hfRowLimit, setHfRowLimit] = useState(250);
  const [isHfLoading, setIsHfLoading] = useState(false);

  // REST API / Dropbox state
  const [apiUrl, setApiUrl] = useState('');
  const [apiJsonPath, setApiJsonPath] = useState('');
  const [apiAuthType, setApiAuthType] = useState<'none' | 'bearer' | 'header'>('none');
  const [apiHeaderName, setApiHeaderName] = useState('X-API-Key');
  const [apiToken, setApiToken] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const unsub = initGoogleWorkspaceAuth(
      (user, token) => {
        setWsUser(user);
        setWsToken(token);
        setIsCheckingAuth(false);
      },
      () => {
        setWsUser(null);
        setWsToken(null);
        setIsCheckingAuth(false);
      }
    );
    return unsub;
  }, []);

  const loadDriveFiles = useCallback(
    async (token: string, query: string, filterType: typeof driveFilter) => {
      setIsDriveFetching(true);
      setError(null);
      try {
        const files = await listDriveTabularFiles(token, { query, filterType });
        setDriveFiles(files);
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          clearWorkspaceToken();
          setWsToken(null);
          setWsUser(null);
        }
        setError(err instanceof Error ? err.message : 'Failed to load files from Google Drive.');
      } finally {
        setIsDriveFetching(false);
      }
    },
    []
  );

  useEffect(() => {
    if (tab === 'drive' && wsToken && !pendingSheet && !pendingWorkbook) {
      loadDriveFiles(wsToken, driveSearch, driveFilter);
    }
  }, [tab, wsToken, driveFilter, loadDriveFiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setError(null);
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setWsUser(user);
      setWsToken(accessToken);
      await loadDriveFiles(accessToken, driveSearch, driveFilter);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Please allow pop-ups and try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleWorkspace();
    setWsUser(null);
    setWsToken(null);
    setDriveFiles([]);
    setPendingSheet(null);
    setPendingWorkbook(null);
  };

  const handleSelectDriveFile = async (file: DriveFileEntry) => {
    if (!wsToken) return;
    setError(null);
    setIsBusy(true);
    try {
      if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
        const meta = await fetchSpreadsheetTabs(wsToken, file.id);
        if (meta.tabs.length === 0) {
          throw new Error('This Google Sheet contains no readable tabs.');
        }
        if (meta.tabs.length === 1) {
          const rows = await fetchSheetTabRows(wsToken, file.id, meta.tabs[0].title);
          if (rows.length === 0) throw new Error('The selected sheet tab is empty.');
          onStageImport({ rawRows: rows, fileName: `${file.name}.csv`, source: 'sheets' });
          onClose();
        } else {
          setPendingSheet({ id: file.id, title: meta.title, tabs: meta.tabs, kind: 'google_sheet' });
        }
        return;
      }

      const bytes = await downloadDriveFileBytes(wsToken, file.id);
      if (
        file.mimeType.includes('spreadsheetml') ||
        file.mimeType.includes('ms-excel') ||
        /\.(xlsx|xls)$/i.test(file.name)
      ) {
        const parsed = readExcelWorkbook(bytes);
        if (parsed.sheetNames.length === 1) {
          const rows = extractExcelSheetRows(parsed.workbook, parsed.sheetNames[0]);
          if (rows.length === 0) throw new Error('The workbook sheet is empty.');
          onStageImport({ rawRows: rows, fileName: file.name, source: 'drive' });
          onClose();
        } else {
          setPendingWorkbook({ fileName: file.name, parsed, source: 'drive' });
        }
        return;
      }

      const text = new TextDecoder('utf-8').decode(bytes);
      const parsed = parseTabularText(text, { fileName: file.name });
      if (parsed.rawRows.length === 0) throw new Error('This file appears empty.');
      onStageImport({
        rawRows: parsed.rawRows,
        fileName: file.name,
        delimiter: parsed.delimiter,
        source: 'drive',
      });
      onClose();
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        clearWorkspaceToken();
        setWsToken(null);
        setWsUser(null);
      }
      setError(err instanceof Error ? err.message : 'Failed to open file from Google Drive.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadGoogleSheetTab = async (sheetTitle: string) => {
    if (!pendingSheet || !wsToken) return;
    setIsBusy(true);
    setError(null);
    try {
      const rows = await fetchSheetTabRows(wsToken, pendingSheet.id, sheetTitle);
      if (rows.length === 0) throw new Error(`Tab "${sheetTitle}" is empty.`);
      onStageImport({
        rawRows: rows,
        fileName: `${pendingSheet.title}_${sheetTitle}.csv`,
        source: 'sheets',
      });
      onClose();
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        clearWorkspaceToken();
        setWsToken(null);
        setWsUser(null);
      }
      setError(err instanceof Error ? err.message : 'Failed to read sheet tab.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadDirectSheetUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractGoogleSheetId(directSheetUrl);
    if (!id) {
      setError('Paste a valid Google Sheets URL (e.g. https://docs.google.com/spreadsheets/d/...).');
      return;
    }
    setError(null);
    setIsBusy(true);
    try {
      if (wsToken) {
        const meta = await fetchSpreadsheetTabs(wsToken, id);
        if (meta.tabs.length === 1) {
          const rows = await fetchSheetTabRows(wsToken, id, meta.tabs[0].title);
          if (rows.length === 0) throw new Error('The sheet appears empty.');
          onStageImport({ rawRows: rows, fileName: `${meta.title}.csv`, source: 'sheets' });
          onClose();
        } else {
          setPendingSheet({ id, title: meta.title, tabs: meta.tabs, kind: 'google_sheet' });
        }
        return;
      }
      // Fallback: public published CSV export via safe server proxy
      const norm = normalizeConnectorUrl(directSheetUrl);
      const { content } = await proxyFetchConnector(norm.fetchUrl);
      const parsed = parseTabularText(content, { fileName: norm.suggestedFileName });
      if (parsed.rawRows.length === 0) throw new Error('Could not read rows from that sheet URL.');
      onStageImport({
        rawRows: parsed.rawRows,
        fileName: norm.suggestedFileName,
        delimiter: parsed.delimiter,
        source: 'sheets',
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load sheet. If it is private, sign in with Google above.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectWorkbookSheet = (sheetName: string) => {
    if (!pendingWorkbook) return;
    try {
      const rows = extractExcelSheetRows(pendingWorkbook.parsed.workbook, sheetName);
      if (rows.length === 0) throw new Error(`Sheet "${sheetName}" is empty.`);
      onStageImport({
        rawRows: rows,
        fileName: `${pendingWorkbook.fileName} (${sheetName})`,
        source: pendingWorkbook.source,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse worksheet.');
    }
  };

  // Paste live preview
  const pastePreview = useMemo(() => {
    if (!pasteText.trim()) return null;
    try {
      const parsed = parseTabularText(pasteText);
      if (parsed.rawRows.length === 0) return null;
      return {
        ...parsed,
        rowCount: Math.max(0, parsed.rawRows.length - 1),
        colCount: parsed.rawRows[0]?.length ?? 0,
      };
    } catch {
      return null;
    }
  }, [pasteText]);

  const handleImportPaste = () => {
    if (!pastePreview) {
      setError('Paste valid CSV, TSV, Markdown table, or JSON/JSONL data first.');
      return;
    }
    onStageImport({
      rawRows: pastePreview.rawRows,
      fileName: 'pasted_data.csv',
      delimiter: pastePreview.delimiter,
      source: 'paste',
    });
    onClose();
  };

  // GitHub handlers
  const handleBrowseGhRepo = async (repo = ghRepo, path = '') => {
    const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    if (!/^[^/\s]+\/[^/\s]+$/.test(cleanRepo)) {
      setError('Enter a repository in owner/repo format (e.g. mwaskom/seaborn-data).');
      return;
    }
    setError(null);
    setIsGhLoading(true);
    try {
      const apiEndpoint = `https://api.github.com/repos/${cleanRepo}/contents/${path.replace(/^\/+/, '')}`;
      const { content } = await proxyFetchConnector(apiEndpoint, {
        Accept: 'application/vnd.github+json',
      });
      const parsed = JSON.parse(content) as unknown;
      if (!Array.isArray(parsed)) throw new Error('Unexpected GitHub API response.');
      const items = (parsed as GhItem[])
        .filter((item) => item.type === 'dir' || /\.(csv|tsv|json|jsonl|ndjson|txt)$/i.test(item.name))
        .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
      setGhRepo(cleanRepo);
      setGhPath(path);
      setGhItems(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not browse GitHub repository.');
    } finally {
      setIsGhLoading(false);
    }
  };

  const handleLoadGhFileUrl = async (rawUrl: string, fileName?: string) => {
    setError(null);
    setIsBusy(true);
    try {
      const norm = normalizeConnectorUrl(rawUrl);
      const { content } = await proxyFetchConnector(norm.fetchUrl);
      const name = fileName || norm.suggestedFileName;
      const parsed = parseTabularText(content, { fileName: name });
      if (parsed.rawRows.length === 0) throw new Error('The GitHub file appears empty.');
      onStageImport({
        rawRows: parsed.rawRows,
        fileName: name,
        delimiter: parsed.delimiter,
        source: 'github',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch file from GitHub.');
    } finally {
      setIsBusy(false);
    }
  };

  // Hugging Face handlers
  const handleLookupHfSplits = async () => {
    const ds = hfDatasetId.trim();
    if (!ds) return;
    setError(null);
    setIsHfLoading(true);
    try {
      const url = `https://datasets-server.huggingface.co/splits?dataset=${encodeURIComponent(ds)}`;
      const { content } = await proxyFetchConnector(url);
      const data = JSON.parse(content) as { splits?: HfSplit[]; error?: string };
      if (!Array.isArray(data.splits) || data.splits.length === 0) {
        throw new Error(data.error || 'No public tabular splits found for this dataset.');
      }
      setHfSplits(data.splits);
      const first = data.splits[0];
      setHfSelectedSplit(`${first.config}|||${first.split}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not look up Hugging Face dataset splits.');
      setHfSplits([]);
    } finally {
      setIsHfLoading(false);
    }
  };

  const handleLoadHfRows = async () => {
    if (!hfSelectedSplit) return;
    const [config, split] = hfSelectedSplit.split('|||');
    setError(null);
    setIsBusy(true);
    try {
      const limit = Math.max(10, Math.min(100, hfRowLimit));
      const allRecords: unknown[] = [];
      let offset = 0;
      while (allRecords.length < hfRowLimit) {
        const batchLen = Math.min(limit, hfRowLimit - allRecords.length);
        const url = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(hfDatasetId.trim())}&config=${encodeURIComponent(config)}&split=${encodeURIComponent(split)}&offset=${offset}&length=${batchLen}`;
        const { content } = await proxyFetchConnector(url);
        const data = JSON.parse(content) as { rows?: { row?: unknown }[] };
        const batch = Array.isArray(data.rows) ? data.rows.map((r) => r.row).filter(Boolean) : [];
        if (batch.length === 0) break;
        allRecords.push(...batch);
        offset += batch.length;
        if (batch.length < batchLen) break;
      }
      if (allRecords.length === 0) throw new Error('No rows returned for this dataset split.');
      const rawRows = jsonRecordsToRows(allRecords);
      onStageImport({
        rawRows,
        fileName: `${hfDatasetId.trim().replace('/', '_')}_${split}.csv`,
        source: 'huggingface',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rows from Hugging Face.');
    } finally {
      setIsBusy(false);
    }
  };

  // REST API / Dropbox handler
  const handleLoadApiUrl = async (overrideUrl?: string, overrideJsonPath?: string) => {
    const targetUrl = (overrideUrl ?? apiUrl).trim();
    if (!targetUrl) return;
    setError(null);
    setIsBusy(true);
    try {
      const norm = normalizeConnectorUrl(targetUrl);
      const headers: Record<string, string> = {};
      if (apiAuthType === 'bearer' && apiToken.trim()) {
        headers.Authorization = `Bearer ${apiToken.trim()}`;
      } else if (apiAuthType === 'header' && apiHeaderName.trim() && apiToken.trim()) {
        headers[apiHeaderName.trim()] = apiToken.trim();
      }
      const { content } = await proxyFetchConnector(norm.fetchUrl, headers);
      const parsed = parseTabularText(content, {
        fileName: norm.suggestedFileName,
        jsonPath: overrideJsonPath ?? apiJsonPath,
      });
      if (parsed.rawRows.length === 0) {
        throw new Error('The endpoint returned no tabular rows.');
      }
      const source: PendingImport['source'] =
        norm.detectedSource === 'dropbox'
          ? 'dropbox'
          : norm.detectedSource === 'github'
            ? 'github'
            : norm.detectedSource === 'sheets'
              ? 'sheets'
              : 'api';
      onStageImport({
        rawRows: parsed.rawRows,
        fileName: norm.suggestedFileName,
        delimiter: parsed.delimiter,
        source,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch data from endpoint.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Data Connectors</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Import live datasets from Google Drive, Google Sheets, clipboard, GitHub, Hugging Face, Dropbox, or REST APIs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connectors"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Left Rail + Content */}
        <div className="flex-grow min-h-0 flex flex-col md:flex-row overflow-hidden">
          <nav className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50 p-2 flex md:flex-col gap-1 overflow-x-auto">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setError(null);
                  }}
                  className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium text-left transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex-grow min-w-0 overflow-y-auto p-5 text-xs space-y-4">
            {error && (
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-red-50 border border-red-200 text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-grow">{error}</span>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="text-red-500 hover:text-red-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 1. GOOGLE DRIVE & SHEETS */}
            {tab === 'drive' && (
              <div className="space-y-4">
                {pendingSheet ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setPendingSheet(null)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Drive files
                    </button>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{pendingSheet.title}</h3>
                      <p className="text-slate-500 mt-0.5">
                        Choose a sheet tab to import into the workbench:
                      </p>
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                      {pendingSheet.tabs.map((s) => (
                        <button
                          key={s.sheetId}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleLoadGoogleSheetTab(s.title)}
                          className="w-full px-3.5 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between text-left"
                        >
                          <div className="flex items-center gap-2.5">
                            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                            <span className="font-medium text-slate-900">{s.title}</span>
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums flex items-center gap-1">
                            {s.rowCount ? `${s.rowCount}×${s.columnCount}` : ''}
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : pendingWorkbook ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setPendingWorkbook(null)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Drive files
                    </button>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {pendingWorkbook.fileName}
                      </h3>
                      <p className="text-slate-500 mt-0.5">Select an Excel worksheet to import:</p>
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                      {pendingWorkbook.parsed.sheetNames.map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => handleSelectWorkbookSheet(name)}
                          className="w-full px-3.5 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between text-left"
                        >
                          <span className="font-medium text-slate-900">{name}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : isCheckingAuth ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Google connection...</span>
                  </div>
                ) : !wsToken ? (
                  <div className="space-y-5">
                    <div className="p-6 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-col items-center text-center gap-3">
                      <FileSpreadsheet className="w-8 h-8 text-emerald-600" />
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Connect Google Drive & Google Sheets
                        </h3>
                        <p className="text-xs text-slate-600 mt-1 max-w-md">
                          Sign in to browse your private CSV, TSV, JSON, Excel, and Google Sheets files directly inside Aura. Read-only access is requested and tokens stay in memory only.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isSigningIn}
                        onClick={handleGoogleSignIn}
                        className="inline-flex items-center gap-2.5 px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-medium shadow-xs hover:bg-slate-50 disabled:opacity-60 transition-colors"
                      >
                        {isSigningIn ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <GoogleLogo />
                        )}
                        <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
                      </button>
                    </div>

                    <div className="border-t border-slate-200 pt-4">
                      <h4 className="font-semibold text-slate-800 mb-1">
                        Or load a public Google Sheet by URL
                      </h4>
                      <form onSubmit={handleLoadDirectSheetUrl} className="flex gap-2">
                        <input
                          type="url"
                          value={directSheetUrl}
                          onChange={(e) => setDirectSheetUrl(e.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/..."
                          className="flex-grow px-3 py-2 border border-slate-300 rounded-md text-xs"
                        />
                        <button
                          type="submit"
                          disabled={isBusy || !directSheetUrl}
                          className="px-3.5 py-2 bg-slate-900 text-white font-semibold rounded-md hover:bg-slate-800 disabled:bg-slate-300"
                        >
                          {isBusy ? 'Loading...' : 'Load Sheet'}
                        </button>
                      </form>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="text-slate-700">
                        Signed in as{' '}
                        <span className="font-semibold text-slate-900">
                          {wsUser?.email || wsUser?.displayName || 'Google user'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleGoogleSignOut}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                      >
                        <LogOut className="w-3 h-3" />
                        Sign out
                      </button>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        loadDriveFiles(wsToken, driveSearch, driveFilter);
                      }}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <div className="relative flex-grow min-w-[180px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={driveSearch}
                          onChange={(e) => setDriveSearch(e.target.value)}
                          placeholder="Search Drive files..."
                          className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-md"
                        />
                      </div>
                      <select
                        value={driveFilter}
                        onChange={(e) => setDriveFilter(e.target.value as typeof driveFilter)}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                      >
                        <option value="all">All tabular files</option>
                        <option value="sheets">Google Sheets</option>
                        <option value="csv">CSV / TSV</option>
                        <option value="excel">Excel (.xlsx/.xls)</option>
                        <option value="json">JSON</option>
                      </select>
                      <button
                        type="submit"
                        disabled={isDriveFetching}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md bg-white hover:bg-slate-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isDriveFetching ? 'animate-spin' : ''}`}
                        />
                        <span>Refresh</span>
                      </button>
                    </form>

                    {isDriveFetching ? (
                      <div className="space-y-2 py-2">
                        {[1, 2, 3, 4].map((i) => (
                          <div
                            key={i}
                            className="h-10 rounded-md bg-slate-100 animate-pulse border border-slate-200/60"
                          />
                        ))}
                      </div>
                    ) : driveFiles.length === 0 ? (
                      <div className="py-10 text-center text-slate-500 border border-slate-200 rounded-md bg-slate-50/50">
                        No matching CSV, TSV, JSON, Excel, or Google Sheets files found in Drive.
                      </div>
                    ) : (
                      <div className="border border-slate-200 rounded-md divide-y divide-slate-100 max-h-[290px] overflow-y-auto">
                        {driveFiles.map((file) => {
                          const isSheet =
                            file.mimeType === 'application/vnd.google-apps.spreadsheet';
                          const isJson = file.mimeType === 'application/json';
                          return (
                            <button
                              key={file.id}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSelectDriveFile(file)}
                              className="w-full px-3 py-2 bg-white hover:bg-slate-50 flex items-center justify-between gap-3 text-left disabled:opacity-60"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isSheet ? (
                                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : isJson ? (
                                  <FileJson className="w-4 h-4 text-amber-600 shrink-0" />
                                ) : (
                                  <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-900 truncate">
                                    {file.name}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {driveTypeLabel(file.mimeType)} · {formatDate(file.modifiedTime)}
                                  </div>
                                </div>
                              </div>
                              <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                {isSheet ? 'Select' : formatBytes(file.size)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <form
                      onSubmit={handleLoadDirectSheetUrl}
                      className="pt-2 border-t border-slate-100 flex gap-2"
                    >
                      <input
                        type="url"
                        value={directSheetUrl}
                        onChange={(e) => setDirectSheetUrl(e.target.value)}
                        placeholder="Or paste any Google Sheet URL directly..."
                        className="flex-grow px-2.5 py-1.5 border border-slate-200 rounded-md"
                      />
                      <button
                        type="submit"
                        disabled={isBusy || !directSheetUrl}
                        className="px-3 py-1.5 bg-white border border-slate-300 font-medium text-slate-800 rounded-md hover:bg-slate-50 disabled:opacity-50"
                      >
                        Open
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* 2. CLIPBOARD / PASTE DATA */}
            {tab === 'paste' && (
              <div className="space-y-3">
                <p className="text-slate-600">
                  Copy rows straight from <strong>Excel</strong>, <strong>Google Sheets</strong>, a{' '}
                  <strong>Markdown table</strong>, <strong>CSV</strong>, or <strong>JSON / JSONL</strong> and paste below.
                </p>
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={10}
                  placeholder={'name\trole\tsalary\nAda Lovelace\tEngineer\t145000\nAlan Turing\tResearcher\t152000'}
                  className="w-full p-3 font-mono text-[11px] border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-600 tabular-nums">
                    {pastePreview
                      ? `Detected ${pastePreview.formatLabel} · ${pastePreview.rowCount} data rows × ${pastePreview.colCount} columns`
                      : 'Waiting for tabular data...'}
                  </span>
                  <button
                    type="button"
                    disabled={!pastePreview}
                    onClick={handleImportPaste}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
                  >
                    Preview & Import
                  </button>
                </div>
              </div>
            )}

            {/* 3. GITHUB CONNECTOR */}
            {tab === 'github' && (
              <div className="space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleLoadGhFileUrl(ghUrl);
                  }}
                  className="space-y-1.5"
                >
                  <label className="font-semibold text-slate-800 block">
                    Load a GitHub file URL (blob or raw)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={ghUrl}
                      onChange={(e) => setGhUrl(e.target.value)}
                      placeholder="https://github.com/mwaskom/seaborn-data/blob/master/iris.csv"
                      className="flex-grow px-3 py-1.5 border border-slate-300 rounded-md font-mono text-[11px]"
                    />
                    <button
                      type="submit"
                      disabled={isBusy || !ghUrl}
                      className="px-3.5 py-1.5 bg-slate-900 text-white font-semibold rounded-md hover:bg-slate-800 disabled:bg-slate-300"
                    >
                      {isBusy ? 'Loading...' : 'Load'}
                    </button>
                  </div>
                </form>

                <div className="border-t border-slate-200 pt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">Browse public repository</span>
                    {ghPath && (
                      <button
                        type="button"
                        onClick={() => {
                          const parent = ghPath.split('/').slice(0, -1).join('/');
                          handleBrowseGhRepo(ghRepo, parent);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        Up folder
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ghRepo}
                      onChange={(e) => setGhRepo(e.target.value)}
                      placeholder="owner/repo"
                      className="flex-grow px-3 py-1.5 border border-slate-200 rounded-md font-mono"
                    />
                    <button
                      type="button"
                      disabled={isGhLoading}
                      onClick={() => handleBrowseGhRepo(ghRepo, '')}
                      className="px-3.5 py-1.5 bg-white border border-slate-300 text-slate-800 font-medium rounded-md hover:bg-slate-50"
                    >
                      {isGhLoading ? 'Browsing...' : 'Browse'}
                    </button>
                  </div>

                  {ghItems.length > 0 && (
                    <div className="border border-slate-200 rounded-md divide-y divide-slate-100 max-h-56 overflow-y-auto">
                      {ghItems.map((item) => (
                        <button
                          key={item.path}
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (item.type === 'dir') {
                              handleBrowseGhRepo(ghRepo, item.path);
                            } else if (item.download_url) {
                              handleLoadGhFileUrl(item.download_url, item.name);
                            }
                          }}
                          className="w-full px-3 py-2 bg-white hover:bg-slate-50 flex items-center justify-between text-left"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.type === 'dir' ? (
                              <FolderOpen className="w-4 h-4 text-slate-500 shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                            <span className="font-mono text-slate-800 truncate">{item.name}</span>
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {item.type === 'dir' ? 'Folder' : formatBytes(String(item.size))}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. HUGGING FACE DATASETS */}
            {tab === 'huggingface' && (
              <div className="space-y-4">
                <p className="text-slate-600">
                  Fetch real tabular rows directly from any public dataset on the Hugging Face Hub using the Datasets Server API.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={hfDatasetId}
                    onChange={(e) => setHfDatasetId(e.target.value)}
                    placeholder="e.g. scikit-learn/iris"
                    className="flex-grow px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                  <button
                    type="button"
                    disabled={isHfLoading || !hfDatasetId.trim()}
                    onClick={handleLookupHfSplits}
                    className="px-3.5 py-1.5 bg-white border border-slate-300 text-slate-800 font-medium rounded-md hover:bg-slate-50"
                  >
                    {isHfLoading ? 'Looking up...' : 'Find Splits'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {['scikit-learn/iris', 'mstz/titanic', 'ag_news'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setHfDatasetId(preset)}
                      className="px-2 py-1 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                {hfSplits.length > 0 && (
                  <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">Config / Split</span>
                        <select
                          value={hfSelectedSplit}
                          onChange={(e) => setHfSelectedSplit(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white font-mono"
                        >
                          {hfSplits.map((s) => {
                            const key = `${s.config}|||${s.split}`;
                            return (
                              <option key={key} value={key}>
                                {s.config} / {s.split}
                              </option>
                            );
                          })}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">Row limit</span>
                        <select
                          value={hfRowLimit}
                          onChange={(e) => setHfRowLimit(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white tabular-nums"
                        >
                          <option value={100}>100 rows</option>
                          <option value={250}>250 rows</option>
                          <option value={500}>500 rows</option>
                          <option value={1000}>1,000 rows</option>
                        </select>
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleLoadHfRows}
                      className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
                    >
                      {isBusy ? 'Fetching rows...' : 'Load Dataset Sample'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 5. REST API / DROPBOX / OPEN DATA */}
            {tab === 'api' && (
              <div className="space-y-4">
                <p className="text-slate-600">
                  Fetch CSV, TSV, JSON, or JSONL from REST APIs, Socrata/Open Data portals, or Dropbox shared links via our CORS-safe proxy. Credentials are never saved.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {OPEN_DATA_STARTERS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => {
                        setApiUrl(s.url);
                        setApiJsonPath(s.jsonPath);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                    >
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-3">
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-medium text-slate-600">
                      Endpoint URL or Dropbox shared link
                    </span>
                    <input
                      type="url"
                      value={apiUrl}
                      onChange={(e) => setApiUrl(e.target.value)}
                      placeholder="https://api.example.com/v1/records.json or https://www.dropbox.com/..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        JSON array path (optional, e.g. data.items)
                      </span>
                      <input
                        type="text"
                        value={apiJsonPath}
                        onChange={(e) => setApiJsonPath(e.target.value)}
                        placeholder="Auto-detect"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-600">Authentication</span>
                      <select
                        value={apiAuthType}
                        onChange={(e) => setApiAuthType(e.target.value as typeof apiAuthType)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
                      >
                        <option value="none">None (public endpoint)</option>
                        <option value="bearer">Bearer Token</option>
                        <option value="header">Custom API Key Header</option>
                      </select>
                    </label>
                  </div>

                  {apiAuthType !== 'none' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {apiAuthType === 'header' && (
                        <label className="space-y-1">
                          <span className="text-[11px] font-medium text-slate-600">Header name</span>
                          <select
                            value={apiHeaderName}
                            onChange={(e) => setApiHeaderName(e.target.value)}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-white font-mono"
                          >
                            <option value="X-API-Key">X-API-Key</option>
                            <option value="Api-Key">Api-Key</option>
                            <option value="X-App-Token">X-App-Token</option>
                          </select>
                        </label>
                      )}
                      <label
                        className={`space-y-1 ${apiAuthType === 'header' ? 'sm:col-span-2' : 'sm:col-span-3'}`}
                      >
                        <span className="text-[11px] font-medium text-slate-600">
                          {apiAuthType === 'bearer' ? 'Bearer token' : 'API key value'} (in-memory only)
                        </span>
                        <input
                          type="password"
                          value={apiToken}
                          onChange={(e) => setApiToken(e.target.value)}
                          placeholder="Paste token for this request..."
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                        />
                      </label>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={isBusy || !apiUrl.trim()}
                      onClick={() => handleLoadApiUrl()}
                      className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300"
                    >
                      {isBusy ? 'Fetching...' : 'Fetch & Preview'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DataConnectorsModal;
