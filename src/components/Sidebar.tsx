import React, { useRef, useState } from 'react';
import {
  ArrowDownUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  LayoutList,
  ListChecks,
  Pencil,
  Plus,
  StickyNote,
  TableOfContents,
  Trash2,
  X,
} from 'lucide-react';
import { ActiveView, WorkspaceState } from '../types/workspace';
import { PWAInstallButton } from './PWAInstallButton';
import { resolveListItems } from '../utils/listSelectors';

interface SidebarProps {
  workspace: WorkspaceState;
  activeView: ActiveView;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: ActiveView) => void;
  onToggleFolderExpand: (folderId: string) => void;
  onCreateFolder: (name: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onCreateNotebook: (title: string, folderId: string | null) => void;
  onRenameNotebook: (notebookId: string, title: string) => void;
  onMoveNotebookToFolder: (notebookId: string, folderId: string | null) => void;
  onRenameCustomList: (listId: string, name: string) => void;
  onOpenCustomListModal: () => void;
  onOpenImportExport: (tab?: 'import' | 'export' | 'backup') => void;
}

type SidebarEditingTarget =
  | { kind: 'custom-list'; id: string }
  | { kind: 'folder'; id: string }
  | { kind: 'notebook'; id: string };

export const Sidebar: React.FC<SidebarProps> = ({
  workspace,
  activeView,
  mobileOpen,
  onCloseMobile,
  onSelectView,
  onToggleFolderExpand,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onCreateNotebook,
  onRenameNotebook,
  onMoveNotebookToFolder,
  onRenameCustomList,
  onOpenCustomListModal,
  onOpenImportExport,
}) => {
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingNotebookIn, setCreatingNotebookIn] = useState<string | null | 'none'>('none');
  const [newNotebookTitle, setNewNotebookTitle] = useState('');
  const [editingTarget, setEditingTarget] = useState<SidebarEditingTarget | null>(null);
  const [editingName, setEditingName] = useState('');
  const skipBlurCommitRef = useRef(false);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | 'unfiled' | null>(null);
  const [draggingNotebookId, setDraggingNotebookId] = useState<string | null>(null);

  const masterCount = resolveListItems(workspace, 'master').totalCheckedItems;
  const sortedFolders = [...workspace.folders].sort((a, b) => a.order - b.order);
  const unfiledNotebooks = [...workspace.notebooks]
    .filter((n) => n.folderId === null)
    .sort((a, b) => a.order - b.order);
  const sortedCustomLists = [...workspace.customLists].sort((a, b) => a.order - b.order);

  const handleSubmitNewFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (newFolderName.trim()) {
      onCreateFolder(newFolderName.trim());
    }
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const handleSubmitNewNotebook = (e: React.FormEvent) => {
    e.preventDefault();
    if (newNotebookTitle.trim() && creatingNotebookIn !== 'none') {
      onCreateNotebook(newNotebookTitle.trim(), creatingNotebookIn);
    }
    setNewNotebookTitle('');
    setCreatingNotebookIn('none');
  };

  const startEditing = (target: SidebarEditingTarget, currentName: string) => {
    skipBlurCommitRef.current = false;
    setEditingTarget(target);
    setEditingName(currentName);
  };

  const cancelEditing = () => {
    skipBlurCommitRef.current = true;
    setEditingTarget(null);
    setEditingName('');
  };

  const commitEditing = () => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    if (!editingTarget) return;
    const trimmed = editingName.trim();
    if (trimmed) {
      if (editingTarget.kind === 'folder') {
        onRenameFolder(editingTarget.id, trimmed);
      } else if (editingTarget.kind === 'notebook') {
        onRenameNotebook(editingTarget.id, trimmed);
      } else {
        onRenameCustomList(editingTarget.id, trimmed);
      }
    }
    setEditingTarget(null);
    setEditingName('');
  };

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEditing();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEditing();
    }
  };

  const handleSelect = (view: ActiveView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 select-none">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800/80 lg:hidden">
        <span className="font-display font-bold text-slate-900 dark:text-slate-100">Workspace</span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Pinned Views */}
        <div>
          <div className="px-2.5 mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Views
            </span>
          </div>

          <nav className="space-y-1">
            {/* List Front Page */}
            <button
              type="button"
              onClick={() => handleSelect({ type: 'lists', listId: 'master' })}
              className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-sm transition-colors ${
                activeView.type === 'lists' && activeView.listId === 'master'
                  ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-semibold'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <ListChecks className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <span className="truncate">List (Master)</span>
              </span>
              <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                {masterCount}
              </span>
            </button>

            {/* Custom Lists nested directly beneath Master List */}
            {sortedCustomLists.length > 0 && (
              <div className="pl-5 space-y-0.5 pt-0.5">
                {sortedCustomLists.map((cl) => {
                  const count = resolveListItems(workspace, cl).totalCheckedItems;
                  const isActive = activeView.type === 'lists' && activeView.listId === cl.id;
                  const isEditing =
                    editingTarget?.kind === 'custom-list' && editingTarget.id === cl.id;
                  return (
                    <div
                      key={cl.id}
                      className={`group flex items-center justify-between gap-1 px-2 py-1 rounded-md text-xs transition-colors ${
                        isActive
                          ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onBlur={commitEditing}
                          onKeyDown={handleEditKeyDown}
                          aria-label="Rename custom list"
                          className="w-full min-w-0 h-6 px-1.5 text-xs rounded border border-sky-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSelect({ type: 'lists', listId: cl.id })}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              startEditing({ kind: 'custom-list', id: cl.id }, cl.name);
                            }}
                            title="Double-click to rename"
                            className="flex items-center gap-2 min-w-0 flex-1 text-left py-0.5"
                          >
                            <LayoutList className="w-3.5 h-3.5 shrink-0 opacity-75" />
                            <span className="truncate">{cl.name}</span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              aria-label={`Rename ${cl.name}`}
                              title="Rename list"
                              onClick={(e) => {
                                e.stopPropagation();
                                startEditing({ kind: 'custom-list', id: cl.id }, cl.name);
                              }}
                              className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-opacity"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <span className="font-mono-nums text-[11px] opacity-80">{count}</span>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenCustomListModal}
              className="w-full pl-7 pr-2.5 py-1 rounded-md flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>New Custom List</span>
            </button>

            {/* Contents Directory */}
            <button
              type="button"
              onClick={() => handleSelect({ type: 'contents' })}
              className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-sm transition-colors ${
                activeView.type === 'contents'
                  ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-semibold'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <TableOfContents className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
                <span className="truncate">Contents</span>
              </span>
              <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                {workspace.sections.length}
              </span>
            </button>

            {/* Quick Notes */}
            <button
              type="button"
              onClick={() => handleSelect({ type: 'quick-notes' })}
              className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-sm transition-colors ${
                activeView.type === 'quick-notes'
                  ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-semibold'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <StickyNote className="w-4 h-4 shrink-0 text-amber-500 dark:text-amber-400" />
                <span className="truncate">Quick Notes</span>
              </span>
              <span className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                {workspace.notes.length}
              </span>
            </button>
          </nav>
        </div>

        {/* Folders & Notebooks Hierarchy */}
        <div>
          <div className="px-2.5 mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Folders
            </span>
            <button
              type="button"
              onClick={() => setCreatingFolder(true)}
              title="Create Folder"
              className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {creatingFolder && (
            <form onSubmit={handleSubmitNewFolder} className="mb-2 px-1.5 flex items-center gap-1">
              <input
                autoFocus
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name..."
                className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                aria-label="Save folder"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Cancel folder creation"
                onClick={() => {
                  setCreatingFolder(false);
                  setNewFolderName('');
                }}
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          )}

          <div className="space-y-1">
            {sortedFolders.map((folder) => {
              const folderNotebooks = workspace.notebooks
                .filter((n) => n.folderId === folder.id)
                .sort((a, b) => a.order - b.order);
              const folderNotesCount = workspace.notes.filter((n) => n.folderId === folder.id).length;
              const isFolderActive = activeView.type === 'folder' && activeView.folderId === folder.id;
              const isDropTarget = dragOverFolderId === folder.id;

              return (
                <div
                  key={folder.id}
                  onDragOver={(e) => {
                    if (draggingNotebookId) {
                      e.preventDefault();
                      setDragOverFolderId(folder.id);
                    }
                  }}
                  onDragLeave={() => setDragOverFolderId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const nbId = e.dataTransfer.getData('text/notebook-id') || draggingNotebookId;
                    if (nbId) {
                      onMoveNotebookToFolder(nbId, folder.id);
                    }
                    setDragOverFolderId(null);
                    setDraggingNotebookId(null);
                  }}
                  className={`rounded-lg transition-colors ${
                    isDropTarget ? 'ring-2 ring-sky-500 bg-sky-50/50 dark:bg-sky-950/30' : ''
                  }`}
                >
                  <div
                    className={`group flex items-center justify-between px-1.5 py-1.5 rounded-lg transition-colors ${
                      isFolderActive
                        ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-1 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onToggleFolderExpand(folder.id)}
                        aria-label={folder.isExpanded ? 'Collapse folder' : 'Expand folder'}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {folder.isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {editingTarget?.kind === 'folder' && editingTarget.id === folder.id ? (
                        <input
                          autoFocus
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onBlur={commitEditing}
                          onKeyDown={handleEditKeyDown}
                          aria-label="Rename folder"
                          className="w-full h-7 px-1.5 text-xs rounded border border-sky-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelect({ type: 'folder', folderId: folder.id })}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            startEditing({ kind: 'folder', id: folder.id }, folder.name);
                          }}
                          title="Double-click to rename"
                          className="flex items-center gap-2 min-w-0 flex-1 text-left text-sm py-0.5"
                        >
                          {folder.isExpanded ? (
                            <FolderOpen className="w-4 h-4 shrink-0 text-amber-500 dark:text-amber-400" />
                          ) : (
                            <FolderIcon className="w-4 h-4 shrink-0 text-amber-500 dark:text-amber-400" />
                          )}
                          <span className="truncate">{folder.name}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        title="New notebook in folder"
                        onClick={() => {
                          if (!folder.isExpanded) onToggleFolderExpand(folder.id);
                          setCreatingNotebookIn(folder.id);
                        }}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Rename ${folder.name}`}
                        title="Rename folder"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditing({ kind: 'folder', id: folder.id }, folder.name);
                        }}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete folder (keeps notebooks unfiled)"
                        onClick={() => onDeleteFolder(folder.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {folder.isExpanded && (
                    <div className="pl-6 pr-1 pt-0.5 pb-1 space-y-0.5">
                      {folderNotebooks.map((nb) => {
                        const isNbActive =
                          activeView.type === 'notebook' && activeView.notebookId === nb.id;
                        const isEditingNb =
                          editingTarget?.kind === 'notebook' && editingTarget.id === nb.id;
                        return (
                          <div
                            key={nb.id}
                            draggable={!isEditingNb}
                            onDragStart={(e) => {
                              if (isEditingNb) return;
                              e.dataTransfer.setData('text/notebook-id', nb.id);
                              setDraggingNotebookId(nb.id);
                            }}
                            onDragEnd={() => {
                              setDraggingNotebookId(null);
                              setDragOverFolderId(null);
                            }}
                            className={`group px-2 py-1 rounded-md flex items-center justify-between gap-1 text-xs transition-colors ${
                              isNbActive
                                ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-semibold'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                            }`}
                          >
                            {isEditingNb ? (
                              <input
                                autoFocus
                                type="text"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                onBlur={commitEditing}
                                onKeyDown={handleEditKeyDown}
                                aria-label="Rename notebook"
                                className="w-full min-w-0 h-6 px-1.5 text-xs rounded border border-sky-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                              />
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSelect({ type: 'notebook', notebookId: nb.id })}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    startEditing({ kind: 'notebook', id: nb.id }, nb.title);
                                  }}
                                  title="Double-click to rename"
                                  className="flex items-center gap-2 min-w-0 flex-1 text-left py-0.5 cursor-pointer"
                                >
                                  <BookOpen className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                                  <span className="truncate">{nb.title}</span>
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Rename ${nb.title}`}
                                  title="Rename notebook"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    startEditing({ kind: 'notebook', id: nb.id }, nb.title);
                                  }}
                                  className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-opacity shrink-0"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}

                      {folderNotesCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelect({ type: 'folder', folderId: folder.id })}
                          className="w-full px-2.5 py-1 rounded-md flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          <span className="flex items-center gap-1.5">
                            <StickyNote className="w-3 h-3" />
                            <span>{folderNotesCount} folder {folderNotesCount === 1 ? 'note' : 'notes'}</span>
                          </span>
                        </button>
                      )}

                      {creatingNotebookIn === folder.id && (
                        <form onSubmit={handleSubmitNewNotebook} className="pt-1 flex items-center gap-1">
                          <input
                            autoFocus
                            type="text"
                            value={newNotebookTitle}
                            onChange={(e) => setNewNotebookTitle(e.target.value)}
                            placeholder="Notebook title..."
                            className="flex-1 min-w-0 h-7 px-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                          <button
                            type="submit"
                            className="w-7 h-7 inline-flex items-center justify-center rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </form>
                      )}

                      {folderNotebooks.length === 0 &&
                        folderNotesCount === 0 &&
                        creatingNotebookIn !== folder.id && (
                          <div className="px-2.5 py-1 text-[11px] text-slate-400 dark:text-slate-500">
                            Empty folder
                          </div>
                        )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Unfiled Notebooks (outside any folder) */}
        <div
          onDragOver={(e) => {
            if (draggingNotebookId) {
              e.preventDefault();
              setDragOverFolderId('unfiled');
            }
          }}
          onDragLeave={() => setDragOverFolderId(null)}
          onDrop={(e) => {
            e.preventDefault();
            const nbId = e.dataTransfer.getData('text/notebook-id') || draggingNotebookId;
            if (nbId) {
              onMoveNotebookToFolder(nbId, null);
            }
            setDragOverFolderId(null);
            setDraggingNotebookId(null);
          }}
          className={`rounded-lg transition-colors ${
            dragOverFolderId === 'unfiled'
              ? 'ring-2 ring-sky-500 bg-sky-50/50 dark:bg-sky-950/30'
              : ''
          }`}
        >
          <div className="px-2.5 mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              Unfiled Notebooks
            </span>
            <button
              type="button"
              onClick={() => setCreatingNotebookIn(null)}
              title="New unfiled notebook"
              className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {unfiledNotebooks.map((nb) => {
              const isActive = activeView.type === 'notebook' && activeView.notebookId === nb.id;
              const isEditingNb =
                editingTarget?.kind === 'notebook' && editingTarget.id === nb.id;
              return (
                <div
                  key={nb.id}
                  draggable={!isEditingNb}
                  onDragStart={(e) => {
                    if (isEditingNb) return;
                    e.dataTransfer.setData('text/notebook-id', nb.id);
                    setDraggingNotebookId(nb.id);
                  }}
                  onDragEnd={() => {
                    setDraggingNotebookId(null);
                    setDragOverFolderId(null);
                  }}
                  className={`group px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-1 text-sm transition-colors ${
                    isActive
                      ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900'
                  }`}
                >
                  {isEditingNb ? (
                    <input
                      autoFocus
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      onBlur={commitEditing}
                      onKeyDown={handleEditKeyDown}
                      aria-label="Rename notebook"
                      className="w-full min-w-0 h-7 px-1.5 text-xs rounded border border-sky-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelect({ type: 'notebook', notebookId: nb.id })}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          startEditing({ kind: 'notebook', id: nb.id }, nb.title);
                        }}
                        title="Double-click to rename"
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-0.5 cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" />
                        <span className="truncate">{nb.title}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Rename ${nb.title}`}
                        title="Rename notebook"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditing({ kind: 'notebook', id: nb.id }, nb.title);
                        }}
                        className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-opacity shrink-0"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}

            {creatingNotebookIn === null && (
              <form onSubmit={handleSubmitNewNotebook} className="pt-1 px-1 flex items-center gap-1">
                <input
                  autoFocus
                  type="text"
                  value={newNotebookTitle}
                  onChange={(e) => setNewNotebookTitle(e.target.value)}
                  placeholder="Notebook title..."
                  className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingNotebookIn('none');
                    setNewNotebookTitle('');
                  }}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Bottom mobile-friendly quick import/export, Drive backup & Android install triggers */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <PWAInstallButton />
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenImportExport('import');
            }}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ArrowDownUp className="w-3.5 h-3.5 shrink-0" />
            <span>Import / Export</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenImportExport('backup');
            }}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Cloud className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>Drive Backup</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[268px] shrink-0 h-[calc(100vh-3.5rem)] sticky top-14">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
