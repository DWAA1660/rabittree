import { expect, test, type Locator } from '@playwright/test';

async function insideViewport(target: Locator) {
  return target.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    return bounds.left >= 0 && bounds.right <= innerWidth + 1 &&
      text.left >= bounds.left - 1 && text.right <= Math.min(innerWidth, bounds.right) + 1;
  });
}

test('long rabbit profile names wrap without moving related language or actions offscreen', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Desktop and touch Chromium cover the explicit viewport matrix');
  const name = 'W'.repeat(65);
  const email = `rabbit-name-wrap-${info.project.name}@example.test`;
  const password = 'fixture-profile-name-only';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Wrap Fixture', rabbitryName: 'Wrap Fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await registration.json()).token };
  const created = await request.post('/api/v1/rabbits', { headers, data: { name, sex: 'buck' } });
  expect(created.status()).toBe(201);
  const data = await created.json();
  const id = data.rabbit?.id ?? data.id;

  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/rabbits/${id}`);
  const heading = page.getByRole('heading', { name, exact: true });
  const feed = page.getByText(`Daily ration target & logged feedings for ${name}`, { exact: true });
  const edit = page.getByRole('button', { name: 'Edit Rabbit', exact: true });
  const handoff = page.getByRole('link', { name: 'Schedule handoff', exact: true });
  await expect(heading).toBeVisible();
  await expect(feed).toBeVisible();

  const sizes = [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes.filter(([w]) => info.project.name === 'desktop' || w < 400)) {
    await page.setViewportSize({ width, height });
    for (const target of [heading, feed, edit, handoff]) {
      expect(await insideViewport(target), `content or action clipped at ${width}px`).toBe(true);
    }

    await edit.click();
    const editTitle = page.getByRole('heading', { name: `Edit ${name}`, exact: true });
    await expect(editTitle).toBeVisible();
    expect(await insideViewport(editTitle), `edit heading clipped at ${width}px`).toBe(true);
    await editTitle.locator('..').getByRole('button').click();
    await expect(editTitle).toBeHidden();
  }
});
