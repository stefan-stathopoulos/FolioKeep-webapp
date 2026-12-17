import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  TextRun,
} from 'docx';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { SectionColor } from '../types/workspace';
import { SECTION_COLORS } from './colors';
import {
  ExportDocumentModel,
  ParsedImportBundle,
  ParsedImportItem,
  ParsedImportSection,
  parseImportText,
} from './importExport';
import { getSectionColorCycle } from './listSelectors';

const VALID_COLORS = new Set<SectionColor>([
  'blue',
  'red',
  'sage',
  'amber',
  'lavender',
  'teal',
  'sand',
  'slate',
]);

function normalizeColorName(raw: string | undefined, fallbackIndex: number): SectionColor {
  const lower = (raw ?? '').trim().toLowerCase();
  if (VALID_COLORS.has(lower as SectionColor)) {
    return lower as SectionColor;
  }
  if (lower === 'green') return 'sage';
  if (lower === 'yellow') return 'amber';
  if (lower === 'purple') return 'lavender';
  if (lower === 'orange') return 'sand';
  if (lower === 'gray' || lower === 'grey') return 'slate';
  return getSectionColorCycle(fallbackIndex);
}

function parseExcelStatusCell(
  rawStatus: string | boolean | number | undefined,
  rawCheckable: string | boolean | number | undefined,
  defaultCheckable: boolean
): { hasCheckbox: boolean; checked: boolean } {
  const statusStr = String(rawStatus ?? '').trim().toLowerCase();
  const checkableStr = String(rawCheckable ?? '').trim().toLowerCase();

  if (['note', 'plain', 'none', '—', '-', 'no checkbox'].includes(statusStr)) {
    return { hasCheckbox: false, checked: false };
  }
  if (['no', 'false', '0'].includes(checkableStr)) {
    return { hasCheckbox: false, checked: false };
  }

  if (['checked', 'yes', 'true', 'done', 'on', 'x', '✓', '✔', '☑', '1'].includes(statusStr)) {
    return { hasCheckbox: true, checked: true };
  }
  if (['unchecked', 'no', 'false', 'off', 'todo', 'open', '☐', '□', '0'].includes(statusStr)) {
    return { hasCheckbox: true, checked: false };
  }

  if (['yes', 'true', '1'].includes(checkableStr)) {
    return { hasCheckbox: true, checked: false };
  }

  return { hasCheckbox: defaultCheckable, checked: false };
}

function parseItemPrefix(
  rawText: string,
  defaultCheckable: boolean
): ParsedImportItem | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const checkedMatch = trimmed.match(/^(?:\[(?:x|X|✓|✔)\]|☑|✅|✔|✓)\s+(.+)$/);
  if (checkedMatch) {
    return { text: checkedMatch[1].trim(), hasCheckbox: true, checked: true };
  }

  const uncheckedMatch = trimmed.match(/^(?:\[\s?\]|☐|□)\s+(.+)$/);
  if (uncheckedMatch) {
    return { text: uncheckedMatch[1].trim(), hasCheckbox: true, checked: false };
  }

  const bulletMatch = trimmed.match(/^[•*-]\s+(.+)$/);
  if (bulletMatch) {
    return { text: bulletMatch[1].trim(), hasCheckbox: defaultCheckable, checked: false };
  }

  return { text: trimmed, hasCheckbox: defaultCheckable, checked: false };
}

function isStatusLikeValue(val: string): boolean {
  const s = val.trim().toLowerCase();
  return [
    'checked',
    'unchecked',
    'done',
    'todo',
    'yes',
    'no',
    'true',
    'false',
    'note',
    'plain',
    'x',
    '✓',
    '✔',
    '☑',
    '☐',
    '0',
    '1',
  ].includes(s);
}

export async function parseExcelFile(
  file: File,
  defaultCheckable: boolean
): Promise<ParsedImportBundle> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const baseTitle = file.name.replace(/\.(xlsx|xls|csv)$/i, '').trim() || 'Excel Import';

  const sections: ParsedImportSection[] = [];
  const sectionByKey = new Map<string, ParsedImportSection>();

  const getOrCreateSection = (title: string, colorHint?: string): ParsedImportSection => {
    const cleanTitle = title.trim() || 'General';
    const key = cleanTitle.toLowerCase();
    const existing = sectionByKey.get(key);
    if (existing) return existing;

    const created: ParsedImportSection = {
      title: cleanTitle,
      color: normalizeColorName(colorHint, sections.length),
      items: [],
    };
    sections.push(created);
    sectionByKey.set(key, created);
    return created;
  };

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rows = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    if (rows.length === 0) continue;

    const firstRow = rows[0].map((cell) => String(cell ?? '').trim().toLowerCase());
    const findCol = (candidates: string[]) =>
      firstRow.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

    const itemCol = findCol(['item', 'text', 'task', 'title', 'name', 'note', 'description']);
    const sectionCol = findCol(['section', 'category', 'group']);
    const colorCol = findCol(['color', 'colour']);
    const statusCol = findCol(['status', 'checked', 'done', 'state']);
    const checkableCol = findCol(['checkable', 'checkbox']);
    const groupCol = findCol(['notebook', 'folder']);

    const hasExplicitHeader =
      itemCol >= 0 || sectionCol >= 0 || statusCol >= 0 || colorCol >= 0;

    if (hasExplicitHeader) {
      const effectiveItemCol =
        itemCol >= 0
          ? itemCol
          : firstRow.findIndex(
              (_, idx) =>
                idx !== sectionCol &&
                idx !== colorCol &&
                idx !== statusCol &&
                idx !== checkableCol &&
                idx !== groupCol
            );

      if (effectiveItemCol < 0) continue;

      for (let r = 1; r < rows.length; r++) {
        const row = rows[r];
        const rawItem = String(row[effectiveItemCol] ?? '').trim();
        if (!rawItem) continue;

        const rawSec = sectionCol >= 0 ? String(row[sectionCol] ?? '').trim() : '';
        const rawGroup = groupCol >= 0 ? String(row[groupCol] ?? '').trim() : '';
        const sectionTitle =
          rawSec || (workbook.SheetNames.length > 1 ? sheetName : rawGroup || 'Imported Items');
        const colorHint = colorCol >= 0 ? String(row[colorCol] ?? '') : undefined;

        const parsedPrefix = parseItemPrefix(rawItem, defaultCheckable);
        if (!parsedPrefix) continue;

        let hasCheckbox = parsedPrefix.hasCheckbox;
        let checked = parsedPrefix.checked;

        if (statusCol >= 0 || checkableCol >= 0) {
          const statusRes = parseExcelStatusCell(
            statusCol >= 0 ? (row[statusCol] ?? '') : '',
            checkableCol >= 0 ? (row[checkableCol] ?? '') : '',
            defaultCheckable
          );
          hasCheckbox = statusRes.hasCheckbox;
          checked = statusRes.checked;
        }

        const sec = getOrCreateSection(sectionTitle, colorHint);
        sec.items.push({
          text: parsedPrefix.text,
          hasCheckbox,
          checked,
        });
      }
      continue;
    }

    // Fallback for generic spreadsheets without recognized headers
    const nonEmptyRows = rows
      .map((row) => row.map((c) => String(c ?? '').trim()))
      .filter((cells) => cells.some(Boolean));

    const maxCols = nonEmptyRows.reduce((m, r) => Math.max(m, r.length), 0);
    if (maxCols <= 1) {
      const textBlock = nonEmptyRows.map((r) => r[0] ?? '').join('\n');
      const textParsed = parseImportText(textBlock, 'docs', defaultCheckable, sheetName);
      for (const s of textParsed.sections) {
        const target = getOrCreateSection(
          s.title === 'General' && workbook.SheetNames.length > 1 ? sheetName : s.title,
          s.color
        );
        target.items.push(...s.items);
      }
      continue;
    }

    const defaultSecTitle =
      workbook.SheetNames.length > 1 ? sheetName : 'Imported Sheet';
    for (const cells of nonEmptyRows) {
      const col0 = cells[0] ?? '';
      const col1 = cells[1] ?? '';
      const rest = cells.slice(2).filter(Boolean);

      if (col0 && !col1 && rest.length === 0) {
        // Single populated cell in a multi-column sheet acts as a section header
        getOrCreateSection(col0.replace(/:$/, ''));
        continue;
      }

      if (col0 && isStatusLikeValue(col1)) {
        const parsed = parseItemPrefix(col0, true);
        if (!parsed) continue;
        const statusRes = parseExcelStatusCell(col1, '', defaultCheckable);
        getOrCreateSection(defaultSecTitle).items.push({
          text: parsed.text,
          hasCheckbox: statusRes.hasCheckbox,
          checked: statusRes.checked,
        });
      } else if (col0 && col1 && rest.length === 0) {
        // Treat col0 as Section and col1 as Item (common 2-col Category / Item sheet)
        const parsed = parseItemPrefix(col1, defaultCheckable);
        if (!parsed) continue;
        getOrCreateSection(col0).items.push(parsed);
      } else {
        const joined = cells.filter(Boolean).join(' · ');
        const parsed = parseItemPrefix(joined, defaultCheckable);
        if (parsed) {
          getOrCreateSection(defaultSecTitle).items.push(parsed);
        }
      }
    }
  }

  const nonEmptySections = sections.filter((s) => s.items.length > 0);
  const totalItems = nonEmptySections.reduce((sum, s) => sum + s.items.length, 0);
  const checkedItems = nonEmptySections.reduce(
    (sum, s) => sum + s.items.filter((i) => i.hasCheckbox && i.checked).length,
    0
  );

  return {
    notebookTitle: baseTitle,
    sections: nonEmptySections,
    totalItems,
    checkedItems,
  };
}

export async function parseWordFile(
  file: File,
  defaultCheckable: boolean
): Promise<ParsedImportBundle> {
  const baseTitle = file.name.replace(/\.(docx|doc)$/i, '').trim() || 'Word Import';

  if (file.name.toLowerCase().endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const { value: html } = await mammoth.convertToHtml({ arrayBuffer });
    return parseImportText(html, 'docs', defaultCheckable, baseTitle);
  }

  const text = await file.text();
  return parseImportText(text, 'docs', defaultCheckable, baseTitle);
}

export function exportToExcelBlob(model: ExportDocumentModel): Blob {
  const rows: Array<Record<string, string>> = [];

  for (const group of model.groups) {
    for (const sec of group.sections) {
      if (sec.items.length === 0) {
        rows.push({
          'Notebook / Group': group.groupTitle,
          Section: sec.title,
          Color: sec.color,
          Item: '',
          Status: 'Note',
          Checkable: 'No',
        });
        continue;
      }

      for (const item of sec.items) {
        rows.push({
          'Notebook / Group': group.groupTitle,
          Section: sec.title,
          Color: sec.color,
          Item: item.text,
          Status: item.hasCheckbox ? (item.checked ? 'Checked' : 'Unchecked') : 'Note',
          Checkable: item.hasCheckbox ? 'Yes' : 'No',
        });
      }
    }
  }

  if (rows.length === 0) {
    rows.push({
      'Notebook / Group': model.title,
      Section: 'General',
      Color: 'blue',
      Item: '',
      Status: 'Note',
      Checkable: 'No',
    });
  }

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 24 },
    { wch: 20 },
    { wch: 10 },
    { wch: 42 },
    { wch: 12 },
    { wch: 11 },
  ];

  const workbook = XLSX.utils.book_new();
  const safeSheetName =
    (model.title || 'FolioKeep')
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31) || 'FolioKeep';

  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function exportToWordBlob(model: ExportDocumentModel): Promise<Blob> {
  const children: Paragraph[] = [
    new Paragraph({
      text: model.title,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: model.subtitle,
          color: '64748B',
          size: 20,
        }),
      ],
      spacing: { after: 240 },
    }),
  ];

  for (const group of model.groups) {
    if (model.groups.length > 1) {
      children.push(
        new Paragraph({
          text: group.groupTitle,
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120 },
          border: {
            bottom: {
              color: 'CBD5E1',
              space: 4,
              style: BorderStyle.SINGLE,
              size: 6,
            },
          },
        })
      );
    }

    for (const sec of group.sections) {
      const palette = SECTION_COLORS[sec.color];
      const dotHex = palette.hexDot.replace('#', '');
      const bgHex = palette.hexLight.replace('#', '');

      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 180, after: 80 },
          shading: {
            type: ShadingType.CLEAR,
            color: 'auto',
            fill: bgHex,
          },
          border: {
            left: {
              color: dotHex,
              space: 8,
              style: BorderStyle.SINGLE,
              size: 18,
            },
          },
          children: [
            new TextRun({
              text: '● ',
              color: dotHex,
              bold: true,
            }),
            new TextRun({
              text: sec.title,
              bold: true,
              color: '0F172A',
            }),
          ],
        })
      );

      for (const item of sec.items) {
        const marker = item.hasCheckbox ? (item.checked ? '☑ ' : '☐ ') : '• ';
        const markerColor = item.hasCheckbox
          ? item.checked
            ? '0284C7'
            : '64748B'
          : dotHex;

        children.push(
          new Paragraph({
            spacing: { before: 40, after: 40 },
            indent: { left: 320 },
            children: [
              new TextRun({
                text: marker,
                color: markerColor,
                bold: item.hasCheckbox && item.checked,
                size: 22,
              }),
              new TextRun({
                text: item.text,
                color: item.hasCheckbox && item.checked ? '0F172A' : '334155',
                bold: item.hasCheckbox && item.checked,
                size: 22,
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.toBlob(doc);
}

export function downloadBlobFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
