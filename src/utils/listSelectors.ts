import {
  CustomList,
  Folder,
  Notebook,
  NoteLine,
  Section,
  SectionColor,
  SectionItem,
  StandaloneNote,
  WorkspaceState,
} from '../types/workspace';

export interface ResolvedSectionGroup {
  section: Section;
  items: SectionItem[];
}

export interface ResolvedNotebookGroup {
  notebook: Notebook;
  folder: Folder | null;
  sections: ResolvedSectionGroup[];
  totalCheckedCount: number;
}

export interface ResolvedNoteGroup {
  note: StandaloneNote;
  folder: Folder | null;
  lines: NoteLine[];
}

export interface ResolvedListResult {
  notebookGroups: ResolvedNotebookGroup[];
  noteGroups: ResolvedNoteGroup[];
  totalCheckedItems: number;
  totalSectionsWithItems: number;
}

export function resolveListItems(
  workspace: WorkspaceState,
  customList: CustomList | 'master'
): ResolvedListResult {
  const folderById = new Map(workspace.folders.map((f) => [f.id, f]));

  const isNotebookInScope = (nb: Notebook): boolean => {
    if (customList === 'master') return true;
    if (customList.notebookIds.includes(nb.id)) return true;
    if (nb.folderId && customList.folderIds.includes(nb.folderId)) return true;
    return false;
  };

  const isNoteInScope = (note: StandaloneNote): boolean => {
    if (customList === 'master') return true;
    if (customList.noteIds.includes(note.id)) return true;
    if (note.folderId && customList.folderIds.includes(note.folderId)) return true;
    return false;
  };

  // Sort notebooks: folders first by folder.order then notebook.order, then unfiled notebooks
  const sortedNotebooks = [...workspace.notebooks]
    .filter(isNotebookInScope)
    .sort((a, b) => {
      const fa = a.folderId ? folderById.get(a.folderId)?.order ?? 999 : 10000;
      const fb = b.folderId ? folderById.get(b.folderId)?.order ?? 999 : 10000;
      if (fa !== fb) return fa - fb;
      if (a.folderId !== b.folderId) {
        return (a.folderId ?? '').localeCompare(b.folderId ?? '');
      }
      return a.order - b.order;
    });

  const notebookGroups: ResolvedNotebookGroup[] = [];
  let totalCheckedItems = 0;
  let totalSectionsWithItems = 0;

  for (const nb of sortedNotebooks) {
    const nbSections = workspace.sections
      .filter((s) => s.notebookId === nb.id)
      .sort((a, b) => a.order - b.order);

    const resolvedSections: ResolvedSectionGroup[] = [];
    let nbCheckedCount = 0;

    for (const sec of nbSections) {
      const checkedItems = workspace.items
        .filter((it) => it.sectionId === sec.id && it.hasCheckbox && it.checked)
        .sort((a, b) => a.order - b.order);

      if (checkedItems.length > 0) {
        resolvedSections.push({
          section: sec,
          items: checkedItems,
        });
        nbCheckedCount += checkedItems.length;
        totalCheckedItems += checkedItems.length;
        totalSectionsWithItems += 1;
      }
    }

    if (resolvedSections.length > 0) {
      notebookGroups.push({
        notebook: nb,
        folder: nb.folderId ? folderById.get(nb.folderId) ?? null : null,
        sections: resolvedSections,
        totalCheckedCount: nbCheckedCount,
      });
    }
  }

  const sortedNotes = [...workspace.notes]
    .filter(isNoteInScope)
    .sort((a, b) => a.order - b.order);

  const noteGroups: ResolvedNoteGroup[] = [];
  for (const note of sortedNotes) {
    const checkedLines = [...note.lines]
      .filter((l) => l.hasCheckbox && l.checked)
      .sort((a, b) => a.order - b.order);

    if (checkedLines.length > 0) {
      noteGroups.push({
        note,
        folder: note.folderId ? folderById.get(note.folderId) ?? null : null,
        lines: checkedLines,
      });
      totalCheckedItems += checkedLines.length;
      totalSectionsWithItems += 1;
    }
  }

  return {
    notebookGroups,
    noteGroups,
    totalCheckedItems,
    totalSectionsWithItems,
  };
}

export function getCheckedCountForNotebook(workspace: WorkspaceState, notebookId: string): number {
  const sectionIds = new Set(
    workspace.sections.filter((s) => s.notebookId === notebookId).map((s) => s.id)
  );
  return workspace.items.filter(
    (it) => sectionIds.has(it.sectionId) && it.hasCheckbox && it.checked
  ).length;
}

export function getCheckedCountForFolder(workspace: WorkspaceState, folderId: string): number {
  const nbIds = workspace.notebooks.filter((n) => n.folderId === folderId).map((n) => n.id);
  const nbTotal = nbIds.reduce((sum, id) => sum + getCheckedCountForNotebook(workspace, id), 0);
  const noteTotal = workspace.notes
    .filter((n) => n.folderId === folderId)
    .reduce(
      (sum, note) => sum + note.lines.filter((l) => l.hasCheckbox && l.checked).length,
      0
    );
  return nbTotal + noteTotal;
}

export function getSectionColorCycle(index: number): SectionColor {
  const cycle: SectionColor[] = ['blue', 'red', 'sage', 'amber', 'lavender', 'teal', 'sand', 'slate'];
  return cycle[index % cycle.length];
}
