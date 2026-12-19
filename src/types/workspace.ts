export type SectionColor =
  | 'blue'
  | 'red'
  | 'sage'
  | 'amber'
  | 'lavender'
  | 'teal'
  | 'sand'
  | 'slate';

export interface Folder {
  id: string;
  name: string;
  isExpanded: boolean;
  order: number;
  updatedAt: string;
}

export interface Notebook {
  id: string;
  title: string;
  folderId: string | null;
  order: number;
  updatedAt: string;
  isContentsCollapsed?: boolean;
}

export interface Section {
  id: string;
  notebookId: string;
  title: string;
  color: SectionColor;
  order: number;
  defaultCheckable: boolean;
  isCollapsed?: boolean;
  updatedAt: string;
}

export interface SectionItem {
  id: string;
  sectionId: string;
  text: string;
  hasCheckbox: boolean;
  checked: boolean;
  order: number;
  updatedAt: string;
}

export interface NoteLine {
  id: string;
  text: string;
  hasCheckbox: boolean;
  checked: boolean;
  order: number;
  updatedAt: string;
}

export interface StandaloneNote {
  id: string;
  folderId: string | null;
  title: string;
  color: SectionColor;
  lines: NoteLine[];
  order: number;
  updatedAt: string;
}

export interface CustomList {
  id: string;
  name: string;
  folderIds: string[];
  notebookIds: string[];
  noteIds: string[];
  groupBySection: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceState {
  version: number;
  folders: Folder[];
  notebooks: Notebook[];
  sections: Section[];
  items: SectionItem[];
  notes: StandaloneNote[];
  customLists: CustomList[];
}

export type ActiveView =
  | { type: 'lists'; listId: 'master' | string }
  | { type: 'contents' }
  | { type: 'quick-notes' }
  | { type: 'folder'; folderId: string }
  | { type: 'notebook'; notebookId: string; highlightSectionId?: string; highlightItemId?: string };

export type ThemeMode = 'light' | 'dark';
