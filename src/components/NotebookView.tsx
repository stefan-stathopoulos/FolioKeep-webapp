import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  CheckCheck,
  CheckSquare,
  Download,
  Filter,
  Folder as FolderIcon,
  FolderInput,
  GripVertical,
  Minus,
  MousePointerClick,
  Palette,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { ActiveView, Notebook, Section, SectionColor, WorkspaceState } from '../types/workspace';
import { SECTION_COLOR_LIST, SECTION_COLORS } from '../utils/colors';

type SectionFilterValue =
  | 'all'
  | 'status:has-checked'
  | 'status:has-unchecked'
  | 'status:all-checked'
  | 'status:none-checked'
  | 'status:plain-only'
  | `color:${SectionColor}`;

interface NotebookViewProps {
  notebook: Notebook;
  workspace: WorkspaceState;
  highlightSectionId?: string;
  highlightItemId?: string;
  onSelectView: (view: ActiveView) => void;
  onRenameNotebook: (notebookId: string, title: string) => void;
  onMoveNotebookToFolder: (notebookId: string, folderId: string | null) => void;
  onDeleteNotebook: (notebookId: string) => void;
  onAddSection: (notebookId: string, title: string, color: SectionColor) => void;
  onUpdateSection: (
    sectionId: string,
    patch: Partial<Pick<Section, 'title' | 'color' | 'defaultCheckable' | 'isCollapsed'>>
  ) => void;
  onDeleteSection: (sectionId: string) => void;
  onReorderSection: (notebookId: string, draggedSectionId: string, targetSectionId: string) => void;
  onAddItem: (sectionId: string, text: string, hasCheckbox: boolean) => void;
  onUpdateItemText: (itemId: string, text: string) => void;
  onToggleItemChecked: (itemId: string) => void;
  onSelectAllInSection: (sectionId: string) => void;
  onInvertSectionSelection: (sectionId: string) => void;
  onToggleItemHasCheckbox: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onDeleteItemsBatch: (itemIds: string[]) => void;
  onMoveItemsBatch: (itemIds: string[], targetSectionId: string) => void;
  onMoveItem: (itemId: string, targetSectionId: string, targetItemId?: string) => void;
  onShiftItemOrder: (sectionId: string, itemId: string, direction: 'up' | 'down') => void;
  onExportNotebook: (notebook: Notebook) => void;
}

export const NotebookView: React.FC<NotebookViewProps> = ({
  notebook,
  workspace,
  highlightSectionId,
  highlightItemId,
  onSelectView,
  onRenameNotebook,
  onMoveNotebookToFolder,
  onDeleteNotebook,
  onAddSection,
  onUpdateSection,
  onDeleteSection,
  onReorderSection,
  onAddItem,
  onUpdateItemText,
  onToggleItemChecked,
  onSelectAllInSection,
  onInvertSectionSelection,
  onToggleItemHasCheckbox,
  onDeleteItem,
  onDeleteItemsBatch,
  onMoveItemsBatch,
  onMoveItem,
  onShiftItemOrder,
  onExportNotebook,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(notebook.title);

  const [addingSection, setAddingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionColor, setNewSectionColor] = useState<SectionColor>('blue');

  const [openColorPickerId, setOpenColorPickerId] = useState<string | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionTitleDraft, setSectionTitleDraft] = useState('');

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemTextDraft, setItemTextDraft] = useState('');

  const [newItemInputs, setNewItemInputs] = useState<Record<string, string>>({});
  const [newItemCheckableMap, setNewItemCheckableMap] = useState<Record<string, boolean>>({});

  const [draggingSectionId, setDraggingSectionId] = useState<string | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = useState<string | null>(null);
  const [draggingItem, setDraggingItem] = useState<{ itemId: string; fromSectionId: string } | null>(
    null
  );
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);

  const [sectionFilter, setSectionFilter] = useState<SectionFilterValue>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(() => new Set());
  const [moveTargetNotebookId, setMoveTargetNotebookId] = useState<string>(notebook.id);
  const [moveTargetSectionId, setMoveTargetSectionId] = useState<string>('');

  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [expandedSectionIds, setExpandedSectionIds] = useState<Set<string>>(() =>
    highlightSectionId ? new Set([highlightSectionId]) : new Set()
  );
  const prevNotebookIdRef = useRef<string>(notebook.id);
  const knownSectionIdsRef = useRef<Set<string>>(
    new Set(workspace.sections.filter((s) => s.notebookId === notebook.id).map((s) => s.id))
  );

  const sections = useMemo(
    () =>
      workspace.sections
        .filter((s) => s.notebookId === notebook.id)
        .sort((a, b) => a.order - b.order),
    [workspace.sections, notebook.id]
  );

  const filteredSections = useMemo(() => {
    if (sectionFilter === 'all') return sections;

    if (sectionFilter.startsWith('color:')) {
      const targetColor = sectionFilter.replace('color:', '') as SectionColor;
      return sections.filter((s) => s.color === targetColor);
    }

    return sections.filter((sec) => {
      const secItems = workspace.items.filter((i) => i.sectionId === sec.id);
      const checkableItems = secItems.filter((i) => i.hasCheckbox);
      switch (sectionFilter) {
        case 'status:has-checked':
          return checkableItems.some((i) => i.checked);
        case 'status:has-unchecked':
          return checkableItems.some((i) => !i.checked);
        case 'status:all-checked':
          return checkableItems.length > 0 && checkableItems.every((i) => i.checked);
        case 'status:none-checked':
          return checkableItems.every((i) => !i.checked);
        case 'status:plain-only':
          return secItems.some((i) => !i.hasCheckbox);
        default:
          return true;
      }
    });
  }, [sections, sectionFilter, workspace.items]);

  const targetNotebookSections = useMemo(
    () =>
      workspace.sections
        .filter((s) => s.notebookId === moveTargetNotebookId)
        .sort((a, b) => a.order - b.order),
    [workspace.sections, moveTargetNotebookId]
  );

  useEffect(() => {
    if (
      targetNotebookSections.length > 0 &&
      !targetNotebookSections.some((s) => s.id === moveTargetSectionId)
    ) {
      setMoveTargetSectionId(targetNotebookSections[0].id);
    } else if (targetNotebookSections.length === 0) {
      setMoveTargetSectionId('');
    }
  }, [targetNotebookSections, moveTargetSectionId]);

  useEffect(() => {
    setTitleDraft(notebook.title);
    setEditingTitle(false);
  }, [notebook.id, notebook.title]);

  useEffect(() => {
    if (prevNotebookIdRef.current !== notebook.id) {
      prevNotebookIdRef.current = notebook.id;
      knownSectionIdsRef.current = new Set(sections.map((s) => s.id));
      setExpandedSectionIds(highlightSectionId ? new Set([highlightSectionId]) : new Set());
      setSectionFilter('all');
      setSelectionMode(false);
      setSelectedItemIds(new Set());
      setMoveTargetNotebookId(notebook.id);
      return;
    }

    // Auto-expand any newly created section while viewing this notebook
    const newlyAddedIds = sections
      .map((s) => s.id)
      .filter((id) => !knownSectionIdsRef.current.has(id));
    if (newlyAddedIds.length > 0) {
      setExpandedSectionIds((prev) => {
        const next = new Set(prev);
        newlyAddedIds.forEach((id) => next.add(id));
        return next;
      });
    }
    knownSectionIdsRef.current = new Set(sections.map((s) => s.id));
  }, [notebook.id, highlightSectionId, sections]);

  useEffect(() => {
    if (highlightSectionId) {
      setExpandedSectionIds((prev) => {
        if (prev.has(highlightSectionId)) return prev;
        const next = new Set(prev);
        next.add(highlightSectionId);
        return next;
      });
      if (sectionRefs.current[highlightSectionId]) {
        sectionRefs.current[highlightSectionId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    }
  }, [highlightSectionId, notebook.id]);

  const toggleSectionExpanded = (sectionId: string) => {
    setExpandedSectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) {
        next.delete(sectionId);
      } else {
        next.add(sectionId);
      }
      return next;
    });
  };

  const toggleItemSelection = (itemId: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const selectAllItemsInSectionForBatch = (sectionId: string) => {
    const ids = workspace.items.filter((i) => i.sectionId === sectionId).map((i) => i.id);
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  };

  const invertSelectionInSectionForBatch = (sectionId: string) => {
    const ids = workspace.items.filter((i) => i.sectionId === sectionId).map((i) => i.id);
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const folder = notebook.folderId
    ? workspace.folders.find((f) => f.id === notebook.folderId) ?? null
    : null;

  const handleCommitTitle = () => {
    if (titleDraft.trim() && titleDraft.trim() !== notebook.title) {
      onRenameNotebook(notebook.id, titleDraft.trim());
    }
    setEditingTitle(false);
  };

  const handleCreateSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionTitle.trim()) return;
    onAddSection(notebook.id, newSectionTitle.trim(), newSectionColor);
    setNewSectionTitle('');
    setAddingSection(false);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
      {/* Breadcrumb & Notebook Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            {folder ? (
              <button
                type="button"
                onClick={() => onSelectView({ type: 'folder', folderId: folder.id })}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <FolderIcon className="w-3.5 h-3.5" />
                <span>{folder.name}</span>
              </button>
            ) : (
              <span>Unfiled Notebook</span>
            )}
            <span aria-hidden="true">/</span>
            <select
              aria-label="Move notebook to folder"
              value={notebook.folderId ?? ''}
              onChange={(e) =>
                onMoveNotebookToFolder(notebook.id, e.target.value ? e.target.value : null)
              }
              className="bg-transparent text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white focus:outline-none cursor-pointer"
            >
              <option value="">Move: Unfiled</option>
              {workspace.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  Move: {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-1.5 flex items-center gap-2">
            {editingTitle ? (
              <input
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={handleCommitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(notebook.title);
                    setEditingTitle(false);
                  }
                }}
                className="font-display text-2xl sm:text-3xl font-bold bg-transparent border-b-2 border-sky-500 text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            ) : (
              <h1
                onClick={() => setEditingTitle(true)}
                title="Click to rename notebook"
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 cursor-text hover:opacity-85 truncate"
              >
                {notebook.title}
              </h1>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative inline-flex items-center">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <select
              aria-label="Filter sections by color or check status"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value as SectionFilterValue)}
              className="h-10 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
            >
              <option value="all">All Sections</option>
              <optgroup label="By Check Status">
                <option value="status:has-checked">Has Checked Items</option>
                <option value="status:has-unchecked">Has Unchecked Items</option>
                <option value="status:all-checked">All Checked Complete</option>
                <option value="status:none-checked">No Checked Items</option>
                <option value="status:plain-only">Has Plain Notes (No Checkbox)</option>
              </optgroup>
              <optgroup label="By Color">
                {SECTION_COLOR_LIST.map((c) => (
                  <option key={c.id} value={`color:${c.id}`}>
                    Color: {c.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectionMode((prev) => {
                if (prev) setSelectedItemIds(new Set());
                return !prev;
              });
            }}
            className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              selectionMode
                ? 'border-sky-600 bg-sky-600 dark:bg-sky-500 text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            <span>{selectionMode ? 'Done Selecting' : 'Select Items'}</span>
          </button>

          <button
            type="button"
            onClick={() => setAddingSection(true)}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Section</span>
          </button>

          <button
            type="button"
            onClick={() => onExportNotebook(notebook)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={() => onDeleteNotebook(notebook.id)}
            title="Delete notebook"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Batch Selection Mode Action Bar */}
      {selectionMode && (
        <div className="mt-4 rounded-xl border border-sky-200 dark:border-sky-800/80 bg-sky-50/80 dark:bg-sky-950/40 px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono-nums text-xs font-semibold text-sky-900 dark:text-sky-100">
              {selectedItemIds.size} {selectedItemIds.size === 1 ? 'item' : 'items'} selected
            </span>
            <span className="text-xs text-sky-800/80 dark:text-sky-300/80">
              Click any item (checked, unchecked, or plain) to select
            </span>
            {selectedItemIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedItemIds(new Set())}
                className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <FolderInput className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <select
                aria-label="Target notebook"
                value={moveTargetNotebookId}
                onChange={(e) => setMoveTargetNotebookId(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {workspace.notebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.id === notebook.id ? `${nb.title} (Current)` : nb.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Target section"
                value={moveTargetSectionId}
                onChange={(e) => setMoveTargetSectionId(e.target.value)}
                disabled={targetNotebookSections.length === 0}
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-50"
              >
                {targetNotebookSections.length === 0 ? (
                  <option value="">No sections in notebook</option>
                ) : (
                  targetNotebookSections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.title} ({SECTION_COLORS[sec.color].label})
                    </option>
                  ))
                )}
              </select>

              <button
                type="button"
                disabled={selectedItemIds.size === 0 || !moveTargetSectionId}
                onClick={() => {
                  const ids = Array.from(selectedItemIds);
                  onMoveItemsBatch(ids, moveTargetSectionId);
                  setSelectedItemIds(new Set());
                }}
                className="h-9 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 hover:opacity-90 whitespace-nowrap"
              >
                Move
              </button>
            </div>

            <button
              type="button"
              disabled={selectedItemIds.size === 0}
              onClick={() => {
                const ids = Array.from(selectedItemIds);
                onDeleteItemsBatch(ids);
                setSelectedItemIds(new Set());
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-40 hover:bg-rose-700 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete ({selectedItemIds.size})</span>
            </button>
          </div>
        </div>
      )}

      {/* Add Section Inline Panel */}
      {addingSection && (
        <form
          onSubmit={handleCreateSection}
          className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <input
            autoFocus
            type="text"
            value={newSectionTitle}
            onChange={(e) => setNewSectionTitle(e.target.value)}
            placeholder="Section title (e.g. Dairies, Drinks, Packing)..."
            className="flex-1 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />

          <div className="flex items-center gap-1.5">
            {SECTION_COLOR_LIST.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setNewSectionColor(c.id)}
                aria-label={`Color ${c.label}`}
                title={c.label}
                className={`w-6 h-6 rounded-full ${c.dot} flex items-center justify-center transition-transform ${
                  newSectionColor === c.id
                    ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 dark:ring-offset-slate-900 scale-110'
                    : 'opacity-75 hover:opacity-100'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              className="h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
            >
              Create Section
            </button>
            <button
              type="button"
              onClick={() => setAddingSection(false)}
              className="h-10 px-3 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Sections Grid */}
      {sections.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            This notebook has no sections yet.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add colored sections to organize checkable items and plain notes.
          </p>
          <button
            type="button"
            onClick={() => setAddingSection(true)}
            className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Section</span>
          </button>
        </div>
      ) : filteredSections.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No sections match the active filter.
          </p>
          <button
            type="button"
            onClick={() => setSectionFilter('all')}
            className="mt-3 inline-flex items-center h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Clear Filter
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {filteredSections.map((sec) => {
            const palette = SECTION_COLORS[sec.color];
            const secItems = workspace.items
              .filter((i) => i.sectionId === sec.id)
              .sort((a, b) => a.order - b.order);

            const isHighlighted = highlightSectionId === sec.id;
            const newItemText = newItemInputs[sec.id] ?? '';
            const defaultCheck =
              newItemCheckableMap[sec.id] !== undefined
                ? newItemCheckableMap[sec.id]
                : sec.defaultCheckable;

            const isSectionDropTarget = dragOverSectionId === sec.id;
            const isCollapsed = !expandedSectionIds.has(sec.id);
            const checkableItems = secItems.filter((i) => i.hasCheckbox);
            const hasAnyCheckboxes = checkableItems.length > 0;
            const checkedCount = checkableItems.filter((i) => i.checked).length;
            const checkableCount = checkableItems.length;
            const totalCount = secItems.length;

            return (
              <div
                key={sec.id}
                ref={(el) => {
                  sectionRefs.current[sec.id] = el;
                }}
                onDragOver={(e) => {
                  if (draggingSectionId && draggingSectionId !== sec.id) {
                    e.preventDefault();
                    setDragOverSectionId(sec.id);
                  } else if (draggingItem) {
                    e.preventDefault();
                    setDragOverSectionId(sec.id);
                  }
                }}
                onDragLeave={() => setDragOverSectionId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggingSectionId && draggingSectionId !== sec.id) {
                    onReorderSection(notebook.id, draggingSectionId, sec.id);
                  } else if (draggingItem && !dragOverItemId) {
                    onMoveItem(draggingItem.itemId, sec.id);
                  }
                  setDraggingSectionId(null);
                  setDragOverSectionId(null);
                  setDraggingItem(null);
                  setDragOverItemId(null);
                }}
                className={`rounded-xl border ${palette.cardBorder} ${palette.cardBg} transition-all ${
                  isHighlighted ? 'ring-2 ring-sky-500' : ''
                } ${isSectionDropTarget ? 'ring-2 ring-sky-500/80' : ''}`}
              >
                {/* Section Header */}
                <div
                  className={`px-3.5 py-2.5 ${palette.headerBg} ${
                    isCollapsed ? 'rounded-xl' : `border-b ${palette.cardBorder} rounded-t-xl`
                  } flex flex-wrap items-center justify-between gap-2`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      draggable
                      onDragStart={() => setDraggingSectionId(sec.id)}
                      onDragEnd={() => {
                        setDraggingSectionId(null);
                        setDragOverSectionId(null);
                      }}
                      title="Drag to reorder section"
                      className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 shrink-0"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>

                    <button
                      type="button"
                      onClick={() => toggleSectionExpanded(sec.id)}
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? `Expand ${sec.title}` : `Shrink ${sec.title}`}
                      title={isCollapsed ? 'Expand section' : 'Shrink to title'}
                      className="w-6 h-6 rounded-md border border-slate-300/90 dark:border-slate-600/80 bg-white/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      {isCollapsed ? (
                        <Plus className="w-3.5 h-3.5" />
                      ) : (
                        <Minus className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${palette.dot}`} />

                    {editingSectionId === sec.id ? (
                      <input
                        autoFocus
                        value={sectionTitleDraft}
                        onChange={(e) => setSectionTitleDraft(e.target.value)}
                        onBlur={() => {
                          if (sectionTitleDraft.trim()) {
                            onUpdateSection(sec.id, { title: sectionTitleDraft.trim() });
                          }
                          setEditingSectionId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (sectionTitleDraft.trim()) {
                              onUpdateSection(sec.id, { title: sectionTitleDraft.trim() });
                            }
                            setEditingSectionId(null);
                          }
                          if (e.key === 'Escape') setEditingSectionId(null);
                        }}
                        className="flex-1 min-w-0 h-7 px-2 text-sm font-semibold rounded border border-sky-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                      />
                    ) : (
                      <div className="flex items-baseline gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSectionId(sec.id);
                            setSectionTitleDraft(sec.title);
                          }}
                          title="Click to rename section"
                          className={`font-display text-sm font-bold truncate text-left ${palette.badgeText} hover:underline`}
                        >
                          {sec.title}
                        </button>
                        <span
                          title={`${checkedCount} selected of ${checkableCount} checkable items (${totalCount} total items)`}
                          className={`font-mono-nums text-xs opacity-75 whitespace-nowrap shrink-0 ${palette.badgeText}`}
                        >
                          {checkedCount}/{checkableCount} ({totalCount})
                        </span>
                      </div>
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="flex items-center gap-1 shrink-0 relative">
                      {(hasAnyCheckboxes || selectionMode) && (
                        <div className="flex items-center gap-1 mr-1">
                          <button
                            type="button"
                            onClick={() =>
                              selectionMode
                                ? selectAllItemsInSectionForBatch(sec.id)
                                : onSelectAllInSection(sec.id)
                            }
                            title={
                              selectionMode
                                ? 'Select all items in this section'
                                : 'Select all items with checkboxes'
                            }
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-300/70 dark:border-slate-700 bg-white/75 dark:bg-slate-900/60 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                          >
                            <CheckCheck className="w-3 h-3" />
                            <span>Select all</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              selectionMode
                                ? invertSelectionInSectionForBatch(sec.id)
                                : onInvertSectionSelection(sec.id)
                            }
                            title="Invert current selection"
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-300/70 dark:border-slate-700 bg-white/75 dark:bg-slate-900/60 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>Invert</span>
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setOpenColorPickerId(openColorPickerId === sec.id ? null : sec.id)
                        }
                        title="Change section color"
                        className="p-1.5 rounded-md text-slate-500 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                      >
                        <Palette className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteSection(sec.id)}
                        title="Delete section"
                        className="p-1.5 rounded-md text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      {openColorPickerId === sec.id && (
                        <div className="absolute right-0 top-9 z-20 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex items-center gap-1.5">
                          {SECTION_COLOR_LIST.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                onUpdateSection(sec.id, { color: c.id });
                                setOpenColorPickerId(null);
                              }}
                              title={c.label}
                              className={`w-6 h-6 rounded-full ${c.dot} ${
                                sec.color === c.id
                                  ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-slate-100'
                                  : ''
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {!isCollapsed && (
                  <>
                    {/* Items List */}
                    <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                      {secItems.length === 0 ? (
                        <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                          Empty section — add an item below or drag items here.
                        </div>
                  ) : (
                    secItems.map((item, idx) => {
                      const isItemDropTarget = dragOverItemId === item.id;
                      const isItemHighlighted = highlightItemId === item.id;
                      const isBatchSelected = selectedItemIds.has(item.id);
                      return (
                        <div
                          key={item.id}
                          draggable={!selectionMode}
                          onClick={() => {
                            if (selectionMode) {
                              toggleItemSelection(item.id);
                            }
                          }}
                          onDragStart={(e) => {
                            if (selectionMode) return;
                            e.stopPropagation();
                            setDraggingItem({ itemId: item.id, fromSectionId: sec.id });
                          }}
                          onDragOver={(e) => {
                            if (draggingItem && draggingItem.itemId !== item.id) {
                              e.preventDefault();
                              e.stopPropagation();
                              setDragOverItemId(item.id);
                            }
                          }}
                          onDragLeave={() => setDragOverItemId(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (draggingItem && draggingItem.itemId !== item.id) {
                              onMoveItem(draggingItem.itemId, sec.id, item.id);
                            }
                            setDraggingItem(null);
                            setDragOverItemId(null);
                            setDragOverSectionId(null);
                          }}
                          onDragEnd={() => {
                            setDraggingItem(null);
                            setDragOverItemId(null);
                            setDragOverSectionId(null);
                          }}
                          className={`group flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] transition-colors ${
                            selectionMode ? 'cursor-pointer hover:bg-sky-500/10' : ''
                          } ${isBatchSelected ? 'bg-sky-500/15 dark:bg-sky-500/20' : ''} ${
                            isItemDropTarget ? 'bg-sky-500/15' : ''
                          } ${isItemHighlighted ? 'bg-amber-300/20 dark:bg-amber-500/20' : ''}`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {selectionMode ? (
                              <span
                                aria-hidden="true"
                                className={`w-5 h-5 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                                  isBatchSelected
                                    ? 'bg-sky-600 dark:bg-sky-500 border-sky-600 dark:border-sky-500 text-white'
                                    : 'border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-900'
                                }`}
                              >
                                {isBatchSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              </span>
                            ) : (
                              <span
                                title="Drag item to reorder or move to another section"
                                className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1 -ml-1 shrink-0"
                              >
                                <GripVertical className="w-3.5 h-3.5" />
                              </span>
                            )}

                            {item.hasCheckbox ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  if (selectionMode) {
                                    e.stopPropagation();
                                    toggleItemSelection(item.id);
                                    return;
                                  }
                                  onToggleItemChecked(item.id);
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
                                } ${selectionMode ? 'opacity-60' : ''}`}
                              >
                                {item.checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                              </button>
                            ) : (
                              <span
                                className={`w-1.5 h-1.5 rounded-full mx-1.5 shrink-0 ${palette.dot}`}
                              />
                            )}

                            {!selectionMode && editingItemId === item.id ? (
                              <input
                                autoFocus
                                value={itemTextDraft}
                                onChange={(e) => setItemTextDraft(e.target.value)}
                                onBlur={() => {
                                  if (itemTextDraft.trim()) {
                                    onUpdateItemText(item.id, itemTextDraft.trim());
                                  }
                                  setEditingItemId(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    if (itemTextDraft.trim()) {
                                      onUpdateItemText(item.id, itemTextDraft.trim());
                                    }
                                    setEditingItemId(null);
                                  }
                                  if (e.key === 'Escape') setEditingItemId(null);
                                }}
                                className="flex-1 min-w-0 h-7 px-2 text-sm rounded border border-sky-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (selectionMode) return;
                                  setEditingItemId(item.id);
                                  setItemTextDraft(item.text);
                                }}
                                className={`text-left text-sm flex-1 min-w-0 break-words ${
                                  item.hasCheckbox && item.checked
                                    ? 'text-slate-900 dark:text-slate-100 font-medium'
                                    : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {item.text}
                              </button>
                            )}
                          </div>

                          {/* Item Controls */}
                          <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleItemHasCheckbox(item.id)}
                              title={
                                item.hasCheckbox
                                  ? 'Hide left checkmark (make plain note)'
                                  : 'Add left checkmark'
                              }
                              className="p-1.5 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-black/5 dark:hover:bg-white/10"
                            >
                              {item.hasCheckbox ? (
                                <CheckSquare className="w-3.5 h-3.5" />
                              ) : (
                                <Square className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onShiftItemOrder(sec.id, item.id, 'up')}
                              title="Move up"
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={idx === secItems.length - 1}
                              onClick={() => onShiftItemOrder(sec.id, item.id, 'down')}
                              title="Move down"
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onDeleteItem(item.id)}
                              title="Delete item"
                              className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Add Item Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newItemText.trim()) return;
                    onAddItem(sec.id, newItemText.trim(), defaultCheck);
                    setNewItemInputs((prev) => ({ ...prev, [sec.id]: '' }));
                  }}
                  className="px-3 py-2.5 border-t border-slate-200/60 dark:border-slate-800/70 flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setNewItemCheckableMap((prev) => ({
                        ...prev,
                        [sec.id]: !defaultCheck,
                      }))
                    }
                    title={
                      defaultCheck
                        ? 'New items include a checkmark (click to add plain text instead)'
                        : 'New items are plain text (click to include a checkmark)'
                    }
                    className={`p-1.5 rounded-md border text-xs transition-colors shrink-0 ${
                      defaultCheck
                        ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {defaultCheck ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <input
                    type="text"
                    value={newItemText}
                    onChange={(e) =>
                      setNewItemInputs((prev) => ({ ...prev, [sec.id]: e.target.value }))
                    }
                    placeholder={
                      defaultCheck ? 'Add checkable item...' : 'Add plain note item...'
                    }
                    className="flex-1 min-w-0 h-8 px-2.5 text-sm rounded-md bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />

                  <button
                    type="submit"
                    className="h-8 px-3 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 shrink-0"
                  >
                    Add
                  </button>
                    </form>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
