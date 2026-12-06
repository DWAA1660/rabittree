import { Router } from 'express';
import type { DeliveryRoute, PickupHandoff, RouteStop } from '@rabbittree/shared';
import type { DB } from '../db.js';
import { newId, requireAuth, type AuthRequest } from '../auth.js';

function mapRoute(row: any): DeliveryRoute {
  let stops: RouteStop[] = [];
  try {
    stops = JSON.parse(row.stops_json || '[]');
  } catch {
    stops = [];
  }
  return {
    id: row.id,
    userId: row.user_id,
    driverRabbitryName: row.driver_rabbitry_name ?? undefined,
    driverSlug: row.driver_slug ?? undefined,
    driverOwnerName: row.driver_owner_name ?? undefined,
    title: row.title,
    routeType: row.route_type,
    departureDate: row.departure_date,
    returnDate: row.return_date || null,
    origin: row.origin,
    destination: row.destination,
    stops,
    totalSpots: Number(row.total_spots || 0),
    bookedSpots: Number(row.booked_spots || 0),
    feePerHoleCents: row.fee_per_hole_cents !== null && row.fee_per_hole_cents !== undefined ? Number(row.fee_per_hole_cents) : null,
    isPublic: Boolean(row.is_public),
    status: row.status,
    notes: row.notes || '',
    createdAt: row.created_at,
    pickupsCount: row.pickups_count !== undefined ? Number(row.pickups_count) : undefined,
  };
}

function mapPickup(row: any): PickupHandoff {
  const priceCents = Number(row.price_cents || 0);
  const depositCents = Number(row.deposit_cents || 0);
  const paidInFull = Boolean(row.paid_in_full);
  return {
    id: row.id,
    userId: row.user_id,
    routeId: row.route_id || null,
    routeTitle: row.route_title ?? null,
    rabbitId: row.rabbit_id || null,
    rabbitName: row.rabbit_name ?? null,
    rabbitTattoo: row.rabbit_tattoo ?? null,
    contactId: row.contact_id || null,
    contactName: row.contact_name || '',
    contactPhone: row.contact_phone || '',
    pickupType: row.pickup_type,
    scheduledDate: row.scheduled_date,
    timeWindow: row.time_window || '',
    location: row.location || '',
    priceCents,
    depositCents,
    balanceDueCents: paidInFull ? 0 : Math.max(0, priceCents - depositCents),
    paidInFull,
    pedigreeReady: Boolean(row.pedigree_ready),
    tattooChecked: Boolean(row.tattoo_checked),
    carrierReady: Boolean(row.carrier_ready),
    status: row.status,
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

export function createDeliveriesRouter(db: DB): Router {
  const router = Router();
  router.use(requireAuth);

  // List routes (mine or public community Rabbit Trains)
  router.get('/deliveries/routes', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const scope = String(req.query.scope || 'mine');
    const q = String(req.query.q || '').trim().toLowerCase();

    let rows: any[];
    if (scope === 'community') {
      rows = db.prepare(`
        SELECT r.*,
          s.name as driver_rabbitry_name,
          s.slug as driver_slug,
          s.owner_name as driver_owner_name,
          (SELECT COUNT(*) FROM pickup_handoffs p WHERE p.route_id = r.id) as pickups_count
        FROM delivery_routes r
        JOIN rabbitry_settings s ON s.user_id = r.user_id
        WHERE r.is_public = 1 AND r.status IN ('planned', 'open', 'in_transit')
        ORDER BY r.departure_date ASC
        LIMIT 80
      `).all();
    } else {
      rows = db.prepare(`
        SELECT r.*,
          s.name as driver_rabbitry_name,
          s.slug as driver_slug,
          s.owner_name as driver_owner_name,
          (SELECT COUNT(*) FROM pickup_handoffs p WHERE p.route_id = r.id) as pickups_count
        FROM delivery_routes r
        JOIN rabbitry_settings s ON s.user_id = r.user_id
        WHERE r.user_id = ?
        ORDER BY CASE r.status WHEN 'completed' THEN 1 WHEN 'cancelled' THEN 2 ELSE 0 END, r.departure_date ASC
      `).all(uid);
    }

    let routes = rows.map(mapRoute);
    if (q) {
      routes = routes.filter(
        (rt) =>
          rt.title.toLowerCase().includes(q) ||
          rt.origin.toLowerCase().includes(q) ||
          rt.destination.toLowerCase().includes(q) ||
          (rt.driverRabbitryName || '').toLowerCase().includes(q) ||
          rt.stops.some((st) => st.city.toLowerCase().includes(q) || st.meetingSpot.toLowerCase().includes(q))
      );
    }
    res.json(routes);
  });

  // Create route
  router.post('/deliveries/routes', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    if (!b.title || !b.departureDate || !b.origin || !b.destination) {
      res.status(400).json({ error: 'Title, departure date, origin, and destination are required' });
      return;
    }

    const id = newId('rte');
    const now = new Date().toISOString();
    const stops: RouteStop[] = Array.isArray(b.stops)
      ? b.stops
          .filter((s: any) => s && String(s.city || '').trim())
          .map((s: any) => ({
            city: String(s.city).trim(),
            meetingSpot: String(s.meetingSpot || '').trim(),
            eta: String(s.eta || '').trim(),
          }))
      : [];

    db.prepare(`
      INSERT INTO delivery_routes (
        id, user_id, title, route_type, departure_date, return_date,
        origin, destination, stops_json, total_spots, booked_spots,
        fee_per_hole_cents, is_public, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      uid,
      String(b.title).trim(),
      b.routeType || 'delivery_run',
      String(b.departureDate),
      b.returnDate || null,
      String(b.origin).trim(),
      String(b.destination).trim(),
      JSON.stringify(stops),
      Number(b.totalSpots ?? 6),
      Number(b.bookedSpots ?? 0),
      b.feePerHoleCents !== undefined && b.feePerHoleCents !== null ? Number(b.feePerHoleCents) : null,
      b.isPublic === undefined ? 1 : b.isPublic ? 1 : 0,
      b.status || 'open',
      String(b.notes || ''),
      now
    );

    // Auto-create departure reminder task for calendar sync
    db.prepare(`
      INSERT INTO tasks (id, user_id, title, category, due_date, status, priority, recurrence, notes, created_at)
      VALUES (?, ?, ?, 'delivery', ?, 'pending', 'high', 'none', ?, ?)
    `).run(
      newId('tsk'),
      uid,
      `Delivery Route: ${String(b.title).trim()} (${String(b.origin).trim()} → ${String(b.destination).trim()})`,
      String(b.departureDate),
      stops.length ? `Stops: ${stops.map((s) => s.city).join(' → ')}` : String(b.notes || ''),
      now
    );

    const row = db.prepare(`
      SELECT r.*, s.name as driver_rabbitry_name, s.slug as driver_slug, s.owner_name as driver_owner_name
      FROM delivery_routes r JOIN rabbitry_settings s ON s.user_id = r.user_id
      WHERE r.id = ?
    `).get(id);
    res.status(201).json(mapRoute(row));
  });

  // Update route
  router.put('/deliveries/routes/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM delivery_routes WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Route not found' });
      return;
    }

    const b = req.body || {};
    db.prepare(`
      UPDATE delivery_routes SET
        title = ?, route_type = ?, departure_date = ?, return_date = ?,
        origin = ?, destination = ?, stops_json = ?, total_spots = ?, booked_spots = ?,
        fee_per_hole_cents = ?, is_public = ?, status = ?, notes = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.title ?? existing.title,
      b.routeType ?? existing.route_type,
      b.departureDate ?? existing.departure_date,
      b.returnDate !== undefined ? b.returnDate : existing.return_date,
      b.origin ?? existing.origin,
      b.destination ?? existing.destination,
      Array.isArray(b.stops) ? JSON.stringify(b.stops) : existing.stops_json,
      b.totalSpots !== undefined ? Number(b.totalSpots) : existing.total_spots,
      b.bookedSpots !== undefined ? Number(b.bookedSpots) : existing.booked_spots,
      b.feePerHoleCents !== undefined ? b.feePerHoleCents : existing.fee_per_hole_cents,
      b.isPublic === undefined ? existing.is_public : b.isPublic ? 1 : 0,
      b.status ?? existing.status,
      b.notes ?? existing.notes,
      existing.id,
      uid
    );

    const updated = db.prepare('SELECT * FROM delivery_routes WHERE id = ?').get(existing.id);
    res.json(mapRoute(updated));
  });

  // Delete route
  router.delete('/deliveries/routes/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM delivery_routes WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Route not found' });
      return;
    }
    res.json({ ok: true });
  });

  // List scheduled pickups & handoffs
  router.get('/deliveries/pickups', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const status = String(req.query.status || 'all');

    let where = 'WHERE p.user_id = ?';
    if (status === 'upcoming') {
      where += " AND p.status IN ('scheduled', 'confirmed', 'in_transit')";
    } else if (status === 'completed') {
      where += " AND p.status = 'completed'";
    }

    const rows = db.prepare(`
      SELECT p.*,
        r.name as rabbit_name, r.tattoo as rabbit_tattoo,
        rt.title as route_title
      FROM pickup_handoffs p
      LEFT JOIN rabbits r ON r.id = p.rabbit_id
      LEFT JOIN delivery_routes rt ON rt.id = p.route_id
      ${where}
      ORDER BY CASE p.status WHEN 'completed' THEN 1 WHEN 'cancelled' THEN 2 ELSE 0 END, p.scheduled_date ASC
    `).all(uid);

    res.json(rows.map(mapPickup));
  });

  // Create pickup / handoff
  router.post('/deliveries/pickups', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const b = req.body || {};
    if (!b.scheduledDate) {
      res.status(400).json({ error: 'scheduledDate is required' });
      return;
    }

    let contactName = String(b.contactName || '').trim();
    let contactPhone = String(b.contactPhone || '').trim();
    if (b.contactId) {
      const c = db.prepare('SELECT name, phone FROM contacts WHERE id = ? AND user_id = ?').get(b.contactId, uid) as any;
      if (c) {
        if (!contactName) contactName = c.name;
        if (!contactPhone) contactPhone = c.phone;
      }
    }

    let priceCents = Number(b.priceCents || 0);
    let rabbitName = '';
    if (b.rabbitId) {
      const rab = db.prepare('SELECT name, price_cents FROM rabbits WHERE id = ? AND user_id = ?').get(b.rabbitId, uid) as any;
      if (rab) {
        rabbitName = rab.name;
        if (!priceCents && rab.price_cents) priceCents = Number(rab.price_cents);
      }
    }

    const id = newId('pku');
    const now = new Date().toISOString();
    const depositCents = Number(b.depositCents || 0);
    const paidInFull = b.paidInFull ? 1 : priceCents > 0 && depositCents >= priceCents ? 1 : 0;

    db.prepare(`
      INSERT INTO pickup_handoffs (
        id, user_id, route_id, rabbit_id, contact_id, contact_name, contact_phone,
        pickup_type, scheduled_date, time_window, location, price_cents, deposit_cents,
        paid_in_full, pedigree_ready, tattoo_checked, carrier_ready, status, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      uid,
      b.routeId || null,
      b.rabbitId || null,
      b.contactId || null,
      contactName || 'Buyer',
      contactPhone,
      b.pickupType || 'barn_pickup',
      String(b.scheduledDate),
      String(b.timeWindow || ''),
      String(b.location || ''),
      priceCents,
      depositCents,
      paidInFull,
      b.pedigreeReady ? 1 : 0,
      b.tattooChecked ? 1 : 0,
      b.carrierReady ? 1 : 0,
      b.status || 'scheduled',
      String(b.notes || ''),
      now
    );

    // Increment booked_spots on linked route if applicable
    if (b.routeId) {
      db.prepare('UPDATE delivery_routes SET booked_spots = booked_spots + 1 WHERE id = ? AND user_id = ?')
        .run(b.routeId, uid);
    }

    // Add reminder task for Calendar Sync
    const taskTitle = `${
      b.pickupType === 'show_pickup'
        ? 'Show Pickup'
        : b.pickupType === 'route_delivery'
          ? 'Route Delivery'
          : b.pickupType === 'incoming_pickup'
            ? 'Incoming Rabbit Pickup'
            : 'Barn Pickup'
    }: ${rabbitName || 'Rabbit'} (${contactName || 'Buyer'})`;

    db.prepare(`
      INSERT INTO tasks (id, user_id, title, category, due_date, status, priority, recurrence, rabbit_id, notes, created_at)
      VALUES (?, ?, ?, 'delivery', ?, 'pending', 'high', 'none', ?, ?, ?)
    `).run(
      newId('tsk'),
      uid,
      taskTitle,
      String(b.scheduledDate),
      b.rabbitId || null,
      `${b.timeWindow ? `${b.timeWindow} • ` : ''}${b.location || ''}`,
      now
    );

    const row = db.prepare(`
      SELECT p.*, r.name as rabbit_name, r.tattoo as rabbit_tattoo, rt.title as route_title
      FROM pickup_handoffs p
      LEFT JOIN rabbits r ON r.id = p.rabbit_id
      LEFT JOIN delivery_routes rt ON rt.id = p.route_id
      WHERE p.id = ?
    `).get(id);
    res.status(201).json(mapPickup(row));
  });

  // Update pickup (checklist toggles, status, or Complete & Record Sale!)
  router.put('/deliveries/pickups/:id', (req: AuthRequest, res) => {
    const uid = req.userId!;
    const existing = db.prepare('SELECT * FROM pickup_handoffs WHERE id = ? AND user_id = ?').get(req.params.id, uid) as any;
    if (!existing) {
      res.status(404).json({ error: 'Pickup not found' });
      return;
    }

    const b = req.body || {};
    const completeAndRecordSale = Boolean(b.completeAndRecordSale);
    const nextStatus = completeAndRecordSale ? 'completed' : b.status ?? existing.status;
    const nextPaidInFull = completeAndRecordSale
      ? 1
      : b.paidInFull === undefined
        ? existing.paid_in_full
        : b.paidInFull
          ? 1
          : 0;

    db.prepare(`
      UPDATE pickup_handoffs SET
        route_id = ?, rabbit_id = ?, contact_name = ?, contact_phone = ?,
        pickup_type = ?, scheduled_date = ?, time_window = ?, location = ?,
        price_cents = ?, deposit_cents = ?, paid_in_full = ?,
        pedigree_ready = ?, tattoo_checked = ?, carrier_ready = ?,
        status = ?, notes = ?
      WHERE id = ? AND user_id = ?
    `).run(
      b.routeId !== undefined ? b.routeId : existing.route_id,
      b.rabbitId !== undefined ? b.rabbitId : existing.rabbit_id,
      b.contactName ?? existing.contact_name,
      b.contactPhone ?? existing.contact_phone,
      b.pickupType ?? existing.pickup_type,
      b.scheduledDate ?? existing.scheduled_date,
      b.timeWindow ?? existing.time_window,
      b.location ?? existing.location,
      b.priceCents !== undefined ? Number(b.priceCents) : existing.price_cents,
      b.depositCents !== undefined ? Number(b.depositCents) : existing.deposit_cents,
      nextPaidInFull,
      b.pedigreeReady === undefined ? existing.pedigree_ready : b.pedigreeReady ? 1 : 0,
      b.tattooChecked === undefined ? existing.tattoo_checked : b.tattooChecked ? 1 : 0,
      b.carrierReady === undefined ? existing.carrier_ready : b.carrierReady ? 1 : 0,
      nextStatus,
      b.notes ?? existing.notes,
      existing.id,
      uid
    );

    if (completeAndRecordSale && existing.status !== 'completed') {
      const now = new Date().toISOString();
      const totalCents = b.priceCents !== undefined ? Number(b.priceCents) : Number(existing.price_cents || 0);
      if (existing.rabbit_id && existing.pickup_type !== 'incoming_pickup') {
        db.prepare("UPDATE rabbits SET status = 'sold', is_public_for_sale = 0, updated_at = ? WHERE id = ? AND user_id = ?")
          .run(now, existing.rabbit_id, uid);
      }
      if (totalCents > 0) {
        const txType = existing.pickup_type === 'incoming_pickup' ? 'expense' : 'income';
        const txCat = existing.pickup_type === 'incoming_pickup' ? 'Breeding Stock Purchase' : 'Rabbit Sales';
        db.prepare(`
          INSERT INTO transactions (id, user_id, type, category, amount_cents, date, description, rabbit_id, contact_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          newId('txn'),
          uid,
          txType,
          txCat,
          totalCents,
          existing.scheduled_date,
          `${existing.pickup_type === 'incoming_pickup' ? 'Purchased' : 'Delivered'} (${existing.contact_name})`,
          existing.rabbit_id || null,
          existing.contact_id || null,
          now
        );
      }
    }

    const updated = db.prepare(`
      SELECT p.*, r.name as rabbit_name, r.tattoo as rabbit_tattoo, rt.title as route_title
      FROM pickup_handoffs p
      LEFT JOIN rabbits r ON r.id = p.rabbit_id
      LEFT JOIN delivery_routes rt ON rt.id = p.route_id
      WHERE p.id = ?
    `).get(existing.id);
    res.json(mapPickup(updated));
  });

  // Delete pickup
  router.delete('/deliveries/pickups/:id', (req: AuthRequest, res) => {
    const info = db.prepare('DELETE FROM pickup_handoffs WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Pickup not found' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
