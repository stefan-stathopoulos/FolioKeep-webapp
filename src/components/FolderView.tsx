import React from 'react';
import { ArrowRight, BookOpen, ListChecks, Plus } from 'lucide-react';
import { ActiveView, Folder, StandaloneNote, WorkspaceState } from '../types/workspace';
import { getCheckedCountForNotebook } from '../utils/listSelectors';
import { QuickNotesView } from './QuickNotesView';

interface FolderViewProps {
  folder: Folder;
  workspace: WorkspaceState;
  onSelectView: (view: ActiveView) => void;
  onCreateNotebookInFolder: (folderId: string) => void;
  onCreateNoteInFolder: (folderId: string) => void;
  onCreateCustomListForFolder: (folderId: string) => void;
  onUpdateNote: (
    noteId: string,
    patch: Partial<Pick<StandaloneNote, 'title' | 'color' | 'folderId'>>
  ) => void;
  onDeleteNote: (noteId: string) => void;
  onAddNoteLine: (noteId: string, text: string, hasCheckbox: boolean) => void;
  onToggleNoteLineChecked: (noteId: string, lineId: string) => void;
  onToggleNoteLineCheckbox: (noteId: string, lineId: string) => void;
  onDeleteNoteLine: (noteId: string, lineId: string) => void;
  onReorderNoteLine: (noteId: string, draggedLineId: string, targetLineId: string) => void;
  onReorderNoteCard: (draggedNoteId: string, targetNoteId: string) => void;
}

export const FolderView: React.FC<FolderViewProps> = ({
  folder,
  workspace,
  onSelectView,
  onCreateNotebookInFolder,
  onCreateNoteInFolder,
  onCreateCustomListForFolder,
  onUpdateNote,
  onDeleteNote,
  onAddNoteLine,
  onToggleNoteLineChecked,
  onToggleNoteLineCheckbox,
  onDeleteNoteLine,
  onReorderNoteLine,
  onReorderNoteCard,
}) => {
  const notebooks = workspace.notebooks
    .filter((n) => n.folderId === folder.id)
    .sort((a, b) => a.order - b.order);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {folder.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 font-mono-nums">
            {notebooks.length} {notebooks.length === 1 ? 'notebook' : 'notebooks'} ·{' '}
            {workspace.notes.filter((n) => n.folderId === folder.id).length} notes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onCreateCustomListForFolder(folder.id)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <ListChecks className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Custom List from Folder</span>
          </button>

          <button
            type="button"
            onClick={() => onCreateNotebookInFolder(folder.id)}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Notebook</span>
          </button>

          <button
            type="button"
            onClick={() => onCreateNoteInFolder(folder.id)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Note</span>
          </button>
        </div>
      </div>

      {/* Notebooks in Folder */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-500 dark:text-slate-400">
          Notebooks
        </h2>
        {notebooks.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No notebooks inside this folder yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {notebooks.map((nb) => {
              const secCount = workspace.sections.filter((s) => s.notebookId === nb.id).length;
              const onCount = getCheckedCountForNotebook(workspace, nb.id);
              return (
                <button
                  key={nb.id}
                  type="button"
                  onClick={() => onSelectView({ type: 'notebook', notebookId: nb.id })}
                  className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <BookOpen className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
                      <span className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                        {nb.title}
                      </span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
                    <span>{secCount} sections</span>
                    <span aria-hidden="true">·</span>
                    <span>{onCount} turned on</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Standalone Notes inside this Folder */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-500 dark:text-slate-400">
          Folder Notes
        </h2>
        <QuickNotesView
          workspace={workspace}
          folderFilterId={folder.id}
          onCreateNote={(fId) => onCreateNoteInFolder(fId ?? folder.id)}
          onUpdateNote={onUpdateNote}
          onDeleteNote={onDeleteNote}
          onAddNoteLine={onAddNoteLine}
          onToggleNoteLineChecked={onToggleNoteLineChecked}
          onToggleNoteLineCheckbox={onToggleNoteLineCheckbox}
          onDeleteNoteLine={onDeleteNoteLine}
          onReorderNoteLine={onReorderNoteLine}
          onReorderNoteCard={onReorderNoteCard}
        />
      </section>
    </div>
  );
};
