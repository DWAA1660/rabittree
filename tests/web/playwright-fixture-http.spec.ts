import { expect, test } from '@playwright/test';
import { Agent, get } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

test('loopback fixture keeps an idle HTTP connection usable between test steps', async ({ baseURL, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'The HTTP fixture is shared by all viewports.');
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  async function check() {
    return new Promise<{ code?: number; reusedSocket: boolean }>((resolve, reject) => {
      const req = get(new URL('/api/v1/healthcheck', baseURL), { agent }, (res) => {
        res.on('error', reject);
        res.on('end', () => resolve({ code: res.statusCode, reusedSocket: req.reusedSocket }));
        res.resume();
      });
      req.on('error', reject);
    });
  }
  try {
    expect(await check()).toEqual({ code: 200, reusedSocket: false });
    await delay(6_400); // Longer than the default idle timeout, including Node's internal buffer.
    expect(await check()).toEqual({ code: 200, reusedSocket: true });
    // The fixture does not retry or disguise application errors.
    expect((await request.post('/api/v1/auth/register', { data: {} })).status()).toBe(400);
  } finally {
    agent.destroy();
  }
});
