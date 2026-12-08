import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('shares only host-opted-in schedule details and keeps entry, notes and RSVP records private', async () => {
  const db = createDatabase(':memory:');
  try {
    const app = createApp(db);
    async function signUp(name: string) {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: `public-show-${name.toLowerCase()}@example.test`,
        password: 'synthetic-password',
        ownerName: name,
        rabbitryName: `${name} Fixture`,
        seedDemo: false,
      });
      expect(res.status).toBe(201);
      return `Bearer ${res.body.token}`;
    }
    const host = await signUp('Host');
    const attendee = await signUp('Attendee');
    const anotherAttendee = await signUp('Another');

    const create = await request(app).post('/api/v1/shows/upcoming').set('Authorization', host).send({
      title: 'Fixture Spring Show', clubName: 'Fixture Club', city: 'Fixture Town',
      venueName: 'Fixture Events Center', address: '100 Example St',
      startDate: '2099-04-05', startTime: '08:30', endDate: '2099-04-06', endTime: '17:00',
      entryDeadline: '2099-04-01', secretaryName: 'Not for guests',
      secretaryEmail: 'private-contacts@example.test', notes: 'Private host note', bringingCount: 7,
    });
    expect(create.status).toBe(201);
    expect(create.body.publiclyListed).toBe(false);
    const id = create.body.id;
    const publicPath = `/api/v1/public/shows/${id}`;
    const editPath = `/api/v1/shows/upcoming/${id}`;
    const rsvpPath = `${editPath}/rsvp`;

    expect((await request(app).get(publicPath)).status).toBe(404);
    expect((await request(app).get(publicPath).set('Authorization', host)).status).toBe(404);
    expect((await request(app).put(editPath).set('Authorization', attendee).send({ publiclyListed: true })).status).toBe(404);
    expect((await request(app).put(editPath).set('Authorization', host).send({ publiclyListed: true })).status).toBe(200);

    const publicShow = await request(app).get(publicPath);
    expect(publicShow.status).toBe(200);
    expect(publicShow.headers['cache-control']).toBe('no-store');
    expect(publicShow.body).toEqual({
      id, title: 'Fixture Spring Show', clubName: 'Fixture Club', city: 'Fixture Town',
      venueName: 'Fixture Events Center', address: '100 Example St',
      startDate: '2099-04-05', startTime: '08:30', endDate: '2099-04-06', endTime: '17:00',
      entryDeadline: '2099-04-01', cancelled: false,
    });
    expect((await request(app).get('/api/v1/public/shows/not-a-show')).status).toBe(404);
    expect((await request(app).get(rsvpPath)).status).toBe(401);
    expect((await request(app).post(`${rsvpPath}?view=public`).send({ status: 'going' })).status).toBe(401);

    const myStatus = await request(app).get(rsvpPath).set('Authorization', attendee);
    expect(myStatus.headers['cache-control']).toBe('private, no-store');
    expect(myStatus.body).toEqual({ status: null, bringingCount: 0 });
    const join = await request(app).post(`${rsvpPath}?view=public`).set('Authorization', attendee)
      .send({ status: 'going', bringingCount: 2, addCalendarTask: false });
    expect(join.status).toBe(200);
    expect(join.body).toEqual({ status: 'going', bringingCount: 2 });
    expect((await request(app).get(rsvpPath).set('Authorization', attendee)).body).toEqual(join.body);
    expect((await request(app).get(rsvpPath).set('Authorization', anotherAttendee)).body).toEqual({ status: null, bringingCount: 0 });
    expect((await request(app).get(publicPath)).body).toEqual(publicShow.body);

    expect((await request(app).put(editPath).set('Authorization', host).send({ cancelled: true })).status).toBe(200);
    expect((await request(app).get(publicPath)).body.cancelled).toBe(true);
    expect((await request(app).post(`${rsvpPath}?view=public`).set('Authorization', anotherAttendee)
      .send({ status: 'going' })).status).toBe(409);
    expect((await request(app).post(`${rsvpPath}?view=public`).set('Authorization', attendee)
      .send({ status: 'none' })).body).toEqual({ status: null, bringingCount: 0 });

    expect((await request(app).put(editPath).set('Authorization', host).send({ publiclyListed: false })).status).toBe(200);
    expect((await request(app).get(publicPath)).status).toBe(404);
    expect((await request(app).get(rsvpPath).set('Authorization', attendee)).status).toBe(404);
    expect((await request(app).post(`${rsvpPath}?view=public`).set('Authorization', attendee)
      .send({ status: 'interested' })).status).toBe(404);
  } finally {
    db.close();
  }
});
