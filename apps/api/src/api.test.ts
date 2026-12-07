import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createDatabase } from './db.js';
import { createApp } from './app.js';

describe('RabbitTree REST API — Everbreed Parity Integration Suite', () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);

  let token = '';
  let calendarToken = '';
  let slug = '';
  let buckId = '';
  let doeId = '';
  let litterId = '';
  let kitId = '';

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'breeder@meadowbrook.test',
        password: 'password123',
        ownerName: 'Alex Miller',
        rabbitryName: 'Meadowbrook Rabbitry',
        prefix: 'Meadowbrook',
        seedDemo: true,
      });

    expect(res.status).toBe(201);
    token = res.body.token;
    calendarToken = res.body.settings.calendarToken;
    slug = res.body.settings.slug;
  });

  it('returns seeded dashboard KPIs, tasks, litters, and withdrawal alerts', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.kpis.activeRabbits).toBeGreaterThanOrEqual(5);
    expect(res.body.kpis.totalLegs).toBe(4);
    expect(res.body.activeLitters.length).toBeGreaterThanOrEqual(2);
    expect(res.body.withdrawalAlerts.length).toBeGreaterThanOrEqual(1);
  });

  it('creates rabbits, computes 4-gen pedigree + COI + test-mating coat genetics', async () => {
    const buckRes = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${token}`)
      .send({
        prefix: 'Meadowbrook',
        name: 'Copper',
        tattoo: 'CP01',
        sex: 'buck',
        breed: 'Holland Lop',
        variety: 'Black Tortoiseshell',
        genotype: 'aa BB CC Dd ee',
        cage: 'C-01',
        weightGrams: 1700,
      });
    expect(buckRes.status).toBe(201);
    buckId = buckRes.body.id;

    const doeRes = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${token}`)
      .send({
        prefix: 'Meadowbrook',
        name: 'Daisy',
        tattoo: 'DY01',
        sex: 'doe',
        breed: 'Holland Lop',
        variety: 'Blue Tortoiseshell',
        genotype: 'aa BB CC dd ee',
        cage: 'C-02',
        weightGrams: 1800,
      });
    expect(doeRes.status).toBe(201);
    doeId = doeRes.body.id;

    const tmRes = await request(app)
      .get(`/api/v1/pedigrees/test-mate?sireId=${buckId}&damId=${doeId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(tmRes.status).toBe(200);
    expect(tmRes.body.analysis.coiPercent).toBe(0);
    expect(tmRes.body.predictedColors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ phenotype: 'Black Tortoiseshell', probability: 50 }),
        expect.objectContaining({ phenotype: 'Blue Tortoiseshell', probability: 50 }),
      ])
    );

    // QR / Tattoo lookup
    const lookupRes = await request(app)
      .get('/api/v1/rabbits/lookup?code=CP01')
      .set('Authorization', `Bearer ${token}`);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.id).toBe(buckId);
  });

  it('creates a litter with automated Breed Chain tasks, auto-generates kits, logs weights, and promotes a kit to breeder', async () => {
    const createRes = await request(app)
      .post('/api/v1/litters')
      .set('Authorization', `Bearer ${token}`)
      .send({
        sireId: buckId,
        damId: doeId,
        bredDate: '2026-10-01',
        fallOffs: 3,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.generatedTasksCount).toBeGreaterThanOrEqual(7);
    litterId = createRes.body.litter.id;

    const kindleRes = await request(app)
      .put(`/api/v1/litters/${litterId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        kindleDate: '2026-11-01',
        bornAlive: 4,
        bornDead: 0,
        autoGenerateKits: true,
      });
    expect(kindleRes.status).toBe(200);
    expect(kindleRes.body.status).toBe('kindled');

    const detailRes = await request(app)
      .get(`/api/v1/litters/${litterId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.kits).toHaveLength(4);
    kitId = detailRes.body.kits[0].id;

    const weightRes = await request(app)
      .post(`/api/v1/kits/${kitId}/weights`)
      .set('Authorization', `Bearer ${token}`)
      .send({ weightGrams: 540, recordedAt: '2026-11-29', notes: '4-week weight' });
    expect(weightRes.status).toBe(201);
    expect(weightRes.body.ageDays).toBe(28);

    const promoteRes = await request(app)
      .post(`/api/v1/kits/${kitId}/promote`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Copper Jr', status: 'junior' });
    expect(promoteRes.status).toBe(201);
    expect(promoteRes.body.rabbit.sireId).toBe(buckId);
    expect(promoteRes.body.rabbit.damId).toBe(doeId);
  });

  it('serves public shareable pedigree, public rabbitry profile, and RFC 5545 iCal feed', async () => {
    const rabbitsRes = await request(app)
      .get('/api/v1/rabbits')
      .set('Authorization', `Bearer ${token}`);
    const firstRabbit = rabbitsRes.body[0];

    const pubPed = await request(app).get(`/api/v1/public/pedigree/${firstRabbit.shareToken}`);
    expect(pubPed.status).toBe(200);
    expect(pubPed.body.tree.id).toBe(firstRabbit.id);

    const pubProfile = await request(app).get(`/api/v1/public/rabbitry/${slug}`);
    expect(pubProfile.status).toBe(200);
    expect(pubProfile.body.rabbitry.name).toBe('Meadowbrook Rabbitry');
    expect(pubProfile.body.availableRabbits.length).toBeGreaterThanOrEqual(1);

    const icsRes = await request(app).get(`/api/v1/calendar/${calendarToken}.ics`);
    expect(icsRes.status).toBe(200);
    expect(icsRes.text).toContain('BEGIN:VCALENDAR');
    expect(icsRes.text).toContain('BEGIN:VEVENT');
  });

  it('parses OCR pedigree photo text and auto-imports the rabbit with ancestors', async () => {
    const parseRes = await request(app)
      .post('/api/v1/pedigrees/ocr-parse')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rawText: `
          Name: Silver Creek Comet
          Ear #: SC77
          Sex: Buck
          Breed: Mini Rex
          Variety: Castor
          Weight: 4 lb 2 oz
          Sire: Creekside Blaze
          Ear #: CB11
          Dam: Creekside Starlight
          Ear #: CS22
        `,
      });
    expect(parseRes.status).toBe(200);
    expect(parseRes.body.pedigree.name).toBe('Silver Creek Comet');
    expect(parseRes.body.pedigree.sire.name).toBe('Creekside Blaze');
    expect(parseRes.body.pedigree.dam.name).toBe('Creekside Starlight');

    const importRes = await request(app)
      .post('/api/v1/pedigrees/import')
      .set('Authorization', `Bearer ${token}`)
      .send({ pedigree: parseRes.body.pedigree });
    expect(importRes.status).toBe(201);
    expect(importRes.body.ancestorsImported).toBe(2);

    const pedRes = await request(app)
      .get(`/api/v1/rabbits/${importRes.body.id}/pedigree?generations=3`)
      .set('Authorization', `Bearer ${token}`);
    expect(pedRes.status).toBe(200);
    expect(pedRes.body.tree.sire.name).toBe('Creekside Blaze');
    expect(pedRes.body.tree.dam.name).toBe('Creekside Starlight');
  });

  it('lets rabbitries publish posts, like, comment, connect, and send direct messages', async () => {
    // Register a second rabbitry to test cross-rabbitry community interactions
    const user2Res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'owner@sunburstlops.test',
        password: 'password123',
        ownerName: 'Sarah Jenkins',
        rabbitryName: 'Sunburst Lops',
        prefix: 'Sunburst',
      });
    expect(user2Res.status).toBe(201);
    const token2 = user2Res.body.token;
    const user2Id = user2Res.body.user.id;

    // User 2 creates a post
    const postRes = await request(app)
      .post('/api/v1/community/posts')
      .set('Authorization', `Bearer ${token2}`)
      .send({
        postType: 'litter_announcement',
        title: '6 Healthy Holland Lop Kits Kindled!',
        body: 'Just checked the nest box — 6 vigorous torts and brokens with full bellies.',
        breedTag: 'Holland Lop',
      });
    expect(postRes.status).toBe(201);
    const postId = postRes.body.id;

    // User 1 connects/follows User 2, likes the post, comments, and sends a direct message
    const connectRes = await request(app)
      .post(`/api/v1/community/connect/${user2Id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(connectRes.status).toBe(200);
    expect(connectRes.body.following).toBe(true);

    const likeRes = await request(app)
      .post(`/api/v1/community/posts/${postId}/like`)
      .set('Authorization', `Bearer ${token}`);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.likesCount).toBe(1);

    const commentRes = await request(app)
      .post(`/api/v1/community/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${token}`)
      .send({ body: 'Congrats Sarah! Let us know if you have a broken doe available.' });
    expect(commentRes.status).toBe(201);

    const feedRes = await request(app)
      .get('/api/v1/community/posts?tab=following&breed=Holland%20Lop')
      .set('Authorization', `Bearer ${token}`);
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.some((p: any) => p.id === postId && p.likesCount === 1 && p.commentsCount === 1)).toBe(true);

    const breedsRes = await request(app)
      .get('/api/v1/community/breeds')
      .set('Authorization', `Bearer ${token}`);
    expect(breedsRes.status).toBe(200);
    expect(breedsRes.body.some((g: any) => g.breed === 'Holland Lop' && g.postsCount >= 1)).toBe(true);

    const msgRes = await request(app)
      .post('/api/v1/community/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({ recipientUserId: user2Id, body: 'Hi Sarah! Are you heading to the Greeley show?' });
    expect(msgRes.status).toBe(201);

    const threadsRes = await request(app)
      .get('/api/v1/community/messages/threads')
      .set('Authorization', `Bearer ${token2}`);
    expect(threadsRes.status).toBe(200);
    expect(threadsRes.body).toHaveLength(1);
    expect(threadsRes.body[0].unreadCount).toBe(1);
  });

  it('creates a multi-stop delivery route, schedules a pickup with balance due, and completes & records sale', async () => {
    const routeRes = await request(app)
      .post('/api/v1/deliveries/routes')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Midwest ARBA Transport Run',
        routeType: 'rabbit_train',
        departureDate: '2026-12-20',
        origin: 'Denver, CO',
        destination: 'Omaha, NE',
        stops: [{ city: 'North Platte, NE', meetingSpot: 'I-80 Exit 177', eta: '1:00 PM' }],
        totalSpots: 6,
        feePerHoleCents: 3000,
        isPublic: true,
      });
    expect(routeRes.status).toBe(201);
    const routeId = routeRes.body.id;

    const pickupRes = await request(app)
      .post('/api/v1/deliveries/pickups')
      .set('Authorization', `Bearer ${token}`)
      .send({
        routeId,
        rabbitId: buckId,
        contactName: 'Jordan Buyer',
        contactPhone: '555-8822',
        pickupType: 'route_delivery',
        scheduledDate: '2026-12-20',
        timeWindow: '1:00 PM',
        location: 'North Platte, NE — I-80 Exit 177',
        priceCents: 15000,
        depositCents: 5000,
      });
    expect(pickupRes.status).toBe(201);
    expect(pickupRes.body.balanceDueCents).toBe(10000);

    const scheduledTask = db.prepare('SELECT task_id FROM pickup_handoffs WHERE id = ?').get(pickupRes.body.id);
    const reschedule = await request(app)
      .put(`/api/v1/deliveries/pickups/${pickupRes.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ scheduledDate: '2026-12-21' });
    expect(reschedule.status).toBe(200);
    expect(db.prepare('SELECT due_date FROM tasks WHERE id = ?').get(scheduledTask.task_id).due_date).toBe('2026-12-21');

    const completeRes = await request(app)
      .put(`/api/v1/deliveries/pickups/${pickupRes.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ completeAndRecordSale: true });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.status).toBe('completed');
    expect(completeRes.body.balanceDueCents).toBe(0);
    expect(db.prepare('SELECT status FROM tasks WHERE id = ?').get(scheduledTask.task_id).status).toBe('completed');

    // Public Rabbit Train board shows the open route
    const communityRoutes = await request(app)
      .get('/api/v1/deliveries/routes?scope=community&q=Omaha')
      .set('Authorization', `Bearer ${token}`);
    expect(communityRoutes.status).toBe(200);
    expect(communityRoutes.body.some((r: any) => r.id === routeId)).toBe(true);
  });

  it('supports litter journal logs, batch kit weigh-ins, barn cages, inventory, and production reports', async () => {
    const logRes = await request(app)
      .post(`/api/v1/litters/${litterId}/logs`)
      .set('Authorization', `Bearer ${token}`)
      .send({ eventType: 'eyes_opened', eventDate: '2026-11-11', title: 'All 4 kits opened eyes' });
    expect(logRes.status).toBe(201);

    const batchRes = await request(app)
      .post(`/api/v1/litters/${litterId}/batch-weights`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        recordedAt: '2026-12-06',
        entries: [{ kitId, weightGrams: 710 }],
      });
    expect(batchRes.status).toBe(201);
    expect(batchRes.body.loggedCount).toBe(1);

    const cageRes = await request(app)
      .post('/api/v1/barn/cages')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'C-01', section: 'Show Row C', cageType: 'breeder_buck' });
    expect(cageRes.status).toBe(201);

    const cagesList = await request(app)
      .get('/api/v1/barn/cages')
      .set('Authorization', `Bearer ${token}`);
    expect(cagesList.status).toBe(200);
    expect(cagesList.body.some((c: any) => c.code === 'C-01')).toBe(true);

    const invRes = await request(app)
      .post('/api/v1/barn/inventory')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: '18% Breeder Pellets', category: 'feed', quantity: 5, unit: 'bags', reorderLevel: 2 });
    expect(invRes.status).toBe(201);

    const decRes = await request(app)
      .put(`/api/v1/barn/inventory/${invRes.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ delta: -1 });
    expect(decRes.status).toBe(200);
    expect(decRes.body.quantity).toBe(4);

    const repRes = await request(app)
      .get('/api/v1/reports/production')
      .set('Authorization', `Bearer ${token}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.overview.totalLitters).toBeGreaterThanOrEqual(3);
    expect(repRes.body.breederLeaderboard.length).toBeGreaterThanOrEqual(2);

    // Public Marketplace serves for-sale rabbits separated from community posts
    const mktRes = await request(app).get('/api/v1/public/marketplace?breed=Holland%20Lop');
    expect(mktRes.status).toBe(200);
    expect(mktRes.body.listings.length).toBeGreaterThanOrEqual(1);
    expect(mktRes.body.listings[0].breed).toBe('Holland Lop');
  });

  it('supports route spot reservations, driver approval, and broadcast announcements to reserved riders', async () => {
    // Reject invalid return date earlier than departure date
    const badDateRes = await request(app)
      .post('/api/v1/deliveries/routes')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Invalid Date Route',
        departureDate: '2026-12-22',
        returnDate: '2026-12-20',
        origin: 'Boulder, Colorado',
        destination: 'Cheyenne, Wyoming',
      });
    expect(badDateRes.status).toBe(400);

    const driverRouteRes = await request(app)
      .post('/api/v1/deliveries/routes')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Front Range Verified Train',
        routeType: 'rabbit_train',
        departureDate: '2026-12-22',
        origin: 'Boulder, Colorado',
        destination: 'Cheyenne, Wyoming',
        stops: [
          {
            city: 'Fort Collins, Colorado',
            cityVerified: true,
            meetingSpot: '4800 E Harmony Rd, Fort Collins, CO 80528',
            addressVerified: true,
            lat: 40.5234,
            lon: -104.9918,
            eta: '2026-12-22T09:30',
          },
        ],
        totalSpots: 5,
        isPublic: true,
      });
    expect(driverRouteRes.status).toBe(201);
    const routeId = driverRouteRes.body.id;

    // Register a rider rabbitry who reserves 2 spots
    const riderReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'rider@rockymountain.test',
        password: 'password123',
        ownerName: 'Jamie Rider',
        rabbitryName: 'Rocky Mountain Rex',
      });
    expect(riderReg.status).toBe(201);
    const riderToken = riderReg.body.token;

    const backwardsReservation = await request(app)
      .post(`/api/v1/deliveries/routes/${routeId}/reservations`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({ pickupCity: 'Cheyenne, Wyoming', stopCity: 'Boulder, Colorado' });
    expect(backwardsReservation.status).toBe(400);

    const reserveRes = await request(app)
      .post(`/api/v1/deliveries/routes/${routeId}/reservations`)
      .set('Authorization', `Bearer ${riderToken}`)
      .send({
        pickupCity: 'Fort Collins, Colorado',
        stopCity: 'Cheyenne, Wyoming',
        spotsRequested: 2,
        rabbitSummary: '2 Mini Rex Juniors',
        notes: 'Will be in a green Subaru at the south lot',
      });
    expect(reserveRes.status).toBe(201);
    expect(reserveRes.body.pickupCity).toBe('Fort Collins, Colorado');
    expect(reserveRes.body.stopCity).toBe('Cheyenne, Wyoming');
    const reservationId = reserveRes.body.id;

    // Driver approves reservation -> bookedSpots increments by 2
    const approveRes = await request(app)
      .put(`/api/v1/deliveries/reservations/${reservationId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'approved' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('approved');

    // Driver broadcasts a route announcement -> notifies reserved rider
    const annRes = await request(app)
      .post(`/api/v1/deliveries/routes/${routeId}/announcements`)
      .set('Authorization', `Bearer ${token}`)
      .send({ body: 'Departing Boulder on schedule! See everyone at Harmony Rd at 9:30 AM.' });
    expect(annRes.status).toBe(201);
    expect(annRes.body.notifiedRidersCount).toBe(1);

    // Rider opens Route Hub and sees the announcement & approved reservation
    const hubRes = await request(app)
      .get(`/api/v1/deliveries/routes/${routeId}/hub`)
      .set('Authorization', `Bearer ${riderToken}`);
    expect(hubRes.status).toBe(200);
    expect(hubRes.body.route.bookedSpots).toBe(2);
    expect(hubRes.body.announcements).toHaveLength(1);
    expect(hubRes.body.myReservation.status).toBe('approved');
  });

  it('enforces private vs public pedigrees and allows messaging public profiles via guest inquiries', async () => {
    // Toggle buck's pedigree to Private
    const privRes = await request(app)
      .put(`/api/v1/rabbits/${buckId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isPedigreePublic: false });
    expect(privRes.status).toBe(200);
    expect(privRes.body.isPedigreePublic).toBe(false);
    const shareToken = privRes.body.shareToken;

    // Unauthenticated public viewer gets 403 Private
    const blockedRes = await request(app).get(`/api/v1/public/pedigree/${shareToken}`);
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.isPrivate).toBe(true);

    // Owner with Bearer token can still view it
    const ownerRes = await request(app)
      .get(`/api/v1/public/pedigree/${shareToken}`)
      .set('Authorization', `Bearer ${token}`);
    expect(ownerRes.status).toBe(200);

    // Toggle back to Public -> accessible again
    await request(app)
      .put(`/api/v1/rabbits/${buckId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isPedigreePublic: true });
    const pubAgain = await request(app).get(`/api/v1/public/pedigree/${shareToken}`);
    expect(pubAgain.status).toBe(200);

    // Guest visitor messages public profile
    const inqRes = await request(app)
      .post(`/api/v1/public/rabbitry/${slug}/inquire`)
      .send({
        senderName: 'Morgan Guest',
        senderEmail: 'morgan@example.com',
        body: 'Hi! Are you accepting waitlist reservations for spring Holland Lops?',
      });
    expect(inqRes.status).toBe(201);

    const listInq = await request(app)
      .get('/api/v1/community/inquiries')
      .set('Authorization', `Bearer ${token}`);
    expect(listInq.status).toBe(200);
    expect(listInq.body).toHaveLength(1);
    expect(listInq.body[0].senderName).toBe('Morgan Guest');
  });

  it('sells a rabbit with a full pedigree transfer and deep-clones the lineage into the buyer barn', async () => {
    // Register a buyer rabbitry
    const buyerReg = await request(app).post('/api/v1/auth/register').send({
      email: 'buyer@pinecrest.test',
      password: 'password123',
      ownerName: 'Casey Buyer',
      rabbitryName: 'Pinecrest Lop Barn',
      prefix: 'PLB',
      seedDemo: false,
    });
    expect(buyerReg.status).toBe(201);
    const buyerToken = buyerReg.body.token;

    // Create a sale rabbit with both sire & dam linked (from existing buckId & doeId)
    const saleRabRes = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Maple Junior',
        tattoo: 'MJ99',
        sex: 'doe',
        breed: 'Holland Lop',
        variety: 'Broken Tort',
        sireId: buckId,
        damId: doeId,
        priceCents: 15000,
        isPublicForSale: true,
        isPedigreePublic: false, // Even private pedigrees transfer cleanly to the buyer!
      });
    expect(saleRabRes.status).toBe(201);
    const saleRabbitId = saleRabRes.body.id;

    // Upload 2 growth/conformation photos into the rabbit's Photo Log
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const pho1 = await request(app)
      .post(`/api/v1/rabbits/${saleRabbitId}/photos`)
      .set('Authorization', `Bearer ${token}`)
      .field('takenDate', '2026-10-15')
      .field('ageLabel', '6 wks')
      .field('tag', 'growth')
      .field('caption', 'Nice early crown development')
      .attach('photo', tinyPng, 'maple-6wk.png');
    expect(pho1.status).toBe(201);

    const pho2 = await request(app)
      .post(`/api/v1/rabbits/${saleRabbitId}/photos`)
      .set('Authorization', `Bearer ${token}`)
      .field('takenDate', '2026-12-01')
      .field('ageLabel', '12 wks')
      .field('tag', 'conformation')
      .field('caption', 'Junior posing table shot')
      .field('setAsProfile', 'true')
      .attach('photo', tinyPng, 'maple-12wk.png');
    expect(pho2.status).toBe(201);

    const editPho = await request(app)
      .put(`/api/v1/rabbits/${saleRabbitId}/photos/${pho1.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ caption: 'Nice early crown & ear carriage' });
    expect(editPho.status).toBe(200);
    expect(editPho.body.caption).toBe('Nice early crown & ear carriage');

    // Seller creates Pedigree Transfer addressed by buyer email + records sale income + includes photo log
    const xfrRes = await request(app)
      .post('/api/v1/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rabbitId: saleRabbitId,
        buyerName: 'Casey Buyer',
        buyerEmail: 'buyer@pinecrest.test',
        salePriceCents: 15000,
        markSold: true,
        recordSaleTransaction: true,
        includePhotoLog: true,
        notes: 'Thank you for giving Maple a great show home!',
      });
    expect(xfrRes.status).toBe(201);
    expect(xfrRes.body.status).toBe('pending');
    expect(xfrRes.body.ancestorsCount).toBeGreaterThanOrEqual(2);
    expect(xfrRes.body.photosCount).toBe(2);
    const transferToken = xfrRes.body.transferToken;

    // Seller's rabbit is automatically marked sold & unlisted
    const sellerRabCheck = await request(app)
      .get(`/api/v1/rabbits/${saleRabbitId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(sellerRabCheck.body.rabbit.status).toBe('sold');
    expect(sellerRabCheck.body.rabbit.isPublicForSale).toBe(false);

    // Public transfer preview works and includes the full pedigree snapshot tree + photo log
    const previewRes = await request(app).get(`/api/v1/public/transfers/${transferToken}`);
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.tree.name).toBe('Maple Junior');
    expect(previewRes.body.tree.sire).toBeTruthy();
    expect(previewRes.body.tree.dam).toBeTruthy();
    expect(previewRes.body.photos).toHaveLength(2);

    // Buyer sees it in their incoming transfers list
    const incomingRes = await request(app)
      .get('/api/v1/transfers')
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(incomingRes.status).toBe(200);
    expect(incomingRes.body.incoming.some((t: any) => t.transferToken === transferToken)).toBe(true);

    // Buyer accepts transfer -> rabbit + sire/dam ancestors cloned into buyer's barn
    const acceptRes = await request(app)
      .post(`/api/v1/transfers/${transferToken}/accept`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ status: 'junior', cage: 'B-04', recordPurchaseExpense: true });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.ok).toBe(true);
    expect(acceptRes.body.importedAncestorsCount).toBeGreaterThanOrEqual(2);
    expect(acceptRes.body.importedPhotosCount).toBe(2);
    const buyerRabbitId = acceptRes.body.importedRabbitId;

    // Buyer's imported rabbit has its full multi-gen pedigree & photo log intact!
    const buyerDetailRes = await request(app)
      .get(`/api/v1/rabbits/${buyerRabbitId}`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(buyerDetailRes.status).toBe(200);
    expect(buyerDetailRes.body.rabbit.origin).toBe('purchased');
    expect(buyerDetailRes.body.rabbit.cage).toBe('B-04');
    expect(buyerDetailRes.body.photos).toHaveLength(2);
    expect(buyerDetailRes.body.photos.some((p: any) => p.caption === 'Nice early crown & ear carriage')).toBe(true);

    const buyerPedRes = await request(app)
      .get(`/api/v1/rabbits/${buyerRabbitId}/pedigree?generations=4`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(buyerPedRes.status).toBe(200);
    expect(buyerPedRes.body.tree.sire).toBeTruthy();
    expect(buyerPedRes.body.tree.dam).toBeTruthy();

    // Duplicate acceptance is blocked
    const dupRes = await request(app)
      .post(`/api/v1/transfers/${transferToken}/accept`)
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(dupRes.status).toBe(400);
  });

  it('posts upcoming shows, filters nearby shows by location and distance radius, and supports RSVPs', async () => {
    // Reject end date before start date
    const badShow = await request(app)
      .post('/api/v1/shows/upcoming')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Bad Dates Show',
        startDate: '2026-12-28',
        endDate: '2026-12-26',
        city: 'Boulder, Colorado',
      });
    expect(badShow.status).toBe(400);

    // Post a nearby show (Longmont, CO ~15 mi from Boulder)
    const nearShow = await request(app)
      .post('/api/v1/shows/upcoming')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Boulder County Winter Classic',
        clubName: 'Front Range RBA',
        showType: 'double_show',
        startDate: '2026-12-28',
        endDate: '2026-12-29',
        city: 'Longmont, Colorado',
        venueName: 'Boulder County Fairgrounds',
        address: '9595 Nelson Rd, Longmont, CO 80501',
        lat: 40.1516,
        lon: -105.1342,
        sanctionedBreeds: ['Holland Lop', 'Mini Rex'],
        entryFeeText: '$5/open',
      });
    expect(nearShow.status).toBe(201);
    expect(nearShow.body.attendeesCount).toBe(1);

    // Post a far-away show (Kansas City, MO ~550 mi from Boulder)
    const farShow = await request(app)
      .post('/api/v1/shows/upcoming')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Midwest Heartland Open',
        startDate: '2026-12-30',
        city: 'Kansas City, Missouri',
        lat: 39.0997,
        lon: -94.5786,
      });
    expect(farShow.status).toBe(201);

    // Filter within 50 miles of Boulder, CO (40.015, -105.2705) -> only the nearby show returns!
    const nearbyRes = await request(app)
      .get('/api/v1/shows/upcoming?lat=40.015&lon=-105.2705&radiusMiles=50&sort=distance')
      .set('Authorization', `Bearer ${token}`);
    expect(nearbyRes.status).toBe(200);
    expect(nearbyRes.body.length).toBe(1);
    expect(nearbyRes.body[0].title).toBe('Boulder County Winter Classic');
    expect(nearbyRes.body[0].distanceMiles).toBeLessThan(25);

    // Toggle RSVP to interested
    const rsvpRes = await request(app)
      .post(`/api/v1/shows/upcoming/${farShow.body.id}/rsvp`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'interested' });
    expect(rsvpRes.status).toBe(200);
    expect(rsvpRes.body.myRsvp).toBe('interested');
    expect(rsvpRes.body.interestedCount).toBe(1);
  });

  it('counts available delivery routes per for-sale rabbit based on seller route meet miles', async () => {
    // Register a seller in Fort Collins, CO
    const sellerReg = await request(app).post('/api/v1/auth/register').send({
      email: 'seller-routes@test.local',
      password: 'password123',
      ownerName: 'Taylor Seller',
      rabbitryName: 'Front Range Lops',
      prefix: 'FRL',
      seedDemo: false,
    });
    expect(sellerReg.status).toBe(201);
    const sellerToken = sellerReg.body.token;
    const sellerSlug = sellerReg.body.settings.slug;

    // Set seller location (Fort Collins, CO) & default maxRouteMeetMiles = 40
    const setRes = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        location: 'Fort Collins, Colorado',
        locationLat: 40.5853,
        locationLon: -105.0844,
        maxRouteMeetMiles: 40,
      });
    expect(setRes.status).toBe(200);
    expect(setRes.body.maxRouteMeetMiles).toBe(40);

    // Another driver creates 2 upcoming open routes (one ~13 mi away in Loveland, one ~122 mi away in Colorado Springs)
    const driverReg = await request(app).post('/api/v1/auth/register').send({
      email: 'driver-routes@test.local',
      password: 'password123',
      ownerName: 'Jordan Driver',
      rabbitryName: 'Mountain Transport',
      prefix: 'MTN',
      seedDemo: false,
    });
    expect(driverReg.status).toBe(201);
    const driverToken = driverReg.body.token;

    const futureDate = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10);

    const nearRoute = await request(app)
      .post('/api/v1/deliveries/routes')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        title: 'Northern CO Rabbit Train',
        routeType: 'rabbit_train',
        departureDate: futureDate,
        origin: 'Loveland, Colorado',
        originLat: 40.3978,
        originLon: -105.075,
        destination: 'Cheyenne, Wyoming',
        destinationLat: 41.14,
        destinationLon: -104.8202,
        totalSpots: 8,
        feePerHoleCents: 2500,
        isPublic: true,
        stops: [
          {
            city: 'Loveland, Colorado',
            cityVerified: true,
            meetingSpot: 'Tractor Supply Co',
            addressVerified: true,
            lat: 40.3978,
            lon: -105.075,
            eta: `${futureDate}T09:00`,
          },
        ],
      });
    expect(nearRoute.status).toBe(201);

    const midRoute = await request(app)
      .post('/api/v1/deliveries/routes')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        title: 'Southern CO Show Run',
        routeType: 'show_run',
        departureDate: futureDate,
        origin: 'Colorado Springs, Colorado',
        originLat: 38.8339,
        originLon: -104.8214,
        destination: 'Pueblo, Colorado',
        destinationLat: 38.2544,
        destinationLon: -104.6091,
        totalSpots: 6,
        feePerHoleCents: 3000,
        isPublic: true,
        stops: [],
      });
    expect(midRoute.status).toBe(201);

    // Bunny 1: inherits seller default (40 mi) -> matches only Loveland route (1 route)
    const b1 = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        name: 'RouteDefaultBunny',
        sex: 'doe',
        breed: 'Holland Lop',
        status: 'for_sale',
        isPublicForSale: true,
        priceCents: 10000,
      });
    expect(b1.status).toBe(201);

    // Bunny 2: custom routeMeetMiles = 150 -> matches both Loveland & Colorado Springs (2+ routes)
    const b2 = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        name: 'RouteWideBunny',
        sex: 'buck',
        breed: 'Holland Lop',
        status: 'for_sale',
        isPublicForSale: true,
        priceCents: 12000,
        routeMeetMiles: 150,
      });
    expect(b2.status).toBe(201);

    // Bunny 3: local pickup only (routeMeetMiles = 0) -> 0 routes
    const b3 = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        name: 'LocalOnlyBunny',
        sex: 'doe',
        breed: 'Holland Lop',
        status: 'for_sale',
        isPublicForSale: true,
        priceCents: 8000,
        routeMeetMiles: 0,
      });
    expect(b3.status).toBe(201);

    const mktRes = await request(app).get('/api/v1/public/marketplace?q=Front%20Range%20Lops');
    expect(mktRes.status).toBe(200);
    const byName = new Map<string, any>(mktRes.body.listings.map((x: any) => [x.name, x]));

    const item1 = byName.get('RouteDefaultBunny');
    const item2 = byName.get('RouteWideBunny');
    const item3 = byName.get('LocalOnlyBunny');

    expect(item1.effectiveRouteMeetMiles).toBe(40);
    expect(item1.availableRoutesCount).toBeGreaterThanOrEqual(1);
    expect(item1.availableRoutes.some((r: any) => r.title === 'Northern CO Rabbit Train')).toBe(true);
    expect(item1.availableRoutes.some((r: any) => r.title === 'Southern CO Show Run')).toBe(false);

    expect(item2.effectiveRouteMeetMiles).toBe(150);
    expect(item2.availableRoutesCount).toBeGreaterThan(item1.availableRoutesCount);
    expect(item2.availableRoutes.some((r: any) => r.title === 'Southern CO Show Run')).toBe(true);

    expect(item3.effectiveRouteMeetMiles).toBe(0);
    expect(item3.availableRoutesCount).toBe(0);

    // Filter marketplace by hasRoutes=true -> excludes LocalOnlyBunny
    const onlyRoutesRes = await request(app).get('/api/v1/public/marketplace?q=Front%20Range%20Lops&hasRoutes=true');
    expect(onlyRoutesRes.status).toBe(200);
    expect(onlyRoutesRes.body.listings.some((x: any) => x.name === 'LocalOnlyBunny')).toBe(false);
    expect(onlyRoutesRes.body.listings.some((x: any) => x.name === 'RouteWideBunny')).toBe(true);

    // Public rabbitry profile also exposes availableRoutesCount per rabbit
    const pubProfileRes = await request(app).get(`/api/v1/public/rabbitry/${sellerSlug}`);
    expect(pubProfileRes.status).toBe(200);
    const pubWide = pubProfileRes.body.availableRabbits.find((x: any) => x.name === 'RouteWideBunny');
    expect(pubWide.availableRoutesCount).toBeGreaterThanOrEqual(2);
  });

  it('supports Caviary mode (68-day cavy gestation, oz unit), RabbitTree Numbers (RT-XXXXXX), and rolling auth refresh', async () => {
    const cavyReg = await request(app).post('/api/v1/auth/register').send({
      email: 'sunnyside@caviary.test',
      password: 'password123',
      ownerName: 'Jamie Cavy',
      rabbitryName: 'Sunnyside Caviary',
      prefix: 'SUN',
      speciesMode: 'cavies',
      seedDemo: false,
    });
    expect(cavyReg.status).toBe(201);
    const cavyToken = cavyReg.body.token;
    const rtNum: string = cavyReg.body.settings.rabbitreeNumber;
    expect(rtNum).toMatch(/^RT-\d{6}$/);
    expect(cavyReg.body.settings.speciesMode).toBe('cavies');
    expect(cavyReg.body.settings.weightUnit).toBe('oz');

    // Rolling token refresh on /auth/me prevents forced weekly logouts
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${cavyToken}`);
    expect(meRes.status).toBe(200);
    expect(typeof meRes.body.refreshedToken).toBe('string');
    expect(meRes.body.refreshedToken.length).toBeGreaterThan(20);

    // Create a Cavy Boar & Sow (Abyssinian)
    const boarRes = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${cavyToken}`)
      .send({
        species: 'cavy',
        name: 'Pippin',
        tattoo: 'CV101',
        sex: 'buck',
        breed: 'Abyssinian',
        variety: 'Brindle',
        status: 'for_sale',
        isPublicForSale: true,
        priceCents: 6500,
      });
    expect(boarRes.status).toBe(201);
    expect(boarRes.body.species).toBe('cavy');

    const sowRes = await request(app)
      .post('/api/v1/rabbits')
      .set('Authorization', `Bearer ${cavyToken}`)
      .send({
        species: 'cavy',
        name: 'Buttercup',
        tattoo: 'CV102',
        sex: 'doe',
        breed: 'Abyssinian',
        variety: 'Tortoiseshell & White',
      });
    expect(sowRes.status).toBe(201);

    // Record a Cavy breeding -> expects 68-day gestation + Cavy Breed Chain tasks!
    const litRes = await request(app)
      .post('/api/v1/litters')
      .set('Authorization', `Bearer ${cavyToken}`)
      .send({
        species: 'cavy',
        sireId: boarRes.body.id,
        damId: sowRes.body.id,
        bredDate: '2026-12-01',
      });
    expect(litRes.status).toBe(201);
    expect(litRes.body.litter.species).toBe('cavy');
    expect(litRes.body.litter.expectedDueDate).toBe('2027-02-07'); // +68 days!
    expect(litRes.body.generatedTasksCount).toBeGreaterThanOrEqual(5);

    // Archiving a litter cleanly resolves leftover pending breed-chain tasks
    const archiveRes = await request(app)
      .put(`/api/v1/litters/${litRes.body.litter.id}`)
      .set('Authorization', `Bearer ${cavyToken}`)
      .send({ status: 'archived' });
    expect(archiveRes.status).toBe(200);
    const pendingTasksAfterArchive = await request(app)
      .get('/api/v1/tasks?status=pending')
      .set('Authorization', `Bearer ${cavyToken}`);
    expect(pendingTasksAfterArchive.body.filter((t: any) => t.litterId === litRes.body.litter.id)).toHaveLength(0);

    // Public RabbitTree Number lookup works with both full RT-XXXXXX and digits
    const byRt = await request(app).get(`/api/v1/public/rabbitree-number/${rtNum}`);
    expect(byRt.status).toBe(200);
    expect(byRt.body.rabbitry.name).toBe('Sunnyside Caviary');
    expect(byRt.body.rabbitry.rabbitreeNumber).toBe(rtNum);

    const byDigits = await request(app).get(`/api/v1/public/rabbitree-number/${rtNum.replace('RT-', '')}`);
    expect(byDigits.status).toBe(200);
    expect(byDigits.body.rabbitry.rabbitreeNumber).toBe(rtNum);

    // Marketplace species filter returns cavies cleanly
    const cavyMkt = await request(app).get('/api/v1/public/marketplace?species=cavy');
    expect(cavyMkt.status).toBe(200);
    expect(cavyMkt.body.listings.length).toBeGreaterThanOrEqual(1);
    expect(cavyMkt.body.listings.every((x: any) => x.species === 'cavy')).toBe(true);
    expect(cavyMkt.body.listings.some((x: any) => x.rabbitreeNumber === rtNum)).toBe(true);

    // Directory search finds the caviary by its RabbitTree Number
    const dirRes = await request(app)
      .get(`/api/v1/community/directory?q=${encodeURIComponent(rtNum)}`)
      .set('Authorization', `Bearer ${cavyToken}`);
    expect(dirRes.status).toBe(200);
    expect(dirRes.body.some((x: any) => x.rabbitreeNumber === rtNum)).toBe(true);
  });

  it('attaches rabbit listings to marketplace messages and surfaces them in unified notifications', async () => {
    // Use existing cavy seller & create a buyer
    const sellerLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'sunnyside@caviary.test',
      password: 'password123',
    });
    expect(sellerLogin.status).toBe(200);
    const sellerToken = sellerLogin.body.token;
    const sellerUserId = sellerLogin.body.user.id;

    const sellerRabs = await request(app)
      .get('/api/v1/rabbits')
      .set('Authorization', `Bearer ${sellerToken}`);
    const listedCavy = sellerRabs.body.find((r: any) => r.name === 'Pippin');
    expect(listedCavy).toBeTruthy();

    // Buyer messages seller attaching Pippin's listing
    const msgRes = await request(app)
      .post('/api/v1/community/messages')
      .set('Authorization', `Bearer ${token}`)
      .send({
        recipientUserId: sellerUserId,
        rabbitId: listedCavy.id,
        body: 'Hi! Is Pippin still available?',
      });
    expect(msgRes.status).toBe(201);
    expect(msgRes.body.rabbitId).toBe(listedCavy.id);
    expect(msgRes.body.rabbitSummary?.name).toBe('Pippin');
    expect(msgRes.body.rabbitSummary?.priceCents).toBe(6500);

    // Seller checks unified notifications -> unreadCount >= 1 with Pippin's listing attached!
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.dmUnreadCount).toBeGreaterThanOrEqual(1);
    const msgNotif = notifRes.body.items.find((n: any) => n.kind === 'message' && n.listing?.id === listedCavy.id);
    expect(msgNotif).toBeTruthy();
    expect(msgNotif.actionUrl).toContain(`rabbit=${listedCavy.id}`);

    // Seller checks threads -> latestListing is Pippin!
    const threadsRes = await request(app)
      .get('/api/v1/community/messages/threads')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(threadsRes.status).toBe(200);
    expect(threadsRes.body[0].latestListing?.id).toBe(listedCavy.id);

    // Mark all read clears unread DM notifications cleanly
    const readAll = await request(app)
      .post('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(readAll.status).toBe(200);

    const afterRead = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(afterRead.body.dmUnreadCount).toBe(0);
  });
});
