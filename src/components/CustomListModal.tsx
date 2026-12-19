import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Folder as FolderIcon, StickyNote, X } from 'lucide-react';
import { CustomList, WorkspaceState } from '../types/workspace';
import {
  getCheckedCountForFolder,
  getCheckedCountForNotebook,
  resolveListItems,
} from '../utils/listSelectors';

interface CustomListModalProps {
  open: boolean;
  workspace: WorkspaceState;
  editingList: CustomList | null;
  initialFolderIds?: string[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    name: string;
    folderIds: string[];
    notebookIds: string[];
    noteIds: string[];
    groupBySection: boolean;
  }) => void;
}

export const CustomListModal: React.FC<CustomListModalProps> = ({
  open,
  workspace,
  editingList,
  initialFolderIds,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [folderIds, setFolderIds] = useState<string[]>([]);
  const [notebookIds, setNotebookIds] = useState<string[]>([]);
  const [noteIds, setNoteIds] = useState<string[]>([]);
  const [groupBySection, setGroupBySection] = useState(true);

  useEffect(() => {
    if (!open) return;
    if (editingList) {
      setName(editingList.name);
      setFolderIds(editingList.folderIds);
      setNotebookIds(editingList.notebookIds);
      setNoteIds(editingList.noteIds);
      setGroupBySection(editingList.groupBySection);
    } else {
      const presetFolders = initialFolderIds ?? [];
      const presetName =
        presetFolders.length === 1
          ? `${workspace.folders.find((f) => f.id === presetFolders[0])?.name ?? 'Folder'} List`
          : '';
      setName(presetName);
      setFolderIds(presetFolders);
      setNotebookIds([]);
      setNoteIds([]);
      setGroupBySection(true);
    }
  }, [open, editingList, initialFolderIds, workspace.folders]);

  const previewStats = useMemo(() => {
    const temp: CustomList = {
      id: 'preview',
      name: name || 'Preview',
      folderIds,
      notebookIds,
      noteIds,
      groupBySection,
      order: 0,
      createdAt: '',
      updatedAt: '',
    };
    return resolveListItems(workspace, temp);
  }, [workspace, name, folderIds, notebookIds, noteIds, groupBySection]);

  if (!open) return null;

  const toggleId = (list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, id: string) => {
    setList((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim() || 'Custom List';
    onSave({
      id: editingList?.id,
      name: finalName,
      folderIds,
      notebookIds,
      noteIds,
      groupBySection,
    });
    onClose();
  };

  const unfiledNotebooks = workspace.notebooks.filter((n) => n.folderId === null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={editingList ? 'Edit Custom List' : 'Create Custom List'}
        className="relative w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            {editingList ? 'Edit Custom List' : 'Create Custom List'}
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

        <div className="p-5 overflow-y-auto space-y-5">
          <div>
            <label
              htmlFor="custom-list-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              List Name
            </label>
            <input
              id="custom-list-name"
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Home Shopping, Groceries Run..."
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Include checked items from (Folders & Notebooks)
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 divide-y divide-slate-200/70 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {/* Folders and their nested notebooks */}
              {workspace.folders.map((folder) => {
                const isFolderChecked = folderIds.includes(folder.id);
                const folderCheckedItems = getCheckedCountForFolder(workspace, folder.id);
                const childNotebooks = workspace.notebooks.filter((n) => n.folderId === folder.id);

                return (
                  <div key={folder.id} className="p-2.5 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => toggleId(folderIds, setFolderIds, folder.id)}
                      className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 rounded-md hover:bg-white dark:hover:bg-slate-900 transition-colors"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                            isFolderChecked
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {isFolderChecked && <Check className="w-3 h-3 stroke-[2.5]" />}
                        </span>
                        <FolderIcon className="w-4 h-4 text-amber-500 shrink-0" />
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {folder.name}
                        </span>
                      </span>
                      <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400 shrink-0">
                        {folderCheckedItems} on
                      </span>
                    </button>

                    {childNotebooks.length > 0 && (
                      <div className="pl-7 space-y-1">
                        {childNotebooks.map((nb) => {
                          const nbChecked = isFolderChecked || notebookIds.includes(nb.id);
                          const nbCount = getCheckedCountForNotebook(workspace, nb.id);
                          return (
                            <button
                              key={nb.id}
                              type="button"
                              disabled={isFolderChecked}
                              onClick={() => toggleId(notebookIds, setNotebookIds, nb.id)}
                              className={`w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 rounded-md transition-colors ${
                                isFolderChecked
                                  ? 'opacity-70 cursor-default'
                                  : 'hover:bg-white dark:hover:bg-slate-900'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                                    nbChecked
                                      ? 'bg-sky-600 border-sky-600 text-white'
                                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                                  }`}
                                >
                                  {nbChecked && <Check className="w-3 h-3 stroke-[2.5]" />}
                                </span>
                                <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                                  {nb.title}
                                </span>
                              </span>
                              <span className="font-mono-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                {nbCount} on
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Unfiled Notebooks */}
              {unfiledNotebooks.length > 0 && (
                <div className="p-2.5 space-y-1">
                  <div className="px-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Unfiled Notebooks
                  </div>
                  {unfiledNotebooks.map((nb) => {
                    const nbChecked = notebookIds.includes(nb.id);
                    const nbCount = getCheckedCountForNotebook(workspace, nb.id);
                    return (
                      <button
                        key={nb.id}
                        type="button"
                        onClick={() => toggleId(notebookIds, setNotebookIds, nb.id)}
                        className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 rounded-md hover:bg-white dark:hover:bg-slate-900 transition-colors"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                              nbChecked
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {nbChecked && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </span>
                          <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                            {nb.title}
                          </span>
                        </span>
                        <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                          {nbCount} on
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick Notes */}
              {workspace.notes.some((n) => n.lines.some((l) => l.hasCheckbox)) && (
                <div className="p-2.5 space-y-1">
                  <div className="px-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Quick Notes
                  </div>
                  {workspace.notes.map((note) => {
                    const parentIncluded =
                      note.folderId !== null && folderIds.includes(note.folderId);
                    const noteChecked = parentIncluded || noteIds.includes(note.id);
                    const count = note.lines.filter((l) => l.hasCheckbox && l.checked).length;
                    return (
                      <button
                        key={note.id}
                        type="button"
                        disabled={parentIncluded}
                        onClick={() => toggleId(noteIds, setNoteIds, note.id)}
                        className={`w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 rounded-md transition-colors ${
                          parentIncluded ? 'opacity-70' : 'hover:bg-white dark:hover:bg-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                              noteChecked
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {noteChecked && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </span>
                          <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                            {note.title || 'Untitled Note'}
                          </span>
                        </span>
                        <span className="font-mono-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {count} on
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Layout:</span>
              <button
                type="button"
                onClick={() => setGroupBySection(true)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  groupBySection
                    ? 'bg-sky-100 dark:bg-sky-900/60 text-sky-900 dark:text-sky-100'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Arrange by Sections
              </button>
              <button
                type="button"
                onClick={() => setGroupBySection(false)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  !groupBySection
                    ? 'bg-sky-100 dark:bg-sky-900/60 text-sky-900 dark:text-sky-100'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Flat List
              </button>
            </div>

            <div className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
              Preview: {previewStats.totalCheckedItems} items · {previewStats.totalSectionsWithItems} sections
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
          >
            {editingList ? 'Save Changes' : 'Save Custom List'}
          </button>
        </div>
      </form>
    </div>
  );
};
