import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Folder as FolderIcon, Minus, Plus } from 'lucide-react';
import { ActiveView, WorkspaceState } from '../types/workspace';
import { SECTION_COLORS } from '../utils/colors';

interface ContentsViewProps {
  workspace: WorkspaceState;
  onSelectView: (view: ActiveView) => void;
  onToggleNotebookCollapsed: (notebookId: string) => void;
}

export const ContentsView: React.FC<ContentsViewProps> = ({
  workspace,
  onSelectView,
  onToggleNotebookCollapsed,
}) => {
  const [filterNotebookId, setFilterNotebookId] = useState<string>('all');

  const folderMap = useMemo(
    () => new Map(workspace.folders.map((f) => [f.id, f])),
    [workspace.folders]
  );

  const sortedNotebooks = useMemo(() => {
    return [...workspace.notebooks]
      .filter((nb) => filterNotebookId === 'all' || nb.id === filterNotebookId)
      .sort((a, b) => {
        const fa = a.folderId ? folderMap.get(a.folderId)?.order ?? 999 : 10000;
        const fb = b.folderId ? folderMap.get(b.folderId)?.order ?? 999 : 10000;
        if (fa !== fb) return fa - fb;
        return a.order - b.order;
      });
  }, [workspace.notebooks, folderMap, filterNotebookId]);

  const totalSections = workspace.sections.length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Contents
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 font-mono-nums">
            {totalSections} sections · {workspace.notebooks.length} notebooks — jump directly to any section
          </p>
        </div>

        <div className="shrink-0">
          <label htmlFor="contents-notebook-filter" className="sr-only">
            Filter by notebook
          </label>
          <select
            id="contents-notebook-filter"
            value={filterNotebookId}
            onChange={(e) => setFilterNotebookId(e.target.value)}
            className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <option value="all">All Notebooks</option>
            {workspace.notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {sortedNotebooks.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No notebooks created yet. Use "+ New" in the top bar to add your first notebook.
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {sortedNotebooks.map((nb) => {
            const folder = nb.folderId ? folderMap.get(nb.folderId) : null;
            const nbSections = workspace.sections
              .filter((s) => s.notebookId === nb.id)
              .sort((a, b) => a.order - b.order);
            const isCollapsed = Boolean(nb.isContentsCollapsed);

            return (
              <section key={nb.id} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleNotebookCollapsed(nb.id)}
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? `Expand ${nb.title}` : `Shrink ${nb.title}`}
                      title={isCollapsed ? 'Expand notebook sections' : 'Shrink to title'}
                      className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      {isCollapsed ? (
                        <Plus className="w-3.5 h-3.5" />
                      ) : (
                        <Minus className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectView({ type: 'notebook', notebookId: nb.id })}
                      className="flex items-center gap-2 text-left group min-w-0"
                    >
                      <BookOpen className="w-4 h-4 text-slate-400 shrink-0" />
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate">
                        {nb.title}
                      </h2>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                        <span aria-hidden="true">·</span>
                        {folder ? (
                          <>
                            <FolderIcon className="w-3 h-3" />
                            <span>{folder.name}</span>
                          </>
                        ) : (
                          <span>Unfiled</span>
                        )}
                      </span>
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <>
                    {nbSections.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 pl-8">
                        No sections in this notebook yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pl-8">
                        {nbSections.map((sec) => {
                          const palette = SECTION_COLORS[sec.color];
                          const secItems = workspace.items.filter((i) => i.sectionId === sec.id);
                          const checkedCount = secItems.filter(
                            (i) => i.hasCheckbox && i.checked
                          ).length;
                          const checkableCount = secItems.filter((i) => i.hasCheckbox).length;

                          return (
                            <button
                              key={sec.id}
                              type="button"
                              onClick={() =>
                                onSelectView({
                                  type: 'notebook',
                                  notebookId: nb.id,
                                  highlightSectionId: sec.id,
                                })
                              }
                              className={`group text-left rounded-xl border ${palette.cardBorder} ${palette.cardBg} p-4 hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${palette.dot}`}
                                  />
                                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {sec.title}
                                  </span>
                                  <span className="font-mono-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
                                    {checkedCount}/{checkableCount} ({secItems.length})
                                  </span>
                                </span>
                                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 group-hover:translate-x-0.5 transition-all shrink-0" />
                              </div>

                              <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono-nums">
                                <span>
                                  {secItems.length} {secItems.length === 1 ? 'total item' : 'total items'}
                                </span>
                                {checkableCount > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{checkedCount} turned on</span>
                                  </>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
