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
    const epoch = new Date(0).toISOString();
    return {
      version: parsed.version ?? 1,
      folders: Array.isArray(parsed.folders)
        ? parsed.folders.map((f) => ({ ...f, updatedAt: f.updatedAt || epoch }))
        : [],
      notebooks: Array.isArray(parsed.notebooks)
        ? parsed.notebooks.map((nb) => ({ ...nb, updatedAt: nb.updatedAt || epoch }))
        : [],
      sections: Array.isArray(parsed.sections)
        ? parsed.sections.map((s) => ({ ...s, updatedAt: s.updatedAt || epoch }))
        : [],
      items: Array.isArray(parsed.items)
        ? parsed.items.map((it) => ({ ...it, updatedAt: it.updatedAt || epoch }))
        : [],
      notes: Array.isArray(parsed.notes)
        ? parsed.notes.map((n) => {
            const noteUpdatedAt = n.updatedAt || epoch;
            return {
              ...n,
              updatedAt: noteUpdatedAt,
              lines: Array.isArray(n.lines)
                ? n.lines.map((l) => ({ ...l, updatedAt: l.updatedAt || noteUpdatedAt }))
                : [],
            };
          })
        : [],
      customLists: Array.isArray(parsed.customLists)
        ? parsed.customLists.map((cl) => ({ ...cl, updatedAt: cl.updatedAt || cl.createdAt || epoch }))
        : [],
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
