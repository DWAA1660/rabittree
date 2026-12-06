import type { BreedChainStep, WeightUnit } from './types.js';

export const ARBA_BREEDS: string[] = [
  'American',
  'American Chinchilla',
  'American Fuzzy Lop',
  'American Sable',
  'Argente Brun',
  'Belgian Hare',
  'Beveren',
  'Blanc de Hotot',
  'Blue Holicer',
  'Britannia Petite',
  'Californian',
  'Champagne D\'Argent',
  'Checkered Giant',
  'Cinnamon',
  'Crème D\'Argent',
  'Czech Frosty',
  'Dutch',
  'Dwarf Hotot',
  'Dwarf Papillon',
  'English Angora',
  'English Lop',
  'English Spot',
  'Flemish Giant',
  'Florida White',
  'French Angora',
  'French Lop',
  'Giant Angora',
  'Giant Chinchilla',
  'Harlequin',
  'Havana',
  'Himalayan',
  'Holland Lop',
  'Jersey Wooly',
  'Lilac',
  'Lionhead',
  'Mini Lop',
  'Mini Rex',
  'Mini Satin',
  'Netherland Dwarf',
  'New Zealand',
  'Palomino',
  'Polish',
  'Rex',
  'Rhinelander',
  'Satin',
  'Satin Angora',
  'Silver',
  'Silver Fox',
  'Silver Marten',
  'Standard Chinchilla',
  'Tan',
  'Thrianta',
  'Mixed / Meat Cross',
];

export const INCOME_CATEGORIES = [
  'Rabbit Sales',
  'Meat / Harvest Sales',
  'Stud Fees',
  'Manure & Compost',
  'Fiber / Wool',
  'Show Winnings',
  'Equipment Sales',
  'Other Income',
];

export const EXPENSE_CATEGORIES = [
  'Feed & Pellets',
  'Hay & Bedding',
  'Cages & Housing',
  'Equipment & Supplies',
  'Medical & Vet',
  'Show Entries & Travel',
  'Breeding Stock Purchase',
  'ARBA / Club Dues',
  'Utilities & Maintenance',
  'Marketing & Website',
  'Other Expense',
];

export const SHOW_PLACEMENTS = [
  'BIS (Best in Show)',
  'RIS (Reserve in Show)',
  'BOB (Best of Breed)',
  'BOS (Best Opposite Sex)',
  'BOV (Best of Variety)',
  'BOSV (Best Opposite Variety)',
  'BOG (Best of Group)',
  'BOSG (Best Opposite Group)',
  '1st',
  '2nd',
  '3rd',
  '4th',
  '5th',
  'Unplaced',
  'DQ',
];

export const DEFAULT_BREED_CHAINS: Array<{
  name: string;
  description: string;
  isDefault: boolean;
  steps: BreedChainStep[];
}> = [
  {
    name: 'Standard ARBA Breed Chain',
    description: 'Full 31-day gestation & weaning schedule matching Everbreed defaults',
    isDefault: true,
    steps: [
      { dayOffset: 14, title: 'Palpate doe for pregnancy', category: 'breeding', notes: 'Gently palpate abdomen for grape-sized embryos.' },
      { dayOffset: 28, title: 'Place nest box in cage', category: 'breeding', notes: 'Add sanitized nest box with clean straw or shavings.' },
      { dayOffset: 31, title: 'Expected kindling date', category: 'breeding', notes: 'Check nest box, count kits born alive/dead, remove any membrane or stillborns.' },
      { dayOffset: 34, title: 'Day-3 nest check & tattoo/foster review', category: 'litter', notes: 'Verify kits are warm, fed (round bellies), and balanced across litters.' },
      { dayOffset: 45, title: 'Remove nest box', category: 'litter', notes: 'Remove nest box once kits are hopping out reliably (day 14–18 post-kindle).' },
      { dayOffset: 56, title: 'Wean kits (4 weeks)', category: 'litter', notes: 'Record 4-week weights; begin weaning transition or keep with doe to 6–8 weeks.' },
      { dayOffset: 73, title: '6-week weight & health check', category: 'litter', notes: 'Log kit weights, check sexing, evaluate show/breeder prospects.' },
      { dayOffset: 87, title: 'Separate kits by sex (8 weeks)', category: 'litter', notes: 'Move weaned kits to grow-out cages; record 8-week weights & tattoos.' },
    ],
  },
  {
    name: 'Meat Production Schedule',
    description: 'Optimized for commercial/homestead meat rabbits (10–12 week harvest target)',
    isDefault: false,
    steps: [
      { dayOffset: 14, title: 'Palpate doe', category: 'breeding', notes: 'Rebreed immediately if palpation is negative.' },
      { dayOffset: 28, title: 'Add nest box', category: 'breeding', notes: 'Provide fresh hay and wood shavings.' },
      { dayOffset: 31, title: 'Expected kindling', category: 'breeding', notes: 'Count live/dead kits and record birth data.' },
      { dayOffset: 45, title: 'Remove nest box & rebreed evaluation', category: 'litter', notes: 'Check doe condition for next breeding cycle.' },
      { dayOffset: 59, title: 'Wean litter (4 weeks) & weigh', category: 'litter', notes: 'Log 4-week litter weights.' },
      { dayOffset: 87, title: '8-week grow-out weight check', category: 'litter', notes: 'Target 3.5–4.5 lbs depending on breed.' },
      { dayOffset: 108, title: 'Harvest / butcher target (11 weeks)', category: 'litter', notes: 'Target 5 lbs live weight; record live & dressed weights.' },
    ],
  },
];

export function formatWeight(grams: number | null | undefined, unit: WeightUnit = 'lbs_oz'): string {
  if (grams === null || grams === undefined || Number.isNaN(grams)) return '—';
  if (unit === 'g') return `${Math.round(grams)} g`;
  if (unit === 'kg') return `${(grams / 1000).toFixed(2)} kg`;
  const totalOunces = grams / 28.349523125;
  if (unit === 'lbs') return `${(totalOunces / 16).toFixed(2)} lbs`;
  const lbs = Math.floor(totalOunces / 16);
  const oz = Math.round((totalOunces - lbs * 16) * 10) / 10;
  if (oz >= 16) return `${lbs + 1} lb 0 oz`;
  return `${lbs} lb ${oz} oz`;
}

export function lbsOzToGrams(lbs: number, oz = 0): number {
  return Math.round((lbs * 16 + oz) * 28.349523125);
}

export function gramsToLbsOz(grams: number): { lbs: number; oz: number } {
  const totalOz = grams / 28.349523125;
  const lbs = Math.floor(totalOz / 16);
  const oz = Math.round((totalOz - lbs * 16) * 10) / 10;
  return { lbs, oz };
}

export function formatCurrency(cents: number | null | undefined, currency = 'USD'): string {
  if (cents === null || cents === undefined) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(cents / 100);
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}
