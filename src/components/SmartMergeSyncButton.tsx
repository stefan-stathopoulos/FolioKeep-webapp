import React, { useState } from 'react';
import { GitMerge, RefreshCw, X } from 'lucide-react';
import { WorkspaceState } from '../types/workspace';
import {
  downloadDriveBackup,
  DriveAuthError,
  DriveBackupFile,
  findDriveSyncFile,
  getCachedDriveToken,
  googleSignInForDrive,
  mergeWorkspaces,
  pushDriveSyncFile,
} from '../utils/googleDriveBackup';
import { getLastLocalModifiedAt } from '../utils/storage';

interface SmartMergeSyncButtonProps {
  workspace: WorkspaceState;
  onApplyMergedWorkspace: (merged: WorkspaceState, message: string) => void;
}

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

export const SmartMergeSyncButton: React.FC<SmartMergeSyncButtonProps> = ({
  workspace,
  onApplyMergedWorkspace,
}) => {
  const [isChecking, setIsChecking] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [pendingSyncFile, setPendingSyncFile] = useState<DriveBackupFile | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleStartSync = async () => {
    setErrorMsg(null);
    setIsChecking(true);

    try {
      let token = getCachedDriveToken();
      if (!token) {
        const auth = await googleSignInForDrive();
        token = auth.accessToken;
      }

      const existing = await findDriveSyncFile(token);
      if (!existing) {
        await pushDriveSyncFile(token, workspace);
        onApplyMergedWorkspace(workspace, 'Synced notes to Google Drive (foliokeep-sync.json)');
        return;
      }

      setPendingSyncFile(existing);
      setConfirmOpen(true);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setErrorMsg(err.message);
        setConfirmOpen(true);
      } else {
        const msg = err instanceof Error ? err.message : 'Google Drive sync failed.';
        setErrorMsg(msg);
        setConfirmOpen(true);
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleConfirmMerge = async () => {
    setIsMerging(true);
    setErrorMsg(null);

    try {
      let token = getCachedDriveToken();
      if (!token) {
        const auth = await googleSignInForDrive();
        token = auth.accessToken;
      }

      const syncTarget = pendingSyncFile ?? (await findDriveSyncFile(token));
      if (!syncTarget) {
        await pushDriveSyncFile(token, workspace);
        setConfirmOpen(false);
        setPendingSyncFile(null);
        onApplyMergedWorkspace(workspace, 'Synced notes to Google Drive');
        return;
      }

      const remote = await downloadDriveBackup(token, syncTarget.id);
      const merged = mergeWorkspaces(workspace, remote);
      await pushDriveSyncFile(token, merged, syncTarget.id);

      setConfirmOpen(false);
      setPendingSyncFile(null);
      onApplyMergedWorkspace(merged, 'Smart Merge Sync complete');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not complete Smart Merge Sync.'
      );
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={isChecking || isMerging}
        onClick={() => void handleStartSync()}
        className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
      >
        {isChecking || isMerging ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <GitMerge className="w-3.5 h-3.5" />
        )}
        <span>{isChecking ? 'Connecting...' : 'Smart Merge Sync'}</span>
      </button>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => {
              if (!isMerging) {
                setConfirmOpen(false);
                setErrorMsg(null);
              }
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Smart Merge Sync"
            className="relative w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {errorMsg && !pendingSyncFile
                  ? 'Google Drive Sync'
                  : 'Merge & Sync with Google Drive?'}
              </h3>
              <button
                type="button"
                disabled={isMerging}
                onClick={() => {
                  setConfirmOpen(false);
                  setErrorMsg(null);
                }}
                aria-label="Close"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingSyncFile && (
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  This will merge your current local notes with{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {pendingSyncFile.name}
                  </strong>{' '}
                  (keeping the newest edits from both devices) and update both this device and Google Drive.
                </p>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 font-mono-nums text-[11px] space-y-1">
                  <div>Google Drive: {formatDateTime(pendingSyncFile.modifiedTime)}</div>
                  <div>This Device: {formatDateTime(getLastLocalModifiedAt())}</div>
                </div>
              </div>
            )}

            {errorMsg && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isMerging}
                onClick={() => {
                  setConfirmOpen(false);
                  setErrorMsg(null);
                }}
                className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMerging}
                onClick={() => void handleConfirmMerge()}
                className="h-9 px-4 rounded-lg bg-sky-600 dark:bg-sky-500 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>{isMerging ? 'Syncing...' : 'Confirm Sync'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
