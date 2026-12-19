import {
  CustomList,
  Notebook,
  SectionColor,
  StandaloneNote,
  WorkspaceState,
} from '../types/workspace';
import { mapKeepColorToSectionColor, SECTION_COLORS } from './colors';
import { getSectionColorCycle, resolveListItems } from './listSelectors';
import { uid } from './storage';

export interface ParsedImportItem {
  text: string;
  hasCheckbox: boolean;
  checked: boolean;
}

export interface ParsedImportSection {
  title: string;
  color: SectionColor;
  items: ParsedImportItem[];
}

export interface ParsedImportBundle {
  notebookTitle: string;
  sections: ParsedImportSection[];
  totalItems: number;
  checkedItems: number;
}

interface KeepTakeoutListEntry {
  text?: string;
  isChecked?: boolean;
}

interface KeepTakeoutNote {
  title?: string;
  color?: string;
  textContent?: string;
  listContent?: KeepTakeoutListEntry[];
  isTrashed?: boolean;
  isArchived?: boolean;
  labels?: Array<{ name?: string }>;
}

function parseLineCheckState(
  rawLine: string,
  defaultCheckable: boolean
): ParsedImportItem | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  // Match [x], [X], [✓], ☑, [ ] , ☐, - [x], * [ ], etc.
  const checkedPatterns = [
    /^[-*•]?\s*\[(?:x|X|✓|✔)\]\s+(.+)$/,
    /^[-*•]?\s*(?:☑|✅|✔|✓)\s+(.+)$/,
  ];
  for (const re of checkedPatterns) {
    const m = trimmed.match(re);
    if (m) {
      return { text: m[1].trim(), hasCheckbox: true, checked: true };
    }
  }

  const uncheckedPatterns = [
    /^[-*•]?\s*\[\s?\]\s+(.+)$/,
    /^[-*•]?\s*(?:☐|□)\s+(.+)$/,
  ];
  for (const re of uncheckedPatterns) {
    const m = trimmed.match(re);
    if (m) {
      return { text: m[1].trim(), hasCheckbox: true, checked: false };
    }
  }

  const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
  if (bulletMatch) {
    return {
      text: bulletMatch[1].trim(),
      hasCheckbox: defaultCheckable,
      checked: false,
    };
  }

  return {
    text: trimmed,
    hasCheckbox: defaultCheckable,
    checked: false,
  };
}

function detectSectionColorHint(title: string, fallbackIndex: number): SectionColor {
  const lower = title.toLowerCase();
  if (lower.includes('(blue)') || lower.includes('[blue]')) return 'blue';
  if (lower.includes('(red)') || lower.includes('[red]')) return 'red';
  if (lower.includes('(green)') || lower.includes('(sage)')) return 'sage';
  if (lower.includes('(yellow)') || lower.includes('(amber)')) return 'amber';
  if (lower.includes('(purple)') || lower.includes('(lavender)')) return 'lavender';
  if (lower.includes('(teal)')) return 'teal';
  if (lower.includes('(orange)') || lower.includes('(sand)')) return 'sand';
  return getSectionColorCycle(fallbackIndex);
}

function stripColorHint(title: string): string {
  return title
    .replace(/\((?:blue|red|green|sage|yellow|amber|purple|lavender|teal|orange|sand|slate)\)/gi, '')
    .replace(/\[(?:blue|red|green|sage|yellow|amber|purple|lavender|teal|orange|sand|slate)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseImportText(
  rawInput: string,
  sourceType: 'keep' | 'docs',
  defaultCheckable = true,
  fallbackTitle = 'Imported List'
): ParsedImportBundle {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { notebookTitle: fallbackTitle, sections: [], totalItems: 0, checkedItems: 0 };
  }

  // 1. Try JSON (Google Keep Takeout format)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed) as unknown;
      const rawNotes: KeepTakeoutNote[] = Array.isArray(json)
        ? (json as KeepTakeoutNote[])
        : typeof json === 'object' && json !== null && Array.isArray((json as { notes?: unknown[] }).notes)
          ? ((json as { notes: KeepTakeoutNote[] }).notes)
          : [json as KeepTakeoutNote];

      const validNotes = rawNotes.filter((n) => n && !n.isTrashed);
      if (validNotes.length > 0) {
        const sections: ParsedImportSection[] = validNotes.map((note, idx) => {
          const title = (note.title && note.title.trim()) || `Keep Note ${idx + 1}`;
          const color = mapKeepColorToSectionColor(note.color);
          const items: ParsedImportItem[] = [];

          if (Array.isArray(note.listContent) && note.listContent.length > 0) {
            for (const entry of note.listContent) {
              if (entry.text && entry.text.trim()) {
                items.push({
                  text: entry.text.trim(),
                  hasCheckbox: true,
                  checked: Boolean(entry.isChecked),
                });
              }
            }
          } else if (typeof note.textContent === 'string' && note.textContent.trim()) {
            const lines = note.textContent.split(/\r?\n/);
            for (const line of lines) {
              const parsed = parseLineCheckState(line, defaultCheckable);
              if (parsed) items.push(parsed);
            }
          }

          return { title, color, items };
        });

        const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0);
        const checkedItems = sections.reduce(
          (sum, s) => sum + s.items.filter((i) => i.hasCheckbox && i.checked).length,
          0
        );

        return {
          notebookTitle:
            validNotes.length === 1 && validNotes[0].title?.trim()
              ? validNotes[0].title.trim()
              : sourceType === 'keep'
                ? 'Imported from Google Keep'
                : fallbackTitle,
          sections,
          totalItems,
          checkedItems,
        };
      }
    } catch {
      // Fall through to HTML/text parser
    }
  }

  // 2. Try HTML (Google Docs .html export or rich-text paste)
  if (/<[a-z][\s\S]*>/i.test(trimmed) && typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'text/html');
    const h1 = doc.querySelector('h1');
    const notebookTitle =
      h1?.textContent?.trim() ||
      (sourceType === 'docs' ? 'Imported from Google Docs' : fallbackTitle);

    const sections: ParsedImportSection[] = [];
    let currentSection: ParsedImportSection | null = null;

    const ensureSection = (title = 'Items') => {
      if (!currentSection) {
        currentSection = {
          title,
          color: getSectionColorCycle(sections.length),
          items: [],
        };
        sections.push(currentSection);
      }
      return currentSection;
    };

    // Parse tables if present (common in Word .docx / .doc exports)
    const tables = doc.body.querySelectorAll('table');
    tables.forEach((table) => {
      const rows = Array.from(table.querySelectorAll('tr'));
      if (rows.length === 0) return;

      // Detect optional header row
      const firstCells = Array.from(rows[0].querySelectorAll('th, td')).map(
        (c) => c.textContent?.trim().toLowerCase() ?? ''
      );
      const hasHeader =
        firstCells.some((c) => ['item', 'task', 'text', 'note', 'section'].includes(c)) &&
        rows.length > 1;
      const startIdx = hasHeader ? 1 : 0;
      const secCol = hasHeader
        ? firstCells.findIndex((c) => ['section', 'category', 'group'].includes(c))
        : -1;
      const itemCol = hasHeader
        ? firstCells.findIndex((c) => ['item', 'task', 'text', 'note', 'name'].includes(c))
        : -1;
      const statusCol = hasHeader
        ? firstCells.findIndex((c) => ['status', 'checked', 'done'].includes(c))
        : -1;

      for (let r = startIdx; r < rows.length; r++) {
        const cells = Array.from(rows[r].querySelectorAll('th, td'));
        const values = cells.map((c) => c.textContent?.replace(/\u00a0/g, ' ').trim() ?? '');
        if (values.every((v) => !v)) continue;

        if (secCol >= 0 && values[secCol]) {
          const secTitle = values[secCol];
          const existing = sections.find((s) => s.title.toLowerCase() === secTitle.toLowerCase());
          if (existing) {
            currentSection = existing;
          } else {
            currentSection = {
              title: stripColorHint(secTitle) || secTitle,
              color: detectSectionColorHint(secTitle, sections.length),
              items: [],
            };
            sections.push(currentSection);
          }
        }

        const rawItemText =
          itemCol >= 0 ? values[itemCol] : values.filter(Boolean).join(' — ');
        if (!rawItemText) continue;

        const parsed = parseLineCheckState(rawItemText, defaultCheckable);
        if (!parsed) continue;

        if (statusCol >= 0 && values[statusCol]) {
          const st = values[statusCol].toLowerCase();
          if (['checked', 'yes', 'true', 'done', 'x', '✓', '☑', '1'].includes(st)) {
            parsed.hasCheckbox = true;
            parsed.checked = true;
          } else if (['unchecked', 'no', 'false', 'todo', '☐', '0'].includes(st)) {
            parsed.hasCheckbox = true;
            parsed.checked = false;
          } else if (['note', 'plain', 'none', '-', '—'].includes(st)) {
            parsed.hasCheckbox = false;
            parsed.checked = false;
          }
        }
        ensureSection().items.push(parsed);
      }
    });

    const blocks = doc.body.querySelectorAll('h1, h2, h3, h4, li, p');
    blocks.forEach((el) => {
      if (el.closest('td, th')) return;
      const tag = el.tagName.toLowerCase();
      const rawText = el.textContent?.replace(/\u00a0/g, ' ').trim() ?? '';
      const text = rawText.replace(/^●\s*/, '').trim();
      if (!text) return;

      if (tag === 'h1' && sections.length === 0 && text === notebookTitle) {
        return; // Use H1 as notebook title
      }

      if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        const cleanTitle = stripColorHint(text) || text;
        currentSection = {
          title: cleanTitle,
          color: detectSectionColorHint(text, sections.length),
          items: [],
        };
        sections.push(currentSection);
        return;
      }

      // Skip paragraphs nested inside li
      if (tag === 'p' && el.closest('li')) return;

      const checkboxEl = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      if (checkboxEl) {
        ensureSection().items.push({
          text: text.replace(/^[-*•]\s*/, '').trim(),
          hasCheckbox: true,
          checked: checkboxEl.checked || checkboxEl.hasAttribute('checked'),
        });
        return;
      }

      // Google Docs checklists often export with aria-checked or line-through spans
      const isLineThrough =
        el.innerHTML.includes('line-through') || el.getAttribute('aria-checked') === 'true';
      const parsed = parseLineCheckState(text, defaultCheckable);
      if (parsed) {
        if (isLineThrough && parsed.hasCheckbox) {
          parsed.checked = true;
        }
        ensureSection().items.push(parsed);
      }
    });

    const nonEmptySections = sections.filter((s) => s.items.length > 0 || s.title);
    if (nonEmptySections.length > 0) {
      const totalItems = nonEmptySections.reduce((sum, s) => sum + s.items.length, 0);
      const checkedItems = nonEmptySections.reduce(
        (sum, s) => sum + s.items.filter((i) => i.hasCheckbox && i.checked).length,
        0
      );
      return {
        notebookTitle,
        sections: nonEmptySections,
        totalItems,
        checkedItems,
      };
    }
  }

  // 3. Plain text / Markdown checklist parser
  const lines = trimmed.split(/\r?\n/);
  let notebookTitle =
    sourceType === 'keep' ? 'Imported from Google Keep' : 'Imported from Google Docs';
  const sections: ParsedImportSection[] = [];
  let currentSection: ParsedImportSection | null = null;

  const ensureSection = (title = 'General') => {
    if (!currentSection) {
      currentSection = {
        title,
        color: getSectionColorCycle(sections.length),
        items: [],
      };
      sections.push(currentSection);
    }
    return currentSection;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;

    // Top-level # Title becomes notebook title if first line
    const h1Match = line.match(/^#\s+(.+)$/);
    if (h1Match && index === 0 && sections.length === 0) {
      notebookTitle = h1Match[1].trim();
      return;
    }

    // ## Section or ### Section or "Section:" header (Unicode-aware)
    const headingMatch =
      line.match(/^#{1,4}\s+(.+)$/) || line.match(/^([\p{L}\p{N} &/()-]{2,40}):$/u);
    if (headingMatch) {
      const rawTitle = headingMatch[1].trim();
      currentSection = {
        title: stripColorHint(rawTitle) || rawTitle,
        color: detectSectionColorHint(rawTitle, sections.length),
        items: [],
      };
      sections.push(currentSection);
      return;
    }

    const parsed = parseLineCheckState(line, defaultCheckable);
    if (parsed) {
      ensureSection().items.push(parsed);
    }
  });

  const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0);
  const checkedItems = sections.reduce(
    (sum, s) => sum + s.items.filter((i) => i.hasCheckbox && i.checked).length,
    0
  );

  return {
    notebookTitle,
    sections,
    totalItems,
    checkedItems,
  };
}

export type ExportScope =
  | { kind: 'master-list' }
  | { kind: 'custom-list'; customList: CustomList }
  | { kind: 'notebook'; notebook: Notebook }
  | { kind: 'quick-notes' }
  | { kind: 'workspace' };

export interface ExportSectionBlock {
  title: string;
  color: SectionColor;
  items: Array<{ text: string; hasCheckbox: boolean; checked: boolean }>;
}

export interface ExportDocumentModel {
  title: string;
  subtitle: string;
  groups: Array<{
    groupTitle: string;
    sections: ExportSectionBlock[];
  }>;
}

export function buildExportModel(
  workspace: WorkspaceState,
  scope: ExportScope
): ExportDocumentModel {
  if (scope.kind === 'master-list' || scope.kind === 'custom-list') {
    const target = scope.kind === 'master-list' ? 'master' : scope.customList;
    const resolved = resolveListItems(workspace, target);
    const groups = resolved.notebookGroups.map((ng) => ({
      groupTitle: ng.folder ? `${ng.folder.name} / ${ng.notebook.title}` : ng.notebook.title,
      sections: ng.sections.map((sg) => ({
        title: sg.section.title,
        color: sg.section.color,
        items: sg.items.map((it) => ({
          text: it.text,
          hasCheckbox: it.hasCheckbox,
          checked: it.checked,
        })),
      })),
    }));

    if (resolved.noteGroups.length > 0) {
      groups.push({
        groupTitle: 'Quick Notes',
        sections: resolved.noteGroups.map((ng) => ({
          title: ng.note.title,
          color: ng.note.color,
          items: ng.lines.map((l) => ({
            text: l.text,
            hasCheckbox: l.hasCheckbox,
            checked: l.checked,
          })),
        })),
      });
    }

    return {
      title: scope.kind === 'master-list' ? 'Master List (All Checked Items)' : scope.customList.name,
      subtitle: `${resolved.totalCheckedItems} checked items`,
      groups,
    };
  }

  if (scope.kind === 'notebook') {
    const nb = scope.notebook;
    const folder = nb.folderId ? workspace.folders.find((f) => f.id === nb.folderId) : null;
    const nbSections = workspace.sections
      .filter((s) => s.notebookId === nb.id)
      .sort((a, b) => a.order - b.order);

    return {
      title: nb.title,
      subtitle: folder ? `Folder: ${folder.name}` : 'Unfiled Notebook',
      groups: [
        {
          groupTitle: nb.title,
          sections: nbSections.map((sec) => ({
            title: sec.title,
            color: sec.color,
            items: workspace.items
              .filter((it) => it.sectionId === sec.id)
              .sort((a, b) => a.order - b.order)
              .map((it) => ({
                text: it.text,
                hasCheckbox: it.hasCheckbox,
                checked: it.checked,
              })),
          })),
        },
      ],
    };
  }

  if (scope.kind === 'quick-notes') {
    return {
      title: 'Quick Notes',
      subtitle: `${workspace.notes.length} notes`,
      groups: [
        {
          groupTitle: 'Standalone Notes',
          sections: workspace.notes.map((n) => ({
            title: n.title || 'Untitled Note',
            color: n.color,
            items: n.lines.map((l) => ({
              text: l.text,
              hasCheckbox: l.hasCheckbox,
              checked: l.checked,
            })),
          })),
        },
      ],
    };
  }

  // Entire workspace
  const groups = workspace.notebooks.map((nb) => {
    const folder = nb.folderId ? workspace.folders.find((f) => f.id === nb.folderId) : null;
    const nbSections = workspace.sections
      .filter((s) => s.notebookId === nb.id)
      .sort((a, b) => a.order - b.order);
    return {
      groupTitle: folder ? `${folder.name} / ${nb.title}` : nb.title,
      sections: nbSections.map((sec) => ({
        title: sec.title,
        color: sec.color,
        items: workspace.items
          .filter((it) => it.sectionId === sec.id)
          .sort((a, b) => a.order - b.order)
          .map((it) => ({
            text: it.text,
            hasCheckbox: it.hasCheckbox,
            checked: it.checked,
          })),
      })),
    };
  });

  if (workspace.notes.length > 0) {
    groups.push({
      groupTitle: 'Standalone Notes',
      sections: workspace.notes.map((n) => ({
        title: n.title || 'Untitled Note',
        color: n.color,
        items: n.lines.map((l) => ({
          text: l.text,
          hasCheckbox: l.hasCheckbox,
          checked: l.checked,
        })),
      })),
    });
  }

  return {
    title: 'FolioKeep Workspace Export',
    subtitle: `${workspace.notebooks.length} notebooks · ${workspace.notes.length} notes`,
    groups,
  };
}

function sectionColorToKeepColor(color: SectionColor): string {
  switch (color) {
    case 'blue':
      return 'BLUE';
    case 'red':
      return 'RED';
    case 'sage':
      return 'GREEN';
    case 'amber':
      return 'YELLOW';
    case 'lavender':
      return 'PURPLE';
    case 'teal':
      return 'TEAL';
    case 'sand':
      return 'ORANGE';
    default:
      return 'DEFAULT';
  }
}

export function generateKeepJson(model: ExportDocumentModel): string {
  const keepNotes = model.groups.flatMap((group) =>
    group.sections.map((sec) => {
      const hasAnyCheckboxes = sec.items.some((i) => i.hasCheckbox);
      return {
        color: sectionColorToKeepColor(sec.color),
        isTrashed: false,
        isPinned: false,
        isArchived: false,
        title: model.groups.length > 1 ? `${group.groupTitle} — ${sec.title}` : sec.title,
        labels: [{ name: group.groupTitle }],
        ...(hasAnyCheckboxes
          ? {
              listContent: sec.items.map((it) => ({
                text: it.text,
                isChecked: it.checked,
              })),
            }
          : {
              textContent: sec.items.map((it) => it.text).join('\n'),
            }),
      };
    })
  );

  return JSON.stringify(keepNotes, null, 2);
}

export function generateKeepText(model: ExportDocumentModel): string {
  const chunks: string[] = [`# ${model.title}`];
  for (const group of model.groups) {
    if (model.groups.length > 1) {
      chunks.push(`\n=== ${group.groupTitle} ===`);
    }
    for (const sec of group.sections) {
      chunks.push(`\n## ${sec.title}`);
      for (const item of sec.items) {
        if (item.hasCheckbox) {
          chunks.push(`${item.checked ? '[x]' : '[ ]'} ${item.text}`);
        } else {
          chunks.push(`- ${item.text}`);
        }
      }
    }
  }
  return chunks.join('\n').trim();
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateGoogleDocsHtml(model: ExportDocumentModel): string {
  const sectionsHtml = model.groups
    .map((group) => {
      const groupHeading =
        model.groups.length > 1
          ? `<h2 style="font-family:Arial,sans-serif;font-size:16pt;color:#111827;margin:20px 0 8px 0;border-bottom:1px solid #E5E7EB;padding-bottom:4px;">${escapeHtml(group.groupTitle)}</h2>`
          : '';

      const secHtml = group.sections
        .map((sec) => {
          const palette = SECTION_COLORS[sec.color];
          const itemsHtml = sec.items
            .map((it) => {
              const prefix = it.hasCheckbox ? (it.checked ? '☑ ' : '☐ ') : '• ';
              return `<li style="margin:4px 0;font-size:11pt;color:#1F2937;list-style:none;">${prefix}${escapeHtml(it.text)}</li>`;
            })
            .join('');

          return `
            <div style="background:${palette.hexLight};border:1px solid #E5E7EB;border-radius:8px;padding:12px 16px;margin:10px 0;">
              <h3 style="font-family:Arial,sans-serif;font-size:12.5pt;color:#111827;margin:0 0 8px 0;">
                <span style="color:${palette.hexDot};">●</span> ${escapeHtml(sec.title)}
              </h3>
              <ul style="margin:0;padding:0;">${itemsHtml}</ul>
            </div>
          `;
        })
        .join('');

      return `${groupHeading}${secHtml}`;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(model.title)}</title>
</head>
<body style="font-family:Arial,Helvetica,sans-serif;max-width:740px;margin:28px auto;color:#111827;line-height:1.5;">
  <h1 style="font-size:20pt;margin:0 0 4px 0;">${escapeHtml(model.title)}</h1>
  <p style="font-size:10pt;color:#6B7280;margin:0 0 18px 0;">${escapeHtml(model.subtitle)}</p>
  ${sectionsHtml}
</body>
</html>`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function copyRichHtmlToClipboard(html: string, plainText: string): Promise<void> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      const htmlBlob = new Blob([html], { type: 'text/html' });
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlob,
          'text/plain': textBlob,
        }),
      ]);
      return;
    } catch {
      // Fallback to plain text clipboard
    }
  }
  await navigator.clipboard.writeText(plainText);
}

export function makeNoteFromStandalone(
  folderId: string | null,
  bundle: ParsedImportBundle
): StandaloneNote[] {
  const now = new Date().toISOString();
  return bundle.sections.map((sec, idx) => ({
    id: uid('note'),
    folderId,
    title: sec.title,
    color: sec.color,
    lines: sec.items.map((item, lineIdx) => ({
      id: uid('nl'),
      text: item.text,
      hasCheckbox: item.hasCheckbox,
      checked: item.checked,
      order: lineIdx,
      updatedAt: now,
    })),
    order: idx,
    updatedAt: now,
  }));
}
