export type PedigreeThemeId =
  | 'sage_rose_classic'
  | 'sky_blush_arba'
  | 'classic_forest'
  | 'royal_gold'
  | 'vintage_parchment'
  | 'modern_minimal'
  | 'botanical_farmhouse'
  | 'pastel_meadow';

export type PedigreeLayoutStyle = 'classic_sheet' | 'modern_banner';

export type PedigreeEmblemId =
  | 'custom_logo'
  | 'mountain'
  | 'lop_crest'
  | 'ribbon_seal'
  | 'heritage_barn'
  | 'monogram'
  | 'botanical'
  | 'none';

export interface PedigreeEmblemPreset {
  id: PedigreeEmblemId;
  name: string;
  description: string;
}

export const PEDIGREE_EMBLEMS: PedigreeEmblemPreset[] = [
  { id: 'custom_logo', name: 'My Rabbitry Logo', description: 'Use your uploaded rabbitry logo' },
  { id: 'mountain', name: 'Mountain Silhouette', description: 'Mountain peaks & evergreens crest' },
  { id: 'lop_crest', name: 'Rabbit Laurel Crest', description: 'Classic rabbit emblem with laurel wreath' },
  { id: 'ribbon_seal', name: 'ARBA Ribbon Seal', description: 'Championship rosette medallion' },
  { id: 'heritage_barn', name: 'Heritage Barn', description: 'Farmhouse barn & rolling meadow' },
  { id: 'monogram', name: 'Monogram Seal', description: 'Minimal circular rabbitry initials' },
  { id: 'botanical', name: 'Botanical Frame', description: 'Delicate botanical leaf & branch crest' },
  { id: 'none', name: 'No Emblem', description: 'Clean open center space' },
];

export interface PedigreeTheme {
  id: PedigreeThemeId;
  name: string;
  tagline: string;
  swatchBg: string;
  swatchAccent: string;
  // Container & certificate styling (inline CSS + Tailwind-friendly hex values for reliable Print/PDF & HTML export!)
  pageBg: string;
  borderOuter: string;
  borderStyle: 'solid' | 'double';
  headerBg: string;
  headerText: string;
  headerSubtext: string;
  accentColor: string;
  fontFamily: string;
  titleFontFamily: string;
  cardBg: string;
  cardBorder: string;
  cardText: string;
  cardMuted: string;
  rootAccent: string;
  sireAccent: string;
  damAccent: string;
  sireCardBg: string;
  damCardBg: string;
  sireCardBorder: string;
  damCardBorder: string;
  badgeBg: string;
  badgeText: string;
  genLabelColor: string;
  footerBorder: string;
}

export const PEDIGREE_THEMES: PedigreeTheme[] = [
  {
    id: 'sage_rose_classic',
    name: 'Classic Sage & Rose',
    tagline: 'Traditional ARBA sage-green bucks & dusty-rose does on crisp white',
    swatchBg: '#AFC8AF',
    swatchAccent: '#F3B8B4',
    pageBg: '#FFFFFF',
    borderOuter: '#4A5D4E',
    borderStyle: 'solid',
    headerBg: '#3D5A45',
    headerText: '#FFFFFF',
    headerSubtext: '#DCEAD9',
    accentColor: '#3D5A45',
    fontFamily: "'Inter', Arial, Helvetica, sans-serif",
    titleFontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', Georgia, cursive",
    cardBg: '#FFFFFF',
    cardBorder: '#9CA3AF',
    cardText: '#111827',
    cardMuted: '#374151',
    rootAccent: '#4A5D4E',
    sireAccent: '#5C7C5E',
    damAccent: '#D97B76',
    sireCardBg: '#B5CCB5',
    damCardBg: '#F4BBB7',
    sireCardBorder: '#7D997E',
    damCardBorder: '#CF8F8B',
    badgeBg: '#EDF6F0',
    badgeText: '#1B4332',
    genLabelColor: '#374151',
    footerBorder: '#9CA3AF',
  },
  {
    id: 'sky_blush_arba',
    name: 'ARBA Sky & Blush',
    tagline: 'Classic pastel sky-blue bucks & soft blush-pink does',
    swatchBg: '#BBD7F2',
    swatchAccent: '#F7C6D4',
    pageBg: '#FFFFFF',
    borderOuter: '#3B6E9C',
    borderStyle: 'solid',
    headerBg: '#2B547E',
    headerText: '#FFFFFF',
    headerSubtext: '#DBEAFE',
    accentColor: '#2B547E',
    fontFamily: "'Inter', Arial, Helvetica, sans-serif",
    titleFontFamily: "Georgia, 'Palatino Linotype', serif",
    cardBg: '#FFFFFF',
    cardBorder: '#94A3B8',
    cardText: '#0F172A',
    cardMuted: '#475569',
    rootAccent: '#2B547E',
    sireAccent: '#3B82F6',
    damAccent: '#EC4899',
    sireCardBg: '#C6DEF6',
    damCardBg: '#FAD1DF',
    sireCardBorder: '#84B0DC',
    damCardBorder: '#DF95AE',
    badgeBg: '#EFF6FF',
    badgeText: '#1E40AF',
    genLabelColor: '#475569',
    footerBorder: '#CBD5E1',
  },
  {
    id: 'classic_forest',
    name: 'Classic ARBA Forest',
    tagline: 'Signature RabbitTree emerald header with crisp ARBA layout',
    swatchBg: '#1B4332',
    swatchAccent: '#B7E4C7',
    pageBg: '#FFFFFF',
    borderOuter: '#1B4332',
    borderStyle: 'solid',
    headerBg: '#1B4332',
    headerText: '#FFFFFF',
    headerSubtext: '#D8F3DC',
    accentColor: '#1B4332',
    fontFamily: "'Inter', system-ui, sans-serif",
    titleFontFamily: "Georgia, 'Times New Roman', serif",
    cardBg: '#FFFFFF',
    cardBorder: '#E5E2D8',
    cardText: '#1C241E',
    cardMuted: '#57534E',
    rootAccent: '#1B4332',
    sireAccent: '#2563EB',
    damAccent: '#E11D48',
    sireCardBg: '#D8EFE0',
    damCardBg: '#F9DDE2',
    sireCardBorder: '#9BC8AE',
    damCardBorder: '#E2A6B1',
    badgeBg: '#EDF6F0',
    badgeText: '#1B4332',
    genLabelColor: '#57534E',
    footerBorder: '#D6D3D1',
  },
  {
    id: 'royal_gold',
    name: 'Royal Championship Gold',
    tagline: 'Deep navy & antique gold double border for Grand Champions',
    swatchBg: '#1E293B',
    swatchAccent: '#D97706',
    pageBg: '#FFFDF7',
    borderOuter: '#B45309',
    borderStyle: 'double',
    headerBg: '#0F172A',
    headerText: '#FEF3C7',
    headerSubtext: '#FCD34D',
    accentColor: '#B45309',
    fontFamily: "Georgia, 'Times New Roman', serif",
    titleFontFamily: "Georgia, 'Times New Roman', serif",
    cardBg: '#FFFFFF',
    cardBorder: '#E7D5A8',
    cardText: '#0F172A',
    cardMuted: '#475569',
    rootAccent: '#B45309',
    sireAccent: '#1D4ED8',
    damAccent: '#9F1239',
    sireCardBg: '#DBE6F5',
    damCardBg: '#F7E0D9',
    sireCardBorder: '#9BB6DA',
    damCardBorder: '#DAB0A3',
    badgeBg: '#FEF3C7',
    badgeText: '#92400E',
    genLabelColor: '#92400E',
    footerBorder: '#E7D5A8',
  },
  {
    id: 'vintage_parchment',
    name: 'Vintage Parchment',
    tagline: 'Warm heirloom parchment & burgundy serif certificate',
    swatchBg: '#7F1D1D',
    swatchAccent: '#F5E6C8',
    pageBg: '#FAF3E3',
    borderOuter: '#7F1D1D',
    borderStyle: 'double',
    headerBg: '#7F1D1D',
    headerText: '#FAF3E3',
    headerSubtext: '#FDE68A',
    accentColor: '#7F1D1D',
    fontFamily: "Georgia, 'Palatino Linotype', serif",
    titleFontFamily: "'Brush Script MT', 'Segoe Script', Georgia, cursive",
    cardBg: '#FFFDF8',
    cardBorder: '#D6C2A1',
    cardText: '#3B2314',
    cardMuted: '#6B4F3B',
    rootAccent: '#7F1D1D',
    sireAccent: '#1E3A8A',
    damAccent: '#9D174D',
    sireCardBg: '#E3DFC8',
    damCardBg: '#F2D6CE',
    sireCardBorder: '#B7B090',
    damCardBorder: '#CFA296',
    badgeBg: '#F3E5CE',
    badgeText: '#7F1D1D',
    genLabelColor: '#6B4F3B',
    footerBorder: '#D6C2A1',
  },
  {
    id: 'modern_minimal',
    name: 'Ink-Saver Minimal',
    tagline: 'Ultra-clean black & slate layout ideal for home B&W printers',
    swatchBg: '#18181B',
    swatchAccent: '#E4E4E7',
    pageBg: '#FFFFFF',
    borderOuter: '#18181B',
    borderStyle: 'solid',
    headerBg: '#F4F4F5',
    headerText: '#18181B',
    headerSubtext: '#52525B',
    accentColor: '#18181B',
    fontFamily: "'Inter', system-ui, sans-serif",
    titleFontFamily: "Georgia, 'Times New Roman', serif",
    cardBg: '#FFFFFF',
    cardBorder: '#A1A1AA',
    cardText: '#18181B',
    cardMuted: '#52525B',
    rootAccent: '#18181B',
    sireAccent: '#3F3F46',
    damAccent: '#71717A',
    sireCardBg: '#F4F4F5',
    damCardBg: '#FFFFFF',
    sireCardBorder: '#A1A1AA',
    damCardBorder: '#A1A1AA',
    badgeBg: '#F4F4F5',
    badgeText: '#27272A',
    genLabelColor: '#52525B',
    footerBorder: '#D4D4D8',
  },
  {
    id: 'botanical_farmhouse',
    name: 'Botanical Farmhouse',
    tagline: 'Warm linen, sage green & terracotta boutique aesthetic',
    swatchBg: '#52796F',
    swatchAccent: '#E07A5F',
    pageBg: '#F9F6F1',
    borderOuter: '#52796F',
    borderStyle: 'solid',
    headerBg: '#354F52',
    headerText: '#F9F6F1',
    headerSubtext: '#CAD2C5',
    accentColor: '#C86D51',
    fontFamily: "'Inter', system-ui, sans-serif",
    titleFontFamily: "'Brush Script MT', 'Segoe Script', Georgia, cursive",
    cardBg: '#FFFFFF',
    cardBorder: '#DCD7CC',
    cardText: '#2F3E46',
    cardMuted: '#6B705C',
    rootAccent: '#354F52',
    sireAccent: '#457B9D',
    damAccent: '#C86D51',
    sireCardBg: '#CFE0D8',
    damCardBg: '#F3D5C9',
    sireCardBorder: '#8DB0A1',
    damCardBorder: '#D4A08E',
    badgeBg: '#EAF0EC',
    badgeText: '#354F52',
    genLabelColor: '#52796F',
    footerBorder: '#DCD7CC',
  },
  {
    id: 'pastel_meadow',
    name: 'Pastel Meadow',
    tagline: 'Soft plum, blush & sky tones great for youth, 4-H & pets',
    swatchBg: '#7C3AED',
    swatchAccent: '#FBCFE8',
    pageBg: '#FDFBFF',
    borderOuter: '#A78BFA',
    borderStyle: 'solid',
    headerBg: '#6D28D9',
    headerText: '#FFFFFF',
    headerSubtext: '#EDE9FE',
    accentColor: '#7C3AED',
    fontFamily: "'Inter', system-ui, sans-serif",
    titleFontFamily: "'Brush Script MT', 'Segoe Script', Georgia, cursive",
    cardBg: '#FFFFFF',
    cardBorder: '#E9D5FF',
    cardText: '#2E1065',
    cardMuted: '#6B7280',
    rootAccent: '#7C3AED',
    sireAccent: '#0284C7',
    damAccent: '#DB2777',
    sireCardBg: '#D9ECFB',
    damCardBg: '#FCE0EE',
    sireCardBorder: '#97C5EE',
    damCardBorder: '#E6A3C6',
    badgeBg: '#F3E8FF',
    badgeText: '#6D28D9',
    genLabelColor: '#6D28D9',
    footerBorder: '#E9D5FF',
  },
];

export function getPedigreeTheme(id?: string | null): PedigreeTheme {
  return PEDIGREE_THEMES.find((t) => t.id === id) || PEDIGREE_THEMES[0];
}
