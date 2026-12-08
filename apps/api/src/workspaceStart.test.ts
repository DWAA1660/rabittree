import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('persists workspace starts per account and returns them at the next sign-in', async () => {
  const db = createDatabase(':memory:');
  try {
    const app = createApp(db);
    const path = '/api/v1/settings/start-view';
    const password = 'fixture-example-123';
    async function signup(email: string) {
      const response = await request(app).post('/api/v1/auth/register')
        .send({ email, password, ownerName: email, rabbitryName: email, seedDemo: false });
      expect(response.status).toBe(201);
      expect(response.body.settings.workspaceStartView).toBe('barn');
      return `Bearer ${response.body.token}`;
    }
    const buyer = 'workspace-buyer@example.test';
    const transporter = 'workspace-transporter@example.test';
    const buyerAuth = await signup(buyer);
    const transporterAuth = await signup(transporter);

    const unauthorized = await request(app).put(path).send({ workspaceStartView: 'transport' });
    expect(unauthorized.status).toBe(401);
    const invalid = await request(app).put(path).set('Authorization', buyerAuth)
      .send({ workspaceStartView: '/invalid' });
    expect(invalid.status).toBe(400);

    const shop = await request(app).put(path).set('Authorization', buyerAuth)
      .send({ workspaceStartView: 'shopping' });
    expect(shop.status).toBe(200);
    expect(shop.body.workspaceStartView).toBe('shopping');
    const barn = await request(app).get('/api/v1/settings').set('Authorization', transporterAuth);
    expect(barn.body.workspaceStartView).toBe('barn');
    const driver = await request(app).put(path).set('Authorization', transporterAuth)
      .send({ workspaceStartView: 'transport' });
    expect(driver.status).toBe(200);
    expect(driver.body.workspaceStartView).toBe('transport');

    const usual = await request(app).put('/api/v1/settings').set('Authorization', buyerAuth)
      .send({ name: 'Buyer Settings Change' });
    expect(usual.body.workspaceStartView).toBe('shopping');
    for (const [email, workspaceStartView] of [[buyer, 'shopping'], [transporter, 'transport']]) {
      const login = await request(app).post('/api/v1/auth/login').send({ email, password });
      expect(login.status).toBe(200);
      expect(login.body.settings.workspaceStartView).toBe(workspaceStartView);
    }
  } finally {
    db.close();
  }
});
