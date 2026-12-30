import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));

// Strictly in-memory token cache (never stored in localStorage or sessionStorage).
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export const initGoogleWorkspaceAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const signInWithGoogleWorkspace = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in completed, but no access token was returned. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getWorkspaceAccessToken = (): string | null => cachedAccessToken;
export const getWorkspaceCurrentUser = (): User | null =>
  cachedAccessToken ? auth.currentUser : null;

export const signOutGoogleWorkspace = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};

export const clearWorkspaceToken = (): void => {
  cachedAccessToken = null;
};

/* ============================================
 * Google Drive v3 & Sheets v4 Client Helpers
 * ============================================ */

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  owners?: { displayName?: string; emailAddress?: string }[];
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount?: number;
  columnCount?: number;
}

export class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkspaceAuthError';
    this.status = status;
  }
}

const SUPPORTED_DRIVE_MIME_TYPES = [
  'application/vnd.google-apps.spreadsheet',
  'text/csv',
  'text/tab-separated-values',
  'application/csv',
  'application/json',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];

export async function listDriveTabularFiles(
  accessToken: string,
  options: { query?: string; filterType?: 'all' | 'sheets' | 'csv' | 'excel' | 'json' } = {}
): Promise<DriveFileEntry[]> {
  const { query = '', filterType = 'all' } = options;

  let mimeClause: string;
  if (filterType === 'sheets') {
    mimeClause = `mimeType = 'application/vnd.google-apps.spreadsheet'`;
  } else if (filterType === 'csv') {
    mimeClause = `(mimeType = 'text/csv' or mimeType = 'text/tab-separated-values' or mimeType = 'application/csv')`;
  } else if (filterType === 'excel') {
    mimeClause = `(mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType = 'application/vnd.ms-excel')`;
  } else if (filterType === 'json') {
    mimeClause = `mimeType = 'application/json'`;
  } else {
    mimeClause = `(${SUPPORTED_DRIVE_MIME_TYPES.map((m) => `mimeType = '${m}'`).join(' or ')})`;
  }

  const safeQuery = query.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const nameClause = safeQuery ? ` and name contains '${safeQuery}'` : '';
  const q = `trashed = false and ${mimeClause}${nameClause}`;

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', q);
  url.searchParams.set('pageSize', '40');
  url.searchParams.set('orderBy', 'modifiedTime desc');
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set('includeItemsFromAllDrives', 'true');
  url.searchParams.set('fields', 'files(id,name,mimeType,modifiedTime,size,owners(displayName,emailAddress))');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError('Google Drive session expired or permission denied. Please sign in again.', res.status);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Could not list Google Drive files (${res.status}): ${body.slice(0, 160)}`);
  }

  const data = (await res.json()) as { files?: DriveFileEntry[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function downloadDriveFileBytes(
  accessToken: string,
  fileId: string
): Promise<ArrayBuffer> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError('Google Drive session expired. Please sign in again.', res.status);
  }
  if (!res.ok) {
    throw new Error(`Failed to download file from Google Drive (HTTP ${res.status}).`);
  }
  return res.arrayBuffer();
}

export async function fetchSpreadsheetTabs(
  accessToken: string,
  spreadsheetId: string
): Promise<{ title: string; tabs: SheetTabInfo[] }> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError('Google Sheets session expired or access denied. Please sign in again.', res.status);
  }
  if (!res.ok) {
    throw new Error(`Could not read spreadsheet metadata (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    properties?: { title?: string };
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  };

  const tabs: SheetTabInfo[] = (data.sheets ?? []).map((s, idx) => ({
    sheetId: s.properties?.sheetId ?? idx,
    title: s.properties?.title ?? `Sheet ${idx + 1}`,
    rowCount: s.properties?.gridProperties?.rowCount,
    columnCount: s.properties?.gridProperties?.columnCount,
  }));

  return {
    title: data.properties?.title ?? 'Google Sheet',
    tabs,
  };
}

export async function fetchSheetTabRows(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const escapedTitle = sheetTitle.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTitle}'`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}?valueRenderOption=FORMATTED_VALUE`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError('Google Sheets session expired. Please sign in again.', res.status);
  }
  if (!res.ok) {
    throw new Error(`Failed to load tab "${sheetTitle}" (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { values?: unknown[][] };
  const rawValues = Array.isArray(data.values) ? data.values : [];
  if (rawValues.length === 0) return [];

  let maxCols = 0;
  rawValues.forEach((r) => {
    if (Array.isArray(r) && r.length > maxCols) maxCols = r.length;
  });

  return rawValues.map((row) =>
    Array.from({ length: maxCols }, (_, i) => {
      const cell = Array.isArray(row) ? row[i] : '';
      return cell === null || cell === undefined ? '' : String(cell);
    })
  );
}
