import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Cloud,
  CloudUpload,
  GitMerge,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { WorkspaceState } from '../types/workspace';
import {
  createDriveBackup,
  deleteDriveBackup,
  downloadDriveBackup,
  DriveAuthError,
  DriveBackupFile,
  findDriveSyncFile,
  getCachedDriveToken,
  getCurrentDriveUser,
  googleSignInForDrive,
  initDriveAuth,
  listDriveBackups,
  mergeWorkspaces,
  pushDriveSyncFile,
  signOutDrive,
  updateDriveBackup,
} from '../utils/googleDriveBackup';
import { getLastLocalModifiedAt } from '../utils/storage';

interface GoogleDriveBackupCardProps {
  workspace: WorkspaceState;
  onRestoreWorkspace: (state: WorkspaceState) => void;
}

type PendingDriveAction =
  | { kind: 'overwrite'; file: DriveBackupFile }
  | { kind: 'restore'; file: DriveBackupFile }
  | { kind: 'delete'; file: DriveBackupFile }
  | { kind: 'sync-push'; syncFile: DriveBackupFile | null }
  | { kind: 'sync-pull'; syncFile: DriveBackupFile }
  | { kind: 'sync-merge'; syncFile: DriveBackupFile | null };

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Unknown';
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function formatSize(bytesStr?: string): string {
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const GoogleDriveBackupCard: React.FC<GoogleDriveBackupCardProps> = ({
  workspace,
  onRestoreWorkspace,
}) => {
  const [user, setUser] = useState<User | null>(() => getCurrentDriveUser());
  const [token, setToken] = useState<string | null>(() => getCachedDriveToken());
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [syncFile, setSyncFile] = useState<DriveBackupFile | null>(null);
  const [files, setFiles] = useState<DriveBackupFile[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isSavingNew, setIsSavingNew] = useState(false);
  const [isExecutingAction, setIsExecutingAction] = useState(false);

  const [pendingAction, setPendingAction] = useState<PendingDriveAction | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const localModifiedAt = getLastLocalModifiedAt();

  const loadDriveState = useCallback(async (accessToken: string) => {
    setIsLoadingFiles(true);
    setErrorMsg(null);
    try {
      const [foundSync, list] = await Promise.all([
        findDriveSyncFile(accessToken),
        listDriveBackups(accessToken),
      ]);
      setSyncFile(foundSync);
      setFiles(list);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setToken(null);
        setUser(null);
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to load backups from Google Drive.'
        );
      }
    } finally {
      setIsLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (token) {
      void loadDriveState(token);
    }
  }, [token, loadDriveState]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const result = await googleSignInForDrive();
      setUser(result.user);
      setToken(result.accessToken);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutDrive();
    setUser(null);
    setToken(null);
    setSyncFile(null);
    setFiles([]);
    setPendingAction(null);
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleCreateNewBackup = async () => {
    if (!token) return;
    setIsSavingNew(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const created = await createDriveBackup(token, workspace);
      setFiles((prev) => [created, ...prev]);
      setFeedback(`Saved snapshot "${created.name}" to Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setToken(null);
        setUser(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Could not save backup to Google Drive.');
    } finally {
      setIsSavingNew(false);
    }
  };

  const handlePushSyncImmediate = async () => {
    if (!token) return;
    if (syncFile) {
      setPendingAction({ kind: 'sync-push', syncFile });
      return;
    }
    setIsExecutingAction(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const created = await pushDriveSyncFile(token, workspace);
      setSyncFile(created);
      setFeedback('Created shared Google Drive sync file (foliokeep-sync.json).');
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setToken(null);
        setUser(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to push sync file.');
    } finally {
      setIsExecutingAction(false);
    }
  };

  const handleConfirmPendingAction = async () => {
    if (!token || !pendingAction) return;
    setIsExecutingAction(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      if (pendingAction.kind === 'sync-push') {
        const updated = await pushDriveSyncFile(
          token,
          workspace,
          pendingAction.syncFile?.id
        );
        setSyncFile(updated);
        setFeedback('Pushed this device’s notes to Google Drive sync.');
      } else if (pendingAction.kind === 'sync-pull') {
        const remote = await downloadDriveBackup(token, pendingAction.syncFile.id);
        onRestoreWorkspace(remote);
        setFeedback('Pulled latest synced notes from Google Drive to this device.');
      } else if (pendingAction.kind === 'sync-merge') {
        if (pendingAction.syncFile) {
          const remote = await downloadDriveBackup(token, pendingAction.syncFile.id);
          const merged = mergeWorkspaces(workspace, remote);
          onRestoreWorkspace(merged);
          const updated = await pushDriveSyncFile(token, merged, pendingAction.syncFile.id);
          setSyncFile(updated);
          setFeedback('Merged Android/PC changes and updated Google Drive sync.');
        } else {
          const created = await pushDriveSyncFile(token, workspace);
          setSyncFile(created);
          setFeedback('Created shared Google Drive sync file.');
        }
      } else if (pendingAction.kind === 'overwrite') {
        const updated = await updateDriveBackup(token, pendingAction.file.id, workspace);
        setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        setFeedback(`Updated "${updated.name}" in Google Drive.`);
      } else if (pendingAction.kind === 'restore') {
        const restored = await downloadDriveBackup(token, pendingAction.file.id);
        onRestoreWorkspace(restored);
        setFeedback(`Restored workspace from "${pendingAction.file.name}".`);
      } else if (pendingAction.kind === 'delete') {
        await deleteDriveBackup(token, pendingAction.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== pendingAction.file.id));
        setFeedback(`Deleted "${pendingAction.file.name}" from Google Drive.`);
      }
      setPendingAction(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setToken(null);
        setUser(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive operation failed.');
    } finally {
      setIsExecutingAction(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center shrink-0 mt-0.5">
            <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Google Drive Sync & Backup
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Sync notes between Android and PC via a shared Drive file, or save point-in-time snapshots.
            </p>
          </div>
        </div>

        {token && user && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 shrink-0"
          >
            <LogOut className="w-3 h-3" />
            <span>Sign out</span>
          </button>
        )}
      </div>

      {isCheckingAuth ? (
        <div className="py-3 text-xs text-slate-500 dark:text-slate-400">
          Checking Google Drive connection...
        </div>
      ) : !token || !user ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Sign in with the same Google account on your Android phone and PC to synchronize or back up your workspace through Google Drive.
          </p>

          <button
            type="button"
            disabled={isSigningIn}
            onClick={() => void handleSignIn()}
            className="inline-flex items-center gap-2.5 h-10 px-4 rounded-md border border-[#747775] bg-white hover:bg-[#f8f9fa] active:bg-[#f1f3f4] text-[#1f1f1f] text-sm font-medium shadow-xs transition-colors disabled:opacity-60"
          >
            <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 48 48" aria-hidden="true">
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
              <path fill="none" d="M0 0h48v48H0z" />
            </svg>
            <span>{isSigningIn ? 'Connecting...' : 'Sign in with Google'}</span>
          </button>

          {errorMsg && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300 truncate">
              Signed in as{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {user.email || user.displayName}
              </strong>
            </span>
            <button
              type="button"
              disabled={isLoadingFiles}
              onClick={() => void loadDriveState(token)}
              className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingFiles ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {/* Cross-Device Sync Panel (Android <-> PC) */}
          <div className="rounded-lg border border-sky-200 dark:border-sky-900/70 bg-sky-50/50 dark:bg-sky-950/25 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Cross-Device Sync (Android ↔ PC)
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono-nums mt-0.5">
                  Drive sync:{' '}
                  {syncFile ? formatDateTime(syncFile.modifiedTime) : 'Not created yet'} · Local:{' '}
                  {formatDateTime(localModifiedAt)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isExecutingAction || isLoadingFiles}
                onClick={() =>
                  setPendingAction({ kind: 'sync-merge', syncFile })
                }
                className="h-8 px-3 rounded-lg bg-sky-600 dark:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>Smart Merge Sync</span>
              </button>

              <button
                type="button"
                disabled={isExecutingAction || isLoadingFiles}
                onClick={() => void handlePushSyncImmediate()}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" />
                <span>Push Local → Drive</span>
              </button>

              <button
                type="button"
                disabled={!syncFile || isExecutingAction || isLoadingFiles}
                onClick={() => {
                  if (syncFile) setPendingAction({ kind: 'sync-pull', syncFile });
                }}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Pull Drive → Device</span>
              </button>
            </div>
          </div>

          {/* Explicit Confirmation Dialog for Mutating / Destructive Operations */}
          {pendingAction && (
            <div
              role="alertdialog"
              aria-modal="false"
              className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-3 space-y-2.5"
            >
              <div className="text-xs font-semibold text-amber-950 dark:text-amber-100">
                {pendingAction.kind === 'sync-push' &&
                  'Overwrite Google Drive sync file with this device’s notes?'}
                {pendingAction.kind === 'sync-pull' &&
                  'Replace this device’s notes with the Google Drive sync file?'}
                {pendingAction.kind === 'sync-merge' &&
                  (pendingAction.syncFile
                    ? 'Merge local and Google Drive notes and update both?'
                    : 'Create shared Google Drive sync file from this device?')}
                {pendingAction.kind === 'overwrite' &&
                  `Overwrite "${pendingAction.file.name}" on Google Drive?`}
                {pendingAction.kind === 'restore' &&
                  `Restore workspace from "${pendingAction.file.name}"?`}
                {pendingAction.kind === 'delete' &&
                  `Delete "${pendingAction.file.name}" from Google Drive?`}
              </div>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
                {pendingAction.kind === 'sync-push' &&
                  'The shared sync file (foliokeep-sync.json) in Google Drive will be updated to match this device.'}
                {pendingAction.kind === 'sync-pull' &&
                  'Your current local notebooks, sections, notes, and custom lists on this device will be replaced with the version from Google Drive.'}
                {pendingAction.kind === 'sync-merge' &&
                  (pendingAction.syncFile
                    ? 'Combines items, notes, and notebooks from both this device and Google Drive (keeping the newest edits) and saves the merged result to both.'
                    : 'Uploads your current workspace to foliokeep-sync.json in Google Drive so your other devices can sync with it.')}
                {pendingAction.kind === 'overwrite' &&
                  'This will replace the contents of the existing backup file in Google Drive with your current local workspace.'}
                {pendingAction.kind === 'restore' &&
                  'This will replace all current local notebooks, sections, notes, and custom lists with the data from this Google Drive backup.'}
                {pendingAction.kind === 'delete' &&
                  'This backup file will be permanently removed from your Google Drive.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isExecutingAction}
                  onClick={() => void handleConfirmPendingAction()}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold text-white disabled:opacity-50 ${
                    pendingAction.kind === 'delete'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:opacity-90'
                  }`}
                >
                  {isExecutingAction ? 'Working...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  disabled={isExecutingAction}
                  onClick={() => setPendingAction(null)}
                  className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-700 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Point-in-time Backup Snapshots */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Snapshot Backups
              </span>
              <button
                type="button"
                disabled={isSavingNew}
                onClick={() => void handleCreateNewBackup()}
                className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>{isSavingNew ? 'Saving...' : 'Save New Snapshot'}</span>
              </button>
            </div>

            {isLoadingFiles ? (
              <div className="space-y-2">
                <div className="h-11 rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
              </div>
            ) : files.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-3 text-center text-xs text-slate-500 dark:text-slate-400">
                No snapshot backups found in Google Drive yet.
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto">
                {files.map((file) => (
                  <div
                    key={file.id}
                    className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {file.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-nums">
                        {[formatDateTime(file.modifiedTime), formatSize(file.size)]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPendingAction({ kind: 'restore', file })}
                        className="h-7 px-2.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAction({ kind: 'overwrite', file })}
                        className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Overwrite
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${file.name}`}
                        onClick={() => setPendingAction({ kind: 'delete', file })}
                        className="h-7 w-7 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {feedback && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {feedback}
            </p>
          )}
          {errorMsg && (
            <div className="flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-400">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => void loadDriveState(token)}
                className="font-semibold underline shrink-0"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
