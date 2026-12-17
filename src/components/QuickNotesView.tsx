import React, { useState } from 'react';
import {
  Check,
  CheckSquare,
  Download,
  GripVertical,
  Palette,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { SectionColor, StandaloneNote, WorkspaceState } from '../types/workspace';
import { SECTION_COLOR_LIST, SECTION_COLORS } from '../utils/colors';

interface QuickNotesViewProps {
  workspace: WorkspaceState;
  folderFilterId?: string | null;
  title?: string;
  subtitle?: string;
  onCreateNote: (folderId: string | null) => void;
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
  onExportQuickNotes?: () => void;
}

export const QuickNotesView: React.FC<QuickNotesViewProps> = ({
  workspace,
  folderFilterId,
  title = 'Quick Notes',
  subtitle = 'Keep-style notes that can live inside a folder or unfiled.',
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onAddNoteLine,
  onToggleNoteLineChecked,
  onToggleNoteLineCheckbox,
  onDeleteNoteLine,
  onReorderNoteLine,
  onReorderNoteCard,
  onExportQuickNotes,
}) => {
  const [lineInputs, setLineInputs] = useState<Record<string, string>>({});
  const [lineCheckModes, setLineCheckModes] = useState<Record<string, boolean>>({});
  const [colorPickerNoteId, setColorPickerNoteId] = useState<string | null>(null);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const [draggingLine, setDraggingLine] = useState<{ noteId: string; lineId: string } | null>(null);

  const visibleNotes = [...workspace.notes]
    .filter((n) => (folderFilterId !== undefined ? n.folderId === folderFilterId : true))
    .sort((a, b) => a.order - b.order);

  return (
    <div className={folderFilterId !== undefined ? '' : 'max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8'}>
      {folderFilterId === undefined && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCreateNote(null)}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Note</span>
            </button>
            {onExportQuickNotes && (
              <button
                type="button"
                onClick={onExportQuickNotes}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            )}
          </div>
        </div>
      )}

      {visibleNotes.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No standalone notes here yet.
          </p>
          <button
            type="button"
            onClick={() => onCreateNote(folderFilterId ?? null)}
            className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Create Note</span>
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {visibleNotes.map((note) => {
            const palette = SECTION_COLORS[note.color];
            const sortedLines = [...note.lines].sort((a, b) => a.order - b.order);
            const inputVal = lineInputs[note.id] ?? '';
            const checkMode = lineCheckModes[note.id] ?? true;

            return (
              <div
                key={note.id}
                draggable
                onDragStart={() => setDraggingNoteId(note.id)}
                onDragOver={(e) => {
                  if (draggingNoteId && draggingNoteId !== note.id) {
                    e.preventDefault();
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggingNoteId && draggingNoteId !== note.id) {
                    onReorderNoteCard(draggingNoteId, note.id);
                  }
                  setDraggingNoteId(null);
                }}
                onDragEnd={() => setDraggingNoteId(null)}
                className={`rounded-xl border ${palette.cardBorder} ${palette.cardBg} p-4 flex flex-col gap-3 transition-shadow hover:shadow-sm`}
              >
                {/* Note Title Row */}
                <div className="flex items-start justify-between gap-2">
                  <input
                    type="text"
                    value={note.title}
                    onChange={(e) => onUpdateNote(note.id, { title: e.target.value })}
                    placeholder="Note title..."
                    className="flex-1 min-w-0 font-display text-base font-bold bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  <span
                    title="Drag card to reorder"
                    className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                </div>

                {/* Note Lines */}
                <div className="space-y-1">
                  {sortedLines.map((line) => (
                    <div
                      key={line.id}
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDraggingLine({ noteId: note.id, lineId: line.id });
                      }}
                      onDragOver={(e) => {
                        if (draggingLine && draggingLine.noteId === note.id) {
                          e.preventDefault();
                          e.stopPropagation();
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (
                          draggingLine &&
                          draggingLine.noteId === note.id &&
                          draggingLine.lineId !== line.id
                        ) {
                          onReorderNoteLine(note.id, draggingLine.lineId, line.id);
                        }
                        setDraggingLine(null);
                      }}
                      className="group flex items-start justify-between gap-2 py-1"
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        {line.hasCheckbox ? (
                          <button
                            type="button"
                            onClick={() => onToggleNoteLineChecked(note.id, line.id)}
                            className={`mt-0.5 w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                              line.checked
                                ? 'bg-sky-600 dark:bg-sky-500 border-sky-600 dark:border-sky-500 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {line.checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                          </button>
                        ) : (
                          <span className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${palette.dot}`} />
                        )}
                        <span className="text-sm text-slate-800 dark:text-slate-200 break-words">
                          {line.text}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleNoteLineCheckbox(note.id, line.id)}
                          title="Toggle checkbox"
                          className="p-1 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
                        >
                          {line.hasCheckbox ? (
                            <CheckSquare className="w-3.5 h-3.5" />
                          ) : (
                            <Square className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteNoteLine(note.id, line.id)}
                          title="Delete line"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add Line Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inputVal.trim()) return;
                    onAddNoteLine(note.id, inputVal.trim(), checkMode);
                    setLineInputs((prev) => ({ ...prev, [note.id]: '' }));
                  }}
                  className="flex items-center gap-1.5 pt-1"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setLineCheckModes((prev) => ({ ...prev, [note.id]: !checkMode }))
                    }
                    title={checkMode ? 'Adding checkable item' : 'Adding plain line'}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
                  >
                    {checkMode ? (
                      <CheckSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="text"
                    value={inputVal}
                    onChange={(e) =>
                      setLineInputs((prev) => ({ ...prev, [note.id]: e.target.value }))
                    }
                    placeholder="Add line..."
                    className="flex-1 min-w-0 h-8 px-2 text-xs rounded border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </form>

                {/* Note Footer */}
                <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between gap-2 relative">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setColorPickerNoteId(colorPickerNoteId === note.id ? null : note.id)
                      }
                      title="Note color"
                      className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <Palette className="w-3.5 h-3.5" />
                    </button>

                    <select
                      aria-label="Note folder"
                      value={note.folderId ?? ''}
                      onChange={(e) =>
                        onUpdateNote(note.id, {
                          folderId: e.target.value ? e.target.value : null,
                        })
                      }
                      className="h-7 px-1.5 rounded bg-transparent text-xs text-slate-600 dark:text-slate-400 focus:outline-none"
                    >
                      <option value="">Unfiled</option>
                      {workspace.folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.id)}
                    title="Delete note"
                    className="p-1.5 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

                  {colorPickerNoteId === note.id && (
                    <div className="absolute left-0 bottom-9 z-20 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex items-center gap-1.5">
                      {SECTION_COLOR_LIST.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onUpdateNote(note.id, { color: c.id as SectionColor });
                            setColorPickerNoteId(null);
                          }}
                          className={`w-5 h-5 rounded-full ${c.dot} ${
                            note.color === c.id ? 'ring-2 ring-slate-900 dark:ring-white' : ''
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
