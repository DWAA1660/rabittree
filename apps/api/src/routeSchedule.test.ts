import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createDatabase } from './db.js';
import { createApp } from './app.js';

describe('route schedule API', () => {
  it('round-trips a multi-zone itinerary, rejects out-of-range changes and accepts legacy ETAs', async () => {
    const db = createDatabase(':memory:');
    const app = createApp(db);
    const register = await request(app).post('/api/v1/auth/register').send({
      email: 'driver@route-schedule.test', password: 'password123',
      ownerName: 'Schedule Test', rabbitryName: 'Schedule Rabbitry',
    });
    expect(register.status).toBe(201);
    const auth = `Bearer ${register.body.token}`;
    const payload = {
      title: 'Mountain to Central', origin: 'Denver, CO', destination: 'Omaha, NE',
      departureDate: '2099-01-08', returnDate: '2099-01-10', departureTimeZone: 'America/Denver',
      stops: [
        { city: 'Denver, CO', eta: '2099-01-08T08:00', timeZone: 'America/Denver' },
        { city: 'Omaha, NE', eta: '2099-01-10T09:00', timeZone: 'America/Chicago', leg: 'return' },
      ],
    };
    const invalid = await request(app).post('/api/v1/deliveries/routes').set('Authorization', auth)
      .send({ ...payload, returnDate: '2099-01-09' });
    expect(invalid.status).toBe(400);
    const created = await request(app).post('/api/v1/deliveries/routes').set('Authorization', auth).send(payload);
    expect(created.status).toBe(201);
    expect(created.body.departureTimeZone).toBe('America/Denver');
    expect(created.body.stops[1]).toMatchObject(payload.stops[1]);
    const id = created.body.id;
    const shortened = await request(app).put(`/api/v1/deliveries/routes/${id}`).set('Authorization', auth)
      .send({ returnDate: '2099-01-09' });
    expect(shortened.status).toBe(400);
    const itinerary = await request(app).get(`/api/v1/public/routes/${id}`);
    expect(itinerary.status).toBe(200);
    expect(itinerary.body.route.departureTimeZone).toBe('America/Denver');
    expect(itinerary.body.route.waypoints[1]).toMatchObject({ eta: '2099-01-10T09:00', timeZone: 'America/Chicago' });
    const rider = await request(app).post('/api/v1/auth/register').send({
      email: 'rider@route-schedule.test', password: 'password123',
      ownerName: 'Rider Test', rabbitryName: 'Rider Rabbitry',
    });
    const reserved = await request(app).post(`/api/v1/deliveries/routes/${id}/reservations`)
      .set('Authorization', `Bearer ${rider.body.token}`)
      .send({ pickupCity: 'Denver, CO', stopCity: 'Omaha, NE', spotsRequested: 1 });
    expect(reserved.status).toBe(201);
    const dm = db.prepare("SELECT body FROM direct_messages WHERE body LIKE '[Transport request%'").get() as { body: string };
    expect(dm.body).toContain('8:00 AM (America/Denver)');
    expect(dm.body).toContain('9:00 AM (America/Chicago)');

    const legacy = await request(app).post('/api/v1/deliveries/routes').set('Authorization', auth)
      .send({ ...payload, departureTimeZone: null, stops: [{ city: 'Omaha, NE', eta: '1:00 PM' }] });
    expect(legacy.status).toBe(201);
    expect(legacy.body.stops[0]).toMatchObject({ eta: '1:00 PM', timeZone: null });
    db.close();
  });
});
