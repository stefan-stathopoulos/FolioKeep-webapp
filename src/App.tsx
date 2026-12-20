import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { ContentsView } from './components/ContentsView';
import { CustomListModal } from './components/CustomListModal';
import { FolderView } from './components/FolderView';
import { ImportExportModal } from './components/ImportExportModal';
import { ListsView } from './components/ListsView';
import { NotebookView } from './components/NotebookView';
import { QuickNotesView } from './components/QuickNotesView';
import { SearchModal } from './components/SearchModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { createSeedWorkspace } from './data/seedWorkspace';
import {
  ActiveView,
  CustomList,
  Notebook,
  Section,
  SectionColor,
  StandaloneNote,
  ThemeMode,
  WorkspaceState,
} from './types/workspace';
import { ExportScope, makeNoteFromStandalone, ParsedImportBundle } from './utils/importExport';
import { getSectionColorCycle } from './utils/listSelectors';
import { loadTheme, loadWorkspace, saveTheme, saveWorkspace, uid } from './utils/storage';

const MAX_UNDO_STEPS = 30;

interface UndoEntry {
  workspace: WorkspaceState;
  activeView: ActiveView;
  label: string;
  coalesceKey?: string;
  timestamp: number;
}

interface WorkspaceHistoryState {
  workspace: WorkspaceState;
  undoStack: UndoEntry[];
}

type HistoryAction =
  | {
      type: 'COMMIT';
      updater: (prev: WorkspaceState) => WorkspaceState;
      activeView: ActiveView;
      label: string;
      skipUndo?: boolean;
      coalesceKey?: string;
      timestamp: number;
    }
  | {
      type: 'UNDO';
    };

function workspaceHistoryReducer(
  state: WorkspaceHistoryState,
  action: HistoryAction
): WorkspaceHistoryState {
  if (action.type === 'UNDO') {
    if (state.undoStack.length === 0) return state;
    const target = state.undoStack[state.undoStack.length - 1];
    return {
      workspace: target.workspace,
      undoStack: state.undoStack.slice(0, -1),
    };
  }

  const nextWorkspace = action.updater(state.workspace);
  if (nextWorkspace === state.workspace) {
    return state;
  }

  if (action.skipUndo) {
    return {
      ...state,
      workspace: nextWorkspace,
    };
  }

  const last = state.undoStack[state.undoStack.length - 1];
  if (
    action.coalesceKey &&
    last &&
    last.coalesceKey === action.coalesceKey &&
    action.timestamp - last.timestamp < 3000
  ) {
    const updatedLast: UndoEntry = {
      ...last,
      label: action.label,
      timestamp: action.timestamp,
    };
    return {
      workspace: nextWorkspace,
      undoStack: [...state.undoStack.slice(0, -1), updatedLast],
    };
  }

  const entry: UndoEntry = {
    workspace: state.workspace,
    activeView: action.activeView,
    label: action.label,
    coalesceKey: action.coalesceKey,
    timestamp: action.timestamp,
  };

  return {
    workspace: nextWorkspace,
    undoStack: [...state.undoStack, entry].slice(-MAX_UNDO_STEPS),
  };
}

interface ToastState {
  message: string;
  canUndo?: boolean;
}

export default function App() {
  const [historyState, dispatchHistory] = useReducer(
    workspaceHistoryReducer,
    undefined,
    () => ({
      workspace: loadWorkspace(),
      undoStack: [],
    })
  );
  const { workspace, undoStack } = historyState;

  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [activeView, setActiveView] = useState<ActiveView>({ type: 'lists', listId: 'master' });
  const activeViewRef = useRef<ActiveView>(activeView);
  activeViewRef.current = activeView;

  const undoStackRef = useRef<UndoEntry[]>(undoStack);
  undoStackRef.current = undoStack;

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [customListModalOpen, setCustomListModalOpen] = useState(false);
  const [editingCustomList, setEditingCustomList] = useState<CustomList | null>(null);
  const [presetFolderIdsForCustomList, setPresetFolderIdsForCustomList] = useState<string[]>([]);

  const [importExportOpen, setImportExportOpen] = useState(false);
  const [importExportTab, setImportExportTab] = useState<'import' | 'export' | 'backup'>('import');
  const [exportScope, setExportScope] = useState<ExportScope | undefined>(undefined);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const commitWorkspace = useCallback(
    (
      updater: WorkspaceState | ((prev: WorkspaceState) => WorkspaceState),
      options?: { label?: string; skipUndo?: boolean; coalesceKey?: string }
    ) => {
      const fn = typeof updater === 'function' ? updater : () => updater;
      dispatchHistory({
        type: 'COMMIT',
        updater: fn,
        activeView: activeViewRef.current,
        label: options?.label ?? 'change',
        skipUndo: options?.skipUndo,
        coalesceKey: options?.coalesceKey,
        timestamp: Date.now(),
      });
    },
    []
  );

  // Sync theme to document root & localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // Persist workspace to localStorage on every state update
  useEffect(() => {
    saveWorkspace(workspace);
  }, [workspace]);

  const showToast = useCallback((message: string, canUndo = false) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, canUndo });
    toastTimerRef.current = window.setTimeout(
      () => {
        setToast(null);
        toastTimerRef.current = null;
      },
      canUndo ? 5000 : 2600
    );
  }, []);

  const handleUndo = useCallback(() => {
    const currentStack = undoStackRef.current;
    if (currentStack.length === 0) return;
    const lastEntry = currentStack[currentStack.length - 1];
    dispatchHistory({ type: 'UNDO' });
    setActiveView(lastEntry.activeView);
    showToast(`Undid: ${lastEntry.label}`, false);
  }, [showToast]);

  // Global keyboard shortcuts: Cmd/Ctrl + K or '/' for search, Cmd/Ctrl + Z for Undo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '') ||
        Boolean(target?.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !isEditingText) {
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (e.key === '/' && !isEditingText) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo]);

  // Folder CRUD
  const handleToggleFolderExpand = (folderId: string) => {
    commitWorkspace(
      (prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          f.id === folderId ? { ...f, isExpanded: !f.isExpanded } : f
        ),
      }),
      { skipUndo: true }
    );
  };

  const handleCreateFolder = (name: string) => {
    const newId = uid('folder');
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        folders: [
          ...prev.folders,
          {
            id: newId,
            name,
            isExpanded: true,
            order: prev.folders.length,
            updatedAt: now,
          },
        ],
      }),
      { label: `Create folder "${name}"` }
    );
    showToast(`Folder "${name}" created`, true);
  };

  const handleRenameFolder = (folderId: string, name: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const existing = prev.folders.find((f) => f.id === folderId);
        if (!existing || existing.name === name) return prev;
        return {
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === folderId ? { ...f, name, updatedAt: now } : f
          ),
        };
      },
      { label: `Rename folder to "${name}"` }
    );
  };

  const handleDeleteFolder = (folderId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        folders: prev.folders.filter((f) => f.id !== folderId),
        notebooks: prev.notebooks.map((nb) =>
          nb.folderId === folderId ? { ...nb, folderId: null, updatedAt: now } : nb
        ),
        notes: prev.notes.map((n) =>
          n.folderId === folderId ? { ...n, folderId: null, updatedAt: now } : n
        ),
        customLists: prev.customLists.map((cl) =>
          cl.folderIds.includes(folderId)
            ? {
                ...cl,
                folderIds: cl.folderIds.filter((id) => id !== folderId),
                updatedAt: now,
              }
            : cl
        ),
      }),
      { label: 'Delete folder' }
    );
    if (activeView.type === 'folder' && activeView.folderId === folderId) {
      setActiveView({ type: 'lists', listId: 'master' });
    }
    showToast('Folder removed (items moved to Unfiled)', true);
  };

  // Notebook CRUD
  const handleCreateNotebook = (title: string, folderId: string | null) => {
    const now = new Date().toISOString();
    const nbId = uid('nb');
    const secId = uid('sec');
    commitWorkspace(
      (prev) => ({
        ...prev,
        notebooks: [
          ...prev.notebooks,
          {
            id: nbId,
            title,
            folderId,
            order: prev.notebooks.filter((n) => n.folderId === folderId).length,
            updatedAt: now,
          },
        ],
        sections: [
          ...prev.sections,
          {
            id: secId,
            notebookId: nbId,
            title: 'General',
            color: 'blue',
            order: 0,
            defaultCheckable: true,
            updatedAt: now,
          },
        ],
      }),
      { label: `Create notebook "${title}"` }
    );
    setActiveView({ type: 'notebook', notebookId: nbId });
  };

  const handleRenameNotebook = (notebookId: string, title: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const existing = prev.notebooks.find((nb) => nb.id === notebookId);
        if (!existing || existing.title === title) return prev;
        return {
          ...prev,
          notebooks: prev.notebooks.map((nb) =>
            nb.id === notebookId ? { ...nb, title, updatedAt: now } : nb
          ),
        };
      },
      { label: `Rename notebook to "${title}"` }
    );
  };

  const handleMoveNotebookToFolder = (notebookId: string, folderId: string | null) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notebooks: prev.notebooks.map((nb) =>
          nb.id === notebookId ? { ...nb, folderId, updatedAt: now } : nb
        ),
      }),
      { label: 'Move notebook' }
    );
  };

  const handleDeleteNotebook = (notebookId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const removedSectionIds = new Set(
          prev.sections.filter((s) => s.notebookId === notebookId).map((s) => s.id)
        );
        return {
          ...prev,
          notebooks: prev.notebooks.filter((n) => n.id !== notebookId),
          sections: prev.sections.filter((s) => s.notebookId !== notebookId),
          items: prev.items.filter((i) => !removedSectionIds.has(i.sectionId)),
          customLists: prev.customLists.map((cl) =>
            cl.notebookIds.includes(notebookId)
              ? {
                  ...cl,
                  notebookIds: cl.notebookIds.filter((id) => id !== notebookId),
                  updatedAt: now,
                }
              : cl
          ),
        };
      },
      { label: 'Delete notebook' }
    );
    setActiveView({ type: 'lists', listId: 'master' });
    showToast('Notebook deleted', true);
  };

  // Section CRUD & Reordering
  const handleAddSection = (notebookId: string, title: string, color: SectionColor) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const otherSections = prev.sections.filter((s) => s.notebookId !== notebookId);
        const nbSections = prev.sections
          .filter((s) => s.notebookId === notebookId)
          .sort((a, b) => a.order - b.order);

        const insertIdx = Math.min(1, nbSections.length);
        const newSection: Section = {
          id: uid('sec'),
          notebookId,
          title,
          color,
          order: insertIdx,
          defaultCheckable: true,
          updatedAt: now,
        };

        const reordered = [...nbSections];
        reordered.splice(insertIdx, 0, newSection);
        const normalizedNbSections = reordered.map((sec, idx) =>
          sec.id === newSection.id
            ? { ...sec, order: idx }
            : sec.order !== idx
              ? { ...sec, order: idx, updatedAt: now }
              : sec
        );

        return {
          ...prev,
          sections: [...otherSections, ...normalizedNbSections],
        };
      },
      { label: `Add section "${title}"` }
    );
  };

  const handleUpdateSection = (
    sectionId: string,
    patch: Partial<Pick<Section, 'title' | 'color' | 'defaultCheckable' | 'isCollapsed'>>
  ) => {
    const isOnlyCollapseToggle =
      Object.keys(patch).length === 1 && patch.isCollapsed !== undefined;
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        sections: prev.sections.map((s) =>
          s.id === sectionId
            ? { ...s, ...patch, ...(isOnlyCollapseToggle ? {} : { updatedAt: now }) }
            : s
        ),
      }),
      {
        label: patch.title ? `Rename section` : 'Update section',
        skipUndo: isOnlyCollapseToggle,
      }
    );
  };

  const handleToggleNotebookContentsCollapsed = (notebookId: string) => {
    commitWorkspace(
      (prev) => ({
        ...prev,
        notebooks: prev.notebooks.map((nb) =>
          nb.id === notebookId ? { ...nb, isContentsCollapsed: !nb.isContentsCollapsed } : nb
        ),
      }),
      { skipUndo: true }
    );
  };

  const handleDeleteSection = (sectionId: string) => {
    commitWorkspace(
      (prev) => ({
        ...prev,
        sections: prev.sections.filter((s) => s.id !== sectionId),
        items: prev.items.filter((i) => i.sectionId !== sectionId),
      }),
      { label: 'Delete section' }
    );
    showToast('Section deleted', true);
  };

  const handleReorderSection = (
    notebookId: string,
    draggedSectionId: string,
    targetSectionId: string
  ) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const nbSections = prev.sections
          .filter((s) => s.notebookId === notebookId)
          .sort((a, b) => a.order - b.order);
        const fromIdx = nbSections.findIndex((s) => s.id === draggedSectionId);
        const toIdx = nbSections.findIndex((s) => s.id === targetSectionId);
        if (fromIdx < 0 || toIdx < 0) return prev;

        const reordered = [...nbSections];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);

        const orderMap = new Map(reordered.map((s, i) => [s.id, i]));
        return {
          ...prev,
          sections: prev.sections.map((s) => {
            const nextOrder = orderMap.get(s.id);
            if (nextOrder === undefined) return s;
            return nextOrder !== s.order ? { ...s, order: nextOrder, updatedAt: now } : s;
          }),
        };
      },
      { label: 'Reorder sections' }
    );
  };

  // Section Items CRUD & Drag-and-Drop
  const handleAddItem = (sectionId: string, text: string, hasCheckbox: boolean) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: [
          ...prev.items,
          {
            id: uid('item'),
            sectionId,
            text,
            hasCheckbox,
            checked: false,
            order: prev.items.filter((i) => i.sectionId === sectionId).length,
            updatedAt: now,
          },
        ],
      }),
      { label: 'Add item' }
    );
  };

  const handleUpdateItemText = (itemId: string, text: string) => {
    const existing = workspace.items.find((i) => i.id === itemId);
    if (!existing || existing.text === text) return;
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.map((i) => (i.id === itemId ? { ...i, text, updatedAt: now } : i)),
      }),
      { label: 'Edit item' }
    );
    showToast('Item updated', true);
  };

  const handleBatchUncheckItems = (
    itemIds: string[],
    noteLines: Array<{ noteId: string; lineId: string }>
  ) => {
    const itemIdSet = new Set(itemIds);
    const noteLineByNote = new Map<string, Set<string>>();
    for (const entry of noteLines) {
      let set = noteLineByNote.get(entry.noteId);
      if (!set) {
        set = new Set<string>();
        noteLineByNote.set(entry.noteId, set);
      }
      set.add(entry.lineId);
    }

    const total = itemIdSet.size + noteLines.length;
    if (total === 0) return;

    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          itemIdSet.has(i.id) ? { ...i, checked: false, updatedAt: now } : i
        ),
        notes: prev.notes.map((n) => {
          const lineSet = noteLineByNote.get(n.id);
          if (!lineSet) return n;
          return {
            ...n,
            lines: n.lines.map((l) =>
              lineSet.has(l.id) ? { ...l, checked: false, updatedAt: now } : l
            ),
            updatedAt: now,
          };
        }),
      }),
      { label: `Uncheck ${total} ${total === 1 ? 'item' : 'items'}` }
    );

    showToast(`Updated list — ${total} ${total === 1 ? 'item' : 'items'} unchecked`, true);
  };

  const handleToggleItemChecked = (itemId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          i.id === itemId ? { ...i, checked: !i.checked, updatedAt: now } : i
        ),
      }),
      { label: 'Toggle item check' }
    );
  };

  const handleSelectAllInSection = (sectionId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          i.sectionId === sectionId && i.hasCheckbox && !i.checked
            ? { ...i, checked: true, updatedAt: now }
            : i
        ),
      }),
      { label: 'Select all in section' }
    );
  };

  const handleInvertSectionSelection = (sectionId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          i.sectionId === sectionId && i.hasCheckbox
            ? { ...i, checked: !i.checked, updatedAt: now }
            : i
        ),
      }),
      { label: 'Invert section selection' }
    );
  };

  const handleToggleItemHasCheckbox = (itemId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          i.id === itemId
            ? {
                ...i,
                hasCheckbox: !i.hasCheckbox,
                checked: !i.hasCheckbox ? i.checked : false,
                updatedAt: now,
              }
            : i
        ),
      }),
      { label: 'Toggle item checkbox' }
    );
  };

  const handleDeleteItem = (itemId: string) => {
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== itemId),
      }),
      { label: 'Delete item' }
    );
    showToast('Item deleted', true);
  };

  const handleDeleteItemsBatch = (itemIds: string[]) => {
    if (itemIds.length === 0) return;
    const idSet = new Set(itemIds);
    commitWorkspace(
      (prev) => ({
        ...prev,
        items: prev.items.filter((i) => !idSet.has(i.id)),
      }),
      { label: `Delete ${itemIds.length} ${itemIds.length === 1 ? 'item' : 'items'}` }
    );
    showToast(`Deleted ${itemIds.length} ${itemIds.length === 1 ? 'item' : 'items'}`, true);
  };

  const handleMoveItemsBatch = (itemIds: string[], targetSectionId: string) => {
    if (itemIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(itemIds);
    const targetSec = workspace.sections.find((s) => s.id === targetSectionId);
    const targetNb = targetSec
      ? workspace.notebooks.find((n) => n.id === targetSec.notebookId)
      : undefined;
    const targetLabel = targetSec
      ? targetNb
        ? `${targetNb.title} · ${targetSec.title}`
        : targetSec.title
      : 'section';

    commitWorkspace(
      (prev) => {
        const movingItems = prev.items
          .filter((i) => idSet.has(i.id))
          .sort((a, b) => a.order - b.order);
        const remaining = prev.items.filter((i) => !idSet.has(i.id));
        const existingTargetItems = remaining
          .filter((i) => i.sectionId === targetSectionId)
          .sort((a, b) => a.order - b.order);

        const startOrder = existingTargetItems.length;
        const movedUpdated = movingItems.map((it, idx) => ({
          ...it,
          sectionId: targetSectionId,
          order: startOrder + idx,
          updatedAt: now,
        }));

        return {
          ...prev,
          items: [...remaining, ...movedUpdated],
        };
      },
      { label: `Move ${itemIds.length} ${itemIds.length === 1 ? 'item' : 'items'}` }
    );

    showToast(
      `Moved ${itemIds.length} ${itemIds.length === 1 ? 'item' : 'items'} to ${targetLabel}`,
      true
    );
  };

  const handleMoveItem = (itemId: string, targetSectionId: string, targetItemId?: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const dragged = prev.items.find((i) => i.id === itemId);
        if (!dragged) return prev;

        const withoutDragged = prev.items.filter((i) => i.id !== itemId);
        const targetItems = withoutDragged
          .filter((i) => i.sectionId === targetSectionId)
          .sort((a, b) => a.order - b.order);

        const updatedDragged = { ...dragged, sectionId: targetSectionId, updatedAt: now };
        if (targetItemId) {
          const targetIdx = targetItems.findIndex((i) => i.id === targetItemId);
          if (targetIdx >= 0) {
            targetItems.splice(targetIdx, 0, updatedDragged);
          } else {
            targetItems.push(updatedDragged);
          }
        } else {
          targetItems.push(updatedDragged);
        }

        const orderMap = new Map(targetItems.map((it, idx) => [it.id, idx]));
        const nextItems = withoutDragged.map((it) => {
          const nextOrder = orderMap.get(it.id);
          if (nextOrder === undefined) return it;
          return nextOrder !== it.order ? { ...it, order: nextOrder, updatedAt: now } : it;
        });
        nextItems.push({ ...updatedDragged, order: orderMap.get(updatedDragged.id)! });

        return {
          ...prev,
          items: nextItems,
        };
      },
      { label: 'Move item' }
    );
  };

  const handleShiftItemOrder = (sectionId: string, itemId: string, direction: 'up' | 'down') => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const secItems = prev.items
          .filter((i) => i.sectionId === sectionId)
          .sort((a, b) => a.order - b.order);
        const idx = secItems.findIndex((i) => i.id === itemId);
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swapIdx < 0 || swapIdx >= secItems.length) return prev;

        const reordered = [...secItems];
        [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
        const orderMap = new Map(reordered.map((it, i) => [it.id, i]));

        return {
          ...prev,
          items: prev.items.map((it) => {
            const nextOrder = orderMap.get(it.id);
            if (nextOrder === undefined) return it;
            return nextOrder !== it.order ? { ...it, order: nextOrder, updatedAt: now } : it;
          }),
        };
      },
      { label: 'Reorder item' }
    );
  };

  // Standalone Quick Notes CRUD
  const handleCreateNote = (folderId: string | null) => {
    const now = new Date().toISOString();
    const noteId = uid('note');
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: [
          {
            id: noteId,
            folderId,
            title: 'Untitled Note',
            color: getSectionColorCycle(prev.notes.length),
            lines: [],
            order: 0,
            updatedAt: now,
          },
          ...prev.notes.map((n, idx) => ({ ...n, order: idx + 1 })),
        ],
      }),
      { label: 'Create note' }
    );
    if (folderId === null) {
      setActiveView({ type: 'quick-notes' });
    }
  };

  const handleUpdateNote = (
    noteId: string,
    patch: Partial<Pick<StandaloneNote, 'title' | 'color' | 'folderId'>>
  ) => {
    const now = new Date().toISOString();
    const isTitleEdit = patch.title !== undefined && Object.keys(patch).length === 1;
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.map((n) => (n.id === noteId ? { ...n, ...patch, updatedAt: now } : n)),
      }),
      {
        label: isTitleEdit ? 'Edit note title' : 'Update note',
        coalesceKey: isTitleEdit ? `note-title:${noteId}` : undefined,
      }
    );
  };

  const handleDeleteNote = (noteId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.filter((n) => n.id !== noteId),
        customLists: prev.customLists.map((cl) =>
          cl.noteIds.includes(noteId)
            ? {
                ...cl,
                noteIds: cl.noteIds.filter((id) => id !== noteId),
                updatedAt: now,
              }
            : cl
        ),
      }),
      { label: 'Delete note' }
    );
    showToast('Note deleted', true);
  };

  const handleAddNoteLine = (noteId: string, text: string, hasCheckbox: boolean) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                updatedAt: now,
                lines: [
                  ...n.lines,
                  {
                    id: uid('nl'),
                    text,
                    hasCheckbox,
                    checked: false,
                    order: n.lines.length,
                    updatedAt: now,
                  },
                ],
              }
            : n
        ),
      }),
      { label: 'Add note line' }
    );
  };

  const handleToggleNoteLineChecked = (noteId: string, lineId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                updatedAt: now,
                lines: n.lines.map((l) =>
                  l.id === lineId ? { ...l, checked: !l.checked, updatedAt: now } : l
                ),
              }
            : n
        ),
      }),
      { label: 'Toggle note line' }
    );
  };

  const handleUpdateNoteLineText = (noteId: string, lineId: string, text: string) => {
    const note = workspace.notes.find((n) => n.id === noteId);
    const line = note?.lines.find((l) => l.id === lineId);
    if (!line || line.text === text) return;
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                updatedAt: now,
                lines: n.lines.map((l) =>
                  l.id === lineId ? { ...l, text, updatedAt: now } : l
                ),
              }
            : n
        ),
      }),
      { label: 'Edit note line' }
    );
    showToast('Item updated', true);
  };

  const handleToggleNoteLineCheckbox = (noteId: string, lineId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                updatedAt: now,
                lines: n.lines.map((l) =>
                  l.id === lineId
                    ? {
                        ...l,
                        hasCheckbox: !l.hasCheckbox,
                        checked: !l.hasCheckbox ? l.checked : false,
                        updatedAt: now,
                      }
                    : l
                ),
              }
            : n
        ),
      }),
      { label: 'Toggle line checkbox' }
    );
  };

  const handleDeleteNoteLine = (noteId: string, lineId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? { ...n, updatedAt: now, lines: n.lines.filter((l) => l.id !== lineId) }
            : n
        ),
      }),
      { label: 'Delete note line' }
    );
    showToast('Line deleted', true);
  };

  const handleReorderNoteLine = (noteId: string, draggedLineId: string, targetLineId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => ({
        ...prev,
        notes: prev.notes.map((n) => {
          if (n.id !== noteId) return n;
          const sorted = [...n.lines].sort((a, b) => a.order - b.order);
          const fromIdx = sorted.findIndex((l) => l.id === draggedLineId);
          const toIdx = sorted.findIndex((l) => l.id === targetLineId);
          if (fromIdx < 0 || toIdx < 0) return n;
          const [moved] = sorted.splice(fromIdx, 1);
          sorted.splice(toIdx, 0, moved);
          return {
            ...n,
            updatedAt: now,
            lines: sorted.map((l, idx) =>
              idx !== l.order ? { ...l, order: idx, updatedAt: now } : l
            ),
          };
        }),
      }),
      { label: 'Reorder note lines' }
    );
  };

  const handleReorderNoteCard = (draggedNoteId: string, targetNoteId: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const sorted = [...prev.notes].sort((a, b) => a.order - b.order);
        const fromIdx = sorted.findIndex((n) => n.id === draggedNoteId);
        const toIdx = sorted.findIndex((n) => n.id === targetNoteId);
        if (fromIdx < 0 || toIdx < 0) return prev;
        const [moved] = sorted.splice(fromIdx, 1);
        sorted.splice(toIdx, 0, moved);
        return {
          ...prev,
          notes: sorted.map((n, idx) =>
            idx !== n.order ? { ...n, order: idx, updatedAt: now } : n
          ),
        };
      },
      { label: 'Reorder notes' }
    );
  };

  // Custom Lists CRUD
  const handleSaveCustomList = (payload: {
    id?: string;
    name: string;
    folderIds: string[];
    notebookIds: string[];
    noteIds: string[];
    groupBySection: boolean;
  }) => {
    const now = new Date().toISOString();
    if (payload.id) {
      commitWorkspace(
        (prev) => ({
          ...prev,
          customLists: prev.customLists.map((cl) =>
            cl.id === payload.id
              ? {
                  ...cl,
                  name: payload.name,
                  folderIds: payload.folderIds,
                  notebookIds: payload.notebookIds,
                  noteIds: payload.noteIds,
                  groupBySection: payload.groupBySection,
                  updatedAt: now,
                }
              : cl
          ),
        }),
        { label: `Update list "${payload.name}"` }
      );
      setActiveView({ type: 'lists', listId: payload.id });
      showToast(`Updated "${payload.name}"`, true);
    } else {
      const newId = uid('cl');
      commitWorkspace(
        (prev) => ({
          ...prev,
          customLists: [
            ...prev.customLists,
            {
              id: newId,
              name: payload.name,
              folderIds: payload.folderIds,
              notebookIds: payload.notebookIds,
              noteIds: payload.noteIds,
              groupBySection: payload.groupBySection,
              order: prev.customLists.length,
              createdAt: now,
              updatedAt: now,
            },
          ],
        }),
        { label: `Create list "${payload.name}"` }
      );
      setActiveView({ type: 'lists', listId: newId });
      showToast(`Created custom list "${payload.name}"`, true);
    }
  };

  const handleRenameCustomList = (listId: string, name: string) => {
    const now = new Date().toISOString();
    commitWorkspace(
      (prev) => {
        const existing = prev.customLists.find((cl) => cl.id === listId);
        if (!existing || existing.name === name) return prev;
        return {
          ...prev,
          customLists: prev.customLists.map((cl) =>
            cl.id === listId ? { ...cl, name, updatedAt: now } : cl
          ),
        };
      },
      { label: `Rename list to "${name}"` }
    );
  };

  const handleDeleteCustomList = (listId: string) => {
    commitWorkspace(
      (prev) => ({
        ...prev,
        customLists: prev.customLists.filter((cl) => cl.id !== listId),
      }),
      { label: 'Delete custom list' }
    );
    setActiveView({ type: 'lists', listId: 'master' });
    showToast('Custom list deleted', true);
  };

  // Import Handler
  const handleImportBundle = ({
    bundle,
    destinationMode,
    folderId,
    existingNotebookId,
    customNotebookTitle,
  }: {
    bundle: ParsedImportBundle;
    destinationMode: 'new-notebook' | 'existing-notebook' | 'quick-notes';
    folderId: string | null;
    existingNotebookId: string;
    customNotebookTitle: string;
  }) => {
    const now = new Date().toISOString();

    if (destinationMode === 'quick-notes') {
      const createdNotes = makeNoteFromStandalone(folderId, bundle);
      commitWorkspace(
        (prev) => ({
          ...prev,
          notes: [...createdNotes, ...prev.notes],
        }),
        { label: 'Import quick notes' }
      );
      setActiveView(folderId ? { type: 'folder', folderId } : { type: 'quick-notes' });
      showToast(`Imported ${createdNotes.length} Keep-style notes`, true);
      return;
    }

    if (destinationMode === 'existing-notebook' && existingNotebookId) {
      commitWorkspace(
        (prev) => {
          const existingSectionCount = prev.sections.filter(
            (s) => s.notebookId === existingNotebookId
          ).length;
          const newSections: Section[] = [];
          const newItems: WorkspaceState['items'] = [];

          bundle.sections.forEach((sec, sIdx) => {
            const secId = uid('sec');
            newSections.push({
              id: secId,
              notebookId: existingNotebookId,
              title: sec.title,
              color: sec.color,
              order: existingSectionCount + sIdx,
              defaultCheckable: true,
              updatedAt: now,
            });
            sec.items.forEach((it, iIdx) => {
              newItems.push({
                id: uid('item'),
                sectionId: secId,
                text: it.text,
                hasCheckbox: it.hasCheckbox,
                checked: it.checked,
                order: iIdx,
                updatedAt: now,
              });
            });
          });

          return {
            ...prev,
            sections: [...prev.sections, ...newSections],
            items: [...prev.items, ...newItems],
          };
        },
        { label: 'Import sections into notebook' }
      );
      setActiveView({ type: 'notebook', notebookId: existingNotebookId });
      showToast(`Added ${bundle.sections.length} imported sections`, true);
      return;
    }

    // Default: Create New Notebook
    const nbId = uid('nb');
    const newSections: Section[] = [];
    const newItems: WorkspaceState['items'] = [];

    bundle.sections.forEach((sec, sIdx) => {
      const secId = uid('sec');
      newSections.push({
        id: secId,
        notebookId: nbId,
        title: sec.title,
        color: sec.color,
        order: sIdx,
        defaultCheckable: true,
        updatedAt: now,
      });
      sec.items.forEach((it, iIdx) => {
        newItems.push({
          id: uid('item'),
          sectionId: secId,
          text: it.text,
          hasCheckbox: it.hasCheckbox,
          checked: it.checked,
          order: iIdx,
          updatedAt: now,
        });
      });
    });

    commitWorkspace(
      (prev) => ({
        ...prev,
        notebooks: [
          ...prev.notebooks,
          {
            id: nbId,
            title: customNotebookTitle,
            folderId,
            order: prev.notebooks.filter((n) => n.folderId === folderId).length,
            updatedAt: now,
          },
        ],
        sections: [...prev.sections, ...newSections],
        items: [...prev.items, ...newItems],
      }),
      { label: `Import "${customNotebookTitle}"` }
    );
    setActiveView({ type: 'notebook', notebookId: nbId });
    showToast(`Imported "${customNotebookTitle}"`, true);
  };

  // Current active view content
  const renderMainContent = () => {
    if (activeView.type === 'lists') {
      return (
        <ListsView
          workspace={workspace}
          activeListId={activeView.listId}
          onSelectList={(listId) => setActiveView({ type: 'lists', listId })}
          onSelectView={(view) => {
            if (view.type === 'notebook' && view.highlightSectionId) {
              handleUpdateSection(view.highlightSectionId, { isCollapsed: false });
            }
            setActiveView(view);
          }}
          onBatchUncheck={handleBatchUncheckItems}
          onUpdateItemText={handleUpdateItemText}
          onUpdateNoteLineText={handleUpdateNoteLineText}
          onReorderSectionItem={(sectionId, draggedId, targetId) =>
            handleMoveItem(draggedId, sectionId, targetId)
          }
          onCreateCustomList={() => {
            setEditingCustomList(null);
            setPresetFolderIdsForCustomList([]);
            setCustomListModalOpen(true);
          }}
          onEditCustomList={(cl) => {
            setEditingCustomList(cl);
            setPresetFolderIdsForCustomList([]);
            setCustomListModalOpen(true);
          }}
          onDeleteCustomList={handleDeleteCustomList}
          onExportList={(target) => {
            setExportScope(
              target === 'master'
                ? { kind: 'master-list' }
                : { kind: 'custom-list', customList: target }
            );
            setImportExportTab('export');
            setImportExportOpen(true);
          }}
          onApplySyncedWorkspace={(merged, message) => {
            commitWorkspace(merged, { label: 'Google Drive sync' });
            showToast(message, true);
          }}
        />
      );
    }

    if (activeView.type === 'contents') {
      return (
        <ContentsView
          workspace={workspace}
          onSelectView={(view) => {
            if (view.type === 'notebook' && view.highlightSectionId) {
              handleUpdateSection(view.highlightSectionId, { isCollapsed: false });
            }
            setActiveView(view);
          }}
          onToggleNotebookCollapsed={handleToggleNotebookContentsCollapsed}
        />
      );
    }

    if (activeView.type === 'quick-notes') {
      return (
        <QuickNotesView
          workspace={workspace}
          onCreateNote={handleCreateNote}
          onUpdateNote={handleUpdateNote}
          onDeleteNote={handleDeleteNote}
          onAddNoteLine={handleAddNoteLine}
          onToggleNoteLineChecked={handleToggleNoteLineChecked}
          onToggleNoteLineCheckbox={handleToggleNoteLineCheckbox}
          onDeleteNoteLine={handleDeleteNoteLine}
          onReorderNoteLine={handleReorderNoteLine}
          onReorderNoteCard={handleReorderNoteCard}
          onExportQuickNotes={() => {
            setExportScope({ kind: 'quick-notes' });
            setImportExportTab('export');
            setImportExportOpen(true);
          }}
        />
      );
    }

    if (activeView.type === 'folder') {
      const folder = workspace.folders.find((f) => f.id === activeView.folderId);
      if (!folder) {
        return (
          <ContentsView
            workspace={workspace}
            onSelectView={setActiveView}
            onToggleNotebookCollapsed={handleToggleNotebookContentsCollapsed}
          />
        );
      }
      return (
        <FolderView
          folder={folder}
          workspace={workspace}
          onSelectView={setActiveView}
          onCreateNotebookInFolder={(fId) => handleCreateNotebook('Untitled Notebook', fId)}
          onCreateNoteInFolder={handleCreateNote}
          onCreateCustomListForFolder={(fId) => {
            setEditingCustomList(null);
            setPresetFolderIdsForCustomList([fId]);
            setCustomListModalOpen(true);
          }}
          onUpdateNote={handleUpdateNote}
          onDeleteNote={handleDeleteNote}
          onAddNoteLine={handleAddNoteLine}
          onToggleNoteLineChecked={handleToggleNoteLineChecked}
          onToggleNoteLineCheckbox={handleToggleNoteLineCheckbox}
          onDeleteNoteLine={handleDeleteNoteLine}
          onReorderNoteLine={handleReorderNoteLine}
          onReorderNoteCard={handleReorderNoteCard}
        />
      );
    }

    const notebook = workspace.notebooks.find((n) => n.id === activeView.notebookId);
    if (!notebook) {
      return (
        <ContentsView
          workspace={workspace}
          onSelectView={setActiveView}
          onToggleNotebookCollapsed={handleToggleNotebookContentsCollapsed}
        />
      );
    }

    return (
      <NotebookView
        notebook={notebook}
        workspace={workspace}
        highlightSectionId={activeView.highlightSectionId}
        highlightItemId={activeView.highlightItemId}
        onSelectView={setActiveView}
        onRenameNotebook={handleRenameNotebook}
        onMoveNotebookToFolder={handleMoveNotebookToFolder}
        onDeleteNotebook={handleDeleteNotebook}
        onAddSection={handleAddSection}
        onUpdateSection={handleUpdateSection}
        onDeleteSection={handleDeleteSection}
        onReorderSection={handleReorderSection}
        onAddItem={handleAddItem}
        onUpdateItemText={handleUpdateItemText}
        onToggleItemChecked={handleToggleItemChecked}
        onSelectAllInSection={handleSelectAllInSection}
        onInvertSectionSelection={handleInvertSectionSelection}
        onToggleItemHasCheckbox={handleToggleItemHasCheckbox}
        onDeleteItem={handleDeleteItem}
        onDeleteItemsBatch={handleDeleteItemsBatch}
        onMoveItemsBatch={handleMoveItemsBatch}
        onMoveItem={handleMoveItem}
        onShiftItemOrder={handleShiftItemOrder}
        onExportNotebook={(nb: Notebook) => {
          setExportScope({ kind: 'notebook', notebook: nb });
          setImportExportTab('export');
          setImportExportOpen(true);
        }}
      />
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <TopBar
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onOpenSearch={() => setSearchOpen(true)}
        onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        onOpenImportExport={(tab = 'import') => {
          setImportExportTab(tab);
          setImportExportOpen(true);
        }}
        onCreateNotebook={() => handleCreateNotebook('Untitled Notebook', null)}
        onCreateFolder={() => handleCreateFolder('New Folder')}
        onCreateNote={() => handleCreateNote(null)}
        onCreateCustomList={() => {
          setEditingCustomList(null);
          setPresetFolderIdsForCustomList([]);
          setCustomListModalOpen(true);
        }}
        canUndo={undoStack.length > 0}
        undoLabel={undoStack[undoStack.length - 1]?.label}
        onUndo={handleUndo}
      />

      {/* Mobile View Switcher Strip (kept compact within ≤15% mobile sticky cap) */}
      <div className="lg:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveView({ type: 'lists', listId: 'master' })}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
            activeView.type === 'lists'
              ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Lists
        </button>
        <button
          type="button"
          onClick={() => setActiveView({ type: 'contents' })}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
            activeView.type === 'contents'
              ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Contents
        </button>
        <button
          type="button"
          onClick={() => setActiveView({ type: 'quick-notes' })}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
            activeView.type === 'quick-notes'
              ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Quick Notes
        </button>
      </div>

      <div className="flex flex-1 min-h-0">
        <Sidebar
          workspace={workspace}
          activeView={activeView}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onSelectView={setActiveView}
          onToggleFolderExpand={handleToggleFolderExpand}
          onCreateFolder={handleCreateFolder}
          onRenameFolder={handleRenameFolder}
          onDeleteFolder={handleDeleteFolder}
          onCreateNotebook={handleCreateNotebook}
          onRenameNotebook={handleRenameNotebook}
          onMoveNotebookToFolder={handleMoveNotebookToFolder}
          onRenameCustomList={handleRenameCustomList}
          onOpenCustomListModal={() => {
            setEditingCustomList(null);
            setPresetFolderIdsForCustomList([]);
            setCustomListModalOpen(true);
          }}
          onOpenImportExport={(tab = 'import') => {
            setImportExportTab(tab);
            setImportExportOpen(true);
          }}
        />

        <main className="flex-1 min-w-0 pb-16">{renderMainContent()}</main>
      </div>

      {/* Modals */}
      <SearchModal
        open={searchOpen}
        workspace={workspace}
        onClose={() => setSearchOpen(false)}
        onSelectView={(view) => {
          if (view.type === 'notebook' && view.highlightSectionId) {
            handleUpdateSection(view.highlightSectionId, { isCollapsed: false });
          }
          setActiveView(view);
        }}
        onToggleSectionItemChecked={handleToggleItemChecked}
        onToggleNoteLineChecked={handleToggleNoteLineChecked}
      />

      <CustomListModal
        open={customListModalOpen}
        workspace={workspace}
        editingList={editingCustomList}
        initialFolderIds={presetFolderIdsForCustomList}
        onClose={() => setCustomListModalOpen(false)}
        onSave={handleSaveCustomList}
      />

      <ImportExportModal
        open={importExportOpen}
        initialTab={importExportTab}
        initialExportScope={exportScope}
        workspace={workspace}
        onClose={() => setImportExportOpen(false)}
        onImportBundle={handleImportBundle}
        onRestoreWorkspace={(restored) => {
          commitWorkspace(restored, { label: 'Restore backup' });
          setActiveView({ type: 'lists', listId: 'master' });
          showToast('Workspace restored from backup', true);
        }}
        onResetToSample={() => {
          const seeded = createSeedWorkspace();
          commitWorkspace(seeded, { label: 'Reset to sample workspace' });
          setActiveView({ type: 'lists', listId: 'master' });
          showToast('Restored sample workspace', true);
        }}
      />

      <OfflineIndicator />

      {/* Lightweight Toast with optional Undo action */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-lg"
        >
          <span>{toast.message}</span>
          {toast.canUndo && undoStack.length > 0 && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
