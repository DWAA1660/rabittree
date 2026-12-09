import { expect, test } from '@playwright/test';

test('dashboard tracks workspace midnight and catches up on resume without accepting stale data', async ({ page, request }, info) => {
  const email = `dashboard-day-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Dashboard Fixture', rabbitryName: 'Dashboard Fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await signup.json()).token };
  expect((await request.put('/api/v1/settings', { headers, data: { timeZone: 'America/Denver' } })).status()).toBe(200);

  let releaseOld!: () => void;
  let finishOld!: () => void;
  const oldDelay = new Promise<void>((resolve) => { releaseOld = resolve; });
  const oldFinished = new Promise<void>((resolve) => { finishOld = resolve; });
  const requested: string[] = [];
  await page.route('**/api/v1/dashboard*', async (route) => {
    const day = route.request().headers()['x-rabbittree-local-date'];
    requested.push(day);
    const payload = {
      kpis: {
        activeRabbits: 0, activeBucks: 0, activeDoes: 0, forSaleCount: 0, activeLitters: 0,
        growingKits: 0, overdueTasks: day >= '2027-08-03' ? 1 : 0,
        dueTodayTasks: day === '2027-08-02' ? 1 : 0, totalLegs: 0,
        totalIncomeCents: 0, totalExpenseCents: 0, monthIncomeCents: 0, monthExpenseCents: 0,
      },
      upcomingTasks: [{
        id: 'fixture-barn-task',
        title: day === '2027-08-03' ? 'Obsolete delayed task' : 'Fixture feed check',
        dueDate: '2027-08-02',
      }],
      activeLitters: [],
      withdrawalAlerts: [],
    };
    if (day === '2027-08-03') {
      await oldDelay;
      try { await route.fulfill({ json: payload }); } catch { /* the outdated fetch may have been aborted */ }
      finally { finishOld(); }
    } else {
      await route.fulfill({ json: payload });
    }
  });

  // UTC has already rolled over; the saved Denver workspace has not.
  await page.clock.install({ time: new Date('2027-08-02T05:59:25.000Z') });
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  const date = page.locator('time.overview-date');
  const due = page.locator('time.overview-tag[datetime="2027-08-02"]');
  await expect(date).toHaveAttribute('datetime', '2027-08-01');
  await expect(due).not.toHaveText('Today');

  // No navigation or reload: the visible page's scheduled wake moves it to the next day.
  await page.clock.fastForward(45_000);
  await expect(date).toHaveAttribute('datetime', '2027-08-02');
  await expect(due).toHaveText('Today');
  await expect(page.getByText('1 today · 0 overdue')).toBeVisible();

  const hidden = async (hidden: boolean) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  try {
    await hidden(true);
    await page.clock.setSystemTime(new Date('2027-08-03T09:00:00.000Z'));
    expect(requested).not.toContain('2027-08-03');
    await hidden(false);
    await expect.poll(() => requested.includes('2027-08-03')).toBe(true);

    await hidden(true);
    await page.clock.setSystemTime(new Date('2027-08-04T09:00:00.000Z'));
    await hidden(false);
    await expect(date).toHaveAttribute('datetime', '2027-08-04');
    await expect(page.getByText('0 today · 1 overdue')).toBeVisible();
    await expect(due).toHaveClass(/overdue/);
  } finally {
    releaseOld();
  }
  await oldFinished;
  await expect(page.getByText('Obsolete delayed task')).toHaveCount(0);
  await expect(page.getByText('Fixture feed check')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
});
