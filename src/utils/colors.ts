import { SectionColor } from '../types/workspace';

export interface ColorPaletteEntry {
  id: SectionColor;
  label: string;
  dot: string;
  cardBg: string;
  cardBorder: string;
  headerBg: string;
  badgeText: string;
  hexLight: string;
  hexDot: string;
}

export const SECTION_COLORS: Record<SectionColor, ColorPaletteEntry> = {
  blue: {
    id: 'blue',
    label: 'Blue',
    dot: 'bg-sky-500 dark:bg-sky-400',
    cardBg: 'bg-sky-50/70 dark:bg-sky-950/30',
    cardBorder: 'border-sky-200/90 dark:border-sky-800/60',
    headerBg: 'bg-sky-100/60 dark:bg-sky-900/35',
    badgeText: 'text-sky-800 dark:text-sky-200',
    hexLight: '#F0F9FF',
    hexDot: '#0EA5E9',
  },
  red: {
    id: 'red',
    label: 'Red',
    dot: 'bg-rose-500 dark:bg-rose-400',
    cardBg: 'bg-rose-50/70 dark:bg-rose-950/30',
    cardBorder: 'border-rose-200/90 dark:border-rose-800/60',
    headerBg: 'bg-rose-100/60 dark:bg-rose-900/35',
    badgeText: 'text-rose-800 dark:text-rose-200',
    hexLight: '#FFF1F2',
    hexDot: '#F43F5E',
  },
  sage: {
    id: 'sage',
    label: 'Sage',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    cardBg: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    cardBorder: 'border-emerald-200/90 dark:border-emerald-800/60',
    headerBg: 'bg-emerald-100/60 dark:bg-emerald-900/35',
    badgeText: 'text-emerald-800 dark:text-emerald-200',
    hexLight: '#ECFDF5',
    hexDot: '#10B981',
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    dot: 'bg-amber-500 dark:bg-amber-400',
    cardBg: 'bg-amber-50/75 dark:bg-amber-950/30',
    cardBorder: 'border-amber-200/90 dark:border-amber-800/60',
    headerBg: 'bg-amber-100/60 dark:bg-amber-900/35',
    badgeText: 'text-amber-900 dark:text-amber-200',
    hexLight: '#FFFBEB',
    hexDot: '#F59E0B',
  },
  lavender: {
    id: 'lavender',
    label: 'Lavender',
    dot: 'bg-violet-500 dark:bg-violet-400',
    cardBg: 'bg-violet-50/70 dark:bg-violet-950/30',
    cardBorder: 'border-violet-200/90 dark:border-violet-800/60',
    headerBg: 'bg-violet-100/60 dark:bg-violet-900/35',
    badgeText: 'text-violet-800 dark:text-violet-200',
    hexLight: '#F5F3FF',
    hexDot: '#8B5CF6',
  },
  teal: {
    id: 'teal',
    label: 'Teal',
    dot: 'bg-teal-500 dark:bg-teal-400',
    cardBg: 'bg-teal-50/70 dark:bg-teal-950/30',
    cardBorder: 'border-teal-200/90 dark:border-teal-800/60',
    headerBg: 'bg-teal-100/60 dark:bg-teal-900/35',
    badgeText: 'text-teal-800 dark:text-teal-200',
    hexLight: '#F0FDFA',
    hexDot: '#14B8A6',
  },
  sand: {
    id: 'sand',
    label: 'Sand',
    dot: 'bg-orange-400 dark:bg-orange-300',
    cardBg: 'bg-orange-50/65 dark:bg-orange-950/25',
    cardBorder: 'border-orange-200/85 dark:border-orange-800/55',
    headerBg: 'bg-orange-100/55 dark:bg-orange-900/30',
    badgeText: 'text-orange-900 dark:text-orange-200',
    hexLight: '#FFF7ED',
    hexDot: '#FB923C',
  },
  slate: {
    id: 'slate',
    label: 'Slate',
    dot: 'bg-slate-500 dark:bg-slate-400',
    cardBg: 'bg-white dark:bg-slate-900/90',
    cardBorder: 'border-slate-200 dark:border-slate-800',
    headerBg: 'bg-slate-100/80 dark:bg-slate-800/70',
    badgeText: 'text-slate-800 dark:text-slate-200',
    hexLight: '#F8FAFC',
    hexDot: '#64748B',
  },
};

export const SECTION_COLOR_LIST: ColorPaletteEntry[] = Object.values(SECTION_COLORS);

export function mapKeepColorToSectionColor(keepColor?: string): SectionColor {
  if (!keepColor) return 'slate';
  const normalized = keepColor.toUpperCase();
  switch (normalized) {
    case 'BLUE':
    case 'CERULEAN':
      return 'blue';
    case 'RED':
    case 'CORAL':
    case 'PINK':
      return 'red';
    case 'GREEN':
    case 'MINT':
    case 'SAGE':
      return 'sage';
    case 'YELLOW':
    case 'ORANGE':
      return 'amber';
    case 'PURPLE':
    case 'LILAC':
      return 'lavender';
    case 'TEAL':
      return 'teal';
    case 'BROWN':
    case 'SAND':
      return 'sand';
    default:
      return 'slate';
  }
}
