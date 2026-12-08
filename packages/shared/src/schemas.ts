import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  ownerName: z.string().min(1).max(100),
  rabbitryName: z.string().min(1).max(120),
  prefix: z.string().max(40).optional().default(''),
  speciesMode: z.enum(['rabbits', 'cavies', 'both']).optional().default('rabbits'),
  seedDemo: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const rabbitCreateSchema = z.object({
  prefix: z.string().max(50).optional().default(''),
  name: z.string().min(1).max(100),
  species: z.enum(['rabbit', 'cavy']).optional().default('rabbit'),
  breederName: z.string().max(120).optional().default(''),
  tattoo: z.string().max(40).optional().default(''),
  registrationNumber: z.string().max(50).optional().default(''),
  gcNumber: z.string().max(50).optional().default(''),
  sex: z.enum(['buck', 'doe', 'unknown']).default('unknown'),
  breed: z.string().max(80).optional().default(''),
  variety: z.string().max(80).optional().default(''),
  genotype: z.string().max(120).optional().default(''),
  dob: z.string().nullable().optional().default(null),
  acquiredDate: z.string().nullable().optional().default(null),
  weightGrams: z.number().nonnegative().nullable().optional().default(null),
  cage: z.string().max(40).optional().default(''),
  status: z
    .enum(['active', 'junior', 'for_sale', 'sold', 'butchered', 'deceased', 'culled', 'fostered', 'archived'])
    .optional()
    .default('active'),
  origin: z.enum(['born_here', 'purchased', 'external']).optional().default('born_here'),
  sireId: z.string().nullable().optional().default(null),
  damId: z.string().nullable().optional().default(null),
  litterId: z.string().nullable().optional().default(null),
  priceCents: z.number().int().nonnegative().nullable().optional().default(null),
  isPublicForSale: z.boolean().optional().default(false),
  isPedigreePublic: z.boolean().optional().default(true),
  routeMeetMiles: z.number().int().min(0).max(2000).nullable().optional(),
  dailyPelletOz: z.number().min(0).max(100).nullable().optional(),
  notes: z.string().max(4000).optional().default(''),
});

export const rabbitUpdateSchema = rabbitCreateSchema.partial();

export const rabbitRoutePinSchema = z.object({
  routeId: z.string().min(1),
  boardingStopIndex: z.number().int().min(0),
  boardingStopCity: z.string().min(1).max(120),
  boardingStopSpot: z.string().max(240).optional().default(''),
});

export const litterCreateSchema = z.object({
  code: z.string().max(40).optional().default(''),
  species: z.enum(['rabbit', 'cavy']).optional(),
  sireId: z.string().nullable().optional().default(null),
  damId: z.string().nullable().optional().default(null),
  sireNameSnapshot: z.string().max(100).optional().default(''),
  damNameSnapshot: z.string().max(100).optional().default(''),
  breed: z.string().max(80).optional().default(''),
  bredDate: z.string().min(8),
  fallOffs: z.number().int().min(0).max(20).optional().default(2),
  cage: z.string().max(40).optional().default(''),
  chainTemplateId: z.string().nullable().optional().default(null),
  notes: z.string().max(4000).optional().default(''),
});

export const litterUpdateSchema = z.object({
  code: z.string().max(40).optional(),
  sireId: z.string().nullable().optional(),
  damId: z.string().nullable().optional(),
  breed: z.string().max(80).optional(),
  bredDate: z.string().optional(),
  fallOffs: z.number().int().min(0).max(20).optional(),
  palpationDate: z.string().nullable().optional(),
  palpationResult: z.enum(['pending', 'positive', 'negative']).optional(),
  expectedDueDate: z.string().nullable().optional(),
  kindleDate: z.string().nullable().optional(),
  weanDate: z.string().nullable().optional(),
  cage: z.string().max(40).optional(),
  bornAlive: z.number().int().min(0).max(30).optional(),
  bornDead: z.number().int().min(0).max(30).optional(),
  fosteredIn: z.number().int().min(0).max(30).optional(),
  fosteredOut: z.number().int().min(0).max(30).optional(),
  status: z.enum(['bred', 'palpated', 'kindled', 'weaned', 'archived', 'missed']).optional(),
  notes: z.string().max(4000).optional(),
  autoGenerateKits: z.boolean().optional(),
  dateCorrectionReason: z.string().trim().min(8).max(500).optional(),
});

export const kitUpdateSchema = z.object({
  name: z.string().max(100).optional(),
  tattoo: z.string().max(40).optional(),
  sex: z.enum(['buck', 'doe', 'unknown']).optional(),
  variety: z.string().max(80).optional(),
  genotype: z.string().max(120).optional(),
  status: z.enum(['growing', 'kept', 'for_sale', 'sold', 'butchered', 'died', 'fostered']).optional(),
  currentWeightGrams: z.number().nonnegative().nullable().optional(),
  liveWeightGrams: z.number().nonnegative().nullable().optional(),
  dressedWeightGrams: z.number().nonnegative().nullable().optional(),
  salePriceCents: z.number().int().nonnegative().nullable().optional(),
  notes: z.string().max(2000).optional(),
});

export const taskCreateSchema = z.object({
  title: z.string().min(1).max(200),
  category: z.string().max(40).optional().default('chore'),
  dueDate: z.string().min(8),
  priority: z.enum(['low', 'normal', 'high']).optional().default('normal'),
  recurrence: z.enum(['none', 'daily', 'weekly', 'biweekly', 'monthly']).optional().default('none'),
  rabbitId: z.string().nullable().optional().default(null),
  litterId: z.string().nullable().optional().default(null),
  notes: z.string().max(2000).optional().default(''),
});

export const healthCreateSchema = z.object({
  rabbitId: z.string().min(1),
  recordType: z.enum([
    'treatment',
    'medication',
    'vaccination',
    'illness',
    'injury',
    'vet_visit',
    'grooming',
    'quarantine',
    'note',
  ]),
  title: z.string().min(1).max(160),
  date: z.string().min(8),
  medication: z.string().max(120).optional().default(''),
  dosage: z.string().max(120).optional().default(''),
  withdrawalDays: z.number().int().nonnegative().nullable().optional().default(null),
  followUpDate: z.string().nullable().optional().default(null),
  costCents: z.number().int().nonnegative().nullable().optional().default(null),
  notes: z.string().max(2000).optional().default(''),
  createFollowUpTask: z.boolean().optional().default(true),
});

export const showCreateSchema = z.object({
  rabbitId: z.string().min(1),
  showName: z.string().min(1).max(160),
  showDate: z.string().min(8),
  location: z.string().max(160).optional().default(''),
  judge: z.string().max(100).optional().default(''),
  rabbitClass: z.string().max(60).optional().default('Senior'),
  placement: z.string().max(60).optional().default('1st'),
  rabbitsInClass: z.number().int().min(1).optional().default(5),
  exhibitorsInClass: z.number().int().min(1).optional().default(3),
  wonLeg: z.boolean().optional().default(false),
  legNumber: z.string().max(60).optional().default(''),
  remarks: z.string().max(2000).optional().default(''),
});

export const transactionCreateSchema = z.object({
  type: z.enum(['income', 'expense']),
  category: z.string().min(1).max(80),
  amountCents: z.number().int().positive(),
  date: z.string().min(8),
  description: z.string().max(300).optional().default(''),
  rabbitId: z.string().nullable().optional().default(null),
  litterId: z.string().nullable().optional().default(null),
  contactId: z.string().nullable().optional().default(null),
});

export const contactCreateSchema = z.object({
  name: z.string().min(1).max(120),
  rabbitryName: z.string().max(120).optional().default(''),
  contactType: z.enum(['buyer', 'breeder', 'supplier', 'vet', 'waitlist', 'other']).optional().default('buyer'),
  email: z.string().max(160).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  location: z.string().max(160).optional().default(''),
  notes: z.string().max(2000).optional().default(''),
});
