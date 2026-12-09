export type CageCardStyle = 'color' | 'ink-saver';
export type CageCardPaper = 'letter' | 'a4';
export type CageCardPreset = {
  name: string;
  style: CageCardStyle;
  showParents: boolean;
  showGenotype: boolean;
};

export const CAGE_CARD_PAPER = {
  letter: { name: 'Letter', dimensions: '8.5 × 11 in' },
  a4: { name: 'A4', dimensions: '210 × 297 mm' },
} as const;

const presetKey = (userId: string) => `rabbittree:cage-card-presets:v1:${userId}`;

export function readCageCardPresets(userId: string): CageCardPreset[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(presetKey(userId)) ?? '[]');
    if (!Array.isArray(items)) return [];
    return items.filter((item): item is CageCardPreset => item && typeof item.name === 'string' &&
      item.name.length > 0 && item.name.length <= 50 && (item.style === 'color' || item.style === 'ink-saver') &&
      typeof item.showParents === 'boolean' && typeof item.showGenotype === 'boolean')
      .slice(0, 20).map(({ name, style, showParents, showGenotype }) => ({ name, style, showParents, showGenotype }));
  } catch {
    return [];
  }
}

export function writeCageCardPresets(userId: string, presets: CageCardPreset[]) {
  localStorage.setItem(presetKey(userId), JSON.stringify(presets));
}
