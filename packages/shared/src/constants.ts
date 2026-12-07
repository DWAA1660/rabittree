import type { PickupType, BreedChainStep, Sex, Species, SpeciesMode, WeightUnit } from './types.js';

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

export const ARBA_CAVY_BREEDS: string[] = [
  'Abyssinian',
  'Abyssinian Satin',
  'American',
  'American Satin',
  'Coronet',
  'Peruvian',
  'Peruvian Satin',
  'Silkie',
  'Silkie Satin',
  'Teddy',
  'Teddy Satin',
  'Texel',
  'White Crested',
  'Skinny Pig / Hairless',
  'Mixed / Pet Cavy',
];

export const ALL_BREEDS: string[] = Array.from(new Set([...ARBA_BREEDS, ...ARBA_CAVY_BREEDS])).sort((a, b) =>
  a.localeCompare(b)
);

export function getBreedsForSpecies(speciesOrMode: Species | SpeciesMode | 'all'): string[] {
  if (speciesOrMode === 'cavy' || speciesOrMode === 'cavies') return ARBA_CAVY_BREEDS;
  if (speciesOrMode === 'both' || speciesOrMode === 'all') return ALL_BREEDS;
  return ARBA_BREEDS;
}

export interface SpeciesTerms {
  programLabel: string; // Rabbitry / Caviary / Rabbitry & Caviary
  animalSingular: string; // Rabbit / Cavy / Animal
  animalPlural: string; // Rabbits / Cavies / Rabbits & Cavies
  maleLabel: string; // Buck / Boar / Buck / Boar
  femaleLabel: string; // Doe / Sow / Doe / Sow
  offspringSingular: string; // Kit / Pup / Kit / Pup
  offspringPlural: string; // Kits / Pups / Kits & Pups
  idLabel: string; // Ear Tattoo / Ear Tag # / Tattoo / Ear Tag
  birthVerb: string; // Kindled / Birthed / Kindled / Birthed
  gestationDays: number; // 31 / 68
  emoji: string;
}

export function getSpeciesTerms(speciesOrMode: Species | SpeciesMode | undefined): SpeciesTerms {
  if (speciesOrMode === 'cavy' || speciesOrMode === 'cavies') {
    return {
      programLabel: 'Caviary',
      animalSingular: 'Cavy',
      animalPlural: 'Cavies',
      maleLabel: 'Boar',
      femaleLabel: 'Sow',
      offspringSingular: 'Pup',
      offspringPlural: 'Pups',
      idLabel: 'Ear Tag #',
      birthVerb: 'Birthed',
      gestationDays: 68,
      emoji: '🐹',
    };
  }
  if (speciesOrMode === 'both') {
    return {
      programLabel: 'Rabbitry & Caviary',
      animalSingular: 'Animal',
      animalPlural: 'Rabbits & Cavies',
      maleLabel: 'Buck / Boar',
      femaleLabel: 'Doe / Sow',
      offspringSingular: 'Kit / Pup',
      offspringPlural: 'Kits & Pups',
      idLabel: 'Tattoo / Ear Tag',
      birthVerb: 'Kindled / Birthed',
      gestationDays: 31,
      emoji: '🐇',
    };
  }
  return {
    programLabel: 'Rabbitry',
    animalSingular: 'Rabbit',
    animalPlural: 'Rabbits',
    maleLabel: 'Buck',
    femaleLabel: 'Doe',
    offspringSingular: 'Kit',
    offspringPlural: 'Kits',
    idLabel: 'Ear Tattoo',
    birthVerb: 'Kindled',
    gestationDays: 31,
    emoji: '🐇',
  };
}

export function formatSexLabel(sex: Sex, species: Species = 'rabbit'): string {
  if (sex === 'buck') return species === 'cavy' ? 'Boar' : 'Buck';
  if (sex === 'doe') return species === 'cavy' ? 'Sow' : 'Doe';
  return 'Unknown';
}

export const HANDOFF_LABELS: Record<PickupType, string> = {
  barn_pickup: 'Buyer pickup at my barn',
  show_pickup: 'Meet buyer at a show',
  route_delivery: 'Deliver or drop off',
  incoming_pickup: 'Pick up an incoming animal',
};

export const INCOME_CATEGORIES = [
  'Rabbit Sales',
  'Cavy Sales',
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
  {
    name: 'ARBA Cavy Breed Chain (68-Day Gestation)',
    description: 'Standard guinea pig / cavy schedule — placed in boar cage 1–2 days, 68-day gestation, no palpation or nest box, Day-21 boar pup separation',
    isDefault: false,
    steps: [
      { dayOffset: 2, title: "Remove sow from boar's cage", category: 'breeding', notes: 'Cavies do not have fall-offs or palpation — return sow to her own cage after 1–2 days (or leave longer for harem pairing).' },
      { dayOffset: 35, title: 'Mid-gestation weight & Vitamin C check', category: 'breeding', notes: 'Weigh sow to confirm steady pregnancy gain and ensure extra Vitamin C & alfalfa/hay support.' },
      { dayOffset: 63, title: 'Prepare clean birthing pen (Day 63)', category: 'breeding', notes: 'Cavies do not use nest boxes; ensure fresh flat bedding and keep boar separated so sow is not re-bred immediately at birth.' },
      { dayOffset: 68, title: 'Expected farrowing / birth date (Day 68)', category: 'breeding', notes: 'Count pups born alive/dead, weigh each pup in ounces (typical 2.5–4 oz), check sexes.' },
      { dayOffset: 75, title: '1-week pup weight & ear tag prep', category: 'litter', notes: 'Verify steady weight gain and check coat/rosettes.' },
      { dayOffset: 89, title: 'CRITICAL: Separate boar pups (21 days / 3 weeks)', category: 'litter', notes: 'Boar pups become fertile around 21 days (or 250g / 9 oz). Move boar pups out of sow cage immediately!' },
      { dayOffset: 96, title: 'Wean sow pups & apply ARBA left ear tags (4 weeks)', category: 'litter', notes: 'Record 4-week weights in oz and assign ARBA ear tag numbers.' },
      { dayOffset: 128, title: 'Junior show weight check (12–22 oz, under 4 mos)', category: 'litter', notes: 'Evaluate show prospects for ARBA Junior Cavy class.' },
    ],
  },
];

function cleanOzValue(rawOz: number): number {
  const nearestInt = Math.round(rawOz);
  if (Math.abs(rawOz - nearestInt) < 0.015) return nearestInt;
  return Number(rawOz.toFixed(2));
}

export function formatWeight(grams: number | null | undefined, unit: WeightUnit = 'lbs_oz'): string {
  if (grams === null || grams === undefined || Number.isNaN(grams)) return '—';
  if (unit === 'g') return `${Math.round(grams)} g`;
  if (unit === 'kg') return `${(grams / 1000).toFixed(2)} kg`;
  const totalOunces = grams / 28.349523125;
  if (unit === 'oz') return `${cleanOzValue(totalOunces)} oz`;
  if (unit === 'lbs') return `${(totalOunces / 16).toFixed(2)} lbs`;
  const lbs = Math.floor(totalOunces / 16);
  const oz = cleanOzValue(totalOunces - lbs * 16);
  if (oz >= 16) return `${lbs + 1} lb 0 oz`;
  return `${lbs} lb ${oz} oz`;
}

export function lbsOzToGrams(lbs: number, oz = 0): number {
  return Math.round((lbs * 16 + oz) * 28.349523125);
}

export function lbsOzToGramsExact(lbs: number, oz = 0): number {
  return (lbs * 16 + oz) * 28.349523125;
}

export function gramsToLbsOz(grams: number): { lbs: number; oz: number } {
  const totalOz = grams / 28.349523125;
  const lbs = Math.floor(totalOz / 16);
  const oz = cleanOzValue(totalOz - lbs * 16);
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

/**
 * Format a rabbit's exact calendar age:
 * - Under 1 year: "7 months and 2 days", "7 months", "12 days", or "Newborn"
 * - 1 year or older: "1 year and 4 months" or "2 years" (never includes days once >= 1 year old)
 */
export function formatRabbitAge(dob: string | null | undefined, now: Date = new Date()): string {
  if (!dob) return '';
  const match = String(dob).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return '';

  const dobY = Number(match[1]);
  const dobM = Number(match[2]);
  const dobD = Number(match[3]);
  const todayY = now.getFullYear();
  const todayM = now.getMonth() + 1;
  const todayD = now.getDate();

  let years = todayY - dobY;
  let months = todayM - dobM;
  let days = todayD - dobD;

  if (days < 0) {
    const daysInPrevMonth = new Date(todayY, todayM - 1, 0).getDate();
    days += daysInPrevMonth;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }
  if (years < 0) return '';

  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

  if (years >= 1) {
    if (months > 0) return `${plural(years, 'year')} and ${plural(months, 'month')}`;
    return plural(years, 'year');
  }
  if (months >= 1) {
    if (days > 0) return `${plural(months, 'month')} and ${plural(days, 'day')}`;
    return plural(months, 'month');
  }
  if (days === 0) return 'Newborn';
  return plural(days, 'day');
}
