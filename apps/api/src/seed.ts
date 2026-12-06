import { addDays, lbsOzToGrams } from '@rabbittree/shared';
import type { DB } from './db.js';
import { newId, newToken } from './auth.js';

export function seedDemoRabbitry(db: DB, userId: string): void {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  const existing = db.prepare('SELECT COUNT(*) as c FROM rabbits WHERE user_id = ?').get(userId) as { c: number };
  if (existing.c > 0) return;

  const insertRabbit = db.prepare(`
    INSERT INTO rabbits (
      id, user_id, prefix, name, tattoo, registration_number, gc_number,
      sex, breed, variety, genotype, dob, acquired_date, weight_grams,
      cage, status, origin, sire_id, dam_id, price_cents, is_public_for_sale,
      notes, share_token, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Generation 3 (External Grandparents so 3–4 generation pedigrees look rich immediately!)
  const gs1 = newId('rab');
  const gd1 = newId('rab');
  const gs2 = newId('rab');
  const gd2 = newId('rab');
  const gs3 = newId('rab');
  const gd3 = newId('rab');

  const extRabbits = [
    [gs1, 'Pinecrest', 'Thunderbolt', 'PC44', 'R-8821', 'GC-412', 'buck', 'Holland Lop', 'Black Tortoiseshell', 'aa BB CC Dd ee', '2023-03-14', lbsOzToGrams(3, 12), 'external', null, null],
    [gd1, 'Pinecrest', 'Maple Sugar', 'PC51', 'R-8904', '', 'doe', 'Holland Lop', 'Broken Black Tort', 'aa BB CC Dd ee Enen', '2023-05-02', lbsOzToGrams(3, 14), 'external', null, null],
    [gs2, 'Oakridge', 'Blue Ridge', 'OR12', 'R-9012', 'GC-508', 'buck', 'Holland Lop', 'Blue Tortoiseshell', 'aa BB CC dd ee', '2023-04-20', lbsOzToGrams(3, 10), 'external', null, null],
    [gd2, 'Oakridge', 'Cinnamon Roll', 'OR19', '', '', 'doe', 'Holland Lop', 'Orange', 'Aa BB CC DD ee', '2023-06-11', lbsOzToGrams(3, 15), 'external', null, null],
    [gs3, 'Homestead', 'Atlas', 'HS01', '', '', 'buck', 'New Zealand', 'Broken Black', 'aa BB CC DD EE Enen', '2023-02-10', lbsOzToGrams(10, 4), 'external', null, null],
    [gd3, 'Homestead', 'Pearl', 'HS08', '', '', 'doe', 'New Zealand', 'Ruby-Eyed White (REW)', 'aa BB cc DD EE', '2023-02-28', lbsOzToGrams(11, 0), 'external', null, null],
  ] as const;

  for (const r of extRabbits) {
    insertRabbit.run(
      r[0], userId, r[1], r[2], r[3], r[4], r[5],
      r[6], r[7], r[8], r[9], r[10], null, r[11],
      '', 'archived', r[12], r[13], r[14], null, 0,
      'Foundation ancestor record', newToken(), now, now
    );
  }

  // Active Herd Breeders
  const buck1 = newId('rab');
  const doe1 = newId('rab');
  const doe2 = newId('rab');
  const junior1 = newId('rab');
  const nzBuck = newId('rab');
  const nzDoe = newId('rab');

  insertRabbit.run(
    buck1, userId, 'Meadowbrook', 'Bramble', 'MB01', 'R-9541', 'GC-622',
    'buck', 'Holland Lop', 'Broken Black Tort', 'aa BB CC Dd ee Enen', '2024-04-12', '2024-06-20', lbsOzToGrams(3, 11),
    'A-01', 'active', 'purchased', gs1, gd1, null, 0,
    'Excellent crown, wide shoulders, strong bone. Proven producer of showable brokens.', newToken(), now, now
  );
  insertRabbit.run(
    doe1, userId, 'Meadowbrook', 'Clover', 'MB02', 'R-9602', '',
    'doe', 'Holland Lop', 'Blue Tortoiseshell', 'aa BB CC dd ee', '2024-05-18', '2024-07-15', lbsOzToGrams(3, 14),
    'A-02', 'active', 'purchased', gs2, gd2, null, 0,
    'Attentive mother, consistently raises 5–6 kits cleanly.', newToken(), now, now
  );
  insertRabbit.run(
    doe2, userId, 'Meadowbrook', 'Hazel', 'MB03', '', '',
    'doe', 'Holland Lop', 'Chestnut Agouti', 'Aa BB CC Dd Ee', '2024-08-05', '2024-08-05', lbsOzToGrams(3, 9),
    'A-03', 'active', 'born_here', gs1, gd2, null, 0,
    'Nice compact type and dense flyback coat.', newToken(), now, now
  );
  insertRabbit.run(
    junior1, userId, 'Meadowbrook', 'Juniper', 'MB14', '', '',
    'doe', 'Holland Lop', 'Broken Blue Tort', 'aa BB CC dd ee Enen', addDays(today, -110), addDays(today, -110), lbsOzToGrams(2, 14),
    'A-04', 'for_sale', 'born_here', buck1, doe1, 12500, 1,
    'Sweet temperament, promising brood or 4-H show prospect. Ready to go!', newToken(), now, now
  );
  insertRabbit.run(
    nzBuck, userId, 'Meadowbrook', 'Timber', 'NZ01', '', '',
    'buck', 'New Zealand', 'Broken Black', 'aa BB Cc DD EE Enen', '2024-03-10', '2024-05-01', lbsOzToGrams(10, 8),
    'B-01', 'active', 'purchased', gs3, gd3, null, 0,
    'Fast-growing meat sire; kits hit 5 lbs by 10 weeks.', newToken(), now, now
  );
  insertRabbit.run(
    nzDoe, userId, 'Meadowbrook', 'Willow', 'NZ02', '', '',
    'doe', 'New Zealand', 'Ruby-Eyed White (REW)', 'aa BB cc DD EE', '2024-03-22', '2024-05-01', lbsOzToGrams(11, 2),
    'B-02', 'active', 'purchased', gs3, gd3, null, 0,
    'High milk production; 8–10 kit litters with high dress-out yield.', newToken(), now, now
  );

  // Weight logs for Juniper & Bramble
  const insertWeight = db.prepare(
    'INSERT INTO weight_logs (id, rabbit_id, weight_grams, recorded_at, notes) VALUES (?, ?, ?, ?, ?)'
  );
  insertWeight.run(newId('wgt'), junior1, lbsOzToGrams(1, 6), addDays(today, -54), '8-week weight');
  insertWeight.run(newId('wgt'), junior1, lbsOzToGrams(2, 3), addDays(today, -28), '12-week weight');
  insertWeight.run(newId('wgt'), junior1, lbsOzToGrams(2, 14), addDays(today, -3), 'Pre-sale weight check');
  insertWeight.run(newId('wgt'), buck1, lbsOzToGrams(3, 11), addDays(today, -10), 'Pre-show check');

  // Default chain template
  const defaultChain = db
    .prepare('SELECT id FROM breed_chain_templates WHERE user_id = ? AND is_default = 1 LIMIT 1')
    .get(userId) as { id: string } | undefined;

  // Litter 1: Kindled 32 days ago with 5 kits & multi-week weights
  const litter1 = newId('lit');
  const bred1 = addDays(today, -63);
  const kindle1 = addDays(today, -32);
  db.prepare(`
    INSERT INTO litters (
      id, user_id, code, sire_id, dam_id, sire_name_snapshot, dam_name_snapshot,
      breed, bred_date, fall_offs, palpation_date, palpation_result, expected_due_date,
      kindle_date, cage, born_alive, born_dead, fostered_in, fostered_out, status,
      chain_template_id, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    litter1, userId, 'L-2026-01', buck1, doe1, 'Meadowbrook Bramble', 'Meadowbrook Clover',
    'Holland Lop', bred1, 3, addDays(bred1, 14), 'positive', addDays(bred1, 31),
    kindle1, 'A-02', 5, 0, 0, 0, 'kindled',
    defaultChain?.id || null, 'Strong healthy litter; Clover pulled plenty of fur.', now, now
  );

  const insertKit = db.prepare(`
    INSERT INTO kits (
      id, litter_id, user_id, name, tattoo, sex, variety, genotype, status,
      current_weight_grams, sale_price_cents, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertKitWeight = db.prepare(
    'INSERT INTO kit_weight_logs (id, kit_id, weight_grams, age_days, recorded_at, notes) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const demoKits = [
    ['Kit #1 (Keeper)', 'MB21', 'buck', 'Broken Blue Tort', 'aa BB CC dd ee Enen', 'kept', 690, null],
    ['Kit #2', 'MB22', 'doe', 'Black Tortoiseshell', 'aa BB CC Dd ee', 'growing', 665, 11000],
    ['Kit #3', 'MB23', 'doe', 'Broken Black Tort', 'aa BB CC Dd ee Enen', 'for_sale', 650, 12000],
    ['Kit #4', 'MB24', 'buck', 'Blue Tortoiseshell', 'aa BB CC dd ee', 'growing', 630, 9500],
    ['Kit #5', 'MB25', 'unknown', 'Black Tortoiseshell', 'aa BB CC Dd ee', 'growing', 605, null],
  ] as const;

  for (const [idx, k] of demoKits.entries()) {
    const kitId = newId('kit');
    insertKit.run(
      kitId, litter1, userId, k[0], k[1], k[2], k[3], k[4], k[5],
      k[6], k[7], idx === 0 ? 'Best crown & ear carriage in litter' : '', now, now
    );
    insertKitWeight.run(newId('kwg'), kitId, 185 + idx * 10, 14, addDays(kindle1, 14), '2-week weight');
    insertKitWeight.run(newId('kwg'), kitId, 390 + idx * 15, 21, addDays(kindle1, 21), '3-week weight');
    insertKitWeight.run(newId('kwg'), kitId, k[6], 30, addDays(kindle1, 30), '4-week weight');
  }

  // Litter 2: Upcoming meat litter (bred 19 days ago)
  const litter2 = newId('lit');
  const bred2 = addDays(today, -19);
  db.prepare(`
    INSERT INTO litters (
      id, user_id, code, sire_id, dam_id, sire_name_snapshot, dam_name_snapshot,
      breed, bred_date, fall_offs, palpation_date, palpation_result, expected_due_date,
      cage, status, chain_template_id, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    litter2, userId, 'L-2026-02', nzBuck, nzDoe, 'Meadowbrook Timber', 'Meadowbrook Willow',
    'New Zealand', bred2, 2, addDays(bred2, 14), 'positive', addDays(bred2, 31),
    'B-02', 'palpated', defaultChain?.id || null, 'Palpated clearly positive on day 14.', now, now
  );

  // Tasks (Overdue, Today, Upcoming + Recurring chore)
  const insertTask = db.prepare(`
    INSERT INTO tasks (
      id, user_id, title, category, due_date, status, priority, recurrence,
      rabbit_id, litter_id, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTask.run(newId('tsk'), userId, 'Record 5-week weights for L-2026-01', 'litter', today, 'pending', 'high', 'none', doe1, litter1, 'Weigh all 5 kits and verify sexing.', now);
  insertTask.run(newId('tsk'), userId, 'Trim nails — Row A breeders', 'chore', today, 'pending', 'normal', 'monthly', null, null, 'Check dewclaws and hocks.', now);
  insertTask.run(newId('tsk'), userId, 'Place nest box for Willow (L-2026-02)', 'breeding', addDays(bred2, 28), 'pending', 'high', 'none', nzDoe, litter2, 'Sanitized wooden box with fresh straw.', now);
  insertTask.run(newId('tsk'), userId, 'Expected kindling: Willow (L-2026-02)', 'breeding', addDays(bred2, 31), 'pending', 'high', 'none', nzDoe, litter2, 'Watch for fur pulling and count kits.', now);
  insertTask.run(newId('tsk'), userId, 'Sanitize water crocks & feed hoppers', 'chore', addDays(today, 2), 'pending', 'normal', 'weekly', null, null, 'Weekly barn sanitation routine.', now);

  // Health records
  db.prepare(`
    INSERT INTO health_records (
      id, user_id, rabbit_id, record_type, title, date, medication, dosage,
      withdrawal_days, follow_up_date, cost_cents, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('hlt'), userId, nzBuck, 'treatment', 'Preventative Ear Mite Treatment',
    addDays(today, -8), 'Ivermectin 1%', '0.15 mL oral', 28, addDays(today, 6),
    450, 'Routine preventative treatment after show travel.', now
  );
  db.prepare(`
    INSERT INTO health_records (
      id, user_id, rabbit_id, record_type, title, date, medication, dosage,
      withdrawal_days, follow_up_date, cost_cents, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('hlt'), userId, buck1, 'grooming', 'Pre-Show Coat Conditioning & Nail Trim',
    addDays(today, -12), '', '', null, null, null, 'Clean hocks, teeth aligned, glossy coat.', now
  );

  // Show Records (Bramble has 3 ARBA legs!)
  const insertShow = db.prepare(`
    INSERT INTO show_records (
      id, user_id, rabbit_id, show_name, show_date, location, judge,
      rabbit_class, placement, rabbits_in_class, exhibitors_in_class,
      won_leg, leg_number, remarks, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertShow.run(newId('shw'), userId, buck1, 'Spring Valley ARBA Open', addDays(today, -140), 'Loveland, CO', 'J. Henderson', 'Senior Buck', 'BOB (Best of Breed)', 28, 11, 1, 'LEG-2025-881', 'Superb crown and bold head; dense coat.', now);
  insertShow.run(newId('shw'), userId, buck1, 'High Plains Rabbit Breeders Show A', addDays(today, -95), 'Cheyenne, WY', 'M. Alvarez', 'Senior Buck', 'BOV (Best of Variety)', 14, 6, 1, 'LEG-2025-942', 'Great width through hindquarters.', now);
  insertShow.run(newId('shw'), userId, buck1, 'Front Range Fall Classic', addDays(today, -40), 'Greeley, CO', 'D. Kowalski', 'Senior Buck', 'BOS (Best Opposite Sex)', 22, 9, 1, 'LEG-2026-104', '3rd leg earned! Eligible for Grand Champion.', now);
  insertShow.run(newId('shw'), userId, doe1, 'Front Range Fall Classic', addDays(today, -40), 'Greeley, CO', 'D. Kowalski', 'Senior Doe', '1st', 9, 5, 1, 'LEG-2026-109', 'Lovely balance and ear carriage.', now);

  // Contacts
  const c1 = newId('cnt');
  const c2 = newId('cnt');
  const c3 = newId('cnt');
  const insertContact = db.prepare(`
    INSERT INTO contacts (id, user_id, name, rabbitry_name, contact_type, email, phone, location, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertContact.run(c1, userId, 'Sarah Jenkins', 'Sunburst Lops', 'buyer', 'sarah@example.com', '555-0142', 'Fort Collins, CO', 'Repeat buyer; on waitlist for Broken Blue Tort doe.', now);
  insertContact.run(c2, userId, 'Countryside Feed & Mill', '', 'supplier', 'orders@countrysidefeed.example', '555-0198', 'Longmont, CO', '16% show pellet bulk pallets & Timothy hay.', now);
  insertContact.run(c3, userId, 'Dr. Elena Rostova', 'Valley Exotics Vet', 'vet', 'clinic@valleyexotics.example', '555-0177', 'Boulder, CO', 'Rabbit-savvy veterinarian (RHDV2 vaccines).', now);

  // Transactions (Income & Expenses across 3 months for cashflow chart)
  const insertTx = db.prepare(`
    INSERT INTO transactions (
      id, user_id, type, category, amount_cents, date, description,
      rabbit_id, litter_id, contact_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTx.run(newId('txn'), userId, 'expense', 'Feed & Pellets', 6400, addDays(today, -58), '4x 50lb bags 16% Rabbit Pellets', null, null, c2, now);
  insertTx.run(newId('txn'), userId, 'income', 'Rabbit Sales', 15000, addDays(today, -50), 'Sold Holland Lop Junior Buck', buck1, null, c1, now);
  insertTx.run(newId('txn'), userId, 'expense', 'Show Entries & Travel', 4800, addDays(today, -40), 'Front Range Fall Classic entries (6 coops)', buck1, null, null, now);
  insertTx.run(newId('txn'), userId, 'expense', 'Feed & Pellets', 6800, addDays(today, -26), '4x 50lb bags Pellets + 2 bales Timothy Hay', null, null, c2, now);
  insertTx.run(newId('txn'), userId, 'income', 'Meat / Harvest Sales', 18500, addDays(today, -18), '5 processed New Zealand fryers (homestead share)', nzDoe, null, null, now);
  insertTx.run(newId('txn'), userId, 'income', 'Manure & Compost', 4500, addDays(today, -12), '3 sacks garden rabbit gold fertilizer', null, null, null, now);
  insertTx.run(newId('txn'), userId, 'income', 'Rabbit Sales', 12500, addDays(today, -5), 'Deposit on L-2026-01 Broken Black Tort doe', doe1, litter1, c1, now);
  insertTx.run(newId('txn'), userId, 'expense', 'Hay & Bedding', 2200, addDays(today, -3), 'Pine shavings & nest box straw', null, litter2, c2, now);

  // Sample community posts (social updates — For Sale rabbits live on the dedicated Marketplace page)
  const insertPost = db.prepare(`
    INSERT INTO community_posts (
      id, user_id, post_type, title, body, rabbit_id, breed_tag, location_tag, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPost.run(
    newId('pst'),
    userId,
    'litter_announcement',
    '5 Vigorous Holland Lop Kits Growing Fast!',
    'Clover is doing an amazing job with her litter of 5 torts and brokens. Everyone hit 4-week weights cleanly and just started exploring outside the nest box!',
    doe1,
    'Holland Lop',
    'Colorado Front Range',
    now,
    now
  );
  insertPost.run(
    newId('pst'),
    userId,
    'show_win',
    'Bramble earned his 3rd ARBA Leg!',
    'Thrilled to share that Meadowbrook Bramble took BOS in a competitive 22-rabbit Holland Lop class at the Front Range Fall Classic — officially qualifying for Grand Champion!',
    buck1,
    'Holland Lop',
    'Greeley, CO',
    now,
    now
  );

  // Seed coordinates for demo rabbitry if blank so route distance matching works immediately
  db.prepare(`
    UPDATE rabbitry_settings
    SET location = CASE WHEN location = '' THEN 'Boulder, Colorado' ELSE location END,
        location_lat = COALESCE(location_lat, 40.015),
        location_lon = COALESCE(location_lon, -105.2705),
        max_route_meet_miles = COALESCE(max_route_meet_miles, 50)
    WHERE user_id = ?
  `).run(userId);

  // Sample Delivery Route (Rabbit Train) & Scheduled Pickup
  const demoRouteId = newId('rte');
  db.prepare(`
    INSERT INTO delivery_routes (
      id, user_id, title, route_type, departure_date, origin, origin_lat, origin_lon,
      destination, destination_lat, destination_lon,
      stops_json, total_spots, booked_spots, fee_per_hole_cents, is_public, status, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 40.015, -105.2705, ?, 41.14, -104.8202, ?, ?, ?, ?, 1, 'open', ?, ?)
  `).run(
    demoRouteId,
    userId,
    'I-25 Front Range Show Run & Rabbit Train',
    'show_run',
    addDays(today, 9),
    'Boulder, CO',
    'Cheyenne, WY',
    JSON.stringify([
      {
        city: 'Longmont, Colorado',
        cityVerified: true,
        meetingSpot: 'Love’s Travel Stop, 1191 S Francis St, Longmont, CO 80501',
        addressVerified: true,
        lat: 40.1516,
        lon: -105.1153,
        eta: `${addDays(today, 9)}T07:30`,
      },
      {
        city: 'Fort Collins, Colorado',
        cityVerified: true,
        meetingSpot: 'Harmony Transfer Center, 4800 E Harmony Rd, Fort Collins, CO 80528',
        addressVerified: true,
        lat: 40.5234,
        lon: -104.9918,
        eta: `${addDays(today, 9)}T08:15`,
      },
      {
        city: 'Cheyenne, Wyoming',
        cityVerified: true,
        meetingSpot: 'Laramie County Fairgrounds, 3801 Archer Pkwy, Cheyenne, WY 82009',
        addressVerified: true,
        lat: 41.1539,
        lon: -104.6778,
        eta: `${addDays(today, 9)}T09:15`,
      },
    ]),
    8,
    2,
    2500,
    'Climate-controlled SUV with clean stacking carriers. Message us to reserve a carrier hole!',
    now
  );

  db.prepare(`
    INSERT INTO pickup_handoffs (
      id, user_id, route_id, rabbit_id, contact_id, contact_name, contact_phone,
      pickup_type, scheduled_date, time_window, location, price_cents, deposit_cents,
      paid_in_full, pedigree_ready, tattoo_checked, carrier_ready, status, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 1, 0, 'confirmed', ?, ?)
  `).run(
    newId('pku'),
    userId,
    demoRouteId,
    junior1,
    c1,
    'Sarah Jenkins',
    '555-0142',
    'route_delivery',
    addDays(today, 9),
    '8:15 AM – 8:30 AM',
    'Fort Collins, CO — Harmony Rd Exit 265 Park & Ride',
    12500,
    4000,
    'Bringing printed 4-gen pedigree + transition bag of pellets.',
    now
  );

  // Sample Litter Observation Journal entries
  const insertLitterLog = db.prepare(`
    INSERT INTO litter_logs (id, litter_id, user_id, event_type, event_date, title, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertLitterLog.run(newId('llg'), litter1, userId, 'fur_pulled', addDays(kindle1, -1), 'Clover built a dense fur nest', 'Plenty of hay and pulled fur lined neatly in the back of the box.', now);
  insertLitterLog.run(newId('llg'), litter1, userId, 'eyes_opened', addDays(kindle1, 10), 'All 5 kits opened eyes cleanly', 'Zero nest box eye issues; clean bright eyes across the whole litter.', now);
  insertLitterLog.run(newId('llg'), litter1, userId, 'out_of_nest', addDays(kindle1, 16), 'Kits exploring cage & nibbling hay/pellets', 'Removed nest box after checking everyone could reach the water crock.', now);

  // Sample Barn Cages
  const insertCage = db.prepare(`
    INSERT INTO barn_cages (id, user_id, code, section, cage_type, dimensions, last_sanitized_at, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertCage.run(newId('cge'), userId, 'A-01', 'Show Row A', 'breeder_buck', '24" x 30"', addDays(today, -6), 'active', 'Solid floor rest mat installed', now);
  insertCage.run(newId('cge'), userId, 'A-02', 'Show Row A', 'breeder_doe', '30" x 30"', addDays(today, -12), 'active', 'Baby saver wire installed', now);
  insertCage.run(newId('cge'), userId, 'A-03', 'Show Row A', 'breeder_doe', '30" x 30"', addDays(today, -18), 'active', '', now);
  insertCage.run(newId('cge'), userId, 'A-04', 'Show Row A', 'grow_out', '30" x 36"', addDays(today, -4), 'active', 'Junior grow-out & sales cage', now);
  insertCage.run(newId('cge'), userId, 'B-01', 'Meat Row B', 'breeder_buck', '30" x 36"', addDays(today, -9), 'active', 'Heavy 14-gauge floor wire', now);
  insertCage.run(newId('cge'), userId, 'B-02', 'Meat Row B', 'kindling', '30" x 42"', addDays(today, -15), 'active', 'Extra room for 8–10 kit New Zealand litters', now);
  insertCage.run(newId('cge'), userId, 'Q-01', 'Isolation', 'quarantine', '24" x 30"', addDays(today, -2), 'quarantine', '30-day isolation hutch for incoming stock', now);

  // Sample Feed & Supply Inventory
  const insertInv = db.prepare(`
    INSERT INTO inventory_items (id, user_id, name, category, quantity, unit, reorder_level, unit_cost_cents, supplier, last_restocked_at, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertInv.run(newId('inv'), userId, '16% Show Rabbit Pellets (50 lb)', 'feed', 2, 'bags', 2, 1850, 'Countryside Feed & Mill', addDays(today, -14), 'Reorder when down to 2 bags!', now);
  insertInv.run(newId('inv'), userId, '2nd Cutting Timothy Hay', 'hay', 4, 'bales', 2, 1200, 'Local Hay Farm', addDays(today, -20), 'Stored dry in barn loft', now);
  insertInv.run(newId('inv'), userId, 'Kiln-Dried Pine Shavings', 'bedding', 3, 'bags', 1, 750, 'Countryside Feed & Mill', addDays(today, -10), 'For trays & nest boxes', now);
  insertInv.run(newId('inv'), userId, 'Ivermectin 1% + 1mL Syringes', 'medical', 1, 'bottle', 1, 2400, 'Valley Exotics Vet', addDays(today, -30), 'Check expiration before show season', now);
}
