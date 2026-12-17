import { createSeedWorkspace } from '../data/seedWorkspace';
import { ThemeMode, WorkspaceState } from '../types/workspace';

const WORKSPACE_STORAGE_KEY = 'foliokeep_workspace_v1';
const THEME_STORAGE_KEY = 'foliokeep_theme_v1';
const LAST_MODIFIED_KEY = 'foliokeep_last_modified_v1';

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function loadWorkspace(): WorkspaceState {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) {
      const seeded = createSeedWorkspace();
      saveWorkspace(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.notebooks)) {
      const seeded = createSeedWorkspace();
      saveWorkspace(seeded);
      return seeded;
    }
    return {
      version: parsed.version ?? 1,
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      notebooks: Array.isArray(parsed.notebooks) ? parsed.notebooks : [],
      sections: Array.isArray(parsed.sections) ? parsed.sections : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      customLists: Array.isArray(parsed.customLists) ? parsed.customLists : [],
    };
  } catch {
    return createSeedWorkspace();
  }
}

export function saveWorkspace(state: WorkspaceState): void {
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(LAST_MODIFIED_KEY, new Date().toISOString());
  } catch (err) {
    console.error('Failed to save workspace to localStorage', err);
  }
}

export function getLastLocalModifiedAt(): string | null {
  try {
    return localStorage.getItem(LAST_MODIFIED_KEY);
  } catch {
    return null;
  }
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}
