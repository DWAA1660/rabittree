import { DEFAULT_CERTIFICATE_LAYOUT, DEFAULT_CERTIFICATE_THEME, isPedigreeLayoutStyle, isPedigreeThemeId } from '@rabbittree/shared';
import type {
  BreedChainTemplate,
  Contact,
  HealthRecord,
  Kit,
  KitWeightLog,
  Litter,
  PelletLog,
  Rabbit,
  RabbitrySettings,
  ShowRecord,
  Task,
  Transaction,
  WeightLog,
} from '@rabbittree/shared';

export function mapSettings(row: any): RabbitrySettings {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    slug: row.slug,
    rabbitreeNumber: row.rabbitree_number || '',
    speciesMode: row.species_mode || 'rabbits',
    prefix: row.prefix,
    arbaNumber: row.arba_number,
    ownerName: row.owner_name,
    email: row.email,
    phone: row.phone,
    location: row.location,
    locationLat: row.location_lat !== null && row.location_lat !== undefined ? Number(row.location_lat) : null,
    locationLon: row.location_lon !== null && row.location_lon !== undefined ? Number(row.location_lon) : null,
    maxRouteMeetMiles:
      row.max_route_meet_miles !== null && row.max_route_meet_miles !== undefined
        ? Number(row.max_route_meet_miles)
        : 50,
    website: row.website,
    bio: row.bio,
    avatarUrl: row.avatar_url || null,
    coverUrl: row.cover_url || null,
    certificateLayoutStyle: isPedigreeLayoutStyle(row.certificate_layout_style) ? row.certificate_layout_style : DEFAULT_CERTIFICATE_LAYOUT,
    certificateThemeId: isPedigreeThemeId(row.certificate_theme_id) ? row.certificate_theme_id : DEFAULT_CERTIFICATE_THEME,
    weightUnit: row.weight_unit,
    currency: row.currency,
    timeZone: row.time_zone || null,
    workspaceStartView: row.workspace_start_view || 'barn',
    publicProfileEnabled: Boolean(row.public_profile_enabled),
    calendarToken: row.calendar_token,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRabbit(row: any): Rabbit {
  return {
    id: row.id,
    userId: row.user_id,
    prefix: row.prefix,
    name: row.name,
    species: row.species === 'cavy' ? 'cavy' : 'rabbit',
    breederName: row.breeder_name || '',
    tattoo: row.tattoo,
    registrationNumber: row.registration_number,
    gcNumber: row.gc_number,
    sex: row.sex,
    breed: row.breed,
    variety: row.variety,
    genotype: row.genotype,
    dob: row.dob,
    acquiredDate: row.acquired_date,
    weightGrams: row.weight_grams,
    cage: row.cage,
    status: row.status,
    origin: row.origin,
    sireId: row.sire_id,
    damId: row.dam_id,
    litterId: row.litter_id,
    priceCents: row.price_cents,
    isPublicForSale: Boolean(row.is_public_for_sale),
    isPedigreePublic: row.is_pedigree_public === undefined ? true : Boolean(row.is_pedigree_public),
    routeMeetMiles:
      row.route_meet_miles !== null && row.route_meet_miles !== undefined ? Number(row.route_meet_miles) : null,
    dailyPelletOz:
      row.daily_pellet_oz !== null && row.daily_pellet_oz !== undefined ? Number(row.daily_pellet_oz) : null,
    photoUrl: row.photo_url,
    notes: row.notes,
    shareToken: row.share_token,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sireName: row.sire_name ?? null,
    damName: row.dam_name ?? null,
    legsCount: row.legs_count !== undefined ? Number(row.legs_count) : undefined,
  };
}

export function mapWeightLog(row: any): WeightLog {
  return {
    id: row.id,
    rabbitId: row.rabbit_id,
    weightGrams: row.weight_grams,
    recordedAt: row.recorded_at,
    notes: row.notes,
  };
}

export function mapPelletLog(row: any): PelletLog {
  return {
    id: row.id,
    rabbitId: row.rabbit_id,
    amount: Number(row.amount),
    unit: row.unit === 'cups' || row.unit === 'g' ? row.unit : 'oz',
    amountOz: Number(row.amount_oz),
    recordedAt: row.recorded_at,
    notes: row.notes || '',
  };
}

export function mapLitter(row: any): Litter {
  return {
    id: row.id,
    userId: row.user_id,
    code: row.code,
    species: row.species === 'cavy' ? 'cavy' : 'rabbit',
    sireId: row.sire_id,
    damId: row.dam_id,
    sireNameSnapshot: row.sire_name_snapshot,
    damNameSnapshot: row.dam_name_snapshot,
    breed: row.breed,
    bredDate: row.bred_date,
    fallOffs: row.fall_offs,
    palpationDate: row.palpation_date,
    palpationResult: row.palpation_result,
    expectedDueDate: row.expected_due_date,
    kindleDate: row.kindle_date,
    weanDate: row.wean_date,
    cage: row.cage,
    bornAlive: row.born_alive,
    bornDead: row.born_dead,
    fosteredIn: row.fostered_in,
    fosteredOut: row.fostered_out,
    status: row.status,
    chainTemplateId: row.chain_template_id,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    kitsCount: row.kits_count !== undefined ? Number(row.kits_count) : undefined,
    aliveCount: row.alive_count !== undefined ? Number(row.alive_count) : undefined,
  };
}

export function mapKit(row: any): Kit {
  return {
    id: row.id,
    litterId: row.litter_id,
    biologicalLitterId: row.biological_litter_id || row.litter_id,
    userId: row.user_id,
    name: row.name,
    tattoo: row.tattoo,
    sex: row.sex,
    variety: row.variety,
    genotype: row.genotype,
    status: row.status,
    currentWeightGrams: row.current_weight_grams,
    liveWeightGrams: row.live_weight_grams,
    dressedWeightGrams: row.dressed_weight_grams,
    salePriceCents: row.sale_price_cents,
    promotedRabbitId: row.promoted_rabbit_id,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapKitWeight(row: any): KitWeightLog {
  return {
    id: row.id,
    kitId: row.kit_id,
    weightGrams: row.weight_grams,
    ageDays: row.age_days,
    recordedAt: row.recorded_at,
    notes: row.notes,
  };
}

export function mapBreedChain(row: any): BreedChainTemplate {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    isDefault: Boolean(row.is_default),
    steps: JSON.parse(row.steps_json || '[]'),
    createdAt: row.created_at,
  };
}

export function mapTask(row: any): Task {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    category: row.category,
    dueDate: row.due_date,
    status: row.status,
    priority: row.priority,
    recurrence: row.recurrence,
    rabbitId: row.rabbit_id,
    litterId: row.litter_id,
    notes: row.notes,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    rabbitName: row.rabbit_name ?? null,
    litterCode: row.litter_code ?? null,
    rabbitSpecies: row.rabbit_species ?? null,
    litterSpecies: row.litter_species ?? null,
  };
}

export function mapHealth(row: any): HealthRecord {
  return {
    id: row.id,
    userId: row.user_id,
    rabbitId: row.rabbit_id,
    recordType: row.record_type,
    title: row.title,
    date: row.date,
    medication: row.medication,
    dosage: row.dosage,
    withdrawalDays: row.withdrawal_days,
    followUpDate: row.follow_up_date,
    costCents: row.cost_cents,
    notes: row.notes,
    createdAt: row.created_at,
    rabbitName: row.rabbit_name ?? null,
  };
}

export function mapShow(row: any): ShowRecord {
  return {
    id: row.id,
    userId: row.user_id,
    rabbitId: row.rabbit_id,
    showName: row.show_name,
    showDate: row.show_date,
    location: row.location,
    judge: row.judge,
    rabbitClass: row.rabbit_class,
    placement: row.placement,
    rabbitsInClass: row.rabbits_in_class,
    exhibitorsInClass: row.exhibitors_in_class,
    wonLeg: Boolean(row.won_leg),
    legNumber: row.leg_number,
    remarks: row.remarks,
    createdAt: row.created_at,
    rabbitName: row.rabbit_name ?? null,
  };
}

export function mapContact(row: any): Contact {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    rabbitryName: row.rabbitry_name,
    contactType: row.contact_type,
    email: row.email,
    phone: row.phone,
    location: row.location,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

export function mapTransaction(row: any): Transaction {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    category: row.category,
    amountCents: row.amount_cents,
    date: row.date,
    description: row.description,
    rabbitId: row.rabbit_id,
    litterId: row.litter_id,
    contactId: row.contact_id,
    createdAt: row.created_at,
    rabbitName: row.rabbit_name ?? null,
    litterCode: row.litter_code ?? null,
    contactName: row.contact_name ?? null,
  };
}
