import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// Test task refresh separately from PWA service-worker caching.
test.use({ serviceWorkers: 'block' });

async function setup(request: APIRequestContext, suffix: string, titles: string[]) {
  const email = 'audit-task-tab-' + suffix + '@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Task fixture', rabbitryName: 'Task fixture barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: 'Bearer ' + token };
  const ids: string[] = [];
  for (const title of titles) {
    const task = await request.post('/api/v1/tasks', { headers, data: { title, dueDate: '2020-01-01' } });
    expect(task.status()).toBe(201);
    ids.push((await task.json()).id);
  }
  return { headers, email, password, ids };
}

async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
}

const complete = (page: Page, title: string) => page.getByRole('button', { name: 'Complete ' + title, exact: true });

async function simulateTabReturn(page: Page, title: string) {
  await page.bringToFront();
  const stillPending = complete(page, title);
  await expect.poll(async () => {
    const count = await stillPending.count();
    if (count) await page.evaluate(() => {
      // An emulated mobile browser with multiple pages can remain headless-hidden.
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      window.dispatchEvent(new Event('focus'));
    });
    return count;
  }, { message: 'refresh completed task after returning to the view', timeout: 15_000 }).toBe(0);
}

test('refreshes completed tasks on returning to either independently open view', async ({ page, request, browser }, info) => {
  const fromTasks = 'Completed in Tasks view';
  const fromOverview = 'Completed in Dashboard view';
  const account = await setup(request, 'return-' + info.project.name, [fromTasks, fromOverview]);
  await signIn(page, account);
  await expect(complete(page, fromTasks)).toBeVisible();
  // Separate browser windows avoid background-throttling the two pages in a single headless window.
  const tasks = await browser.newPage({
    viewport: page.viewportSize() ?? undefined,
    hasTouch: info.project.use.hasTouch,
    isMobile: info.project.use.isMobile,
    serviceWorkers: 'block',
  });
  try {
    await signIn(tasks, account);
    await tasks.goto('/tasks');
    await expect(complete(tasks, fromTasks)).toBeVisible();
    await complete(tasks, fromTasks).click();
    await expect(complete(tasks, fromTasks)).toHaveCount(0);
    await simulateTabReturn(page, fromTasks);

    await complete(page, fromOverview).click();
    await expect(complete(page, fromOverview)).toHaveCount(0);
    await simulateTabReturn(tasks, fromOverview);
    await tasks.getByRole('button', { name: /^Completed/ }).click();
    await expect(tasks.getByText(fromTasks, { exact: true })).toBeVisible();
    await expect(tasks.getByText(fromOverview, { exact: true })).toBeVisible();
  } finally {
    await tasks.close();
  }
});

test('never restores completed tasks when an older dashboard response finishes late', async ({ page, request }, info) => {
  const first = 'First dashboard completion';
  const second = 'Second dashboard completion';
  const account = await setup(request, 'order-' + info.project.name, [first, second]);
  await signIn(page, account);
  await expect(complete(page, first)).toBeVisible();
  const earlier = await request.get('/api/v1/dashboard', { headers: account.headers });
  expect(earlier.ok()).toBeTruthy();
  const snapshot = await earlier.text();
  expect(snapshot).toContain(first);
  expect(snapshot).toContain(second);

  await page.evaluate(({ body, firstId }) => {
    const control = window as Window & { releaseTaskAudit?: () => void; capturedTaskAudit?: boolean; deliveredTaskAudit?: boolean };
    const originalFetch = window.fetch.bind(window);
    let armed = false;
    let captured = false;
    const gate = new Promise<void>(resolve => { control.releaseTaskAudit = resolve; });
    window.fetch = async (input, options) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname === '/api/v1/tasks/' + firstId && options?.method === 'PUT') {
        const response = await originalFetch(input, options);
        armed = response.ok;
        return response;
      }
      if (!armed || captured || url.pathname !== '/api/v1/dashboard') return originalFetch(input, options);
      captured = true;
      control.capturedTaskAudit = true;
      await gate;
      control.deliveredTaskAudit = true;
      // Ignore the AbortSignal in this fixture to model a client which still delivers the obsolete response.
      return new Response(body, { headers: { 'Content-Type': 'application/json' } });
    };
  }, { body: snapshot, firstId: account.ids[0] });

  try {
    await complete(page, first).click();
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { capturedTaskAudit?: boolean }).capturedTaskAudit,
    )).toBeTruthy();
    await complete(page, second).click();
    await expect(complete(page, first)).toHaveCount(0);
    await expect(complete(page, second)).toHaveCount(0);
  } finally {
    await page.evaluate(() =>
      (window as Window & { releaseTaskAudit?: () => void }).releaseTaskAudit?.(),
    );
  }
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { deliveredTaskAudit?: boolean }).deliveredTaskAudit,
  )).toBeTruthy();
  await expect(complete(page, first)).toHaveCount(0);
  await expect(complete(page, second)).toHaveCount(0);
});
