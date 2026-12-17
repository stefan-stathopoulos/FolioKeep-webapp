import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownUp,
  BookOpen,
  FolderPlus,
  ListChecks,
  Menu,
  Moon,
  Plus,
  Search,
  StickyNote,
  Sun,
  Undo2,
} from 'lucide-react';
import { ThemeMode } from '../types/workspace';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onToggleMobileSidebar: () => void;
  onOpenImportExport: (initialTab?: 'import' | 'export' | 'backup') => void;
  onCreateNotebook: () => void;
  onCreateFolder: () => void;
  onCreateNote: () => void;
  onCreateCustomList: () => void;
  canUndo: boolean;
  undoLabel?: string;
  onUndo: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  onToggleTheme,
  onOpenSearch,
  onToggleMobileSidebar,
  onOpenImportExport,
  onCreateNotebook,
  onCreateFolder,
  onCreateNote,
  onCreateCustomList,
  canUndo,
  undoLabel,
  onUndo,
}) => {
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-8">
      {/* Zone 1: Brand & mobile menu trigger */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          aria-label="Toggle workspace navigation"
          className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          FolioKeep
        </span>
      </div>

      {/* Zone 2: Live global search trigger */}
      <div className="flex-1 max-w-md">
        <button
          type="button"
          onClick={onOpenSearch}
          className="w-full h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 text-left flex items-center justify-between gap-3 text-sm text-slate-500 dark:text-slate-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <span className="truncate">Search notes, sections, items...</span>
          </span>
          <kbd className="hidden sm:inline-block font-mono-nums text-[11px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 bg-white dark:bg-slate-950 shrink-0">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Zone 3: Primary actions */}
      <div className="flex items-center gap-2 shrink-0">
        <PWAInstallButton compact />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo last change'}
          title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'}
          className={`inline-flex items-center gap-1.5 h-10 sm:h-9 px-2.5 sm:px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
            canUndo
              ? 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              : 'border-slate-200/70 dark:border-slate-800/70 text-slate-300 dark:text-slate-700 cursor-not-allowed'
          }`}
        >
          <Undo2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          <span className="hidden sm:inline">Undo</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenImportExport('import')}
          className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <ArrowDownUp className="w-3.5 h-3.5" />
          <span>Import / Export</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setNewMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 h-10 sm:h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <Plus className="w-4 h-4" />
            <span>New</span>
          </button>

          {newMenuOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg py-1.5 z-50">
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onCreateNotebook();
                }}
                className="w-full px-3.5 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5"
              >
                <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>New Notebook</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onCreateNote();
                }}
                className="w-full px-3.5 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5"
              >
                <StickyNote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>New Quick Note</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onCreateFolder();
                }}
                className="w-full px-3.5 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5"
              >
                <FolderPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>New Folder</span>
              </button>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onCreateCustomList();
                }}
                className="w-full px-3.5 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5"
              >
                <ListChecks className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>New Custom List</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
