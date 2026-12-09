import { expect, test } from '@playwright/test';

test('the signed-out private pedigree notice wraps long names and keeps its request link contained', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Explicit viewport matrix uses desktop and mobile Chromium');
  const rabbitName = 'W'.repeat(65);
  const rabbitryName = 'M'.repeat(80);
  const signup = await request.post('/api/v1/auth/register', { data: {
    email: `private-pedigree-fit-${info.project.name}@example.test`,
    password: 'fixture-only-password',
    ownerName: 'Private fixture breeder', rabbitryName, seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/rabbits', { headers, data: { name: rabbitName, sex: 'buck' } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const detail = `/api/v1/rabbits/${id}`;
  expect((await request.put(detail, { headers, data: { isPedigreePublic: false } })).ok()).toBeTruthy();
  const ownerPedigree = await request.get(`${detail}/pedigree`, { headers });
  expect(ownerPedigree.ok()).toBeTruthy();
  const { shareToken } = await ownerPedigree.json();

  const publicEndpoint = `/api/v1/public/pedigree/${shareToken}`;
  const response = page.waitForResponse(result => new URL(result.url()).pathname === publicEndpoint);
  await page.goto(`/p/${shareToken}`);
  const guest = await response;
  expect(guest.status()).toBe(403);
  const blocked = await guest.json();
  expect(blocked).toMatchObject({ isPrivate: true, rabbitName });
  expect(blocked.tree).toBeUndefined();
  const notice = page.getByRole('heading', { name: 'Private Pedigree', exact: true });
  await expect(notice).toBeVisible();
  const text = page.getByText(`The pedigree for ${rabbitName} is marked private by the breeder.`, { exact: true });
  const visit = page.getByRole('link', { name: `Visit ${rabbitryName} to Request Pedigree`, exact: true });
  await expect(visit).toHaveAttribute('href', `/r/${blocked.rabbitry.slug}`);
  await expect(page.getByRole('button', { name: /^\d-Gen$/ })).toHaveCount(0);

  const sizes = [[320, 640], [390, 844], [768, 1024], [1440, 900]];
  for (const [width, height] of sizes.filter(([w]) => info.project.name === 'desktop' || w < 400)) {
    await page.setViewportSize({ width, height });
    const nameFits = await text.evaluate(paragraph => {
      const range = document.createRange();
      range.selectNodeContents(paragraph.querySelector('strong')!);
      const name = range.getBoundingClientRect(), body = paragraph.getBoundingClientRect();
      return name.left >= body.left - 1 && name.right <= body.right + 1;
    });
    expect(nameFits, `rabbit name must fit its notice at ${width}px`).toBe(true);
    const linkFits = await visit.evaluate(link => {
      const box = link.getBoundingClientRect();
      const card = link.parentElement!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(link);
      const label = range.getBoundingClientRect();
      return box.left >= card.left && box.right <= card.right && label.left >= box.left - 1 && label.right <= box.right + 1 &&
        link.contains(document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2));
    });
    expect(linkFits, `request link must stay readable and tappable at ${width}px`).toBe(true);
  }
});
