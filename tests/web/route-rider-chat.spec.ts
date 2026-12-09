import { expect, test, type APIRequestContext } from '@playwright/test';

async function register(request: APIRequestContext, key: string, name: string) {
  const email = `route-chat-${key}@example.test`;
  const password = 'fixture-only-password';
  const response = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: name, rabbitryName: name, seedDemo: false,
  } });
  expect(response.status()).toBe(201);
  const { token, user } = await response.json();
  return { email, password, id: user.id as string, headers: { Authorization: `Bearer ${token}` } };
}

test('route chat ignores obsolete reads and keeps per-rider drafts, failures, and retry inside the hub', async ({ page, request }, info) => {
  const driver = await register(request, `driver-${info.project.name}`, 'Fixture Driver');
  const a = await register(request, `a-${info.project.name}`, 'Fixture Rider A');
  const b = await register(request, `b-${info.project.name}`, 'Fixture Rider B');
  const title = 'Fixture rider chat route';
  const route = await request.post('/api/v1/deliveries/routes', { headers: driver.headers, data: {
    title, origin: 'Alpha', destination: 'Beta', departureDate: '2027-09-01', isPublic: true,
  } });
  expect(route.status()).toBe(201);
  const { id } = await route.json();
  for (const rider of [a, b]) {
    const reservation = await request.post(`/api/v1/deliveries/routes/${id}/reservations`, {
      headers: rider.headers, data: { spotsRequested: 1 },
    });
    expect(reservation.status()).toBe(201);
  }

  let releaseOld!: () => void;
  let finishOld!: () => void;
  const oldDelay = new Promise<void>((resolve) => { releaseOld = resolve; });
  const oldFinished = new Promise<void>((resolve) => { finishOld = resolve; });
  let aReads = 0;
  let bReads = 0;
  const thread = (senderUserId: string, body: string) => ({ messages: [{ id: body, senderUserId, body }] });
  await page.route(`**/api/v1/community/messages/${a.id}`, async (intercept) => {
    if (++aReads === 1) {
      await oldDelay;
      try { await intercept.fulfill({ json: thread(a.id, 'Obsolete conversation A') }); }
      catch { /* The previous conversation request may already be canceled. */ }
      finally { finishOld(); }
    } else {
      await intercept.fulfill({ json: thread(a.id, 'Current conversation A') });
    }
  });
  await page.route(`**/api/v1/community/messages/${b.id}`, (intercept) => ++bReads === 1
    ? intercept.fulfill({ status: 503, json: { error: 'Synthetic read failure' } })
    : intercept.fulfill({ json: thread(b.id, 'Current conversation B') }));
  const sendAttempts: Array<{ recipientUserId: string; body: string }> = [];
  await page.route('**/api/v1/community/messages', (intercept) => {
    sendAttempts.push(intercept.request().postDataJSON());
    return intercept.fulfill({ status: 503, json: { error: 'Synthetic send failure' } });
  });

  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(driver.email);
  await signIn.getByLabel('Password', { exact: true }).fill(driver.password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/deliveries?tab=routes');
  await page.getByRole('button', { name: /Requests & updates/ }).click();

  const aButton = page.getByRole('button', { name: 'Message Rider: Fixture Rider A' });
  const bButton = page.getByRole('button', { name: 'Message Rider: Fixture Rider B' });
  const pane = page.getByRole('region', { name: 'Route direct messaging' });
  const draft = pane.getByRole('textbox', { name: 'Private message draft' });
  try {
    await aButton.click();
    await expect.poll(() => aReads).toBe(1);
    await draft.fill('Draft for A');
    await bButton.click();
    await expect(pane.getByRole('alert')).toContainText('Could not load this conversation');
    await expect(draft).toHaveValue('');
    await draft.fill('Draft for B');
    await pane.getByRole('button', { name: 'Retry loading conversation' }).click();
    await expect(pane).toContainText('Current conversation B');
    await expect(draft).toHaveValue('Draft for B');
  } finally {
    releaseOld();
  }
  await oldFinished;
  await expect(pane).not.toContainText('Obsolete conversation A');

  await pane.getByRole('button', { name: 'Send private message' }).click();
  await expect(pane.getByRole('alert')).toContainText('Your draft was kept');
  await expect(draft).toHaveValue('Draft for B');
  expect(sendAttempts).toEqual([{ recipientUserId: b.id, body: 'Draft for B' }]);

  await aButton.click();
  await expect(pane).toContainText('Current conversation A');
  await expect(pane).not.toContainText('Current conversation B');
  await expect(pane.getByRole('alert')).toHaveCount(0);
  await expect(draft).toHaveValue('Draft for A');
  await bButton.click();
  await expect(pane).toContainText('Current conversation B');
  await expect(draft).toHaveValue('Draft for B');
  await expect(page.getByRole('heading', { name: title, exact: true }).last()).toBeVisible();
  await expect(page).toHaveURL(/\/deliveries\?tab=routes$/);
});
