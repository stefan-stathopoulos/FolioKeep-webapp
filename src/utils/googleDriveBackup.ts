import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { WorkspaceState } from '../types/workspace';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

// In-memory token cache only (never stored in localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export class DriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleSignInForDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentDriveUser(): User | null {
  return cachedAccessToken ? auth.currentUser : null;
}

export async function signOutDrive(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthError('Google Drive session expired. Please sign in again.');
  }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) detail = errJson.error.message;
    } catch {
      // ignore JSON parse error
    }
    throw new Error(detail);
  }
  return res;
}

export async function listDriveBackups(accessToken: string): Promise<DriveBackupFile[]> {
  const query = "name contains 'foliokeep-backup' and mimeType='application/json' and trashed = false";
  const url =
    `https://www.googleapis.com/drive/v3/files` +
    `?q=${encodeURIComponent(query)}` +
    `&fields=${encodeURIComponent('files(id,name,modifiedTime,size)')}` +
    `&orderBy=${encodeURIComponent('modifiedTime desc')}` +
    `&pageSize=20`;

  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return Array.isArray(data.files) ? data.files : [];
}

function makeBackupFilename(): string {
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `foliokeep-backup-${date}_${hh}-${mm}.json`;
}

export async function createDriveBackup(
  accessToken: string,
  workspace: WorkspaceState
): Promise<DriveBackupFile> {
  const filename = makeBackupFilename();
  const metadata = {
    name: filename,
    mimeType: 'application/json',
    description: 'FolioKeep notes, notebooks, and lists backup',
  };

  const boundary = `foliokeep_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(workspace, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  return (await res.json()) as DriveBackupFile;
}

export async function updateDriveBackup(
  accessToken: string,
  fileId: string,
  workspace: WorkspaceState
): Promise<DriveBackupFile> {
  const res = await driveFetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,modifiedTime,size`,
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(workspace, null, 2),
    }
  );

  return (await res.json()) as DriveBackupFile;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<WorkspaceState> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );

  const parsed = (await res.json()) as WorkspaceState;
  if (!parsed || !Array.isArray(parsed.notebooks) || !Array.isArray(parsed.sections)) {
    throw new Error('The selected Google Drive file is not a valid FolioKeep backup.');
  }
  return parsed;
}

export async function deleteDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export const SYNC_FILENAME = 'foliokeep-sync.json';

export async function findDriveSyncFile(accessToken: string): Promise<DriveBackupFile | null> {
  const query = `name = '${SYNC_FILENAME}' and mimeType='application/json' and trashed = false`;
  const url =
    `https://www.googleapis.com/drive/v3/files` +
    `?q=${encodeURIComponent(query)}` +
    `&fields=${encodeURIComponent('files(id,name,modifiedTime,size)')}` +
    `&orderBy=${encodeURIComponent('modifiedTime desc')}` +
    `&pageSize=1`;

  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return Array.isArray(data.files) && data.files.length > 0 ? data.files[0] : null;
}

export async function pushDriveSyncFile(
  accessToken: string,
  workspace: WorkspaceState,
  existingFileId?: string
): Promise<DriveBackupFile> {
  if (existingFileId) {
    return updateDriveBackup(accessToken, existingFileId, workspace);
  }

  const metadata = {
    name: SYNC_FILENAME,
    mimeType: 'application/json',
    description: 'FolioKeep cross-device sync workspace',
  };

  const boundary = `foliokeep_sync_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(workspace, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  return (await res.json()) as DriveBackupFile;
}

function pickNewer<T extends { updatedAt?: string }>(localItem: T, remoteItem: T): T {
  const lt = Date.parse(localItem.updatedAt ?? '') || 0;
  const rt = Date.parse(remoteItem.updatedAt ?? '') || 0;
  return rt > lt ? remoteItem : localItem;
}

export function mergeWorkspaces(local: WorkspaceState, remote: WorkspaceState): WorkspaceState {
  const epoch = new Date(0).toISOString();

  const folderMap = new Map(remote.folders.map((f) => [f.id, f]));
  for (const f of local.folders) {
    const existing = folderMap.get(f.id);
    folderMap.set(f.id, existing ? pickNewer(f, existing) : f);
  }

  const notebookMap = new Map(remote.notebooks.map((n) => [n.id, n]));
  for (const n of local.notebooks) {
    const existing = notebookMap.get(n.id);
    notebookMap.set(n.id, existing ? pickNewer(n, existing) : n);
  }

  const validNotebookIds = new Set(notebookMap.keys());
  const sectionMap = new Map(
    remote.sections.filter((s) => validNotebookIds.has(s.notebookId)).map((s) => [s.id, s])
  );
  for (const s of local.sections) {
    if (!validNotebookIds.has(s.notebookId)) continue;
    const existing = sectionMap.get(s.id);
    sectionMap.set(s.id, existing ? pickNewer(s, existing) : s);
  }

  const validSectionIds = new Set(sectionMap.keys());
  const itemMap = new Map(
    remote.items.filter((i) => validSectionIds.has(i.sectionId)).map((i) => [i.id, i])
  );
  for (const it of local.items) {
    if (!validSectionIds.has(it.sectionId)) continue;
    const existing = itemMap.get(it.id);
    itemMap.set(it.id, existing ? pickNewer(it, existing) : it);
  }

  const noteMap = new Map(remote.notes.map((n) => [n.id, n]));
  for (const note of local.notes) {
    const existing = noteMap.get(note.id);
    if (!existing) {
      noteMap.set(note.id, note);
    } else {
      const winner = pickNewer(note, existing);
      const other = winner === note ? existing : note;
      const lineMap = new Map(
        other.lines.map((l) => [l.id, { ...l, updatedAt: l.updatedAt || other.updatedAt || epoch }])
      );
      for (const l of winner.lines) {
        const normalizedLocalLine = { ...l, updatedAt: l.updatedAt || winner.updatedAt || epoch };
        const existingLine = lineMap.get(l.id);
        lineMap.set(
          l.id,
          existingLine ? pickNewer(normalizedLocalLine, existingLine) : normalizedLocalLine
        );
      }
      noteMap.set(note.id, {
        ...winner,
        lines: Array.from(lineMap.values()).sort((a, b) => a.order - b.order),
      });
    }
  }

  const customListMap = new Map(remote.customLists.map((cl) => [cl.id, cl]));
  for (const cl of local.customLists) {
    const existing = customListMap.get(cl.id);
    customListMap.set(cl.id, existing ? pickNewer(cl, existing) : cl);
  }

  return {
    version: Math.max(local.version ?? 1, remote.version ?? 1),
    folders: Array.from(folderMap.values())
      .map((f) => ({ ...f, updatedAt: f.updatedAt || epoch }))
      .sort((a, b) => a.order - b.order),
    notebooks: Array.from(notebookMap.values())
      .map((nb) => ({ ...nb, updatedAt: nb.updatedAt || epoch }))
      .sort((a, b) => a.order - b.order),
    sections: Array.from(sectionMap.values())
      .map((s) => ({ ...s, updatedAt: s.updatedAt || epoch }))
      .sort((a, b) => a.order - b.order),
    items: Array.from(itemMap.values())
      .map((it) => ({ ...it, updatedAt: it.updatedAt || epoch }))
      .sort((a, b) => a.order - b.order),
    notes: Array.from(noteMap.values())
      .map((n) => ({
        ...n,
        updatedAt: n.updatedAt || epoch,
        lines: n.lines.map((l) => ({ ...l, updatedAt: l.updatedAt || n.updatedAt || epoch })),
      }))
      .sort((a, b) => a.order - b.order),
    customLists: Array.from(customListMap.values())
      .map((cl) => ({ ...cl, updatedAt: cl.updatedAt || cl.createdAt || epoch }))
      .sort((a, b) => a.order - b.order),
  };
}

export type DriveImportResult =
  | {
      kind: 'text';
      source: 'docs' | 'keep';
      title: string;
      text: string;
    }
  | {
      kind: 'file';
      source: 'word' | 'excel';
      title: string;
      file: File;
    };

const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function stripKnownExtension(name: string): string {
  return (
    name.replace(/\.(json|html|htm|docx|doc|xlsx|xls|csv|txt|md)$/i, '').trim() ||
    'Imported Document'
  );
}

export async function downloadDriveFileForImport(
  accessToken: string,
  fileId: string,
  mimeType: string,
  fileName: string
): Promise<DriveImportResult> {
  const safeName = fileName?.trim() || 'Google Drive Document';
  const title = stripKnownExtension(safeName);
  const nameLower = safeName.toLowerCase();

  // Google Doc -> export as HTML
  if (mimeType === GOOGLE_DOC_MIME) {
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent('text/html')}`,
      accessToken
    );
    const html = await res.text();
    return { kind: 'text', source: 'docs', title, text: html };
  }

  // Google Sheet -> export as .xlsx for the Excel parser
  if (mimeType === GOOGLE_SHEET_MIME) {
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(XLSX_MIME)}`,
      accessToken
    );
    const blob = await res.blob();
    const outName = nameLower.endsWith('.xlsx') ? safeName : `${title}.xlsx`;
    const file = new File([blob], outName, { type: XLSX_MIME });
    return { kind: 'file', source: 'excel', title, file };
  }

  // Reject other native Google Workspace types (folders, Slides, Forms, etc.)
  if (mimeType.startsWith('application/vnd.google-apps.')) {
    throw new Error(
      'Unsupported Google Drive item type. Please choose a Google Doc, Google Sheet, Word, Excel, CSV, HTML, JSON, or text file.'
    );
  }

  // Regular uploaded Excel / CSV
  if (
    nameLower.endsWith('.xlsx') ||
    nameLower.endsWith('.xls') ||
    nameLower.endsWith('.csv') ||
    mimeType === XLSX_MIME ||
    mimeType === 'application/vnd.ms-excel' ||
    mimeType === 'text/csv'
  ) {
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      accessToken
    );
    const blob = await res.blob();
    const file = new File([blob], safeName, { type: blob.type || mimeType || XLSX_MIME });
    return { kind: 'file', source: 'excel', title, file };
  }

  // Regular uploaded Word document
  if (
    nameLower.endsWith('.docx') ||
    nameLower.endsWith('.doc') ||
    mimeType === DOCX_MIME ||
    mimeType === 'application/msword'
  ) {
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      accessToken
    );
    const blob = await res.blob();
    const file = new File([blob], safeName, { type: blob.type || mimeType || DOCX_MIME });
    return { kind: 'file', source: 'word', title, file };
  }

  // JSON / HTML / Markdown / Plain Text
  if (
    nameLower.endsWith('.json') ||
    nameLower.endsWith('.html') ||
    nameLower.endsWith('.htm') ||
    nameLower.endsWith('.txt') ||
    nameLower.endsWith('.md') ||
    mimeType.startsWith('text/') ||
    mimeType === 'application/json'
  ) {
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      accessToken
    );
    const text = await res.text();
    const source = nameLower.endsWith('.json') || mimeType === 'application/json' ? 'keep' : 'docs';
    return { kind: 'text', source, title, text };
  }

  throw new Error(
    'Unsupported file format. Please choose a Google Doc, Google Sheet, Word (.docx/.doc), Excel (.xlsx/.xls/.csv), HTML, JSON, or text file.'
  );
}
