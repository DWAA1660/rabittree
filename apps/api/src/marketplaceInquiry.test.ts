import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { createDatabase } from './db.js';

it('returns only sent listing inquiries for the signed-in buyer and the current seller', async () => {
  const db = createDatabase(':memory:');
  try {
    const app = createApp(db);
    const endpoint = '/api/v1/community/messages/listing-inquiries';

    async function register(ownerName: string) {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: `marketplace-inquiry-${ownerName.toLowerCase()}@example.test`,
        ownerName,
        password: 'synthetic-example',
        rabbitryName: `${ownerName} Marketplace Inquiries`,
        seedDemo: false,
      });
      expect(res.status).toBe(201);
      return { id: res.body.user.id as string, authorization: `Bearer ${res.body.token}` };
    }

    const buyer = await register('Buyer');
    const seller = await register('Seller');
    const other = await register('Other');

    async function listing(name: string) {
      const res = await request(app).post('/api/v1/rabbits')
        .set('Authorization', seller.authorization)
        .send({ name, breed: 'Mini Rex', sex: 'doe', status: 'for_sale', isPublicForSale: true });
      expect(res.status).toBe(201);
      return res.body.id as string;
    }

    async function send(authorization: string, recipientUserId: string, rabbitId?: string) {
      const res = await request(app).post('/api/v1/community/messages').set('Authorization', authorization)
        .send({ recipientUserId, rabbitId, body: 'Synthetic test message' });
      expect(res.status).toBe(201);
    }

    const first = await listing('First inquiry');
    const second = await listing('Second inquiry');
    const unrelated = await listing('Another buyer inquiry');
    const incoming = await listing('Incoming only');
    const wrongRecipient = await listing('Wrong recipient');

    await send(buyer.authorization, seller.id, first);
    await send(buyer.authorization, seller.id, first);
    await send(buyer.authorization, seller.id, second);
    await send(buyer.authorization, seller.id);
    await send(other.authorization, seller.id, unrelated);
    await send(seller.authorization, buyer.id, incoming);
    await send(buyer.authorization, other.id, wrongRecipient);

    const result = await request(app).get(endpoint).set('Authorization', buyer.authorization);
    expect(result.status).toBe(200);
    expect(result.headers['cache-control']).toBe('private, no-store');
    expect(result.body).toHaveLength(2);
    expect(result.body).toEqual(expect.arrayContaining([
      { rabbitId: first, sellerUserId: seller.id },
      { rabbitId: second, sellerUserId: seller.id },
    ]));
    expect((await request(app).get(endpoint).set('Authorization', other.authorization)).body)
      .toEqual([{ rabbitId: unrelated, sellerUserId: seller.id }]);
    expect((await request(app).get(endpoint)).status).toBe(401);
  } finally {
    db.close();
  }
});
