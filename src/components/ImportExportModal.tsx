import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { WorkspaceState } from '../types/workspace';
import { SECTION_COLORS } from '../utils/colors';
import {
  buildExportModel,
  copyRichHtmlToClipboard,
  downloadTextFile,
  ExportScope,
  generateGoogleDocsHtml,
  generateKeepJson,
  generateKeepText,
  ParsedImportBundle,
  parseImportText,
} from '../utils/importExport';
import {
  downloadBlobFile,
  exportToExcelBlob,
  exportToWordBlob,
  parseExcelFile,
  parseWordFile,
} from '../utils/officeImportExport';
import {
  downloadDriveFileForImport,
  DriveAuthError,
  getCachedDriveToken,
  googleSignInForDrive,
} from '../utils/googleDriveBackup';
import { openGoogleDrivePicker } from '../utils/googlePicker';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';

interface ImportExportModalProps {
  open: boolean;
  initialTab: 'import' | 'export' | 'backup';
  initialExportScope?: ExportScope;
  workspace: WorkspaceState;
  onClose: () => void;
  onImportBundle: (params: {
    bundle: ParsedImportBundle;
    destinationMode: 'new-notebook' | 'existing-notebook' | 'quick-notes';
    folderId: string | null;
    existingNotebookId: string;
    customNotebookTitle: string;
  }) => void;
  onRestoreWorkspace: (state: WorkspaceState) => void;
  onResetToSample: () => void;
}

type ImportSourceType = 'keep' | 'docs' | 'word' | 'excel';

const SAMPLE_KEEP_INPUT = `## Dairies (Blue)
[ ] Cheese 1.38€
[x] Eggs 0.2€

## Drinks (Red)
[x] Wine 10€
[ ] Coca Cola 1.5€`;

const SAMPLE_DOCS_HTML = `<h1>Weekend Market</h1>
<h2>Produce (Sage)</h2>
<ul>
  <li>[x] Cherry tomatoes</li>
  <li>[ ] Fresh basil</li>
</ul>
<h2>Bakery (Amber)</h2>
<ul>
  <li>[x] Sourdough loaf</li>
</ul>`;

const SAMPLE_EXCEL_TSV = `Section\tColor\tItem\tStatus
Dairies\tblue\tCheese 1.38€\tUnchecked
Dairies\tblue\tEggs 0.2€\tChecked
Drinks\tred\tWine 10€\tChecked
Drinks\tred\tCoca Cola 1.5€\tUnchecked`;

function toSafeSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'foliokeep-export'
  );
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  open,
  initialTab,
  initialExportScope,
  workspace,
  onClose,
  onImportBundle,
  onRestoreWorkspace,
  onResetToSample,
}) => {
  const [tab, setTab] = useState<'import' | 'export' | 'backup'>(initialTab);

  // Import state
  const [importSource, setImportSource] = useState<ImportSourceType>('keep');
  const [rawImport, setRawImport] = useState('');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedFileBundle, setUploadedFileBundle] = useState<ParsedImportBundle | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [isPickingDrive, setIsPickingDrive] = useState(false);
  const [isDownloadingDrive, setIsDownloadingDrive] = useState(false);
  const [driveFileLabel, setDriveFileLabel] = useState<string | null>(null);

  const [defaultCheckable, setDefaultCheckable] = useState(true);
  const [destMode, setDestMode] = useState<'new-notebook' | 'existing-notebook' | 'quick-notes'>(
    'new-notebook'
  );
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [targetNotebookId, setTargetNotebookId] = useState<string>(
    workspace.notebooks[0]?.id ?? ''
  );
  const [customTitle, setCustomTitle] = useState('');

  // Export state
  const [exportKey, setExportKey] = useState<string>('master-list');
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [exportingWord, setExportingWord] = useState(false);

  // Backup state
  const [confirmReset, setConfirmReset] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setConfirmReset(false);
    setBackupFeedback(null);
    setCopiedType(null);
    setImportError(null);
    setDriveFileLabel(null);

    if (initialExportScope) {
      if (initialExportScope.kind === 'master-list') setExportKey('master-list');
      else if (initialExportScope.kind === 'custom-list')
        setExportKey(`custom:${initialExportScope.customList.id}`);
      else if (initialExportScope.kind === 'notebook')
        setExportKey(`notebook:${initialExportScope.notebook.id}`);
      else if (initialExportScope.kind === 'quick-notes') setExportKey('quick-notes');
      else setExportKey('workspace');
    }
  }, [open, initialTab, initialExportScope]);

  // Re-parse binary Word/Excel uploads when defaultCheckable changes
  useEffect(() => {
    if (!uploadedFile) {
      setUploadedFileBundle(null);
      return;
    }

    let cancelled = false;
    const parseUploaded = async () => {
      setIsParsingFile(true);
      setImportError(null);
      try {
        const nameLower = uploadedFile.name.toLowerCase();
        let bundle: ParsedImportBundle;
        if (nameLower.endsWith('.xlsx') || nameLower.endsWith('.xls') || nameLower.endsWith('.csv')) {
          bundle = await parseExcelFile(uploadedFile, defaultCheckable);
        } else {
          bundle = await parseWordFile(uploadedFile, defaultCheckable);
        }
        if (!cancelled) {
          setUploadedFileBundle(bundle);
          if (bundle.sections.length === 0) {
            setImportError('No sections or list items were detected in this file.');
          }
        }
      } catch {
        if (!cancelled) {
          setUploadedFileBundle(null);
          setImportError('Could not read the uploaded file. Please check the file format.');
        }
      } finally {
        if (!cancelled) {
          setIsParsingFile(false);
        }
      }
    };

    void parseUploaded();
    return () => {
      cancelled = true;
    };
  }, [uploadedFile, defaultCheckable]);

  const parsedTextBundle = useMemo(() => {
    if (uploadedFile) return null;
    const trimmed = rawImport.trim();
    if (!trimmed) {
      return { notebookTitle: 'Imported List', sections: [], totalItems: 0, checkedItems: 0 };
    }

    if (importSource === 'excel') {
      // Support pasting tab-separated (from Excel) or CSV rows directly
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
      if (lines.some((l) => l.includes('\t') || l.includes(','))) {
        const wb = XLSX.read(trimmed, { type: 'string' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = sheet
          ? XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(sheet, {
              header: 1,
              defval: '',
              blankrows: false,
            })
          : [];

        if (rows.length > 0 && rows.some((r) => r.length > 1)) {
          const headers = rows[0].map((h) => String(h ?? '').trim().toLowerCase());
          const hasHeader = headers.some((h) => ['item', 'section', 'status'].includes(h));
          const start = hasHeader ? 1 : 0;
          const secIdx = hasHeader ? headers.findIndex((h) => h.includes('section')) : 0;
          const colorIdx = hasHeader ? headers.findIndex((h) => h.includes('color')) : -1;
          const itemIdx = hasHeader
            ? headers.findIndex((h) => ['item', 'text', 'task', 'name'].some((k) => h.includes(k)))
            : rows[0].length >= 2
              ? 1
              : 0;
          const statusIdx = hasHeader
            ? headers.findIndex((h) => ['status', 'checked', 'done'].some((k) => h.includes(k)))
            : -1;

          const secMap = new Map<string, ParsedImportBundle['sections'][number]>();
          const secs: ParsedImportBundle['sections'] = [];
          for (let r = start; r < rows.length; r++) {
            const row = rows[r].map((c) => String(c ?? '').trim());
            const text = row[itemIdx >= 0 ? itemIdx : 0]?.trim();
            if (!text) continue;
            const secTitle = (secIdx >= 0 && row[secIdx]) || 'Imported Sheet';
            const key = secTitle.toLowerCase();
            let sec = secMap.get(key);
            if (!sec) {
              const rawCol = colorIdx >= 0 ? row[colorIdx]?.toLowerCase() : '';
              const color =
                rawCol === 'blue' ||
                rawCol === 'red' ||
                rawCol === 'sage' ||
                rawCol === 'amber' ||
                rawCol === 'lavender' ||
                rawCol === 'teal' ||
                rawCol === 'sand' ||
                rawCol === 'slate'
                  ? rawCol
                  : (['blue', 'red', 'sage', 'amber', 'lavender', 'teal', 'sand', 'slate'][
                      secs.length % 8
                    ] as ParsedImportBundle['sections'][number]['color']);
              sec = { title: secTitle, color, items: [] };
              secMap.set(key, sec);
              secs.push(sec);
            }
            const st = (statusIdx >= 0 ? row[statusIdx] : '').toLowerCase();
            const hasCheckbox =
              st === 'note' || st === 'plain' ? false : st ? true : defaultCheckable;
            const checked = ['checked', 'yes', 'true', 'done', 'x', '✓', '☑', '1'].includes(st);
            sec.items.push({ text, hasCheckbox, checked });
          }
          if (secs.length > 0) {
            const totalItems = secs.reduce((s, x) => s + x.items.length, 0);
            const checkedItems = secs.reduce(
              (s, x) => s + x.items.filter((i) => i.hasCheckbox && i.checked).length,
              0
            );
            return {
              notebookTitle: 'Excel Import',
              sections: secs,
              totalItems,
              checkedItems,
            };
          }
        }
      }
    }

    return parseImportText(
      rawImport,
      importSource === 'keep' ? 'keep' : 'docs',
      defaultCheckable,
      importSource === 'word'
        ? 'Word Import'
        : importSource === 'excel'
          ? 'Excel Import'
          : 'Imported List'
    );
  }, [uploadedFile, rawImport, importSource, defaultCheckable]);

  const parsedBundle: ParsedImportBundle = uploadedFile
    ? (uploadedFileBundle ?? {
        notebookTitle: 'Imported File',
        sections: [],
        totalItems: 0,
        checkedItems: 0,
      })
    : (parsedTextBundle ?? {
        notebookTitle: 'Imported List',
        sections: [],
        totalItems: 0,
        checkedItems: 0,
      });

  useEffect(() => {
    if (parsedBundle.notebookTitle && !customTitle) {
      setCustomTitle(parsedBundle.notebookTitle);
    }
  }, [parsedBundle.notebookTitle, customTitle]);

  const resolvedExportScope: ExportScope = useMemo(() => {
    if (exportKey === 'master-list') return { kind: 'master-list' };
    if (exportKey === 'quick-notes') return { kind: 'quick-notes' };
    if (exportKey === 'workspace') return { kind: 'workspace' };
    if (exportKey.startsWith('custom:')) {
      const id = exportKey.replace('custom:', '');
      const found = workspace.customLists.find((cl) => cl.id === id);
      if (found) return { kind: 'custom-list', customList: found };
    }
    if (exportKey.startsWith('notebook:')) {
      const id = exportKey.replace('notebook:', '');
      const found = workspace.notebooks.find((n) => n.id === id);
      if (found) return { kind: 'notebook', notebook: found };
    }
    return { kind: 'master-list' };
  }, [exportKey, workspace]);

  const exportModel = useMemo(
    () => buildExportModel(workspace, resolvedExportScope),
    [workspace, resolvedExportScope]
  );

  if (!open) return null;

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    setDriveFileLabel(null);
    const nameLower = file.name.toLowerCase();
    const baseName = file.name.replace(/\.(json|html|htm|docx|doc|xlsx|xls|csv|txt|md)$/i, '');
    setCustomTitle(baseName);

    if (
      nameLower.endsWith('.xlsx') ||
      nameLower.endsWith('.xls') ||
      nameLower.endsWith('.csv')
    ) {
      setImportSource('excel');
      setRawImport('');
      setUploadedFile(file);
      return;
    }

    if (nameLower.endsWith('.docx') || nameLower.endsWith('.doc')) {
      setImportSource('word');
      setRawImport('');
      setUploadedFile(file);
      return;
    }

    // Text/JSON/HTML formats
    setUploadedFile(null);
    setUploadedFileBundle(null);
    const text = await file.text();
    setRawImport(text);
    if (nameLower.endsWith('.json')) {
      setImportSource('keep');
    } else if (nameLower.endsWith('.html') || nameLower.endsWith('.htm')) {
      setImportSource('docs');
    }
  };

  const handlePasteArea = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (importSource === 'docs' || importSource === 'word') {
      const html = e.clipboardData.getData('text/html');
      if (html && /<(?:ul|ol|li|h1|h2|h3|p|table)/i.test(html)) {
        e.preventDefault();
        setUploadedFile(null);
        setRawImport(html);
      }
    }
  };

  const handleConfirmImport = () => {
    if (parsedBundle.sections.length === 0) return;
    onImportBundle({
      bundle: parsedBundle,
      destinationMode: destMode,
      folderId: targetFolderId || null,
      existingNotebookId: targetNotebookId || workspace.notebooks[0]?.id || '',
      customNotebookTitle: customTitle.trim() || parsedBundle.notebookTitle || 'Imported List',
    });
    setRawImport('');
    setUploadedFile(null);
    setUploadedFileBundle(null);
    setCustomTitle('');
    setImportError(null);
    setDriveFileLabel(null);
    onClose();
  };

  const handleBrowseGoogleDrive = async () => {
    if (isPickingDrive || isDownloadingDrive) return;
    setImportError(null);

    let accessToken = getCachedDriveToken();
    try {
      if (!accessToken) {
        const signInResult = await googleSignInForDrive();
        accessToken = signInResult.accessToken;
      }

      setIsPickingDrive(true);
      const picked = await openGoogleDrivePicker(accessToken);
      setIsPickingDrive(false);

      if (!picked) return;

      setIsDownloadingDrive(true);
      const result = await downloadDriveFileForImport(
        accessToken,
        picked.id,
        picked.mimeType,
        picked.name
      );

      setCustomTitle(result.title);
      setImportSource(result.source);
      setDriveFileLabel(picked.name);

      if (result.kind === 'file') {
        setRawImport('');
        setUploadedFile(result.file);
      } else {
        setUploadedFile(null);
        setUploadedFileBundle(null);
        setRawImport(result.text);
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (err instanceof DriveAuthError) {
        setImportError(err.message);
      } else if (err instanceof Error) {
        setImportError(err.message);
      } else {
        setImportError('Could not import file from Google Drive. Please try again.');
      }
    } finally {
      setIsPickingDrive(false);
      setIsDownloadingDrive(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as WorkspaceState;
      if (!parsed || !Array.isArray(parsed.notebooks) || !Array.isArray(parsed.sections)) {
        setBackupFeedback('Invalid workspace backup file.');
        return;
      }
      onRestoreWorkspace(parsed);
      setBackupFeedback('Workspace restored successfully from backup.');
    } catch {
      setBackupFeedback('Could not read JSON backup file.');
    }
  };

  const markCopied = (key: string) => {
    setCopiedType(key);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleDownloadWord = async () => {
    setExportingWord(true);
    try {
      const blob = await exportToWordBlob(exportModel);
      const slug = toSafeSlug(exportModel.title);
      downloadBlobFile(`${slug}.docx`, blob);
    } finally {
      setExportingWord(false);
    }
  };

  const handleDownloadExcel = () => {
    const blob = exportToExcelBlob(exportModel);
    const slug = toSafeSlug(exportModel.title);
    downloadBlobFile(`${slug}.xlsx`, blob);
  };

  const handleDownloadCsv = () => {
    const headers = ['Notebook / Group', 'Section', 'Color', 'Item', 'Status', 'Checkable'];
    const escapeCsv = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows: string[] = [headers.map(escapeCsv).join(',')];

    for (const group of exportModel.groups) {
      for (const sec of group.sections) {
        for (const item of sec.items) {
          rows.push(
            [
              group.groupTitle,
              sec.title,
              sec.color,
              item.text,
              item.hasCheckbox ? (item.checked ? 'Checked' : 'Unchecked') : 'Note',
              item.hasCheckbox ? 'Yes' : 'No',
            ]
              .map(escapeCsv)
              .join(',')
          );
        }
      }
    }

    const slug = toSafeSlug(exportModel.title);
    // Add UTF-8 BOM so Excel opens Greek/Unicode CSV cleanly without mojibake
    downloadTextFile(`${slug}.csv`, `\uFEFF${rows.join('\r\n')}`, 'text/csv;charset=utf-8');
  };

  const slug = toSafeSlug(exportModel.title);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        isPickingDrive ? 'pointer-events-none opacity-0' : ''
      }`}
      aria-hidden={isPickingDrive}
    >
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import, Export and Local Backup"
        className="relative w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header & Tabs */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Keep · Docs · Word · Excel · Drive
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit">
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'import'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Import Lists
            </button>
            <button
              type="button"
              onClick={() => setTab('export')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'export'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => setTab('backup')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'backup'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Backup & Drive
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {tab === 'import' && (
            <>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setImportSource('keep');
                      setUploadedFile(null);
                      setImportError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      importSource === 'keep'
                        ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Google Keep
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportSource('docs');
                      setUploadedFile(null);
                      setImportError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      importSource === 'docs'
                        ? 'border-sky-400 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Google Docs
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportSource('word');
                      setImportError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      importSource === 'word'
                        ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Word (.docx / .doc)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportSource('excel');
                      setImportError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      importSource === 'excel'
                        ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Excel (.xlsx / .csv)
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload File (.docx, .xlsx, .csv, .json, .html)</span>
                      <input
                        type="file"
                        accept=".json,.html,.htm,.doc,.docx,.xlsx,.xls,.csv,.txt,.md"
                        onChange={handleImportFile}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleBrowseGoogleDrive}
                      disabled={isPickingDrive || isDownloadingDrive}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100/80 dark:hover:bg-sky-900/50 transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      {isPickingDrive || isDownloadingDrive ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FolderOpen className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isDownloadingDrive
                          ? 'Loading from Drive...'
                          : isPickingDrive
                            ? 'Opening Drive...'
                            : 'Browse Google Drive'}
                      </span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedFile(null);
                      setUploadedFileBundle(null);
                      setImportError(null);
                      setDriveFileLabel(null);
                      if (importSource === 'keep') {
                        setRawImport(SAMPLE_KEEP_INPUT);
                        setCustomTitle('Keep Import Sample');
                      } else if (importSource === 'excel') {
                        setRawImport(SAMPLE_EXCEL_TSV);
                        setCustomTitle('Excel Groceries Sample');
                      } else {
                        setRawImport(SAMPLE_DOCS_HTML);
                        setCustomTitle('Weekend Market');
                      }
                    }}
                    className="h-8 px-2.5 rounded-lg text-xs text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 font-medium whitespace-nowrap"
                  >
                    Load Sample
                  </button>
                </div>
              </div>

              <div>
                {uploadedFile ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {importSource === 'excel' ? (
                        <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {uploadedFile.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isParsingFile
                            ? 'Reading file...'
                            : `${(uploadedFile.size / 1024).toFixed(1)} KB`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedFile(null);
                        setUploadedFileBundle(null);
                        setImportError(null);
                        setDriveFileLabel(null);
                      }}
                      className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      Clear File
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {driveFileLabel && (
                      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/40 text-xs text-sky-800 dark:text-sky-200">
                        <span className="truncate">
                          Loaded from Google Drive: <strong className="font-semibold">{driveFileLabel}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDriveFileLabel(null);
                            setRawImport('');
                            setCustomTitle('');
                          }}
                          className="text-sky-600 dark:text-sky-300 hover:underline shrink-0 font-medium"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                    <textarea
                      rows={5}
                      value={rawImport}
                      onChange={(e) => setRawImport(e.target.value)}
                      onPaste={handlePasteArea}
                      placeholder={
                        importSource === 'keep'
                          ? 'Paste Google Keep Takeout JSON or checklist text (## Section, [x] checked, [ ] unchecked)...'
                          : importSource === 'excel'
                            ? 'Upload an .xlsx / .xls / .csv spreadsheet above, or paste Excel rows directly here...'
                            : importSource === 'word'
                              ? 'Upload a Word .docx / .doc file above, or paste formatted Word content directly here...'
                              : 'Paste directly from Google Docs or drop exported HTML/text here...'
                      }
                      className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                )}

                {importError && (
                  <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {importError}
                  </p>
                )}

                <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defaultCheckable}
                    onChange={(e) => setDefaultCheckable(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Add left checkmarks to plain list lines automatically</span>
                </label>
              </div>

              {/* Destination Picker */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Import Destination
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setDestMode('new-notebook')}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium text-left ${
                      destMode === 'new-notebook'
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    New Notebook
                  </button>
                  <button
                    type="button"
                    disabled={workspace.notebooks.length === 0}
                    onClick={() => setDestMode('existing-notebook')}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium text-left disabled:opacity-40 ${
                      destMode === 'existing-notebook'
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Existing Notebook
                  </button>
                  <button
                    type="button"
                    onClick={() => setDestMode('quick-notes')}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium text-left ${
                      destMode === 'quick-notes'
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Quick Notes Cards
                  </button>
                </div>

                {destMode === 'new-notebook' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Notebook title..."
                      className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={targetFolderId}
                      onChange={(e) => setTargetFolderId(e.target.value)}
                      className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Folder: Unfiled</option>
                      {workspace.folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          Folder: {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {destMode === 'existing-notebook' && (
                  <select
                    value={targetNotebookId}
                    onChange={(e) => setTargetNotebookId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {workspace.notebooks.map((nb) => (
                      <option key={nb.id} value={nb.id}>
                        Append sections to: {nb.title}
                      </option>
                    ))}
                  </select>
                )}

                {destMode === 'quick-notes' && (
                  <select
                    value={targetFolderId}
                    onChange={(e) => setTargetFolderId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Folder: Unfiled (Quick Notes)</option>
                    {workspace.folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        Folder: {f.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Live Parse Preview */}
              {parsedBundle.sections.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Detected Preview
                    </span>
                    <span className="font-mono-nums text-slate-500 dark:text-slate-400">
                      {parsedBundle.sections.length} sections · {parsedBundle.totalItems} items (
                      {parsedBundle.checkedItems} checked)
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {parsedBundle.sections.map((sec, i) => (
                      <div key={i} className="text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                          <span
                            className={`w-2 h-2 rounded-full ${SECTION_COLORS[sec.color].dot}`}
                          />
                          <span>{sec.title}</span>
                          <span className="font-mono-nums text-slate-400">
                            ({sec.items.length})
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'export' && (
            <>
              <div>
                <label
                  htmlFor="export-scope-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  What to Export (from Local Storage)
                </label>
                <select
                  id="export-scope-select"
                  value={exportKey}
                  onChange={(e) => setExportKey(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="master-list">Master List (All Checked Items)</option>
                  {workspace.customLists.map((cl) => (
                    <option key={cl.id} value={`custom:${cl.id}`}>
                      Custom List: {cl.name}
                    </option>
                  ))}
                  {workspace.notebooks.map((nb) => (
                    <option key={nb.id} value={`notebook:${nb.id}`}>
                      Notebook: {nb.title}
                    </option>
                  ))}
                  <option value="quick-notes">Quick Notes</option>
                  <option value="workspace">Entire Workspace</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Export to Microsoft Word */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Microsoft Word
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Native Word document (.docx) with colored section headers and checkboxes.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={exportingWord}
                      onClick={() => void handleDownloadWord()}
                      className="w-full h-9 px-3 rounded-lg bg-indigo-600 dark:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{exportingWord ? 'Generating...' : 'Download Word (.docx)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const html = generateGoogleDocsHtml(exportModel);
                        const text = generateKeepText(exportModel);
                        await copyRichHtmlToClipboard(html, text);
                        markCopied('word-rich');
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                    >
                      {copiedType === 'word-rich' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Copied Formatted Text</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Formatted for Word</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Export to Microsoft Excel */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Microsoft Excel
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Spreadsheet workbook (.xlsx) or UTF-8 CSV with section, color, item, and status.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleDownloadExcel}
                      className="w-full h-9 px-3 rounded-lg bg-emerald-600 dark:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Download Excel (.xlsx)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadCsv}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download CSV (.csv)</span>
                    </button>
                  </div>
                </div>

                {/* Export to Google Keep */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Google Keep
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Keep Takeout JSON with checklists & colors, or checklist text to paste into Keep.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        const json = generateKeepJson(exportModel);
                        downloadTextFile(`${slug}-keep.json`, json, 'application/json');
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Keep JSON</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(generateKeepText(exportModel));
                        markCopied('keep-text');
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                    >
                      {copiedType === 'keep-text' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Copied Keep Text</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Keep Checklist</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Export to Google Docs */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Google Docs
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Styled HTML document ready for Docs, or copy rich formatted text directly.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        const html = generateGoogleDocsHtml(exportModel);
                        downloadTextFile(`${slug}.doc`, html, 'application/msword');
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-sky-600 dark:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Download Docs HTML (.doc)</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const html = generateGoogleDocsHtml(exportModel);
                        const text = generateKeepText(exportModel);
                        await copyRichHtmlToClipboard(html, text);
                        markCopied('docs-rich');
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                    >
                      {copiedType === 'docs-rich' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Copied Rich Text</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Rich Text for Docs</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'backup' && (
            <div className="space-y-4">
              <GoogleDriveBackupCard
                workspace={workspace}
                onRestoreWorkspace={onRestoreWorkspace}
              />

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Offline Local Storage Backup
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your notes, folders, colored sections, and custom lists are saved automatically in browser local storage. Download a full JSON snapshot or restore anytime.
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `foliokeep-backup-${new Date().toISOString().slice(0, 10)}.json`,
                        JSON.stringify(workspace, null, 2),
                        'application/json'
                      )
                    }
                    className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Backup (.json)</span>
                  </button>

                  <label className="cursor-pointer h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Restore Backup</span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleRestoreFile}
                      className="hidden"
                    />
                  </label>
                </div>

                {backupFeedback && (
                  <p className="text-xs font-medium text-sky-700 dark:text-sky-300">
                    {backupFeedback}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Reset Sample Workspace
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Restore the default Home / Groceries / Clothes starter notebooks.
                  </p>
                </div>
                {confirmReset ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onResetToSample();
                        setConfirmReset(false);
                        setBackupFeedback('Sample workspace restored.');
                      }}
                      className="h-8 px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="h-8 px-2.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          {tab === 'import' && (
            <button
              type="button"
              disabled={parsedBundle.sections.length === 0 || isParsingFile}
              onClick={handleConfirmImport}
              className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 hover:opacity-90"
            >
              Import to Notes
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
