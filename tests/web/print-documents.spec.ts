import { expect, test } from '@playwright/test';

test('browser print controls open the four document layouts', async ({ page, request }, info) => {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `print-${info.project.name}@example.test`,
    password: 'fixture-only-password',
    ownerName: 'Print Fixture',
    rabbitryName: 'Print Fixture',
    seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const rabbit = await request.post('/api/v1/rabbits', {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: 'Fixture Rabbit', tattoo: 'PRINT1', breed: 'Holland Lop' },
  });
  expect(rabbit.status()).toBe(201);
  const { id } = await rabbit.json();
  await page.addInitScript((fixtureToken) => {
    localStorage.setItem('rabbittree_token', fixtureToken);
    const fixture = Object.assign(window, { printCalls: 0 });
    window.print = () => { fixture.printCalls++; };
  }, token);
  for (const [path, button, marker] of [
    ['/cage-cards', /Print 1 Cage Card/, 'PRINT1'],
    ['/reports', 'Print Barn Report', /Production & Harvest Summary Report/],
    ['/deliveries', 'Print trip sheet', /Transport Trip Sheet/],
    [`/rabbits/${id}`, 'Print / Save PDF', 'PRINT1'],
  ] as const) {
    await page.goto(path);
    if (path.startsWith('/rabbits/')) await page.getByRole('button', { name: 'Pedigree (4–8 Gen)' }).click();
    await page.getByRole('button', { name: button }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { printCalls: number }).printCalls)).toBe(1);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByText(marker).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: button })).toHaveCount(0);
    expect((await page.pdf()).subarray(0, 5).toString()).toBe('%PDF-');
    await page.emulateMedia({ media: 'screen' });
  }
});
