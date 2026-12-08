import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('combines legacy breed spellings under the canonical Marketplace label', async () => {
  const db = createDatabase(':memory:');
  try {
    const app = createApp(db);
    const registration = await request(app).post('/api/v1/auth/register').send({
      email: 'marketplace-breed@example.test',
      password: 'synthetic-example',
      ownerName: 'Test Breeder',
      rabbitryName: 'Test Breed Labels',
      prefix: 'TEST',
      seedDemo: false,
    });
    expect(registration.status).toBe(201);
    for (const [name, breed] of [
      ['Legacy spelling', '  flemish   giant  '],
      ['Canonical spelling', 'Flemish Giant'],
      ['Other breed', 'Mini Rex'],
    ]) {
      const created = await request(app).post('/api/v1/rabbits')
        .set('Authorization', `Bearer ${registration.body.token}`)
        .send({ name, breed, sex: 'doe', status: 'for_sale', isPublicForSale: true });
      expect(created.status).toBe(201);
    }
    const result = await request(app).get('/api/v1/public/marketplace').query({ breed: 'flemish   GIANT' });
    expect(result.status).toBe(200);
    expect(result.body.breeds.filter((row: { breed: string }) => /flemish/i.test(row.breed)))
      .toEqual([{ breed: 'Flemish Giant', count: 2 }]);
    expect(result.body.listings.map((animal: { breed: string }) => animal.breed))
      .toEqual(['Flemish Giant', 'Flemish Giant']);
  } finally {
    db.close();
  }
});
