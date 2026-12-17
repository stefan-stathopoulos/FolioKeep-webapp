import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Folder as FolderIcon,
  Search,
  SlidersHorizontal,
  StickyNote,
  X,
} from 'lucide-react';
import { ActiveView, WorkspaceState } from '../types/workspace';
import { SECTION_COLORS } from '../utils/colors';
import { matchesSearchQuery } from '../utils/greekSearch';

interface SearchModalProps {
  open: boolean;
  workspace: WorkspaceState;
  onClose: () => void;
  onSelectView: (view: ActiveView) => void;
  onToggleSectionItemChecked: (itemId: string) => void;
  onToggleNoteLineChecked: (noteId: string, lineId: string) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  workspace,
  onClose,
  onSelectView,
  onToggleSectionItemChecked,
  onToggleNoteLineChecked,
}) => {
  const [query, setQuery] = useState('');
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scopeFolderIds, setScopeFolderIds] = useState<string[]>([]);
  const [scopeNotebookIds, setScopeNotebookIds] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setScopeOpen(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const hasScope = scopeFolderIds.length > 0 || scopeNotebookIds.length > 0;

  const toggleId = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    id: string
  ) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const scopeSummary = useMemo(() => {
    if (!hasScope) return 'Entire Workspace';
    const fNames = scopeFolderIds
      .map((id) => workspace.folders.find((f) => f.id === id)?.name)
      .filter(Boolean) as string[];
    const nNames = scopeNotebookIds
      .map((id) => workspace.notebooks.find((n) => n.id === id)?.title)
      .filter(Boolean) as string[];
    return [...fNames, ...nNames].join(', ');
  }, [hasScope, scopeFolderIds, scopeNotebookIds, workspace.folders, workspace.notebooks]);

  const results = useMemo(() => {
    const q = query.trim();
    const folderMap = new Map(workspace.folders.map((f) => [f.id, f]));
    const notebookMap = new Map(workspace.notebooks.map((n) => [n.id, n]));
    const sectionMap = new Map(workspace.sections.map((s) => [s.id, s]));

    const scopedNotebooks = hasScope
      ? workspace.notebooks.filter(
          (nb) =>
            scopeNotebookIds.includes(nb.id) ||
            (nb.folderId !== null && scopeFolderIds.includes(nb.folderId))
        )
      : workspace.notebooks;

    const scopedNotebookIdSet = new Set(scopedNotebooks.map((n) => n.id));
    const scopedSections = workspace.sections.filter((s) =>
      scopedNotebookIdSet.has(s.notebookId)
    );
    const scopedSectionIdSet = new Set(scopedSections.map((s) => s.id));
    const scopedItems = workspace.items.filter((i) => scopedSectionIdSet.has(i.sectionId));

    const scopedNotes = hasScope
      ? workspace.notes.filter(
          (n) => n.folderId !== null && scopeFolderIds.includes(n.folderId)
        )
      : workspace.notes;

    if (!q) {
      return {
        notebooks: scopedNotebooks.slice(0, 6),
        sections: scopedSections.slice(0, 8),
        items: hasScope ? scopedItems.slice(0, 30) : ([] as typeof workspace.items),
        noteLines: hasScope
          ? scopedNotes.flatMap((note) =>
              note.lines.map((line) => ({ note, line }))
            ).slice(0, 15)
          : ([] as Array<{ note: (typeof workspace.notes)[number]; line: (typeof workspace.notes)[number]['lines'][number] }>),
        notes: scopedNotes.slice(0, 4),
        folderMap,
        notebookMap,
        sectionMap,
      };
    }

    const matchingNoteLines = scopedNotes.flatMap((note) =>
      note.lines
        .filter((l) => matchesSearchQuery(l.text, q))
        .map((line) => ({ note, line }))
    );

    return {
      notebooks: scopedNotebooks.filter((n) => matchesSearchQuery(n.title, q)),
      sections: scopedSections.filter((s) => matchesSearchQuery(s.title, q)),
      items: scopedItems.filter((i) => matchesSearchQuery(i.text, q)).slice(0, 30),
      noteLines: matchingNoteLines.slice(0, 15),
      notes: scopedNotes.filter(
        (n) =>
          matchesSearchQuery(n.title, q) ||
          n.lines.some((l) => matchesSearchQuery(l.text, q))
      ),
      folderMap,
      notebookMap,
      sectionMap,
    };
  }, [query, workspace, hasScope, scopeFolderIds, scopeNotebookIds]);

  if (!open) return null;

  const totalMatches =
    results.notebooks.length +
    results.sections.length +
    results.items.length +
    results.noteLines.length +
    results.notes.length;

  const unfiledNotebooks = workspace.notebooks.filter((n) => n.folderId === null);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-4">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search workspace"
        className="relative w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notebooks, sections, items (English, Greek, Greeklish)..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope Filter Bar */}
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                Search in:
              </span>
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                {scopeSummary}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hasScope && (
                <button
                  type="button"
                  onClick={() => {
                    setScopeFolderIds([]);
                    setScopeNotebookIds([]);
                  }}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Clear scope
                </button>
              )}
              <button
                type="button"
                onClick={() => setScopeOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-xs font-medium transition-colors ${
                  scopeOpen || hasScope
                    ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Folders / Notebooks</span>
                {scopeOpen ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          {scopeOpen && (
            <div className="mt-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
              {workspace.folders.map((folder) => {
                const isFolderChecked = scopeFolderIds.includes(folder.id);
                const childNotebooks = workspace.notebooks.filter(
                  (n) => n.folderId === folder.id
                );
                return (
                  <div key={folder.id} className="p-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => toggleId(setScopeFolderIds, folder.id)}
                      className="w-full flex items-center gap-2 text-left py-1 px-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    >
                      <span
                        className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 ${
                          isFolderChecked
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {isFolderChecked && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </span>
                      <FolderIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {folder.name}
                      </span>
                    </button>

                    {childNotebooks.length > 0 && (
                      <div className="pl-6 space-y-0.5">
                        {childNotebooks.map((nb) => {
                          const nbChecked = isFolderChecked || scopeNotebookIds.includes(nb.id);
                          return (
                            <button
                              key={nb.id}
                              type="button"
                              disabled={isFolderChecked}
                              onClick={() => toggleId(setScopeNotebookIds, nb.id)}
                              className={`w-full flex items-center gap-2 text-left py-1 px-1.5 rounded ${
                                isFolderChecked
                                  ? 'opacity-65 cursor-default'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                              }`}
                            >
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
                              <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                                {nb.title}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {unfiledNotebooks.length > 0 && (
                <div className="p-2 space-y-0.5">
                  <div className="px-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Unfiled Notebooks
                  </div>
                  {unfiledNotebooks.map((nb) => {
                    const nbChecked = scopeNotebookIds.includes(nb.id);
                    return (
                      <button
                        key={nb.id}
                        type="button"
                        onClick={() => toggleId(setScopeNotebookIds, nb.id)}
                        className="w-full flex items-center gap-2 text-left py-1 px-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      >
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
                        <span className="text-xs text-slate-700 dark:text-slate-300 truncate">
                          {nb.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Search Results */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {totalMatches === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {query
                ? `No matching notes, sections, or items for "${query}"`
                : 'No items found in the selected scope.'}
            </div>
          ) : (
            <>
              {results.items.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {query ? 'Matching Items' : 'Items in Selected Scope'}
                  </div>
                  <div className="space-y-1">
                    {results.items.map((item) => {
                      const sec = results.sectionMap.get(item.sectionId);
                      const nb = sec ? results.notebookMap.get(sec.notebookId) : undefined;
                      const dotClass = sec ? SECTION_COLORS[sec.color].dot : 'bg-slate-400';
                      return (
                        <div
                          key={item.id}
                          className="w-full px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {item.hasCheckbox ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleSectionItemChecked(item.id);
                                }}
                                aria-label={
                                  item.checked
                                    ? `Turn off ${item.text}`
                                    : `Turn on ${item.text}`
                                }
                                className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                                  item.checked
                                    ? 'bg-sky-600 dark:bg-sky-500 border-sky-600 dark:border-sky-500 text-white'
                                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-500'
                                }`}
                              >
                                {item.checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              </button>
                            ) : (
                              <span className={`w-2 h-2 rounded-full mx-1.5 shrink-0 ${dotClass}`} />
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                if (nb && sec) {
                                  onSelectView({
                                    type: 'notebook',
                                    notebookId: nb.id,
                                    highlightSectionId: sec.id,
                                    highlightItemId: item.id,
                                  });
                                  onClose();
                                }
                              }}
                              className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                            >
                              <span
                                className={`text-sm truncate ${
                                  item.hasCheckbox && item.checked
                                    ? 'text-slate-900 dark:text-slate-100 font-medium'
                                    : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {item.text}
                              </span>
                              {nb && sec && (
                                <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 truncate max-w-[200px]">
                                  {nb.title} · {sec.title}
                                </span>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.noteLines.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Quick Note Lines
                  </div>
                  <div className="space-y-1">
                    {results.noteLines.map(({ note, line }) => {
                      const folder = note.folderId ? results.folderMap.get(note.folderId) : null;
                      return (
                        <div
                          key={line.id}
                          className="w-full px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {line.hasCheckbox ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleNoteLineChecked(note.id, line.id);
                                }}
                                aria-label={
                                  line.checked
                                    ? `Turn off ${line.text}`
                                    : `Turn on ${line.text}`
                                }
                                className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                                  line.checked
                                    ? 'bg-sky-600 dark:bg-sky-500 border-sky-600 dark:border-sky-500 text-white'
                                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-500'
                                }`}
                              >
                                {line.checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              </button>
                            ) : (
                              <span
                                className={`w-2 h-2 rounded-full mx-1.5 shrink-0 ${SECTION_COLORS[note.color].dot}`}
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                onSelectView(
                                  folder
                                    ? { type: 'folder', folderId: folder.id }
                                    : { type: 'quick-notes' }
                                );
                                onClose();
                              }}
                              className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                            >
                              <span className="text-sm text-slate-900 dark:text-slate-100 truncate">
                                {line.text}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 truncate max-w-[200px]">
                                {note.title || 'Untitled Note'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.sections.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Sections
                  </div>
                  <div className="space-y-1">
                    {results.sections.map((sec) => {
                      const nb = results.notebookMap.get(sec.notebookId);
                      if (!nb) return null;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => {
                            onSelectView({
                              type: 'notebook',
                              notebookId: nb.id,
                              highlightSectionId: sec.id,
                            });
                            onClose();
                          }}
                          className="w-full px-3 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-3 transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${SECTION_COLORS[sec.color].dot}`}
                            />
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {sec.title}
                            </span>
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                            {nb.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.notebooks.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Notebooks
                  </div>
                  <div className="space-y-1">
                    {results.notebooks.map((nb) => {
                      const folder = nb.folderId ? results.folderMap.get(nb.folderId) : null;
                      return (
                        <button
                          key={nb.id}
                          type="button"
                          onClick={() => {
                            onSelectView({ type: 'notebook', notebookId: nb.id });
                            onClose();
                          }}
                          className="w-full px-3 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-3 transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <BookOpen className="w-4 h-4 shrink-0 text-slate-400" />
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {nb.title}
                            </span>
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                            {folder ? folder.name : 'Unfiled'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.notes.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Quick Notes
                  </div>
                  <div className="space-y-1">
                    {results.notes.map((note) => {
                      const folder = note.folderId ? results.folderMap.get(note.folderId) : null;
                      return (
                        <button
                          key={note.id}
                          type="button"
                          onClick={() => {
                            onSelectView(
                              folder
                                ? { type: 'folder', folderId: folder.id }
                                : { type: 'quick-notes' }
                            );
                            onClose();
                          }}
                          className="w-full px-3 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-3 transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <StickyNote className="w-4 h-4 shrink-0 text-amber-500" />
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {note.title || 'Untitled Note'}
                            </span>
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                            {folder ? folder.name : 'Quick Notes'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
