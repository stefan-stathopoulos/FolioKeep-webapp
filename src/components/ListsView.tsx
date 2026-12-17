import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Download,
  Folder as FolderIcon,
  GripVertical,
  LayoutList,
  ListChecks,
  Pencil,
  Plus,
  RefreshCw,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { ActiveView, CustomList, WorkspaceState } from '../types/workspace';
import { SECTION_COLORS } from '../utils/colors';
import { resolveListItems } from '../utils/listSelectors';
import { SmartMergeSyncButton } from './SmartMergeSyncButton';

interface ListsViewProps {
  workspace: WorkspaceState;
  activeListId: 'master' | string;
  onSelectList: (listId: 'master' | string) => void;
  onSelectView: (view: ActiveView) => void;
  onBatchUncheck: (
    itemIds: string[],
    noteLines: Array<{ noteId: string; lineId: string }>
  ) => void;
  onUpdateItemText: (itemId: string, text: string) => void;
  onUpdateNoteLineText: (noteId: string, lineId: string, text: string) => void;
  onReorderSectionItem: (sectionId: string, draggedItemId: string, targetItemId: string) => void;
  onCreateCustomList: () => void;
  onEditCustomList: (customList: CustomList) => void;
  onDeleteCustomList: (listId: string) => void;
  onExportList: (target: 'master' | CustomList) => void;
  onApplySyncedWorkspace: (merged: WorkspaceState, message: string) => void;
}

type EditingTarget =
  | { kind: 'item'; id: string }
  | { kind: 'noteLine'; noteId: string; lineId: string };

export const ListsView: React.FC<ListsViewProps> = ({
  workspace,
  activeListId,
  onSelectList,
  onSelectView,
  onBatchUncheck,
  onUpdateItemText,
  onUpdateNoteLineText,
  onReorderSectionItem,
  onCreateCustomList,
  onEditCustomList,
  onDeleteCustomList,
  onExportList,
  onApplySyncedWorkspace,
}) => {
  const [dragItem, setDragItem] = useState<{ itemId: string; sectionId: string } | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  const [groupMode, setGroupMode] = useState<'sections' | 'flat'>('sections');
  const [pendingItemIds, setPendingItemIds] = useState<Set<string>>(() => new Set());
  const [pendingNoteLines, setPendingNoteLines] = useState<
    Array<{ noteId: string; lineId: string }>
  >([]);
  const [editingTarget, setEditingTarget] = useState<EditingTarget | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const skipBlurCommitRef = useRef(false);
  const lastTapRef = useRef<{ key: string; time: number } | null>(null);

  useEffect(() => {
    setPendingItemIds(new Set());
    setPendingNoteLines([]);
    setEditingTarget(null);
    setEditingValue('');
  }, [activeListId]);

  const sortedCustomLists = useMemo(
    () => [...workspace.customLists].sort((a, b) => a.order - b.order),
    [workspace.customLists]
  );

  const activeCustomList = useMemo(
    () =>
      activeListId === 'master'
        ? null
        : sortedCustomLists.find((cl) => cl.id === activeListId) ?? null,
    [activeListId, sortedCustomLists]
  );

  const target: 'master' | CustomList = activeCustomList ?? 'master';
  const resolved = useMemo(() => resolveListItems(workspace, target), [workspace, target]);
  const masterTotal = useMemo(
    () => resolveListItems(workspace, 'master').totalCheckedItems,
    [workspace]
  );

  const scopeSummary = useMemo(() => {
    if (!activeCustomList) {
      return 'All checked items across every folder, notebook, and note';
    }
    const folderNames = activeCustomList.folderIds
      .map((id) => workspace.folders.find((f) => f.id === id)?.name)
      .filter(Boolean) as string[];
    const notebookNames = activeCustomList.notebookIds
      .map((id) => workspace.notebooks.find((n) => n.id === id)?.title)
      .filter(Boolean) as string[];

    const parts: string[] = [];
    if (folderNames.length > 0) parts.push(`Folders: ${folderNames.join(', ')}`);
    if (notebookNames.length > 0) parts.push(`Notebooks: ${notebookNames.join(', ')}`);
    if (parts.length === 0) return 'No folders or notebooks selected yet';
    return parts.join(' · ');
  }, [activeCustomList, workspace.folders, workspace.notebooks]);

  const effectiveGroupMode = activeCustomList
    ? activeCustomList.groupBySection
      ? groupMode
      : 'flat'
    : groupMode;

  const visibleItemIds = useMemo(() => {
    const ids = new Set<string>();
    for (const ng of resolved.notebookGroups) {
      for (const sg of ng.sections) {
        for (const it of sg.items) ids.add(it.id);
      }
    }
    return ids;
  }, [resolved.notebookGroups]);

  const visibleNoteLineKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const ng of resolved.noteGroups) {
      for (const line of ng.lines) keys.add(`${ng.note.id}::${line.id}`);
    }
    return keys;
  }, [resolved.noteGroups]);

  const activePendingItemIds = useMemo(
    () => Array.from(pendingItemIds).filter((id) => visibleItemIds.has(id)),
    [pendingItemIds, visibleItemIds]
  );

  const activePendingNoteLines = useMemo(
    () =>
      pendingNoteLines.filter((entry) =>
        visibleNoteLineKeys.has(`${entry.noteId}::${entry.lineId}`)
      ),
    [pendingNoteLines, visibleNoteLineKeys]
  );

  const pendingNoteLineKeySet = useMemo(
    () => new Set(activePendingNoteLines.map((e) => `${e.noteId}::${e.lineId}`)),
    [activePendingNoteLines]
  );

  const pendingCount = activePendingItemIds.length + activePendingNoteLines.length;

  const togglePendingItem = (itemId: string) => {
    setPendingItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const togglePendingNoteLine = (noteId: string, lineId: string) => {
    setPendingNoteLines((prev) => {
      const exists = prev.some((e) => e.noteId === noteId && e.lineId === lineId);
      if (exists) {
        return prev.filter((e) => !(e.noteId === noteId && e.lineId === lineId));
      }
      return [...prev, { noteId, lineId }];
    });
  };

  const handleApplyUpdate = () => {
    if (pendingCount === 0) return;
    onBatchUncheck(activePendingItemIds, activePendingNoteLines);
    setPendingItemIds(new Set());
    setPendingNoteLines([]);
  };

  const startEditItem = (itemId: string, currentText: string) => {
    skipBlurCommitRef.current = false;
    setEditingTarget({ kind: 'item', id: itemId });
    setEditingValue(currentText);
  };

  const startEditNoteLine = (noteId: string, lineId: string, currentText: string) => {
    skipBlurCommitRef.current = false;
    setEditingTarget({ kind: 'noteLine', noteId, lineId });
    setEditingValue(currentText);
  };

  const cancelEdit = () => {
    skipBlurCommitRef.current = true;
    setEditingTarget(null);
    setEditingValue('');
  };

  const commitEdit = () => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    if (!editingTarget) return;
    const trimmed = editingValue.trim();
    if (trimmed) {
      if (editingTarget.kind === 'item') {
        onUpdateItemText(editingTarget.id, trimmed);
      } else {
        onUpdateNoteLineText(editingTarget.noteId, editingTarget.lineId, trimmed);
      }
    }
    setEditingTarget(null);
    setEditingValue('');
  };

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
    }
  };

  const handleTouchDoubleTap = (
    e: React.TouchEvent,
    key: string,
    onTrigger: () => void
  ) => {
    const now = Date.now();
    if (lastTapRef.current && lastTapRef.current.key === key && now - lastTapRef.current.time < 350) {
      e.preventDefault();
      lastTapRef.current = null;
      onTrigger();
    } else {
      lastTapRef.current = { key, time: now };
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Lists
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Active items turned on across your workspace, arranged by note sections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={pendingCount === 0}
            onClick={handleApplyUpdate}
            aria-label="Update"
            className={`inline-flex items-center gap-1.5 h-10 px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              pendingCount > 0
                ? 'bg-emerald-600 dark:bg-emerald-500 text-white hover:bg-emerald-700 dark:hover:bg-emerald-400 shadow-sm'
                : 'border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-400 dark:text-slate-600 cursor-not-allowed'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{pendingCount > 0 ? `Update (${pendingCount})` : 'Update'}</span>
          </button>

          <SmartMergeSyncButton
            workspace={workspace}
            onApplyMergedWorkspace={onApplySyncedWorkspace}
          />

          <button
            type="button"
            onClick={onCreateCustomList}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Custom List</span>
          </button>

          <button
            type="button"
            onClick={() => onExportList(target)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export List</span>
          </button>
        </div>
      </div>

      {/* Lists Directory + Active List Content */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
        {/* Left List Selector (Desktop) / Compact Dropdown+Chips (Mobile) */}
        <div className="lg:sticky lg:top-20">
          {/* Mobile Selector */}
          <div className="lg:hidden flex items-center gap-2 mb-2">
            <label htmlFor="mobile-list-select" className="sr-only">
              Select active list
            </label>
            <select
              id="mobile-list-select"
              value={activeCustomList ? activeCustomList.id : 'master'}
              onChange={(e) => onSelectList(e.target.value)}
              className="flex-1 h-11 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="master">Master List ({masterTotal})</option>
              {sortedCustomLists.map((cl) => (
                <option key={cl.id} value={cl.id}>
                  {cl.name} ({resolveListItems(workspace, cl).totalCheckedItems})
                </option>
              ))}
            </select>
          </div>

          {/* Desktop Directory Panel */}
          <div className="hidden lg:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-3">
            <div>
              <div className="px-2 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Master List
              </div>
              <button
                type="button"
                onClick={() => onSelectList('master')}
                className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-sm transition-colors ${
                  !activeCustomList
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <ListChecks className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
                  <span className="truncate">All Checked</span>
                </span>
                <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                  {masterTotal}
                </span>
              </button>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5">
              <div className="px-2 py-1 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Custom Lists
                </span>
                <button
                  type="button"
                  onClick={onCreateCustomList}
                  title="Create Custom List"
                  className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-slate-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {sortedCustomLists.length === 0 ? (
                <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                  Create a custom list to filter by specific folders or notebooks.
                </p>
              ) : (
                <div className="space-y-1 mt-1">
                  {sortedCustomLists.map((cl) => {
                    const count = resolveListItems(workspace, cl).totalCheckedItems;
                    const isSelected = activeCustomList?.id === cl.id;
                    return (
                      <button
                        key={cl.id}
                        type="button"
                        onClick={() => onSelectList(cl.id)}
                        className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-sm transition-colors ${
                          isSelected
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <LayoutList className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">{cl.name}</span>
                        </span>
                        <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Main List Content */}
        <div className="min-w-0 space-y-6">
          {/* Active List Banner & Controls */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                    {activeCustomList ? activeCustomList.name : 'Master List'}
                  </h2>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {scopeSummary}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
                  <span>{resolved.totalCheckedItems} items turned on</span>
                  <span aria-hidden="true">·</span>
                  <span>{resolved.totalSectionsWithItems} sections</span>
                  {pendingCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {pendingCount} unchecked (press Update to remove)
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setGroupMode('sections')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      effectiveGroupMode === 'sections'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    By Section
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupMode('flat')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      effectiveGroupMode === 'flat'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Flat
                  </button>
                </div>

                {activeCustomList && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEditCustomList(activeCustomList)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Scope</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomList(activeCustomList.id)}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title="Delete custom list"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Empty State */}
          {resolved.totalCheckedItems === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 p-10 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No items are turned on in this list yet.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Open any notebook or note and click the checkmark on the left of an item to turn it on and bring it here.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectView({ type: 'contents' })}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Browse Contents</span>
                </button>
              </div>
            </div>
          ) : effectiveGroupMode === 'flat' ? (
            /* Flat Mode: Single clean list showing section dot + text */
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800/80">
              {resolved.notebookGroups.flatMap((ng) =>
                ng.sections.flatMap((sg) =>
                  sg.items.map((item) => {
                    const palette = SECTION_COLORS[sg.section.color];
                    const isPendingUncheck = pendingItemIds.has(item.id);
                    const isEditing =
                      editingTarget?.kind === 'item' && editingTarget.id === item.id;
                    return (
                      <div
                        key={item.id}
                        className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => togglePendingItem(item.id)}
                            aria-label={
                              isPendingUncheck ? `Keep ${item.text}` : `Uncheck ${item.text}`
                            }
                            className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                              isPendingUncheck
                                ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-500'
                                : 'border-sky-600 dark:border-sky-400 bg-sky-600 dark:bg-sky-500 text-white hover:opacity-90'
                            }`}
                          >
                            {!isPendingUncheck && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </button>
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              onBlur={commitEdit}
                              onKeyDown={handleEditKeyDown}
                              aria-label="Edit item text"
                              className="w-full min-w-0 px-2 py-1 text-sm rounded border border-sky-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            />
                          ) : (
                            <span
                              onDoubleClick={() => startEditItem(item.id, item.text)}
                              onTouchEnd={(e) =>
                                handleTouchDoubleTap(e, `flat-item-${item.id}`, () =>
                                  startEditItem(item.id, item.text)
                                )
                              }
                              title="Double-click or double-tap to edit"
                              className={`text-sm truncate cursor-text touch-manipulation transition-colors ${
                                isPendingUncheck
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {item.text}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => startEditItem(item.id, item.text)}
                              aria-label={`Edit ${item.text}`}
                              title="Edit item"
                              className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1.5 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-opacity"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onSelectView({
                                type: 'notebook',
                                notebookId: ng.notebook.id,
                                highlightSectionId: sg.section.id,
                              })
                            }
                            className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
                          >
                            <span className={`w-2 h-2 rounded-full ${palette.dot}`} />
                            <span>
                              {ng.notebook.title} · {sg.section.title}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )
              )}

              {resolved.noteGroups.flatMap((ng) =>
                ng.lines.map((line) => {
                  const isPendingUncheck = pendingNoteLineKeySet.has(`${ng.note.id}::${line.id}`);
                  const isEditing =
                    editingTarget?.kind === 'noteLine' &&
                    editingTarget.noteId === ng.note.id &&
                    editingTarget.lineId === line.id;
                  return (
                    <div
                      key={line.id}
                      className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => togglePendingNoteLine(ng.note.id, line.id)}
                          aria-label={
                            isPendingUncheck ? `Keep ${line.text}` : `Uncheck ${line.text}`
                          }
                          className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                            isPendingUncheck
                              ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-500'
                              : 'border-sky-600 dark:border-sky-400 bg-sky-600 dark:bg-sky-500 text-white'
                          }`}
                        >
                          {!isPendingUncheck && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                        </button>
                        {isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingValue}
                            onChange={(e) => setEditingValue(e.target.value)}
                            onBlur={commitEdit}
                            onKeyDown={handleEditKeyDown}
                            aria-label="Edit item text"
                            className="w-full min-w-0 px-2 py-1 text-sm rounded border border-sky-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                          />
                        ) : (
                          <span
                            onDoubleClick={() =>
                              startEditNoteLine(ng.note.id, line.id, line.text)
                            }
                            onTouchEnd={(e) =>
                              handleTouchDoubleTap(e, `flat-note-${ng.note.id}-${line.id}`, () =>
                                startEditNoteLine(ng.note.id, line.id, line.text)
                              )
                            }
                            title="Double-click or double-tap to edit"
                            className={`text-sm truncate cursor-text touch-manipulation transition-colors ${
                              isPendingUncheck
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {line.text}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => startEditNoteLine(ng.note.id, line.id, line.text)}
                            aria-label={`Edit ${line.text}`}
                            title="Edit item"
                            className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1.5 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-opacity"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onSelectView(
                              ng.folder
                                ? { type: 'folder', folderId: ng.folder.id }
                                : { type: 'quick-notes' }
                            )
                          }
                          className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
                        >
                          <StickyNote className="w-3 h-3" />
                          <span>{ng.note.title}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            /* Section-Grouped Mode: Notebook header ONCE, followed by its Colored Sections */
            <div className="space-y-6">
              {resolved.notebookGroups.map((ng) => (
                <section key={ng.notebook.id} className="space-y-3">
                  {/* Single Notebook Header (never repeated per section) */}
                  <div className="flex items-center justify-between gap-3 px-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectView({ type: 'notebook', notebookId: ng.notebook.id })
                      }
                      className="flex items-center gap-2 text-left group"
                    >
                      <BookOpen className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                        {ng.notebook.title}
                      </h3>
                      {ng.folder && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <span aria-hidden="true">·</span>
                          <FolderIcon className="w-3 h-3" />
                          <span>{ng.folder.name}</span>
                        </span>
                      )}
                    </button>

                    <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                      {ng.totalCheckedCount} on
                    </span>
                  </div>

                  {/* Sections underneath that Notebook */}
                  <div className="space-y-3 pl-0 sm:pl-3">
                    {ng.sections.map((sg) => {
                      const palette = SECTION_COLORS[sg.section.color];
                      return (
                        <div
                          key={sg.section.id}
                          className={`rounded-xl border ${palette.cardBorder} ${palette.cardBg} overflow-hidden`}
                        >
                          <div
                            className={`px-4 py-2.5 ${palette.headerBg} border-b ${palette.cardBorder} flex items-center justify-between gap-3`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${palette.dot}`} />
                              <span className={`text-sm font-semibold truncate ${palette.badgeText}`}>
                                {sg.section.title}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onSelectView({
                                  type: 'notebook',
                                  notebookId: ng.notebook.id,
                                  highlightSectionId: sg.section.id,
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0"
                            >
                              <span>Open section</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                            {sg.items.map((item) => {
                              const isBeingDraggedOver = dragOverItemId === item.id;
                              const isPendingUncheck = pendingItemIds.has(item.id);
                              const isEditing =
                                editingTarget?.kind === 'item' && editingTarget.id === item.id;
                              return (
                                <div
                                  key={item.id}
                                  draggable={!isEditing}
                                  onDragStart={() => {
                                    if (isEditing) return;
                                    setDragItem({ itemId: item.id, sectionId: sg.section.id });
                                  }}
                                  onDragOver={(e) => {
                                    if (dragItem && dragItem.sectionId === sg.section.id) {
                                      e.preventDefault();
                                      setDragOverItemId(item.id);
                                    }
                                  }}
                                  onDragLeave={() => setDragOverItemId(null)}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    if (
                                      dragItem &&
                                      dragItem.sectionId === sg.section.id &&
                                      dragItem.itemId !== item.id
                                    ) {
                                      onReorderSectionItem(
                                        sg.section.id,
                                        dragItem.itemId,
                                        item.id
                                      );
                                    }
                                    setDragItem(null);
                                    setDragOverItemId(null);
                                  }}
                                  onDragEnd={() => {
                                    setDragItem(null);
                                    setDragOverItemId(null);
                                  }}
                                  className={`group flex items-center justify-between gap-3 px-3 sm:px-4 py-2.5 min-h-[44px] transition-colors ${
                                    isBeingDraggedOver ? 'bg-sky-500/10' : ''
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <span
                                      title="Drag to reorder"
                                      className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1 -ml-1"
                                    >
                                      <GripVertical className="w-4 h-4" />
                                    </span>

                                    <button
                                      type="button"
                                      onClick={() => togglePendingItem(item.id)}
                                      aria-label={
                                        isPendingUncheck
                                          ? `Keep ${item.text}`
                                          : `Uncheck ${item.text}`
                                      }
                                      className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                                        isPendingUncheck
                                          ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-500'
                                          : 'border-sky-600 dark:border-sky-400 bg-sky-600 dark:bg-sky-500 text-white hover:opacity-90'
                                      }`}
                                    >
                                      {!isPendingUncheck && (
                                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                      )}
                                    </button>

                                    {isEditing ? (
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingValue}
                                        onChange={(e) => setEditingValue(e.target.value)}
                                        onBlur={commitEdit}
                                        onKeyDown={handleEditKeyDown}
                                        aria-label="Edit item text"
                                        className="w-full min-w-0 px-2 py-1 text-sm rounded border border-sky-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                                      />
                                    ) : (
                                      <span
                                        onDoubleClick={() => startEditItem(item.id, item.text)}
                                        onTouchEnd={(e) =>
                                          handleTouchDoubleTap(e, `section-item-${item.id}`, () =>
                                            startEditItem(item.id, item.text)
                                          )
                                        }
                                        title="Double-click or double-tap to edit"
                                        className={`text-sm break-words cursor-text touch-manipulation transition-colors ${
                                          isPendingUncheck
                                            ? 'line-through text-slate-400 dark:text-slate-500'
                                            : 'text-slate-900 dark:text-slate-100'
                                        }`}
                                      >
                                        {item.text}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {!isEditing && (
                                      <button
                                        type="button"
                                        onClick={() => startEditItem(item.id, item.text)}
                                        aria-label={`Edit ${item.text}`}
                                        title="Edit item"
                                        className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1.5 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-opacity"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => togglePendingItem(item.id)}
                                      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 text-xs text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 px-2 py-1 rounded transition-opacity shrink-0"
                                    >
                                      {isPendingUncheck ? 'Undo' : 'Uncheck'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}

              {/* Standalone Notes with Checked Lines */}
              {resolved.noteGroups.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <StickyNote className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                        Quick Notes
                      </h3>
                    </div>
                  </div>

                  <div className="space-y-3 pl-0 sm:pl-3">
                    {resolved.noteGroups.map((ng) => {
                      const palette = SECTION_COLORS[ng.note.color];
                      return (
                        <div
                          key={ng.note.id}
                          className={`rounded-xl border ${palette.cardBorder} ${palette.cardBg} overflow-hidden`}
                        >
                          <div
                            className={`px-4 py-2.5 ${palette.headerBg} border-b ${palette.cardBorder} flex items-center justify-between gap-3`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${palette.dot}`} />
                              <span className={`text-sm font-semibold truncate ${palette.badgeText}`}>
                                {ng.note.title || 'Untitled Note'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onSelectView(
                                  ng.folder
                                    ? { type: 'folder', folderId: ng.folder.id }
                                    : { type: 'quick-notes' }
                                )
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0"
                            >
                              <span>Open note</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                            {ng.lines.map((line) => {
                              const isPendingUncheck = pendingNoteLineKeySet.has(
                                `${ng.note.id}::${line.id}`
                              );
                              const isEditing =
                                editingTarget?.kind === 'noteLine' &&
                                editingTarget.noteId === ng.note.id &&
                                editingTarget.lineId === line.id;
                              return (
                                <div
                                  key={line.id}
                                  className="group flex items-center justify-between gap-3 px-4 py-2.5 min-h-[44px]"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <button
                                      type="button"
                                      onClick={() => togglePendingNoteLine(ng.note.id, line.id)}
                                      aria-label={
                                        isPendingUncheck
                                          ? `Keep ${line.text}`
                                          : `Uncheck ${line.text}`
                                      }
                                      className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                                        isPendingUncheck
                                          ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-sky-500'
                                          : 'border-sky-600 dark:border-sky-400 bg-sky-600 dark:bg-sky-500 text-white'
                                      }`}
                                    >
                                      {!isPendingUncheck && (
                                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                      )}
                                    </button>
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingValue}
                                        onChange={(e) => setEditingValue(e.target.value)}
                                        onBlur={commitEdit}
                                        onKeyDown={handleEditKeyDown}
                                        aria-label="Edit item text"
                                        className="w-full min-w-0 px-2 py-1 text-sm rounded border border-sky-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                                      />
                                    ) : (
                                      <span
                                        onDoubleClick={() =>
                                          startEditNoteLine(ng.note.id, line.id, line.text)
                                        }
                                        onTouchEnd={(e) =>
                                          handleTouchDoubleTap(
                                            e,
                                            `section-note-${ng.note.id}-${line.id}`,
                                            () => startEditNoteLine(ng.note.id, line.id, line.text)
                                          )
                                        }
                                        title="Double-click or double-tap to edit"
                                        className={`text-sm break-words cursor-text touch-manipulation transition-colors ${
                                          isPendingUncheck
                                            ? 'line-through text-slate-400 dark:text-slate-500'
                                            : 'text-slate-900 dark:text-slate-100'
                                        }`}
                                      >
                                        {line.text}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {!isEditing && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          startEditNoteLine(ng.note.id, line.id, line.text)
                                        }
                                        aria-label={`Edit ${line.text}`}
                                        title="Edit item"
                                        className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1.5 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-opacity"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => togglePendingNoteLine(ng.note.id, line.id)}
                                      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 text-xs text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 px-2 py-1 rounded transition-opacity shrink-0"
                                    >
                                      {isPendingUncheck ? 'Undo' : 'Uncheck'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
